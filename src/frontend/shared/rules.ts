import { ASK_MS, MAX_TOKENS, START_TOKENS, STEAL_COST, TRADE_COST, type GameSettings } from '../../shared/game';
import type { Lang } from './i18n';
import type { IconName } from './lucide';

type Times = GameSettings['times'];
const ASK_S = ASK_MS / 1_000;

export type Rule = { icon: IconName; color: string; title: string; text: string };

export const SCENE_IDS = ['start', 'listen', 'timeline', 'title', 'steal', 'trade', 'win'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
export type IntroScene = { id: SceneId; step: string; title: string; text: string };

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
          text: `Leci piosenka. Masz ${times.selection} s na wskazanie miejsca, w którym pasuje jej rok. Gdy czas minie, karta odpada, bez żetonu.`,
        },
        {
          icon: 'skip-forward',
          color: 'var(--purple)',
          title: 'Pomiń piosenkę · 1 żeton',
          text: 'Nie znasz piosenki? Zapłać żeton i dostań inną. Ta piosenka zostaje w grze. Host może pominąć piosenkę na stałe.',
        },
        {
          icon: 'mic',
          color: 'var(--yellow)',
          title: 'Tytuł · +1 żeton',
          text: `Po wyborze miejsca telefon pyta: „Znasz tytuł i wykonawcę?” (${ASK_S} s). TAK: masz ${times.answerVoice} s (na głos) lub ${times.answerType} s (wpisywanie) - ustawia host. NIE albo brak odpowiedzi: bez żetonu, od razu kradzież. Żeton też przy złym miejscu. Dobry wpis = żeton od razu, resztę ocenia host.`,
        },
        {
          icon: 'arrow-down',
          color: 'var(--steal)',
          title: `Kradzież · ${STEAL_COST} żeton`,
          text: `Inni mają ${times.steal} s. Pierwszy, kto kliknie „Kradnę!”, zatrzymuje zegar i ma ${times.thiefSelection} s na wybór miejsca. Gdy czas minie, liczy się ostatnie dotknięte miejsce. Bez wyboru żeton przepada, a zegar rusza dalej. „Nie kradnę” kończy szansę w tej turze. Gdy nikt już nie może kraść (każdy kliknął „Nie kradnę” lub nie ma żetonu, albo ktoś już kradł), odsłona przychodzi od razu. Przy graczu bez telefonu okno może trwać do końca czasu.`,
        },
        {
          icon: 'rotate-ccw',
          color: 'var(--red)',
          title: 'Odsłona',
          text: `Dobre miejsce: karta zostaje. Złe: przejmuje ją kradnący z dobrym miejscem, a jeśli nikt nie trafił, karta odpada. Dalej po ${times.autoAdvance} s.`,
        },
        {
          icon: 'arrow-left-right',
          color: 'var(--orange)',
          title: 'Wymiana',
          text: `${TRADE_COST} żetony możesz wymienić na kartę. W swojej turze dopiero po odsłonie.`,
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
          text: `A song plays. You have ${times.selection} s to select the position where its year fits. When time runs out, the card drops and you get no token.`,
        },
        {
          icon: 'skip-forward',
          color: 'var(--purple)',
          title: 'Skip the song · 1 token',
          text: 'Do not know the song? Pay a token and get another one. The song stays in the game. The host can omit a song for good.',
        },
        {
          icon: 'mic',
          color: 'var(--yellow)',
          title: 'Title · +1 token',
          text: `When the position is chosen, the phone asks: "Do you know the title and the artist?" (${ASK_S} s). Yes: you have ${times.answerVoice} s (out loud) or ${times.answerType} s (typing), the host sets it. No, or no answer: no token, the steal starts at once. You get the token even with a wrong position. A correct typed answer gives the token at once, the host judges the rest.`,
        },
        {
          icon: 'arrow-down',
          color: 'var(--steal)',
          title: `Steal · ${STEAL_COST} token`,
          text: `The others have ${times.steal} s. The first one to press "Steal!" stops the clock and has ${times.thiefSelection} s to select a position. When the time runs out, the last tapped position counts. With no tap, they lose the token and the clock runs on. "I do not steal" ends your chance this turn. When nobody can steal any more (everyone tapped "I do not steal" or has no token, or someone already stole), the reveal comes at once. With a player without a phone at the table, the window can run its full time.`,
        },
        {
          icon: 'rotate-ccw',
          color: 'var(--red)',
          title: 'Reveal',
          text: `Right position: the card stays. Wrong position: the thief with the right position takes it, and if nobody was right the card drops. The game goes on after ${times.autoAdvance} s.`,
        },
        {
          icon: 'arrow-left-right',
          color: 'var(--orange)',
          title: 'Trade',
          text: `You can trade ${TRADE_COST} tokens for a card. In your own turn only after the reveal.`,
        },
      ];

