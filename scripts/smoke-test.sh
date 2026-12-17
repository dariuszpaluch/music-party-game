#!/usr/bin/env bash
# Starts the app image without network access (no real Spotify or MusicBrainz) and checks it three times:
#   1. without SENTRY_DSN: /healthz and the UI page respond.
#   2. with a fake SENTRY_DSN (the upstream is not reachable, and that is fine): the Sentry browser scripts are
#      served as JavaScript, and the page loads them. This run catches problems that only exist inside the image.
#   3. with NODE_ENV=production and a tmpfs on /data: the production start checks pass and /healthz responds.
# Usage: scripts/smoke-test.sh <image>
set -euo pipefail

image=$1
app=music-party
port=3000
max_attempts=20
fake_dsn="http://smoke@127.0.0.1:9/1"

# Every variable from .env.example gets a dummy value, so all features are configured.
env_file=$(mktemp)
grep -E '^[A-Z0-9_]+=' .env.example | sed -E 's/=.*/=smoke/' > "$env_file"

# Container names are unique per CI run - other runs may use the same Docker daemon
run_id="${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-0}"
containers=()
# The container that the checks below talk to
name=""
cleanup() {
  local status=$?
  for container in ${containers[@]+"${containers[@]}"}; do
    if [[ $status -ne 0 ]]; then
      echo "--- logs of $container"
      docker logs "$container" 2>&1 | tail -30
    fi
    docker rm -f "$container" >/dev/null
  done
  rm -f "$env_file"
}
trap cleanup EXIT

# Starts the image in a container named smoke-<app>-<label>-<run>. Extra arguments go to `docker run`.
start_container() {
  local container="smoke-$app-$1-$run_id"
  shift
  docker run -d --name "$container" --network none --env-file "$env_file" -e NODE_ENV=development "$@" "$image" >/dev/null
  containers+=("$container")
}

# Runs a command in the container until it succeeds, at most $max_attempts times. Fails the script after that.
retry_in_container() {
  local description=$1
  shift
  for attempt in $(seq 1 "$max_attempts"); do
    if docker exec "$name" "$@" >/dev/null 2>&1; then
      echo "OK $description"
      return 0
    fi
    sleep 1
  done
  echo "::error::$app: $description failed"
  exit 1
}

get() {
  retry_in_container "GET $1" wget -qO /dev/null "http://127.0.0.1:$port$1"
}

# A GET that must answer 200 with a JavaScript content type
expect_script() {
  local url=$1 headers
  get "$url"
  headers=$(docker exec "$name" wget -S -qO /dev/null "http://127.0.0.1:$port$url" 2>&1)
  if ! grep -qiE 'content-type: *(application|text)/javascript' <<<"$headers"; then
    echo "::error::$app: GET $url is not served as JavaScript"
    echo "$headers"
    exit 1
  fi
  echo "OK $url is JavaScript"
}

# All containers start at once, so the later ones boot while the first one is checked.
# The prod container runs the production start checks (required env, DATA_DIR on a mounted volume).
start_container nodsn
start_container dsn -e "SENTRY_DSN=$fake_dsn"
start_container prod -e NODE_ENV=production --tmpfs /data:mode=1777

echo "--- without SENTRY_DSN"
name=${containers[0]}
get /healthz
get /

echo "--- with SENTRY_DSN"
name=${containers[1]}
get /healthz
expect_script /vendor/sentry.js
expect_script /vendor/sentry-init.js
retry_in_container "GET / has the data-sentry script tag" \
  sh -c "wget -qO- http://127.0.0.1:$port/ | grep -q 'data-sentry='"

echo "--- with NODE_ENV=production"
name=${containers[2]}
get /healthz
