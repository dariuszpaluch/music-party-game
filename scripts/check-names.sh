#!/usr/bin/env bash
# Fails when the name of the game that inspired the app appears in a tracked file name or text.
# Only README.md may name it. The name is joined at run time so this file does not match itself.
set -u
cd "$(git rev-parse --show-toplevel)"

name="hit""ster"
status=0

names=$(git ls-files | grep -iF "$name" | grep -vx 'README.md')
if [ -n "$names" ]; then
  echo "File names with the game name:"
  echo "$names"
  status=1
fi

# -I skips binary files (fonts, images)
content=$(git grep -nIiF "$name" -- . ':!README.md')
if [ -n "$content" ]; then
  echo "Lines with the game name:"
  echo "$content"
  status=1
fi

exit $status
