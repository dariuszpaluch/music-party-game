import type { ReactNode } from 'react';

import type { AvatarId } from '../../shared/avatars';

export const PlayerAvatar = ({ avatar, className }: { avatar: AvatarId; className?: string }): ReactNode => (
  <img className={className} src={`/public/avatars/${avatar}.svg`} alt="" draggable={false} />
);
