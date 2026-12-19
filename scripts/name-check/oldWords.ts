import type { Exception, OldWord } from './findOldWords';

/** The old words of `docs/code-names.md`, and the name of the game that inspired the app. */
export const OLD_WORDS = [
  { word: 'game name', match: new RegExp('hit' + 'ster', 'i') },

  { word: 'edition', ticket: 'GS 03' },
  { word: 'decks', ticket: 'GS 03' },
  { word: 'deck picker', ticket: 'GS 03' },
  { word: 'deck tile', ticket: 'GS 03' },
  { word: 'song deck filter', ticket: 'GS 03' },
  { word: 'songs deck', ticket: 'GS 03' },
  { word: 'songs screen', ticket: 'GS 03' },
  { word: 'deck missing', ticket: 'GS 03' },
  { word: 'deck info', ticket: 'GS 03' },
  { word: '?deck=', ticket: 'GS 03', match: /\?deck=/ },

  { word: 'deck card', ticket: 'GS 04' },
  { word: 'deck row', ticket: 'GS 04' },
  { word: 'track id', ticket: 'GS 04' },
  { word: 'track', ticket: 'GS 04' },
  { word: 'disabled', ticket: 'GS 04' },
  { word: 'enabled', ticket: 'GS 04' },
  { word: "source 'card'", ticket: 'GS 04', match: /\bsource\b\W{1,6}'card'/ },
  { word: 'manual', ticket: 'GS 04' },
  { word: 'mb year', ticket: 'GS 04' },
  { word: 'picks mb', ticket: 'GS 04' },
  { word: 'csv year', ticket: 'GS 04' },
  { word: 'later than csv', ticket: 'GS 04' },
  { word: 'years job status', ticket: 'GS 04' },
  { word: 'years check', ticket: 'GS 04' },
  { word: 'years checking', ticket: 'GS 04' },

  { word: 'seat', ticket: 'GS 05' },
  { word: 'seating', ticket: 'GS 05' },
  { word: 'token of', ticket: 'GS 05' },
  { word: 'player by token', ticket: 'GS 05' },
  { word: 'token header', ticket: 'GS 05' },
  { word: 'token bytes', ticket: 'GS 05' },
  { word: 'player token', ticket: 'GS 05' },
  { word: 'late', ticket: 'GS 05' },
  { word: 'pending', ticket: 'GS 05' },
  { word: 'no phone', ticket: 'GS 05' },
  { word: 'device host', ticket: 'GS 05' },
  { word: 'data-device="host"', ticket: 'GS 05', match: /data-device="host"/ },
  { word: 'host added', ticket: 'GS 05' },
  { word: 'join(host)', ticket: 'GS 05', match: /\bjoin\(host\)/ },

  { word: 'guess', ticket: 'GS 06' },
  { word: 'guessing', ticket: 'GS 06' },
  { word: 'guessed', ticket: 'GS 06' },
  { word: 'title step', ticket: 'GS 06' },
  { word: 'title ms', ticket: 'GS 06' },
  { word: 'title voice', ticket: 'GS 06' },
  { word: 'title type', ticket: 'GS 06' },
  { word: 'to title', ticket: 'GS 06' },
  { word: 'title ask', ticket: 'GS 06' },
  { word: 'title answer', ticket: 'GS 06' },
  { word: 'title clock', ticket: 'GS 06' },
  { word: 'title countdown', ticket: 'GS 06' },
  { word: 'VOLUME_DEFAULT', ticket: 'GS 06', match: /\bVOLUME_DEFAULT\b/ },
  { word: '/music/volume', ticket: 'GS 06', match: /\/music\/volume\b/ },
  { word: 'title seconds', ticket: 'GS 06' },
  { word: 'title lead', ticket: 'GS 06' },
  { word: 'volumeLabel', ticket: 'GS 06', match: /\bvolumeLabel\b/ },
  { word: 'discard', ticket: 'GS 06' },
  { word: 'discarded', ticket: 'GS 06' },

  { word: 'disable song', ticket: 'GS 07' },
  { word: "move 'disable'", ticket: 'GS 07', match: /'disable'/ },
  { word: 'restart', ticket: 'GS 07' },
  { word: 'play again', ticket: 'GS 07' },
  { word: 'start again', ticket: 'GS 07' },
  { word: 'replay turn', ticket: 'GS 07' },
  { word: '/game/replay', ticket: 'GS 07', match: /\/game\/replay\b(?!-)/ },
  { word: "move 'repeat'", ticket: 'GS 07', match: /'repeat'/ },
  { word: 'auto next', ticket: 'GS 07' },
  { word: 'UndoMove', ticket: 'GS 07', match: /\b(UndoMove|UNDO_MOVES)\b/ },
  { word: 'canSkip', ticket: 'GS 07', match: /\bcanSkip\b/ },
  { word: 'onSkip', ticket: 'GS 07', match: /\bonSkip\b/ },
  // The route of the Verdict. Not the module `src/server/game/answer.ts`.
  { word: '/game/answer', ticket: 'GS 07', match: /(?<![\w.])\/game\/answer\b(?!\.)/ },

  { word: 'gap', ticket: 'GS 08, GS 09' },
  { word: 'slot', ticket: 'GS 08, GS 09' },
  { word: 'bad gap', ticket: 'GS 09' },
  { word: 'gap taken', ticket: 'GS 09' },

  // Names that GS 10 renames as a whole: GS 08 keeps their `gap`, so each saved key is renamed once.
  { word: 'select gap', ticket: 'GS 10' },
  { word: 'selected gap', ticket: 'GS 10' },
  { word: 'pick gap', ticket: 'GS 10' },
  { word: 'picked gap', ticket: 'GS 10' },
  { word: 'confirm gap', ticket: 'GS 10' },
  { word: 'locked gap', ticket: 'GS 10' },
  { word: 'gap pick', ticket: 'GS 10' },
  { word: 'gap confirm', ticket: 'GS 10' },
  { word: 'gap clock', ticket: 'GS 10' },
  { word: 'gap locked', ticket: 'GS 10' },

  { word: 'pick', ticket: 'GS 11' },
  { word: 'picking', ticket: 'GS 11' },
  { word: 'lock in', ticket: 'GS 10' },
  { word: 'locked in', ticket: 'GS 10' },
  { word: 'timer', ticket: 'GS 10' },
  { word: 'wrong lock', ticket: 'GS 10' },
  { word: 'zablokowanie', ticket: 'GS 10' },

  { word: 'challenger', ticket: 'GS 11' },
  { word: 'stealer', ticket: 'GS 11' },
  { word: 'coin', ticket: 'GS 11' },
  { word: 'exchange', ticket: 'GS 11' },
  { word: 'spick', ticket: 'GS 11' },
  { word: 'steal confirmed selection', ticket: 'GS 11' },
  { word: 'isPicked', ticket: 'GS 11', match: /\bisPicked\b/ },
  { word: 'position picked', ticket: 'GS 11' },
  { word: 'position picker', ticket: 'GS 11' },

  { word: 'host screen', ticket: 'GS 12' },
  { word: 'host game', ticket: 'GS 12' },
  { word: 'host end', ticket: 'GS 12' },
  { word: 'host gate', ticket: 'GS 12' },
  { word: 'host view', ticket: 'GS 12' },
  { word: 'host lobby', ticket: 'GS 12' },
  { word: 'is host', ticket: 'GS 12' },
  { word: 'frontend/host', ticket: 'GS 12', match: /\bfrontend\/host\b/ },
  { word: 'LIMITS.host', ticket: 'GS 12', match: /\bLIMITS\.host\b/ },
  { word: 'host join', ticket: 'GS 12' },
  { word: 'open host', ticket: 'GS 12' },
  { word: 'host viewport', ticket: 'GS 12' },
  { word: 'hostEnded', ticket: 'GS 12', match: /\bhostEnded\b/ },
  { word: 'host page', ticket: 'GS 12' },
] as const satisfies readonly OldWord[];