export const buildIntroScenes = (lang: Lang, times: Times, target: number): IntroScene[] =>
  lang === 'pl'
    ? [
        {
          id: 'start',
          step: 'Na start',
          title: `Na start: ${START_TOKENS} żetony i 1 karta`,
          text: 'Każdy gracz zaczyna tak samo. Pierwsza karta leży już na Twojej osi.',
        },
        {
          id: 'listen',
          step: 'Słuchaj piosenki',
          title: 'Słuchaj piosenki',
          text: `Leci piosenka. Masz ${times.selection} s, by wskazać na telefonie miejsce na osi, w którym pasuje jej rok.`,
        },
        {
          id: 'timeline',
          step: 'Oś czasu',
          title: 'Oś czasu',
          text: `Dobre miejsce? Karta zostaje na Twojej osi. Złe miejsce albo brak wyboru w ${times.selection} s? Karta odpada.`,
        },
        {
          id: 'title',
          step: 'Tytuł i wykonawca',
          title: 'Żeton za tytuł i wykonawcę',
          text: `Masz ${times.answerVoice} s na głos albo ${times.answerType} s przy wpisywaniu (ustawia host): podaj tytuł i wykonawcę. Dobra odpowiedź to żeton (najwyżej ${MAX_TOKENS}), nawet przy złym miejscu.`,
        },
        {
          id: 'steal',
          step: 'Kradzież',
          title: 'Kradzież',
          text: `Myślisz, że gracz się myli? Masz ${times.steal} s: kliknij „Kradnę!” pierwszy, potem w ${times.thiefSelection} s wskaż miejsce i zapłać ${STEAL_COST} żeton. Gdy czas minie, liczy się ostatnie dotknięte miejsce. Masz rację? Karta jest Twoja. „Nie kradnę” kończy Twoją szansę w tej turze. Gdy nikt już nie może kraść (każdy kliknął „Nie kradnę” lub nie ma żetonu, albo ktoś już kradł), odsłona przychodzi od razu. Przy graczu bez telefonu okno może trwać do końca czasu.`,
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
          id: 'start',
          step: 'The start',
          title: `You start with ${START_TOKENS} tokens and 1 card`,
          text: 'Every player starts the same. The first card is already on your timeline.',
        },
        {
          id: 'listen',
          step: 'Listen',
          title: 'Listen to the song',
          text: `A song plays. You have ${times.selection} s to select, on your phone, the position on the timeline where its year fits.`,
        },
        {
          id: 'timeline',
          step: 'Timeline',
          title: 'Timeline',
          text: `Right position? The card stays on your timeline. Wrong position, or no selection in ${times.selection} s? The card drops.`,
        },
        {
          id: 'title',
          step: 'Title and artist',
          title: 'A token for title and artist',
          text: `You have ${times.answerVoice} s out loud or ${times.answerType} s typing (the host sets it): give the title and the artist. A good answer is a token (at most ${MAX_TOKENS}), even with a wrong position.`,
        },
        {
          id: 'steal',
          step: 'Steal',
          title: 'Steal',
          text: `Think a player is wrong? You have ${times.steal} s: press "Steal!" first, then select a position in ${times.thiefSelection} s and pay ${STEAL_COST} token. When the time runs out, the last tapped position counts. Right? The card is yours. "I do not steal" ends your chance in this turn. When nobody can steal any more (everyone tapped "I do not steal" or has no token, or someone already stole), the reveal comes at once. With a player without a phone at the table, the window can run its full time.`,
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
