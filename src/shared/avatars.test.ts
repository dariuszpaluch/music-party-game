import { AVATARS, rollAvatar } from './avatars';

describe('rollAvatar', () => {
  it('chooses a free avatar other than the current one', () => {
    const taken = AVATARS.filter((id) => id !== 'avatar-12' && id !== 'avatar-9' && id !== 'avatar-1');

    expect(rollAvatar(taken, 'avatar-9', () => 0)).toBe('avatar-1');
    expect(rollAvatar(taken, 'avatar-9', () => 0.99)).toBe('avatar-12');
  });

  it('keeps the current avatar when it is the only free one', () => {
    expect(
      rollAvatar(
        AVATARS.filter((id) => id !== 'avatar-2'),
        'avatar-2',
      ),
    ).toBe('avatar-2');
  });

  it('gives nothing when every avatar is taken', () => {
    expect(rollAvatar(AVATARS, undefined)).toBeUndefined();
  });
});
