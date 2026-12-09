// Every text of the screens, in Polish and English. The host screen uses Polish; the phone has a switch.
import { useCallback, useEffect, useState } from 'react';

import { NAME_MAX_LENGTH, type GameError, type JoinError, type UndoMove } from '../../shared/game';
import type { LoginProblem, MusicProblem } from '../../shared/music';
import type { UnsureReason } from '../../shared/years';
import type { GapBounds } from './timeline';

export const LANGS = ['pl', 'en'] as const;
export type Lang = (typeof LANGS)[number];
/** Join refusals of the server, plus what the phone shows when the request itself fails. */
export type JoinProblem = JoinError | 'failed';
/** Game refusals of the server, plus a failed request. */
export type GameProblem = GameError | 'failed';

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
    'no-cards': 'W talii nie ma już kart, więc nie da się dołączyć w trakcie gry.',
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
  volumeLabel: 'Głośność maksymalna',
  guessVolumeLabel: 'Głośność, gdy ktoś zgaduje',
  guessVolumeHint: (percent: number) => `Głośność maksymalna. Gdy ktoś zgaduje: ${percent}%`,
  testSpeaker: 'Test',
  loginProblems: {
    failed: 'Nie udało się zalogować do Spotify. Spróbuj ponownie.',
    'no-public-url':
      'Logowanie do Spotify wymaga ustawionego adresu MUSIC_PARTY_PUBLIC_URL na serwerze. Ustaw go i spróbuj ponownie.',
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
  decksFileBroken: 'plik uszkodzony',
  decksPrintedTitle: 'Oryginalne · rok z karty',
  decksOtherTitle: 'Pozostałe · rok ze Spotify',
  decksPrintedSource:
    'Lista kart: baza aplikacji z kartami. Tytuł i wykonawca: Spotify. Rok: wydrukowany na karcie (lista songseeker playlists).',
  decksOtherSource:
    'Lista kart: baza aplikacji z kartami. Tytuł, wykonawca i rok: Spotify. Rok bywa rokiem remastera albo składanki - popraw go sprawdzeniem w MusicBrainz.',
  decksFailed: 'Nie udało się zapisać talii. Spróbuj ponownie.',
  yearsCheck: 'Sprawdź lata w MusicBrainz',
  yearsChecking: 'Sprawdzam…',
  yearsProgress: (done: number, total: number, unsure: number) =>
    `${done} z ${total} ${plPlural(done, ['sprawdzona', 'sprawdzone', 'sprawdzonych'])}, ${unsure} ${plPlural(unsure, ['niepewny', 'niepewne', 'niepewnych'])}`,
  yearsStopped: 'Sprawdzanie przerwało się. Uruchom je jeszcze raz - zacznie od miejsca, w którym stanęło.',
  yearsFailed: 'Nie udało się połączyć z serwerem. Spróbuj ponownie.',
  yearsUnsureTitle: (n: number) => `Niepewne lata (${n})`,
  yearsUnsureShow: 'Pokaż niepewne lata',
  yearsUnsureHide: 'Ukryj niepewne lata',
  yearsCsv: 'CSV',
  yearsMb: 'MusicBrainz',
  yearsInputLabel: (title: string) => `Rok utworu ${title}`,
  yearsSave: 'Zapisz',
  yearsReasons: {
    'no-match': 'brak dopasowania w MusicBrainz',
    'later-than-csv': 'MusicBrainz podaje późniejszy rok niż CSV',
    'candidates-disagree': 'wyniki się różnią, a różnica z CSV jest duża',
    'single-hit-far': 'tylko jeden wynik, a różnica z CSV jest duża',
    'no-clear-earliest': 'wyniki się różnią i brak jasnego najstarszego',
  } satisfies Record<UnsureReason, string>,
  playersWaiting: (n: number) => `${n} ${plPlural(n, ['gracz', 'gracze', 'graczy'])} · czekamy na resztę`,
  startGame: 'Start gry',
  starting: 'Zaczynam…',
  startNoDecks: 'Wybierz co najmniej jedną talię, żeby zacząć.',
  gameErrors: {
    'no-players': 'Nikt jeszcze nie dołączył. Poczekaj na graczy.',
    'not-connected': 'Najpierw połącz Spotify.',
    'no-speaker': 'Najpierw wybierz głośnik.',
    'deck-empty': 'Za mało kart w talii. Wybierz więcej talii.',
    'not-playing': 'Gra jeszcze się nie zaczęła.',
    'already-started': 'Gra już trwa.',
    'not-your-turn': 'To nie jest teraz twój ruch.',
    'bad-gap': 'Wybierz lukę na osi czasu.',
    'not-revealed': 'Najpierw odsłona.',
    'no-answer': 'Gracz nie wpisał odpowiedzi.',
    paused: 'Gra jest wstrzymana. Poczekaj, aż host ją wznowi.',
    'not-guessing': 'Tura jest już po zgadywaniu.',
    'no-player': 'Nie ma takiego gracza.',
    'stale-turn': 'Ta tura już minęła. Spróbuj jeszcze raz.',
    'no-tokens': 'Masz za mało żetonów.',
    'not-stealing': 'Czas na kradzież już minął.',
    'own-turn': 'To twoja tura, nie możesz kraść.',
    'gap-taken': 'Ktoś był szybszy: ta luka jest już zajęta.',
    'already-stole': 'Już kradniesz w tej turze.',
    'locked-in': 'Odpowiedź jest już zablokowana.',
    'nothing-to-undo': 'Nie ma już ruchu do cofnięcia.',
    'stale-undo': 'W międzyczasie zmienił się ostatni ruch. Sprawdź ekran i spróbuj ponownie.',
    failed: 'Nie udało się. Sprawdź Wi-Fi i spróbuj ponownie.',
  } satisfies Record<GameProblem, string>,
  targetLabel: 'Cel: liczba kart',
  lastRound: 'Ostatnia runda',
  showResults: 'Pokaż wyniki',
  endHeader: (rounds: number) => `Koniec gry · ${rounds} ${plPlural(rounds, ['runda', 'rundy', 'rund'])}`,
  endWins: (n: number): string => (n === 1 ? 'Wygrywa' : 'Wygrywają'),
  endCards: 'kart na osi',
  endSteals: 'udane kradzieże',
  endTokens: 'żetony na koniec',
  endColumns: {
    place: '#',
    player: 'Gracz',
    timeline: 'Oś czasu',
    right: 'Trafione',
    steals: 'Kradzieże',
    tokens: 'Żetony',
  },
  endWaiting: 'Dołączył po starcie',
  playAgain: 'Zagraj jeszcze raz',
  playAgainTitle: 'Zagrać jeszcze raz?',
  playAgainLead: 'Wrócicie do ustawień z tymi samymi graczami. Karty, żetony i statystyki zaczną od nowa.',
  endPhoneTitle: 'Koniec gry',
  endPhonePlace: (place: number) => `${place}. miejsce`,
  endPhoneWinner: (names: string) => `Wygrywa: ${names}`,
  endPhoneWinners: (names: string) => `Wygrywają: ${names}`,
  endPhoneWait: 'Czekamy na następną grę.',
  round: (n: number) => `Runda ${n}`,
  revealRound: (n: number) => `Runda ${n} · odsłona`,
  nowPlaying: 'Teraz gra',
  pickingGap: 'Wybiera lukę na telefonie…',
  pickingGapHost: 'Host wybiera lukę za gracza…',
  lockedGap: (gap: string) => `Odpowiedź zablokowana - luka ${gap}`,
  pointedGap: (gap: string) => `Wybiera lukę: ${gap}…`,
  gapShort: ({ before, after }: GapBounds) =>
    before !== null && after !== null
      ? `${before} - ${after}`
      : before !== null
        ? `po ${before}`
        : after !== null
          ? `przed ${after}`
          : 'na pustej osi',
  gapLabel: ({ before, after }: GapBounds) =>
    before !== null && after !== null
      ? `Między ${before} a ${after}`
      : before !== null
        ? `Po ${before}`
        : after !== null
          ? `Przed ${after}`
          : 'Tutaj',
  gapPicked: ({ before, after }: GapBounds) =>
    before !== null ? `Tutaj, po ${before}` : after !== null ? `Tutaj, przed ${after}` : 'Tutaj',
  timelineTitle: (name: string, n: number) => `Oś czasu · ${name} · ${n} ${plPlural(n, ['karta', 'karty', 'kart'])}`,
  olderNewer: 'starsze ← → nowsze',
  playingNowCard: 'gra teraz',
  playersTitle: 'Gracze',
  cardsUnit: (n: number) => plPlural(n, ['karta', 'karty', 'kart']),
  hostControls: 'Sterowanie hosta',
  hostControlsReveal: 'Sterowanie hosta · piosenka gra dalej',
  nextAfterReveal: 'Następny po odsłonie',
  nextPlayer: (name: string) => `Następny: ${name}`,
  retryMusic: 'Spróbuj ponownie',
  coverPlaceholder: 'okładka ze Spotify',
  coverAlt: (title: string) => `Okładka: ${title}`,
  outcome: { right: 'dobra luka', wrong: 'zła luka', ended: 'tura zakończona' },
  outcomeSentence: {
    right: (gap: string) => `Luka ${gap}. Karta zostaje na osi.`,
    wrong: (gap: string) => `Luka ${gap}. Karta odpada.`,
    ended: () => 'Host zakończył turę. Karta odpada.',
  },
  falls: 'odpada',
  yourTurn: 'Twoja tura',
  whereFits: 'Gdzie pasuje?',
  pickGapGroup: 'Wybierz lukę na osi czasu',
  lockIn: 'Zatwierdź',
  lockInConfirm: 'Tak, zatwierdzam',
  lockInAsk: 'Zatwierdzić?',
  lockInAskAnswer: (title: string, artist: string) => `Tytuł: ${title || '-'} · Wykonawca: ${artist || '-'}`,
  lockInAskNoAnswer: 'Bez tytułu i wykonawcy',
  lockInBack: 'Wróć',
  lockInSending: 'Wysyłam…',
  theirTurn: (name: string) => `Teraz gra: ${name}`,
  theirTurnLead: 'Słuchaj i zgaduj razem z innymi. Twoja tura przyjdzie.',
  myTimeline: 'Twoja oś czasu',
  myResult: { right: 'Dobra luka!', wrong: 'Zła luka', ended: 'Tura zakończona' },
  myResultLead: {
    right: 'Karta zostaje na twojej osi.',
    wrong: 'Karta odpada.',
    ended: 'Host zakończył twoją turę. Karta odpada.',
  },
  theirResult: (name: string, outcome: string) => `${name}: ${outcome}`,
  waitNext: 'Za chwilę następna tura.',
  tokensTile: 'Żetony',
  cardsTile: 'Karty',
  tokensOf: (n: number, max: number) => `${n} z ${max} żetonów`,
  cardsOf: (n: number, target: number) => `${n} z ${target} kart`,
  titleLabel: 'Tytuł',
  titleBonus: '(+ żeton)',
  artistLabel: 'Wykonawca',
  optional: 'opcjonalnie',
  myAnswer: 'Twoja odpowiedź',
  answerCorrect: 'Tytuł i wykonawca pasują',
  answerWrong: 'Tytuł albo wykonawca nie pasują',
  answerTokenWon: '+1 żeton',
  answerTokenFull: 'żetony pełne (maks.)',
  answerRowLabel: 'Tytuł i wykonawca',
  answerNone: 'bez odpowiedzi',
  answerReject: 'Odrzuć',
  answerAccept: 'Uznaj',
  answerFull: 'bez żetonu (maks.)',
  undo: 'Cofnij ruch',
  undoQuestion: (move: UndoMove, player: string | null) => {
    const who = player ?? 'gracza';
    const moves: Record<UndoMove, string> = {
      'lock-in': `zablokowanie luki (${who})`,
      reveal: 'odsłonięcie piosenki',
      answer: 'ocenę odpowiedzi',
      skip: `pominięcie piosenki (${who})`,
      trade: `wymianę żetonów (${who})`,
      steal: `kradzież (${who})`,
      next: 'przejście do następnego',
    };
    return `Cofnąć: ${moves[move]}?`;
  },
  undoLead: 'Gra wróci do stanu sprzed tego ruchu: karty, żetony i tura. Możesz cofać kolejne ruchy.',
  pause: 'Pauza',
  resume: 'Wznów',
  playersButton: 'Gracze',
  endTurn: 'Zakończ turę',
  pausedTitle: 'Pauza',
  pausedTv: 'Gra wstrzymana. Muzyka stoi, a telefony czekają na hosta.',
  pausedPhone: 'Gra wstrzymana. Poczekaj, aż host ją wznowi.',
  confirmYes: 'Tak',
  confirmNo: 'Anuluj',
  confirmRemove: (name: string) => `Usunąć gracza ${name}?`,
  confirmRemoveLead: 'Gracz znika z kolejki i z telewizora. Jego karty odpadają.',
  confirmRemoveActive: 'Trwa jego tura: zaczyna się tura następnego gracza z nową piosenką.',
  confirmEnd: (name: string) => `Zakończyć turę ${name}? Karta odpada.`,
  confirmEndLead: 'Nikt nie dostaje karty ani żetonu. Pokażemy, co to była za piosenka.',
  playersDialogTitle: 'Gracze',
  playersClose: 'Zamknij',
  gameSettingsClose: 'Zamknij',
  replaySong: 'Zagraj od nowa',
  endGame: 'Zakończ grę',
  confirmEndGame: 'Zakończyć grę?',
  confirmEndGameLead: 'Wrócicie do lobby z tymi samymi graczami. Wynik tej gry przepadnie.',
  playerRemove: 'Usuń',
  playerNoPhone: 'bez telefonu',
  playerFromNextRound: 'od następnej rundy',
  playerNow: 'teraz gra',
  addNoPhoneTitle: 'Dodaj gracza bez telefonu',
  addNoPhoneName: 'Imię',
  addNoPhone: 'Dodaj',
  playFor: 'Zagraj za gracza',
  playForTitle: (name: string) => `Zagraj za gracza: ${name}`,
  playForLead: 'Wybierz lukę na osi czasu. Tytuł i wykonawca są opcjonalne.',
  playForSubmit: 'Zatwierdź',
  noPlayersTitle: 'Nikt nie gra',
  noPlayersLead: 'Dodaj gracza w oknie „Gracze” i naciśnij „Następny”.',
  removedTitle: 'Zostałeś usunięty z gry',
  removedLead: 'Host usunął cię z gry. Możesz dołączyć jeszcze raz.',
  rejoin: 'Dołącz ponownie',
  skip: 'Pomiń · 1 żeton',
  trade: 'Wymień 3 żetony',
  skipAsk: 'Pominąć piosenkę za 1 żeton?',
  tradeAsk: 'Wymienić 3 żetony na kartę?',
  tradeAskLead: 'Karta trafi od razu na twoją oś, w dobre miejsce.',
  spendNo: 'Nie',
  spendDeckEmpty: 'W talii nie ma już kart do wymiany.',
  tradeNotice: (name: string, { year, title }: { year: number; title: string }) =>
    `${name} wymienia 3 żetony na kartę: ${year} · ${title}`,
  lateTitle: 'Gramy od następnej rundy',
  lateLead: 'Masz już kartę i 2 żetony. Twoja tura przyjdzie po tej rundzie.',
  stealButton: 'Kradnę!',
  stealCost: '1 żeton',
  stealSeconds: (n: number) => `${n}\u00a0s`,
  stealLockedTitle: 'Luka zablokowana',
  stealLockedLead: (name: string) => `Myślisz, że źle? Wybierz inną lukę na osi gracza ${name}.`,
  stealGroup: (name: string) => `Wybierz lukę na osi gracza ${name}`,
  stealTakenBy: (name: string) => `luka zajęta · ${name}`,
  stealMine: (gap: string) => `Moja luka: ${gap}`,
  stealHint: 'Kto pierwszy, ten wybiera. Żeton przepada przy każdej kradzieży.',
  stealAsk: 'Kradnę tę lukę za 1 żeton?',
  stealBack: 'Wróć',
  stealDone: (gap: string) => `Twoja kradzież: luka ${gap}`,
  stealDoneLead: 'Żeton jest już zapłacony. Czekamy na odsłonę.',
  stealNoTokens: 'Do kradzieży potrzebujesz żetonu.',
  stealOthers: (n: number) => `Inni mogą kraść - ${n}\u00a0s`,
  stealOthersLead: 'Twoja odpowiedź jest zablokowana.',
  stealWon: 'Kradzież udana!',
  stealWonLead: 'Karta jest na twojej osi.',
  stealLost: 'Kradzież nieudana',
  stealLostLead: 'Żeton przepadł.',
  stealCardGoesTo: (name: string) => `Karta trafia do gracza ${name}.`,
  stealTv: 'Kradnę!',
  stealTvLead: 'Masz żeton? Kliknij na telefonie i wskaż inną lukę.',
  secondsUnit: (n: number) => plPlural(n, ['sekunda', 'sekundy', 'sekund']),
  stealsLabel: 'Kradzieże:',
  stealChip: (name: string, gap: string) => `${name} · ${gap} · 1 żeton`,
  stealsPanelTitle: (name: string) => `${name} kradnie!`,
  oneTokenLost: '−1 żeton',
  stealRevealSentence: (gap: string, name: string) => `Dobra luka ${gap}. Karta leci na oś gracza ${name}.`,
  stealNobodyTitle: 'Nikt nie trafił',
  stealNobodySentence: 'Karta odpada. Żetony przepadły.',
  stealFailedTitle: 'Kradzież nie wyszła',
  stealFailedSentence: 'Karta zostaje u gracza. Żetony przepadły.',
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
    'no-cards': 'The deck has no cards left, so nobody can join during the game.',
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
  volumeLabel: 'Maximum volume',
  guessVolumeLabel: 'Volume while guessing',
  guessVolumeHint: (percent: number) => `Maximum volume. While guessing: ${percent}%`,
  testSpeaker: 'Test',
  loginProblems: {
    failed: 'Could not log in to Spotify. Try again.',
    'no-public-url': 'Spotify login needs MUSIC_PARTY_PUBLIC_URL set on the server. Set it and try again.',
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
  decksFileBroken: 'file damaged',
  decksPrintedTitle: 'Original · year from the card',
  decksOtherTitle: 'Other · year from Spotify',
  decksPrintedSource:
    'Card list: the card game app database. Title and artist: Spotify. Year: printed on the card (songseeker playlists list).',
  decksOtherSource:
    'Card list: the card game app database. Title, artist and year: Spotify. The year can be a remaster or compilation year - fix it with the MusicBrainz check.',
  decksFailed: 'Could not save the decks. Try again.',
  yearsCheck: 'Check years in MusicBrainz',
  yearsChecking: 'Checking…',
  yearsProgress: (done: number, total: number, unsure: number) => `${done} of ${total} checked, ${unsure} unsure`,
  yearsStopped: 'The check stopped. Start it again - it continues where it stopped.',
  yearsFailed: 'Could not reach the server. Try again.',
  yearsUnsureTitle: (n: number) => `Unsure years (${n})`,
  yearsUnsureShow: 'Show unsure years',
  yearsUnsureHide: 'Hide unsure years',
  yearsCsv: 'CSV',
  yearsMb: 'MusicBrainz',
  yearsInputLabel: (title: string) => `Year of ${title}`,
  yearsSave: 'Save',
  yearsReasons: {
    'no-match': 'no match in MusicBrainz',
    'later-than-csv': 'MusicBrainz year is later than the CSV year',
    'candidates-disagree': 'results disagree and the gap to the CSV is big',
    'single-hit-far': 'only one result, and the gap to the CSV is big',
    'no-clear-earliest': 'results disagree and no clear earliest',
  },
  playersWaiting: (n: number) => `${n} ${n === 1 ? 'player' : 'players'} · waiting for the rest`,
  startGame: 'Start the game',
  starting: 'Starting…',
  startNoDecks: 'Pick at least one deck to start.',
  gameErrors: {
    'no-players': 'Nobody has joined yet. Wait for the players.',
    'not-connected': 'Connect Spotify first.',
    'no-speaker': 'Pick a speaker first.',
    'deck-empty': 'Too few cards in the deck. Pick more decks.',
    'not-playing': 'The game has not started yet.',
    'already-started': 'The game is on already.',
    'not-your-turn': 'It is not your move now.',
    'bad-gap': 'Pick a gap on the timeline.',
    'not-revealed': 'Reveal first.',
    'no-answer': 'The player typed no answer.',
    paused: 'The game is paused. Wait for the host to resume it.',
    'not-guessing': 'The turn is past the guessing.',
    'no-player': 'There is no such player.',
    'stale-turn': 'That turn is over. Try again.',
    'no-tokens': 'You do not have enough tokens.',
    'not-stealing': 'The time to steal is over.',
    'own-turn': 'It is your turn, you cannot steal.',
    'gap-taken': 'Someone was faster: that gap is taken.',
    'already-stole': 'You already steal in this turn.',
    'locked-in': 'The answer is already locked in.',
    'nothing-to-undo': 'There is no move left to undo.',
    'stale-undo': 'The last move changed in the meantime. Check the screen and try again.',
    failed: 'That did not work. Check the Wi-Fi and try again.',
  },
  targetLabel: 'Target: number of cards',
  lastRound: 'Last round',
  showResults: 'Show the results',
  endHeader: (rounds: number) => `Game over · ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`,
  endWins: (n: number): string => (n === 1 ? 'Winner' : 'Winners'),
  endCards: 'cards on the line',
  endSteals: 'successful steals',
  endTokens: 'tokens left',
  endColumns: {
    place: '#',
    player: 'Player',
    timeline: 'Timeline',
    right: 'Right',
    steals: 'Steals',
    tokens: 'Tokens',
  },
  endWaiting: 'Joined after the start',
  playAgain: 'Play again',
  playAgainTitle: 'Play again?',
  playAgainLead: 'You go back to the settings with the same players. Cards, tokens and stats start from zero.',
  endPhoneTitle: 'Game over',
  endPhonePlace: (place: number) => `${['1st', '2nd', '3rd'][place - 1] ?? `${place}th`} place`,
  endPhoneWinner: (names: string) => `Winner: ${names}`,
  endPhoneWinners: (names: string) => `Winners: ${names}`,
  endPhoneWait: 'Waiting for the next game.',
  round: (n: number) => `Round ${n}`,
  revealRound: (n: number) => `Round ${n} · reveal`,
  nowPlaying: 'Now playing',
  pickingGap: 'Picking a gap on the phone…',
  pickingGapHost: 'The host picks a gap for the player…',
  lockedGap: (gap: string) => `Answer locked - gap ${gap}`,
  pointedGap: (gap: string) => `Picking the gap: ${gap}…`,
  gapShort: ({ before, after }: GapBounds) =>
    before !== null && after !== null
      ? `${before} - ${after}`
      : before !== null
        ? `after ${before}`
        : after !== null
          ? `before ${after}`
          : 'on an empty timeline',
  gapLabel: ({ before, after }: GapBounds) =>
    before !== null && after !== null
      ? `Between ${before} and ${after}`
      : before !== null
        ? `After ${before}`
        : after !== null
          ? `Before ${after}`
          : 'Here',
  gapPicked: ({ before, after }: GapBounds) =>
    before !== null ? `Here, after ${before}` : after !== null ? `Here, before ${after}` : 'Here',
  timelineTitle: (name: string, n: number) => `Timeline · ${name} · ${n} ${n === 1 ? 'card' : 'cards'}`,
  olderNewer: 'older ← → newer',
  playingNowCard: 'playing now',
  playersTitle: 'Players',
  cardsUnit: (n: number) => (n === 1 ? 'card' : 'cards'),
  hostControls: 'Host controls',
  hostControlsReveal: 'Host controls · the song plays on',
  nextAfterReveal: 'Next after the reveal',
  nextPlayer: (name: string) => `Next: ${name}`,
  retryMusic: 'Try again',
  coverPlaceholder: 'cover from Spotify',
  coverAlt: (title: string) => `Cover: ${title}`,
  outcome: { right: 'right gap', wrong: 'wrong gap', ended: 'turn ended' },
  outcomeSentence: {
    right: (gap: string) => `Gap ${gap}. The card stays.`,
    wrong: (gap: string) => `Gap ${gap}. The card is out.`,
    ended: () => 'The host ended the turn. The card is out.',
  },
  falls: 'out',
  yourTurn: 'Your turn',
  whereFits: 'Where does it fit?',
  pickGapGroup: 'Pick a gap on the timeline',
  lockIn: 'Lock in',
  lockInConfirm: 'Yes, lock in',
  lockInAsk: 'Lock in?',
  lockInAskAnswer: (title: string, artist: string) => `Title: ${title || '-'} · Artist: ${artist || '-'}`,
  lockInAskNoAnswer: 'No title or artist',
  lockInBack: 'Back',
  lockInSending: 'Sending…',
  theirTurn: (name: string) => `Now playing: ${name}`,
  theirTurnLead: 'Listen and guess along. Your turn will come.',
  myTimeline: 'Your timeline',
  myResult: { right: 'Right gap!', wrong: 'Wrong gap', ended: 'Turn ended' },
  myResultLead: {
    right: 'The card stays on your timeline.',
    wrong: 'The card is out.',
    ended: 'The host ended your turn. The card is out.',
  },
  theirResult: (name: string, outcome: string) => `${name}: ${outcome}`,
  waitNext: 'The next turn starts soon.',
  tokensTile: 'Tokens',
  cardsTile: 'Cards',
  tokensOf: (n: number, max: number) => `${n} of ${max} tokens`,
  cardsOf: (n: number, target: number) => `${n} of ${target} cards`,
  titleLabel: 'Title',
  titleBonus: '(+ token)',
  artistLabel: 'Artist',
  optional: 'optional',
  myAnswer: 'Your answer',
  answerCorrect: 'Title and artist match',
  answerWrong: 'The title or the artist does not match',
  answerTokenWon: '+1 token',
  answerTokenFull: 'tokens full (max)',
  answerRowLabel: 'Title and artist',
  answerNone: 'no answer',
  answerReject: 'Reject',
  answerAccept: 'Accept',
  answerFull: 'no token (max)',
  undo: 'Undo move',
  undoQuestion: (move: UndoMove, player: string | null) => {
    const who = player ?? 'the player';
    const moves: Record<UndoMove, string> = {
      'lock-in': `the lock-in of ${who}`,
      reveal: 'the reveal',
      answer: 'the answer verdict',
      skip: `the skip of ${who}`,
      trade: `the trade of ${who}`,
      steal: `the steal of ${who}`,
      next: '"Next"',
    };
    return `Undo ${moves[move]}?`;
  },
  undoLead: 'The game goes back to before this move: cards, tokens and the turn. You can undo more moves.',
  pause: 'Pause',
  resume: 'Resume',
  playersButton: 'Players',
  endTurn: 'End turn',
  pausedTitle: 'Paused',
  pausedTv: 'The game is paused. The music is stopped and the phones wait for the host.',
  pausedPhone: 'The game is paused. Wait for the host to resume it.',
  confirmYes: 'Yes',
  confirmNo: 'Cancel',
  confirmRemove: (name: string) => `Remove ${name}?`,
  confirmRemoveLead: 'The player leaves the order and the TV. Their cards are out.',
  confirmRemoveActive: 'It is their turn now: the next player starts with a new song.',
  confirmEnd: (name: string) => `End the turn of ${name}? The card is out.`,
  confirmEndLead: 'Nobody gets a card or a token. We show what the song was.',
  playersDialogTitle: 'Players',
  playersClose: 'Close',
  gameSettingsClose: 'Close',
  replaySong: 'Play from the start',
  endGame: 'End game',
  confirmEndGame: 'End the game?',
  confirmEndGameLead: 'You go back to the lobby with the same players. The score of this game is lost.',
  playerRemove: 'Remove',
  playerNoPhone: 'no phone',
  playerFromNextRound: 'from the next round',
  playerNow: 'playing now',
  addNoPhoneTitle: 'Add a player without a phone',
  addNoPhoneName: 'Name',
  addNoPhone: 'Add',
  playFor: 'Play for a player',
  playForTitle: (name: string) => `Play for ${name}`,
  playForLead: 'Pick a gap on the timeline. Title and artist are optional.',
  playForSubmit: 'Lock in',
  noPlayersTitle: 'Nobody is playing',
  noPlayersLead: 'Add a player in the "Players" window and press "Next".',
  removedTitle: 'You were removed from the game',
  removedLead: 'The host removed you from the game. You can join again.',
  rejoin: 'Join again',
  skip: 'Skip · 1 token',
  trade: 'Trade 3 tokens',
  skipAsk: 'Skip the song for 1 token?',
  tradeAsk: 'Trade 3 tokens for a card?',
  tradeAskLead: 'The card goes straight to your timeline, in the right place.',
  spendNo: 'No',
  spendDeckEmpty: 'The deck has no cards left to trade for.',
  tradeNotice: (name: string, { year, title }: { year: number; title: string }) =>
    `${name} trades 3 tokens for a card: ${year} · ${title}`,
  lateTitle: 'You play from the next round',
  lateLead: 'You already have a card and 2 tokens. Your turn comes after this round.',
  stealButton: 'Steal!',
  stealCost: '1 token',
  stealSeconds: (n: number) => `${n}\u00a0s`,
  stealLockedTitle: 'Gap locked in',
  stealLockedLead: (name: string) => `Think it is wrong? Pick another gap on ${name}'s timeline.`,
  stealGroup: (name: string) => `Pick a gap on ${name}'s timeline`,
  stealTakenBy: (name: string) => `gap taken · ${name}`,
  stealMine: (gap: string) => `My gap: ${gap}`,
  stealHint: 'First come, first served. The token is gone with every steal.',
  stealAsk: 'Steal this gap for 1 token?',
  stealBack: 'Back',
  stealDone: (gap: string) => `Your steal: gap ${gap}`,
  stealDoneLead: 'The token is paid. Waiting for the reveal.',
  stealNoTokens: 'You need a token to steal.',
  stealOthers: (n: number) => `Others can steal - ${n}\u00a0s`,
  stealOthersLead: 'Your answer is locked in.',
  stealWon: 'Steal worked!',
  stealWonLead: 'The card is on your timeline.',
  stealLost: 'Steal failed',
  stealLostLead: 'The token is gone.',
  stealCardGoesTo: (name: string) => `The card goes to ${name}.`,
  stealTv: 'Steal!',
  stealTvLead: 'Got a token? Tap on your phone and pick another gap.',
  secondsUnit: (n: number) => (n === 1 ? 'second' : 'seconds'),
  stealsLabel: 'Steals:',
  stealChip: (name: string, gap: string) => `${name} · ${gap} · 1 token`,
  stealsPanelTitle: (name: string) => `${name} steals!`,
  oneTokenLost: '−1 token',
  stealRevealSentence: (gap: string, name: string) => `Right gap ${gap}. The card flies to ${name}'s timeline.`,
  stealNobodyTitle: 'Nobody got it',
  stealNobodySentence: 'The card is out. The tokens are gone.',
  stealFailedTitle: 'The steal failed',
  stealFailedSentence: 'The card stays with the player. The tokens are gone.',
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
