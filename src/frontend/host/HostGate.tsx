import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { DICTIONARY } from "../shared/i18n";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import styles from "./HostGate.module.css";
import { HostScreen } from "./HostScreen";

const t = DICTIONARY.pl;
const HTTP_UNAUTHORIZED = 401;

type KeyProblem = keyof typeof t.hostKeyProblems;
const isKeyProblem = (value: unknown): value is KeyProblem =>
  typeof value === "string" && value in t.hostKeyProblems;

/** The server answers 204 when the key is right, 401 `wrong-key` or 429 `too-many-tries` otherwise. */
const sendKey = async (key: string): Promise<KeyProblem | null> => {
  try {
    const res = await fetch("/api/host-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    return isKeyProblem(body.error) ? body.error : "failed";
  } catch {
    return "failed";
  }
};

const KeyForm = ({ onUnlocked }: { onUnlocked: () => void }): ReactNode => {
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<KeyProblem>();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void sendKey(key).then((next) => (next ? setProblem(next) : onUnlocked()));
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <h1 className={styles.title}>{t.hostKeyTitle}</h1>
      <p className={styles.lead}>{t.hostKeyLead}</p>
      <Input
        type="password"
        size="lg"
        aria-label={t.hostKeyLabel}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        autoComplete="current-password"
        error={problem ? t.hostKeyProblems[problem] : undefined}
        data-testid="host-key-input"
      />
      <Button type="submit" size="lg" data-testid="host-key-submit">
        {t.hostKeyButton}
      </Button>
    </form>
  );
};

/**
 * Shows the host screen, or the key form when the server has a `HOST_KEY` and this browser has no key cookie.
 * The check is one request: a server without a key answers 204 at once.
 */
export const HostGate = (): ReactNode => {
  const [state, setState] = useState<"checking" | "locked" | "open">(
    "checking",
  );
  useEffect(() => {
    // A failed request opens the screen: it retries on its own and shows its own "connecting" state
    fetch("/api/host/session")
      .then((res) =>
        setState(res.status === HTTP_UNAUTHORIZED ? "locked" : "open"),
      )
      .catch(() => setState("open"));
  }, []);
  if (state === "checking") return null;
  return state === "locked" ? (
    <KeyForm onUnlocked={() => setState("open")} />
  ) : (
    <HostScreen />
  );
};
