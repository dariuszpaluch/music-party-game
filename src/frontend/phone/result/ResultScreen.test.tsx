/**
 * @jest-environment jsdom
 */

import type { AnsweredRevealView, AnswerView, RevealView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted } from '../../testing/mount';
import { makePlayer, makeReveal, makeTimeline, makeUnansweredReveal } from '../../testing/viewFixtures';
import { ResultScreen, type ResultKind } from './ResultScreen';

const t = DICTIONARY.pl;
const ME = makePlayer({ id: 'Ola' });
const KASIA = makePlayer({ id: 'Kasia', color: '#ff5d8f', timeline: makeTimeline([1977, 1983, 1992, 2001]) });
const TOMEK = makePlayer({ id: 'Tomek' });
const SONG = { year: 1999, title: 'T1999', artist: 'A1999' };
const ANSWER: AnswerView = { title: 'a', artist: 'b', mode: 'type', verdict: 'given', tokenGranted: true };

const show = (screen: ResultKind, reveal: RevealView, active = KASIA): Mounted =>
  mount(<ResultScreen t={t} screen={screen} reveal={reveal} active={active} players={[KASIA, TOMEK, ME]} />);

const render = (screen: ResultKind, reveal: Partial<AnsweredRevealView> = {}, active = KASIA): Mounted =>
  show(screen, makeReveal({ card: SONG, outcome: 'wrong', ...reveal }), active);

const sign = (container: HTMLElement, name: string) => container.querySelector(`[aria-label="${name}"]`);

