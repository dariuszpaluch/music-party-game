import type { ReactNode } from 'react';

import type { AvatarId } from '../../shared/avatars';

/**
 * The player's picked avatar; the size and shape come from `className`.
 * @param props - The avatar id and the class that sizes the image.
 * @returns the image.
 */
export const PlayerAvatar = ({ avatar, className }: { avatar: AvatarId; className?: string }): ReactNode => (
  <img className={className} src={`/public/avatars/${avatar}.svg`} alt="" draggable={false} />
);
