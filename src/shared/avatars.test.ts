import { AVATARS, rollAvatar } from './avatars';

describe('rollAvatar', () => {
  it('picks a free avatar other than the current one', () => {
    const taken = AVATARS.filter((id) => id !== 'rudy' && id !== 'panda' && id !== 'kasia');

    expect(rollAvatar(taken, 'panda', () => 0)).toBe('kasia');
    expect(rollAvatar(taken, 'panda', () => 0.99)).toBe('rudy');
  });

  it('keeps the current avatar when it is the only free one', () => {
    expect(
      rollAvatar(
        AVATARS.filter((id) => id !== 'ola'),
        'ola',
      ),
    ).toBe('ola');
  });

  it('gives nothing when every avatar is taken', () => {
    expect(rollAvatar(AVATARS, undefined)).toBeUndefined();
  });
});