describe('ResultScreen', () => {
  it('good: TRAFIONE!, the card, the lead and "+1 karta" only while the token waits', () => {
    const { container, byTestId } = render(
      'good',
      { outcome: 'right', answer: { ...ANSWER, verdict: 'pending', tokenGranted: false } },
      ME,
    );

    expect(byTestId('phone-result')?.getAttribute('data-outcome')).toBe('right');
    expect(sign(container, 'TRAFIONE!')).not.toBeNull();
    expect(byTestId('phone-card')?.textContent).toContain('T1999');
    expect(byTestId('result-lead')?.textContent).toBe(t.resultGoodLead);
    expect(container.textContent).toContain(t.revealPlusCard);
    expect(byTestId('phone-token-won')).toBeNull();
  });

  it('good with the token for the title: "+1 żeton" next to "+1 karta"', () => {
    const { container, byTestId } = render('good', { outcome: 'right', answer: ANSWER }, ME);

    expect(container.textContent).toContain(t.revealPlusCard);
    expect(byTestId('phone-token-won')?.textContent).toBe(t.answerTokenWon);
  });

  it.each([
    ['verdict pending, typed', { ...ANSWER, verdict: 'pending', tokenGranted: false }, t.answerJudging],
    [
      'verdict pending, said out loud',
      { ...ANSWER, title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
      t.answerJudging,
    ],
    ['given but the token cap', { ...ANSWER, tokenGranted: false }, t.answerTokensFull],
    ['given with the token', ANSWER, undefined],
    ['none (after a Nie)', { ...ANSWER, verdict: 'none', tokenGranted: false }, undefined],
    [
      'verdict pending, empty typed answer',
      { ...ANSWER, title: '', artist: '', verdict: 'pending', tokenGranted: false },
      undefined,
    ],
  ] as [string, AnswerView, string | undefined][])('good, answer %s: the grey line', (_name, answer, line) => {
    const { byTestId } = render('good', { outcome: 'right', answer }, ME);

    expect(byTestId('answer-note')?.textContent).toBe(line);
  });

  it('bad: PUDŁO, the right place from the timeline and no chip', () => {
    const { container, byTestId } = render('bad', {}, KASIA);

    expect(sign(container, 'PUDŁO')).not.toBeNull();
    expect(byTestId('result-lead')?.textContent).toBe(t.resultBadLead('1992 - 2001'));
    expect(byTestId('phone-token-won')).toBeNull();
    expect(container.textContent).not.toContain(t.revealPlusCard);
  });

  it('bad with the token for the title: "+1 żeton" alone', () => {
    const { container, byTestId } = render('bad', { answer: ANSWER });

    expect(byTestId('phone-token-won')?.textContent).toBe(t.answerTokenWon);
    expect(container.textContent).not.toContain(t.revealPlusCard);
  });

  it('bad after a steal of my card: names the thief', () => {
    const { byTestId } = render('bad', { stolenBy: 'Tomek', steals: [{ playerId: 'Tomek', position: 3 }] });

    expect(byTestId('result-lead')?.textContent).toBe(t.resultBadStolenLead('1992 - 2001', 'Tomek'));
  });

  it.each([
    ['timeout', t.resultTimeoutLead],
    ['ended', t.resultEndedLead],
  ] as const)('bad, %s: PUDŁO with its own line', (outcome, lead) => {
    const { container, byTestId } = show('bad', makeUnansweredReveal({ card: SONG, outcome }));

    expect(sign(container, 'PUDŁO')).not.toBeNull();
    expect(byTestId('result-lead')?.textContent).toBe(lead);
  });

  it('stealWon: UKRADZIONE!, the lead and "+1 karta"', () => {
    const { container, byTestId } = render('stealWon', { stolenBy: 'Ola', steals: [{ playerId: 'Ola', position: 3 }] });

    expect(sign(container, t.neonSigns.stolenCard)).not.toBeNull();
    expect(byTestId('phone-steal-result')?.getAttribute('data-won')).toBe('true');
    expect(byTestId('result-lead')?.textContent).toBe(t.resultStealWonLead);
    expect(container.textContent).toContain(t.revealPlusCard);
  });

  it('stealLost: PUDŁO, the lead and "-1 żeton"', () => {
    const { container, byTestId } = render('stealLost', { steals: [{ playerId: 'Ola', position: 3 }] });

    expect(sign(container, 'PUDŁO')).not.toBeNull();
    expect(byTestId('phone-steal-result')?.getAttribute('data-won')).toBe('false');
    expect(byTestId('result-lead')?.textContent).toBe(t.resultStealLostLead);
    expect(container.textContent).toContain(t.oneTokenLost);
  });

  it.each([
    ['right', makeReveal({ card: SONG }), t.resultKept('Kasia')],
    ['wrong', makeReveal({ card: SONG, outcome: 'wrong' }), t.resultDropped('Kasia')],
    ['timeout', makeUnansweredReveal({ card: SONG }), t.resultDropped('Kasia')],
    ['ended', makeUnansweredReveal({ card: SONG, outcome: 'ended' }), t.resultDropped('Kasia')],
    [
      'wrong',
      makeReveal({
        card: SONG,
        outcome: 'wrong',
        stolenBy: 'Tomek',
        steals: [{ playerId: 'Tomek', position: 3 }],
      }),
      t.resultTaken('Tomek'),
    ],
  ] satisfies [string, RevealView, string][])(
    'reveal for the others, %s %j: whose Turn it was, the card and one line',
    (outcome, reveal, line) => {
      const { container, byTestId } = show('reveal', reveal);
      const turn = byTestId('reveal-turn');

      expect(turn?.textContent).toBe('Tura: Kasia');
      expect(turn?.style.color).toBe('rgb(255, 93, 143)');
      expect(container.querySelector<HTMLElement>('img')?.style.width).toBe('104px');
      expect(container.querySelector<HTMLElement>('img')?.style.getPropertyValue('--ring')).toBe(KASIA.color);
      expect(byTestId('phone-card')?.textContent).toContain('T1999');
      expect(byTestId('phone-result')?.textContent).toContain(line);
      expect(byTestId('phone-result')?.getAttribute('data-outcome')).toBe(outcome);
      expect(container.querySelector('[role="img"]')).toBeNull();
    },
  );

  it.each(['good', 'bad', 'stealWon', 'stealLost'] as const)(
    '%s, my own result: no avatar and no "Tura:"',
    (screen) => {
      const { container, byTestId } = render(screen);

      expect(byTestId('reveal-turn')).toBeNull();
      expect(container.querySelector('img')).toBeNull();
    },
  );
});
