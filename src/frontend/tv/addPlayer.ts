import { JOIN_ERRORS } from '../../shared/game';
import type { JoinProblem } from '../shared/i18n';
import { TV_ROUTE, type HostRoute } from './hostActions';

export const addPlayer = async (name: string, { base, headers }: HostRoute = TV_ROUTE): Promise<JoinProblem | null> => {
  try {
    const res = await fetch(`${base}/players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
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
