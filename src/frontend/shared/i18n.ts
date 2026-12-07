// Every text of the screens, in Polish and English. The host screen uses Polish; the phone has a switch.
import { useCallback, useEffect, useState } from 'react';
import { NAME_MAX_LENGTH, type JoinError } from '../../shared/game';
import type { LoginProblem, MusicProblem } from '../../shared/music';
import type { UnsureReason } from '../../shared/years';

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
  settings: 'Ustawienia',
  spotifyConnected: 'Spotify połączone',
  spotifyNotConnected: 'Spotify niepołączone',
  connectSpotify: 'Połącz ze Spotify',
  reconnectSpotify: 'Zaloguj się ponownie',
  speakerLabel: 'Głośnik (Spotify Connect)',
  speakerPick: 'Wybierz głośnik',
  speakerLocked: 'bez sterowania',
  speakerNoVolume: 'bez głośności',
  volumeLabel: 'Głośność',
  testSpeaker: 'Test',
  loginProblems: {
    failed: 'Nie udało się zalogować do Spotify. Spróbuj ponownie.',
    'no-public-url':
      'Logowanie do Spotify wymaga ustawionego adresu PUBLIC_URL na serwerze. Ustaw go i spróbuj ponownie.',
  } satisfies Record<LoginProblem, string>,
  musicProblems: {
    'not-connected': 'Spotify nie jest połączone. Połącz konto, żeby wybrać głośnik.',
    'token-invalid': 'Logowanie do Spotify wygasło. Zaloguj się ponownie.',
    'speaker-offline': 'Nie widzę tego głośnika. Włącz go, otwórz na nim Spotify i spróbuj ponownie.',
    'speaker-restricted': 'Spotify nie pozwala sterować tym głośnikiem z aplikacji. Wybierz inny.',
    'premium-required': 'Sterowanie odtwarzaniem wymaga konta Spotify Premium. Zaloguj się na takie konto.',
    'no-volume': 'Ten głośnik nie pozwala zmienić głośności z aplikacji. Ustaw ją na samym głośniku.',
    'no-speaker': 'Najpierw wybierz głośnik.',
    'rate-limited': 'Spotify prosi o chwilę przerwy. Spróbuj za kilka sekund.',
    'track-unavailable': 'Spotify nie może zagrać tego utworu, a w talii nie ma już kart na zamianę.',
    failed: 'Spotify nie odpowiada. Spróbuj ponownie.',
  } satisfies Record<MusicProblem, string>,
  decksTitle: 'Talie',
  decksLegend: (n: number) => `Talie · ${n} ${plPlural(n, ['wybrana', 'wybrane', 'wybranych'])}`,
  decksSummary: (cards: number, skipped: number) =>
    `${cards} ${plPlural(cards, ['karta', 'karty', 'kart'])} w talii · ${skipped} ${plPlural(skipped, ['pominięta', 'pominięte', 'pominiętych'])}`,
  decksFolderMissing: 'Nie widzę folderu z taliami. Sprawdź, czy dysk NAS jest podłączony do serwera.',
  decksFileMissing: 'brak pliku',
  decksFileBroken: 'plik uszkodzony',
  decksFailed: 'Nie udało się zapisać talii. Spróbuj ponownie.',
  yearsCheck: 'Sprawdź lata w MusicBrainz',
  yearsChecking: 'Sprawdzam…',
  yearsProgress: (done: number, total: number, unsure: number) =>
    `${done} z ${total} ${plPlural(done, ['sprawdzona', 'sprawdzone', 'sprawdzonych'])}, ${unsure} ${plPlural(unsure, ['niepewny', 'niepewne', 'niepewnych'])}`,
  yearsStopped: 'Sprawdzanie przerwało się. Uruchom je jeszcze raz - zacznie od miejsca, w którym stanęło.',
  yearsFailed: 'Nie udało się połączyć z serwerem. Spróbuj ponownie.',
  yearsUnsureTitle: (n: number) => `Niepewne lata (${n})`,
  yearsUnsureEmpty: 'Brak niepewnych lat.',
  yearsCsv: 'CSV',
  yearsMb: 'MusicBrainz',
  yearsInputLabel: (title: string) => `Rok utworu ${title}`,
  yearsSave: 'Zapisz',
  yearsReasons: {
    'no-match': 'brak dopasowania w MusicBrainz',
    'later-than-csv': 'MusicBrainz podaje późniejszy rok niż CSV',
    'candidates-disagree': 'wyniki się różnią, a różnica z CSV jest duża',
    'no-clear-earliest': 'wyniki się różnią i brak jasnego najstarszego',
  } satisfies Record<UnsureReason, string>,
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
  settings: 'Settings',
  spotifyConnected: 'Spotify connected',
  spotifyNotConnected: 'Spotify not connected',
  connectSpotify: 'Connect Spotify',
  reconnectSpotify: 'Log in again',
  speakerLabel: 'Speaker (Spotify Connect)',
  speakerPick: 'Pick a speaker',
  speakerLocked: 'no control',
  speakerNoVolume: 'no volume',
  volumeLabel: 'Volume',
  testSpeaker: 'Test',
  loginProblems: {
    failed: 'Could not log in to Spotify. Try again.',
    'no-public-url': 'Spotify login needs PUBLIC_URL set on the server. Set it and try again.',
  } satisfies Record<LoginProblem, string>,
  musicProblems: {
    'not-connected': 'Spotify is not connected. Connect the account to pick a speaker.',
    'token-invalid': 'The Spotify login has expired. Log in again.',
    'speaker-offline': 'Cannot see this speaker. Turn it on, open Spotify on it and try again.',
    'speaker-restricted': 'Spotify does not let the app control this speaker. Pick another one.',
    'premium-required': 'Playback control needs a Spotify Premium account. Log in with one.',
    'no-volume': 'This speaker does not let the app change the volume. Set it on the speaker.',
    'no-speaker': 'Pick a speaker first.',
    'rate-limited': 'Spotify asks for a short break. Try again in a few seconds.',
    'track-unavailable': 'Spotify cannot play this track, and the deck has no cards left to swap in.',
    failed: 'Spotify does not answer. Try again.',
  },
  decksTitle: 'Decks',
  decksLegend: (n: number) => `Decks · ${n} picked`,
  decksSummary: (cards: number, skipped: number) =>
    `${cards} ${cards === 1 ? 'card' : 'cards'} in the deck · ${skipped} skipped`,
  decksFolderMissing: 'Cannot see the decks folder. Check that the NAS drive is connected to the server.',
  decksFileMissing: 'file missing',
  decksFileBroken: 'file damaged',
  decksFailed: 'Could not save the decks. Try again.',
  yearsCheck: 'Check years in MusicBrainz',
  yearsChecking: 'Checking…',
  yearsProgress: (done: number, total: number, unsure: number) => `${done} of ${total} checked, ${unsure} unsure`,
  yearsStopped: 'The check stopped. Start it again - it continues where it stopped.',
  yearsFailed: 'Could not reach the server. Try again.',
  yearsUnsureTitle: (n: number) => `Unsure years (${n})`,
  yearsUnsureEmpty: 'No unsure years.',
  yearsCsv: 'CSV',
  yearsMb: 'MusicBrainz',
  yearsInputLabel: (title: string) => `Year of ${title}`,
  yearsSave: 'Save',
  yearsReasons: {
    'no-match': 'no match in MusicBrainz',
    'later-than-csv': 'MusicBrainz year is later than the CSV year',
    'candidates-disagree': 'results disagree and the gap to the CSV is big',
    'no-clear-earliest': 'results disagree and no clear earliest',
  },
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
