// The rules of the game as texts: the rules screen (TV and phone) and the intro animation read them from here, so the
// times follow the game settings. They describe the target game (docs/mockups/Host-Rules.dc.html, Host-Intro.dc.html).
import { ASK_MS, MAX_TOKENS, START_TOKENS, STEAL_COST, TRADE_COST, type GameSettings } from '../../shared/game';
import type { Lang } from './i18n';
import type { IconName } from './lucide';

type Times = GameSettings['times'];
/** The fixed time of the ask step, in seconds. */
const ASK_S = ASK_MS / 1_000;

/** One rule of the rules screen: an icon, an accent colour, a title and the text. */
export type Rule = { icon: IconName; color: string; title: string; text: string };

/** The scenes of the intro, in the order they play. */
export const SCENE_IDS = ['listen', 'timeline', 'title', 'steal', 'trade', 'win'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
/** One scene of the intro: a short name for the progress bar, a headline and the sentence under the animation. */
export type IntroScene = { id: SceneId; step: string; title: string; text: string };

/**
 * The 8 rules of the rules screen.
 * @param lang - Language of the texts.
 * @param times - The game times, in seconds.
 * @param target - Cards that win the game.
 * @returns the rules in the order of the screen.
 */
export const buildRules = (lang: Lang, times: Times, target: number): Rule[] =>
  lang === 'pl'
    ? [
        {
          icon: 'trophy',
          color: 'var(--yellow)',
          title: 'Cel gry',
          text: `Zbierz ${target} kart na osi. Remis kart i żetonów u liderów? Dogrywają tylko oni. Gdy talia się skończy, dzielą miejsce.`,
        },
        {
          icon: 'layers',
          color: 'var(--text)',
          title: 'Na start',
          text: `Każdy dostaje 1 kartę i ${START_TOKENS} żetony. Żetonów można mieć najwyżej ${MAX_TOKENS}.`,
        },
        {
          icon: 'audio-lines',
          color: 'var(--blue)',
          title: 'Twoja tura',
          text: `Leci piosenka. Masz ${times.gapPick} s na wskazanie luki, w której pasuje jej rok. Gdy czas minie, karta odpada, bez żetonu.`,
        },
        {
          icon: 'mic',
          color: 'var(--yellow)',
          title: 'Tytuł · +1 żeton',
          text: `Po luce telefon pyta: „Znasz tytuł i wykonawcę?” (${ASK_S} s). TAK: masz ${times.titleVoice} s (na głos) lub ${times.titleType} s (wpisywanie) - ustawia host. NIE albo brak odpowiedzi: bez żetonu, od razu kradzież. Żeton też przy złej luce. Dobry wpis = żeton od razu, resztę ocenia host.`,
        },
        {
          icon: 'arrow-down',
          color: 'var(--steal)',
          title: `Kradzież · ${STEAL_COST} żeton`,
          text: `Inni mają ${times.steal} s. Pierwszy, kto kliknie „Kradnę!”, zatrzymuje zegar i ma ${times.thiefPick} s na lukę. Nie zdąży? Traci żeton, zegar rusza dalej. „Nie kradnę” kończy szansę w tej turze. Gdy każdy ma telefon i nikt już nie może kraść (każdy kliknął „Nie kradnę” lub nie ma żetonu, albo ktoś już kradł), odsłona przychodzi od razu.`,
        },
        {
          icon: 'rotate-ccw',
          color: 'var(--red)',
          title: 'Odsłona',
          text: `Dobra luka: karta zostaje. Zła: przejmuje ją kradnący z dobrą luką, a jeśli nikt nie trafił, karta odpada. Dalej po ${times.autoNext} s.`,
        },
        {
          icon: 'arrow-left-right',
          color: 'var(--orange)',
          title: 'Wymiana',
          text: `${TRADE_COST} żetony możesz w każdej chwili wymienić na kartę.`,
        },
        {
          icon: 'skip-forward',
          color: 'var(--purple)',
          title: 'Pomiń piosenkę · 1 żeton',
          text: 'Nie znasz piosenki? Zapłać żeton i dostań inną. Ta piosenka zostaje w grze. Host może pominąć piosenkę na stałe.',
        },
      ]
    : [
        {
          icon: 'trophy',
          color: 'var(--yellow)',
          title: 'Goal',
          text: `Collect ${target} cards on your timeline. Leaders tied on cards and tokens? Only they play on. If the deck runs out, they share the place.`,
        },
        {
          icon: 'layers',
          color: 'var(--text)',
          title: 'Start',
          text: `Everyone gets 1 card and ${START_TOKENS} tokens. You can hold at most ${MAX_TOKENS} tokens.`,
        },
        {
          icon: 'audio-lines',
          color: 'var(--blue)',
          title: 'Your turn',
          text: `A song plays. You have ${times.gapPick} s to pick the gap where its year fits. When time runs out, the card drops and you get no token.`,
        },
        {
          icon: 'mic',
          color: 'var(--yellow)',
          title: 'Title · +1 token',
          text: `After the gap the phone asks: "Do you know the title and the artist?" (${ASK_S} s). Yes: you have ${times.titleVoice} s (out loud) or ${times.titleType} s (typing), the host sets it. No, or no answer: no token, the steal starts at once. You get the token even with a wrong gap. A correct typed answer gives the token at once, the host judges the rest.`,
        },
        {
          icon: 'arrow-down',
          color: 'var(--steal)',
          title: `Steal · ${STEAL_COST} token`,
          text: `The others have ${times.steal} s. The first one to press "Steal!" stops the clock and has ${times.thiefPick} s to pick a gap. Too slow? They lose the token and the clock runs on. "I do not steal" ends your chance this turn. When everybody has a phone and nobody can steal any more (everyone pressed "I do not steal" or has no token, or somebody already stole), the reveal comes at once.`,
        },
        {
          icon: 'rotate-ccw',
          color: 'var(--red)',
          title: 'Reveal',
          text: `Right gap: the card stays. Wrong gap: the thief with the right gap takes it, and if nobody was right the card drops. The game goes on after ${times.autoNext} s.`,
        },
        {
          icon: 'arrow-left-right',
          color: 'var(--orange)',
          title: 'Trade',
          text: `You can trade ${TRADE_COST} tokens for a card at any time.`,
        },
        {
          icon: 'skip-forward',
          color: 'var(--purple)',
          title: 'Skip the song · 1 token',
          text: 'Do not know the song? Pay a token and get another one. The song stays in the game. The host can skip a song for good.',
        },
      ];

/**
 * The 6 scenes of the intro animation.
 * @param lang - Language of the texts.
 * @param times - The game times, in seconds.
 * @param target - Cards that win the game.
 * @returns the scenes in the order they play.
 */
export const buildIntroScenes = (lang: Lang, times: Times, target: number): IntroScene[] =>
  lang === 'pl'
    ? [
        {
          id: 'listen',
          step: 'Słuchaj piosenki',
          title: 'Słuchaj piosenki',
          text: `Leci piosenka. Masz ${times.gapPick} s, by wskazać na telefonie miejsce na osi, w którym pasuje jej rok.`,
        },
        {
          id: 'timeline',
          step: 'Oś czasu',
          title: 'Oś czasu',
          text: `Dobra luka? Karta zostaje na Twojej osi. Zła luka albo brak wyboru w ${times.gapPick} s? Karta odpada.`,
        },
        {
          id: 'title',
          step: 'Tytuł i wykonawca',
          title: 'Żeton za tytuł i wykonawcę',
          text: `Masz ${times.titleVoice} s na głos albo ${times.titleType} s przy wpisywaniu (ustawia host): podaj tytuł i wykonawcę. Dobra odpowiedź to żeton (najwyżej ${MAX_TOKENS}), nawet przy złej luce.`,
        },
        {
          id: 'steal',
          step: 'Kradzież',
          title: 'Kradzież',
          text: `Myślisz, że gracz się myli? Masz ${times.steal} s: kliknij „Kradnę!” pierwszy, potem w ${times.thiefPick} s wskaż lukę i zapłać ${STEAL_COST} żeton. Nie zdążysz? Żeton przepada. Masz rację? Karta jest Twoja. „Nie kradnę” kończy Twoją szansę w tej turze. Gdy każdy ma telefon i nikt już nie może kraść (każdy kliknął „Nie kradnę” lub nie ma żetonu, albo ktoś już kradł), odsłona przychodzi od razu.`,
        },
        {
          id: 'trade',
          step: 'Wymiana',
          title: 'Wymiana',
          text: `${TRADE_COST} żetony możesz wymienić na darmową kartę, która od razu ląduje na Twojej osi.`,
        },
        {
          id: 'win',
          step: 'Wygrana',
          title: 'Wygrana',
          text: `Kto pierwszy zbierze ${target} kart na osi, zdobywa złotą płytę! Remis kart i żetonów u liderów? Dogrywają tylko oni.`,
        },
      ]
    : [
        {
          id: 'listen',
          step: 'Listen',
          title: 'Listen to the song',
          text: `A song plays. You have ${times.gapPick} s to pick, on your phone, the place on the timeline where its year fits.`,
        },
        {
          id: 'timeline',
          step: 'Timeline',
          title: 'Timeline',
          text: `Right gap? The card stays on your timeline. Wrong gap, or no pick in ${times.gapPick} s? The card drops.`,
        },
        {
          id: 'title',
          step: 'Title and artist',
          title: 'A token for title and artist',
          text: `You have ${times.titleVoice} s out loud or ${times.titleType} s typing (the host sets it): give the title and the artist. A good answer is a token (at most ${MAX_TOKENS}), even with a wrong gap.`,
        },
        {
          id: 'steal',
          step: 'Steal',
          title: 'Steal',
          text: `Think a player is wrong? You have ${times.steal} s: press "Steal!" first, then pick a gap in ${times.thiefPick} s and pay ${STEAL_COST} token. Too slow? The token is gone. Right? The card is yours. "I do not steal" ends your chance in this turn. When everybody has a phone and nobody can steal any more (everyone pressed "I do not steal" or has no token, or somebody already stole), the reveal comes at once.`,
        },
        {
          id: 'trade',
          step: 'Trade',
          title: 'Trade',
          text: `You can trade ${TRADE_COST} tokens for a free card that lands on your timeline at once.`,
        },
        {
          id: 'win',
          step: 'Win',
          title: 'Win',
          text: `The first to collect ${target} cards on the timeline wins the gold record! Leaders tied on cards and tokens? Only they play on.`,
        },
      ];
