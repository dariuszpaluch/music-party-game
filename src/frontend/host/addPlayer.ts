import { JOIN_ERRORS } from '../../shared/game';
import type { JoinProblem } from '../shared/i18n';

export const addPlayer = async (name: string): Promise<JoinProblem | null> => {
  try {
    const res = await fetch('/api/host/players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });

    if (res.ok) {
      return null;
    }

    const answer = (await res.json().catch(() => ({}))) as { error?: unknown };

    return JOIN_ERRORS.find((code) => code === answer.error) ?? 'failed';
  } catch {
    return 'failed';
  }
};
