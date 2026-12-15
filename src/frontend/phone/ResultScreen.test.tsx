/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { AnswerView, Outcome, PublicPlayer, RevealView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { ResultScreen, type ResultKind } from './ResultScreen';

const t = DICTIONARY.pl;
const card = (year: number) => ({ year, title: `T${year}`, artist: `A${year}` });
const player = (id: string, years: number[]): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'kasia',
  phone: true,
  tokens: 3,
  timeline: years.map(card),
  stats: { steals: 0, right: 0 },
});
const ME = player('Ola', [1990]);
const KASIA = player('Kasia', [1977, 1983, 1992, 2001]);
const TOMEK = player('Tomek', [2000]);
const REVEAL: RevealView = {
  turnId: 'x',
  card: card(1999),
  cover: null,
  outcome: 'wrong',
  answer: null,
  steals: [],
  stolenBy: null,
};
const ANSWER: AnswerView = { title: 'a', artist: 'b', mode: 'type', verdict: 'given', tokenGranted: true };

/** Renders the result screen and returns the container. `active` defaults to Kasia, whose timeline has no 1999 card. */
const render = (screen: ResultKind, reveal: Partial<RevealView> = {}, active = KASIA): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <ResultScreen
        t={t}
        screen={screen}
        reveal={{ ...REVEAL, ...reveal }}
        active={active}
        players={[KASIA, TOMEK, ME]}
      />,
    ),
  );
  return host;
};
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`);
const sign = (host: HTMLElement, name: string) => host.querySelector(`[aria-label="${name}"]`);

describe('ResultScreen', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('good: TRAFIONE!, the card, the lead and "+1 karta" only while the token waits', () => {
    const host = render(
      'good',
      { outcome: 'right', answer: { ...ANSWER, verdict: 'pending', tokenGranted: false } },
      ME,
    );

    expect(byId(host, 'phone-result')?.getAttribute('data-outcome')).toBe('right');
    expect(sign(host, 'TRAFIONE!')).not.toBeNull();
    expect(byId(host, 'phone-card')?.textContent).toContain('T1999');
    expect(byId(host, 'result-lead')?.textContent).toBe(t.resultGoodLead);
    expect(host.textContent).toContain(t.revealPlusCard);
    expect(byId(host, 'phone-token-won')).toBeNull();
  });

  it('good with the token for the title: "+1 żeton" next to "+1 karta"', () => {
    const host = render('good', { outcome: 'right', answer: ANSWER }, ME);

    expect(host.textContent).toContain(t.revealPlusCard);
    expect(byId(host, 'phone-token-won')?.textContent).toBe(t.answerTokenWon);
  });

  it.each([
    ['pending, typed', { ...ANSWER, verdict: 'pending', tokenGranted: false }, t.answerJudging],
    [
      'pending, said out loud',
      { ...ANSWER, title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
      t.answerJudging,
    ],
    ['given but the token cap', { ...ANSWER, tokenGranted: false }, t.answerTokensFull],
    ['given with the token', ANSWER, undefined],
    ['none (after a Nie)', { ...ANSWER, verdict: 'none', tokenGranted: false }, undefined],
    [
      'pending, empty typed answer',
      { ...ANSWER, title: '', artist: '', verdict: 'pending', tokenGranted: false },
      undefined,
    ],
  ] as [string, AnswerView, string | undefined][])('good, answer %s: the grey line', (_name, answer, line) => {
    const host = render('good', { outcome: 'right', answer }, ME);

    expect(byId(host, 'answer-note')?.textContent).toBe(line);
  });

  it('bad: PUDŁO, the right place from the timeline and no chip', () => {
    const host = render('bad', {}, KASIA);

    expect(sign(host, 'PUDŁO')).not.toBeNull();
    expect(byId(host, 'result-lead')?.textContent).toBe(t.resultBadLead('1992 - 2001'));
    expect(host.querySelector('[data-testid="phone-token-won"]')).toBeNull();
    expect(host.textContent).not.toContain(t.revealPlusCard);
  });

  it('bad with the token for the title: "+1 żeton" alone', () => {
    const host = render('bad', { answer: ANSWER });

    expect(byId(host, 'phone-token-won')?.textContent).toBe(t.answerTokenWon);
    expect(host.textContent).not.toContain(t.revealPlusCard);
  });

  it('bad after a steal of my card: names the thief', () => {
    const host = render('bad', { stolenBy: 'Tomek', steals: [{ playerId: 'Tomek', gap: 3 }] });

    expect(byId(host, 'result-lead')?.textContent).toBe(t.resultBadStolenLead('1992 - 2001', 'Tomek'));
  });

  it.each([
    ['timeout', t.resultTimeoutLead],
    ['ended', t.resultEndedLead],
  ] as const)('bad, %s: PUDŁO with its own line', (outcome, lead) => {
    const host = render('bad', { outcome });

    expect(sign(host, 'PUDŁO')).not.toBeNull();
    expect(byId(host, 'result-lead')?.textContent).toBe(lead);
  });

  it('swin: UKRADZIONE!, the lead and "+1 karta"', () => {
    const host = render('swin', { stolenBy: 'Ola', steals: [{ playerId: 'Ola', gap: 3 }] });

    expect(sign(host, t.neonSigns.stolenCard)).not.toBeNull();
    expect(byId(host, 'phone-steal-result')?.getAttribute('data-won')).toBe('true');
    expect(byId(host, 'result-lead')?.textContent).toBe(t.resultStealWonLead);
    expect(host.textContent).toContain(t.revealPlusCard);
  });

  it('sbad: PUDŁO, the lead and "-1 żeton"', () => {
    const host = render('sbad', { steals: [{ playerId: 'Ola', gap: 3 }] });

    expect(sign(host, 'PUDŁO')).not.toBeNull();
    expect(byId(host, 'phone-steal-result')?.getAttribute('data-won')).toBe('false');
    expect(byId(host, 'result-lead')?.textContent).toBe(t.resultStealLostLead);
    expect(host.textContent).toContain(t.oneTokenLost);
  });

  it.each([
    ['right', {}, t.resultKept('Kasia')],
    ['wrong', {}, t.resultDropped('Kasia')],
    ['timeout', {}, t.resultDropped('Kasia')],
    ['ended', {}, t.resultDropped('Kasia')],
    ['wrong', { stolenBy: 'Tomek', steals: [{ playerId: 'Tomek', gap: 3 }] }, t.resultTaken('Tomek')],
  ] as [Outcome, Partial<RevealView>, string][])(
    'reveal for the others, %s %j: the card and one line',
    (outcome, extra, line) => {
      const host = render('reveal', { outcome, ...extra });

      expect(byId(host, 'phone-card')?.textContent).toContain('T1999');
      expect(byId(host, 'phone-result')?.textContent).toContain(line);
      expect(byId(host, 'phone-result')?.getAttribute('data-outcome')).toBe(outcome);
      expect(host.querySelector('[role="img"]')).toBeNull();
    },
  );
});
