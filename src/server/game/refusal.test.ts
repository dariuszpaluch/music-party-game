import { refusal } from '../testing/gameFixtures';
import { refuse, Refusal } from './refusal';

describe('refuse', () => {
  it('takes only a known code of a game rule or of a join', () => {
    expect(refusal(() => refuse('no-players'))).toBe('no-players');
    expect(refusal(() => refuse('name-taken'))).toBe('name-taken');
    // @ts-expect-error an unknown code
    expect(refusal(() => refuse('no-playrs'))).toBe('no-playrs');
    // @ts-expect-error an unknown code
    expect(new Refusal('no-playrs').message).toBe('no-playrs');
  });
});
