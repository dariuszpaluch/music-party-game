import { GAME_ERRORS } from '../../shared/game';
import type { GameProblem } from './i18n';

export const postAction = async (
  url: string,
  body: unknown = {},
  headers: Record<string, string> = {},
): Promise<GameProblem | null> => {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      return null;
    }

    const answer = (await res.json().catch(() => ({}))) as { error?: unknown };

    return GAME_ERRORS.find((code) => code === answer.error) ?? 'failed';
  } catch {
    return 'failed';
  }
};
