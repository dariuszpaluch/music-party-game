// Every text of the screens, in Polish and English. The host screen uses Polish; the phone has a switch.
import { useCallback, useEffect, useState } from 'react';
import { NAME_MAX_LENGTH, type JoinError } from '../../shared/game';

export const LANGS = ['pl', 'en'] as const;
export type Lang = (typeof LANGS)[number];
/** Join refusals of the server, plus what the phone shows when the request itself fails. */
export type JoinProblem = JoinError | 'failed';

const LANG_KEY = 'music-party-lang';

/**
 * Polish plural form.
 * @param n - Count.
 * @param forms - [1, 2-4, 5+] forms, e.g. gracz, gracze, graczy.
 * @returns the form that fits `n`.
 */
const plPlural = (n: number, [one, few, many]: [string, string, string]): string => {
  if (n === 1) return one;
  const lastTwo = n % 100;
  const last = n % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
};

const pl = {
  langGroup: 'Język',
  joinTitle: 'Jak masz\nna imię?',
  joinLead: 'Pokażemy je na telewizorze. Bez konta i hasła.',
  nameLabel: 'Imię',
  startGets: 'Na start dostajesz',
  oneCard: '1 kartę',
  twoTokens: '2 żetony',
  joinButton: 'Dołącz do gry',
  joinErrors: {
    'name-empty': 'Wpisz swoje imię.',
    'name-too-long': `Imię może mieć najwyżej ${NAME_MAX_LENGTH} znaków.`,
    'name-taken': 'To imię jest już zajęte. Dodaj na przykład pierwszą literę nazwiska.',
    'lobby-full': 'Gra jest pełna. Nie ma już wolnych miejsc.',
    failed: 'Nie udało się dołączyć. Sprawdź Wi-Fi i spróbuj ponownie.',
  } satisfies Record<JoinProblem, string>,
  joinedTitle: 'Jesteś\nw grze!',
  joinedLead: 'Czekamy, aż host zacznie grę.',
  connecting: 'Łączę z grą…',
  atTable: 'Przy stole',
  hostJoinTitle: 'Dołącz\ndo gry',
  hostJoinLead: 'Zeskanuj kod aparatem telefonu i wpisz swoje imię. Potrzebna domowa sieć Wi-Fi.',
  qrAlt: 'Kod QR do dołączenia',
  waiting: 'czekamy…',
  playersWaiting: (n: number) => `${n} ${plPlural(n, ['gracz', 'gracze', 'graczy'])} · czekamy na resztę`,
};
export type Dictionary = typeof pl;

const en: Dictionary = {
  langGroup: 'Language',
  joinTitle: "What's\nyour name?",
  joinLead: "We'll show it on the TV. No account, no password.",
  nameLabel: 'Name',
  startGets: 'You start with',
  oneCard: '1 card',
  twoTokens: '2 tokens',
  joinButton: 'Join the game',
  joinErrors: {
    'name-empty': 'Type your name.',
    'name-too-long': `A name can have at most ${NAME_MAX_LENGTH} characters.`,
    'name-taken': 'This name is taken. Add, for example, the first letter of your surname.',
    'lobby-full': 'The game is full. There are no free seats.',
    failed: 'Could not join. Check the Wi-Fi and try again.',
  },
  joinedTitle: "You're\nin the game!",
  joinedLead: 'Waiting for the host to start the game.',
  connecting: 'Connecting to the game…',
  atTable: 'At the table',
  hostJoinTitle: 'Join\nthe game',
  hostJoinLead: 'Scan the code with your phone camera and type your name. You need the home Wi-Fi.',
  qrAlt: 'QR code to join',
  waiting: 'waiting…',
  playersWaiting: (n: number) => `${n} ${n === 1 ? 'player' : 'players'} · waiting for the rest`,
};

export const DICTIONARY: Record<Lang, Dictionary> = { pl, en };

/**
 * Type guard for a stored language.
 * @param value - Value from localStorage.
 */
const isLang = (value: unknown): value is Lang => LANGS.some((lang) => lang === value);

/**
 * Reads the language chosen on this phone. Storage can be blocked (private mode), so it falls back to Polish.
 * @returns the stored language or `pl`.
 */
const readLang = (): Lang => {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    return isLang(stored) ? stored : 'pl';
  } catch {
    return 'pl';
  }
};

/**
 * The phone language, remembered in localStorage and set on `<html lang>`.
 * @returns the language and its setter.
 */
export const useLang = (): [Lang, (lang: Lang) => void] => {
  const [lang, setLangState] = useState<Lang>(readLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // The switch still works for this visit
    }
  }, []);
  return [lang, setLang];
};