type Word = (typeof OLD_WORDS)[number]['word'];

/** The game name is banned everywhere but `README.md`, also where the glossary words are skipped. */
const GLOSSARY_WORDS = OLD_WORDS.map(({ word }) => word).filter((word) => word !== 'game name');

/** The "Exceptions" of `docs/code-names.md`: an old word in another sense. */
export const EXCEPTIONS: readonly (Exception & { words?: readonly Word[] })[] = [
  { words: GLOSSARY_WORDS, files: /^(pnpm-lock\.yaml|vendor\/|docs\/code-names\.md|scripts\/name-check\/)/ },
  { words: GLOSSARY_WORDS, files: /^GLOSSARY\.md$/, text: /^_Avoid_:.*$/g },
  { words: ['game name'], files: /^README\.md$/ },
  // Saved data of the code before the glossary sync.
  { words: GLOSSARY_WORDS, files: /^src\/server\/core\/kv\/fixtures\/before-glossary-sync\// },
  // The test that reads it: the old keys in its types of the old data, and the old kv keys and undo move.
  {
    words: ['edition', 'decks', 'track id', 'disabled', 'pending', 'discard', 'gap', 'lock in'],
    files: /^src\/server\/core\/kv\/beforeGlossarySync\.test\.ts$/,
    text: /\b(pending|editions|discard|gap|trackId): |\boldGame\.[\w.]+|\(\{ (trackId|gap) \}\)|: trackId\b|=> gap\b|'(decks|disabledSongs)'|\(Verdict\) and lock-in\b/g,
  },

  { words: ['gap'], files: /\.css$/, text: /(?<![\w-])(row-|column-)?gap\s*:/g },
  { words: ['gap'], files: /\.tsx$/, text: /\b(rowGap|columnGap)\b/g },
  {
    words: ['disabled', 'enabled'],
    text: /\[disabled\]|:(disabled|enabled)\b|\baria-disabled\b|\b(toBeDisabled|toBeEnabled)\b|\bhasAttribute\('disabled'\)/g,
  },
  // The prop of a button and the DOM property in tests. Not a property of song data, such as `data.disabled`.
  {
    words: ['disabled'],
    files: /\.tsx$/,
    text: /(?<![\w.-])disabled(?![\w-])|\boptions\[\w+\]\.disabled\b/g,
  },
  { words: ['disabled'], files: /\.test\.tsx$/, text: /\.disabled\)/g },
  { words: ['disabled'], files: /\.css$/, text: /(?<![\w.-])disabled(?![\w-])/gi },
  { words: ['enabled'], files: /(Segmented|SpendActions)\.tsx$/, text: /\benabled\b/g },
  { words: ['enabled'], files: /PhoneGame\.tsx$/, text: /\b(skip|spend)\.enabled\b|\{ enabled: (?=boolean|spend\.)/g },
  { words: ['enabled'], files: /^docs\/features\/ui\.md$/, text: /\benabled (option|one)\b/g },
  { words: ['enabled'], text: /\bfullscreenEnabled\b/g },
  {
    words: ['track'],
    text: /https:\/\/open\.spotify\.com\/(intl-[a-z]+\/)?track\/\S*|open\\\.spotify\\\.com\S*|\bspotify:track:\w*|\b\w*(trackUri|TRACK_URI)\b|\bTRACK_LINK\b|\bGET (\/v1)?\/tracks\/\{id\}/g,
  },
  { words: ['track'], files: /^src\/server\/music\/spotifyMusic(\.test)?\.ts$/ },
  {
    words: ['track'],
    text: /\bMusicBackend(\.track|\['track'\])|\bmusic\.track\b|\b(SpotifyTrack|fakeTrack|trackGate|FAKE_UNAVAILABLE_TRACK)\b/g,
  },
  // The `track` method of the music interface, in the interface and in the fake backends.
  {
    words: ['track'],
    files: /^src\/(server\/music\/(fakeMusic|musicPlayer)|simulation\/harness)\.ts$/,
    text: /(?<![\w.-])track: /g,
  },
  { words: ['track'], files: /\.css$/ },
  { words: ['track'], files: /(Switch|Segmented|ClockRing)\.tsx$/, text: /\btrack\b/g },
  { words: ['track'], files: /\.tsx$/, text: /(?<![\w-])track="/g },
  { words: ['track', 'enabled', 'manual'], files: /^renovate\.json$/ },
  { words: ['manual'], text: /redirect: 'manual'/g },
  { words: ['decks'], text: /(?<![\w/.-])decks\/|(?<![\w.-])\.?\/decks\b/g },
  { words: ['decks'], text: /\bDECKS_DIR\b/g },
  { words: ['decks'], files: /^\.dockerignore$/, text: /^decks$/g },
  // The old kv keys that the old-data reader still reads.
  {
    words: ['decks', 'edition', 'pending', 'discard', 'disabled'],
    text: /\bold (kv )?key `(decks|table\.editions|table\.pending|table\.discard|disabledSongs)`/g,
  },
  {
    words: ['decks', 'edition'],
    files: /^src\/server\/(core\/kv\/savedData|collections\/collectionRoutes\.test|game\/state\.test)\.ts$/,
    text: /'decks'|'table\.editions'|\beditions: collections\b/g,
  },
  { words: ['edition'], text: /\b2nd edition\b/g },
  { words: ['pick'], text: /\bPick</g },
  { words: ['pick'], text: /\bpick(s|ed)? (a|the|one) (speaker|avatar|free one)\b/gi },
  { words: ['pick'], files: /^GLOSSARY\.md$/, text: /\bpicks the \*\*Collections\*\*|\bcan pick for a game\b/g },
  // `pick` of a speaker and of the picked Collections. Not a Position.
  { words: ['pick'], text: /\b(pickSpeaker|speakerPick|lobbyPickTitle|CollectionPick(Status|Settings))\b/g },
  { words: ['pick'], files: /^src\/server\/collections\/collectionRoutes\.ts$/, text: /\bpickSchema\b/g },
  {
    words: ['pick'],
    files: /^src\/frontend\/tv\/(useCollections\.ts|CollectionPicker\.tsx)$/,
    text: /\bconst pick = useCallback\b|\bsaving, pick\b|\bvoid pick\(/g,
  },
  { words: ['pending'], text: /'pending'|\bverdict\W+pending\b|\bpending verdict\b/gi },
  { words: ['pending'], files: /^src\/server\/music\/musicRoutes\.ts$/, text: /\bpendingStates\b/g },
  {
    words: ['pending'],
    files: /(SettingsDialog|SettingsPanel|NeonSign(\.test)?)\.tsx$|NeonSign\.module\.css$/,
    text: /\bpending(\.current\b| = useRef\b)|\bstyles\.pending\b|'\.pending'|^\.pending\b/g,
  },
  {
    words: ['late'],
    files: /^src\/server\/collections\/deckLoader\.ts$/,
    text: /\bconst late = new Promise\b|\bError\('late'\)|\bpromise, late\b/g,
  },
  { words: ['late'], text: /\btoo late\b|\ba late click\b/gi },
  // The old names of the Player key: a phone that joined before the rename still has them, so the server and the phone read them.
  { words: ['seat', 'player token'], text: /\bmp_seat\b|\bmusic-party-seat\b|\bX-Player-Token\b/g },
  // The old kv key `table.pending` (the Turn skip) that the old-data reader still reads.
  {
    words: ['pending'],
    files: /^src\/server\/(core\/kv\/savedData(\.test)?|game\/state\.test)\.ts$/,
    text: /'table\.pending'|\bpending: \[|\brename pending to\b/g,
  },
  // The old saved names of the Answer step, the turn step, the Dropped cards and the Quiet volume that the old-data reader
  // still reads.
  {
    words: ['guess', 'guessing', 'title voice', 'title type', 'discard'],
    files: /^src\/server\/(core\/kv\/savedData|game\/state\.test|music\/musicRoutes\.test)\.ts$/,
    text: /'guessing'|\b(guessVolume|titleVoice|titleType)\b|'table\.discard'|\bdiscard: dropped\b/g,
  },
  {
    words: ['restart'],
    text: /\bserver restart(s|ed)?\b|\b(across|after) a restart\b|\ba restart leaves\b|\brestarts the (app|shown time)\b|\bby every restart\b|\(a restart, a new game\)/gi,
  },
  { words: ['restart'], files: /^docker-compose\.yml$/, text: /^\s*restart: unless-stopped$/g },
  // The old saved names of the moves and of the Auto-advance that the old-data reader still reads.
  {
    words: ["move 'disable'", "move 'repeat'", 'auto next'],
    files: /^src\/server\/(core\/kv\/savedData(\.test)?|game\/state\.test)\.ts$/,
    text: /'disable'|'repeat'|\bautoNext(Stopped)?\b/g,
  },
  // The old saved names of the Song id, the music problem, the Switched-off songs and the years that the old-data
  // reader still reads.
  {
    words: ['track id', 'track', 'disabled', 'csv year', 'mb year', 'later than csv'],
    files:
      /^src\/server\/(core\/kv\/savedData(\.test)?|game\/state\.test|years\/yearRoutes\.test|songs\/switchedOffSongs\.test)\.ts$/,
    text: /\btrackId\b|'track-unavailable'|"track-unavailable"|'disabledSongs'|`disabledSongs`|\b(csvYear|mbYear)\b|'later-than-csv'/g,
  },
  // "disabled" of a button or a tile in the docs. Not a Switched-off song.
  {
    words: ['disabled'],
    files: /^docs\/features\/(collections-and-songs|lobby-and-join|turn|undo|years)\.md$/,
    text: /"Start gry" is disabled\b|\bA tile is disabled\b|`MeBar` is disabled\b|^- Disabled while the game is paused\b|\bit turns disabled\b/g,
  },
  { words: ['guess', 'guessed'], text: /\bguess a key\b|\bnot guessed from it\b/g },
  { words: ['timer'], files: /clockTimer(\.test)?\.ts$/ },
  {
    words: ['timer'],
    text: /\b(set|clear)(Timeout|Interval)\b|\b\w*FakeTimers\b|\b\w*Timers\w*\b|\bconst timer = set\w+|\(timer\)|\b\w*(clockTimer|ClockTimer)\w*\b|\bclock timer\b/g,
  },
  // The ARIA role of a countdown.
  { words: ['timer'], text: /\brole="timer"|\bgetByRole\('timer'\)/g },
  // A JavaScript timer that waits before it sends or gives up.
  { words: ['timer'], files: /SettingsPanel\.tsx$/, text: /\btimer(\.current\b| = useRef\b)/g },
  {
    words: ['timer'],
    files: /^src\/server\/collections\/deckLoader\.ts$/,
    text: /\blet timer: NodeJS\.Timeout\b|\btimer = |\(timer\)/g,
  },
  { words: ['timer'], files: /^e2e\/speaker\.spec\.ts$/, text: /\bthe pause timer\b/g },
  { words: ['host end'], text: /\bhost-end-steal\b/g },
  // The old saved names of the Selection clock, its time and the Answer move that the old-data reader still reads.
  {
    words: ['gap pick', 'lock in', 'picked gap'],
    files: /^src\/server\/(core\/kv\/savedData(\.test)?|game\/state\.test)\.ts$/,
    text: /\bgapPick\b|'lock-in'|\bpickedGap: null\b/g,
  },
  // The old saved names of the thief's Selection and its clock that the old-data reader still reads.
  {
    words: ['pick', 'picking'],
    files: /^src\/server\/(core\/kv\/savedData(\.test)?|game\/state\.test)\.ts$/,
    text: /\bthiefPick\b|'table\.turn\.thief\.picking'|\bpicking: true\b/g,
  },
  // The old saved key `gap` of a Position that the old-data reader still reads.
  {
    words: ['gap'],
    files: /^src\/server\/(core\/kv\/savedData|game\/state\.test)\.ts$/,
    text: /'table\.turn\.(steals\.\*\.)?gap'|\bold key `gap`|'gap'|\bgap: \d\b/g,
  },
  {
    words: ['gap'],
    files: /^src\/server\/years\/assess(\.test)?\.ts$/,
    text: /\bMAX_PLAIN_GAP\b|\ba big gap\b|\bthe gap is over\b/g,
  },
  { words: ['gap'], files: /^src\/server\/years\/musicBrainz\.ts$/, text: /\bMIN_GAP_MS\b/g },
  // The space between an avatar and its ring.
  { words: ['gap'], files: /\.(tsx|css)$/, text: /\b(ringGap|gapWidth)\b|--(ring-gap|gap-w)\b/g },
  { words: ['slot'], files: /^src\/server\/game\/turn\.ts$/, text: /`slotFits`/g },
  { words: ['slot'], files: /^src\/simulation\/(undoMoves|endMoves)\.ts$/, text: /\bslot\b/g },
];
