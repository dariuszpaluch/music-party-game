import type { ReactNode } from 'react';

import type { PublicPlayer, RevealView } from '../../../shared/game';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { useTvText } from '../tvLang';
import styles from './PlayerBoard.module.css';

type LineUnderName = { kind: 'status'; text: string } | { kind: 'outcome'; outcome: RevealView['outcome'] };

/** The tab of the Active player on top of their Timeline. */
export const PlayerTab = ({ player, line }: { player: PublicPlayer; line: LineUnderName | null }): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.who}>
      <PlayerAvatar avatar={player.avatar} className={styles.bigAvatar} />
      <div className={styles.whoText}>
        <span className={styles.kicker}>{t.nowPlaying}</span>
        <h1 className={styles.name} data-testid="active-player">
          {player.name}
        </h1>
        {line?.kind === 'status' && (
          <div className={styles.state}>
            <Icon name="audio-lines" size={22} />
            <span data-testid="turn-state">{line.text}</span>
          </div>
        )}
        {line?.kind === 'outcome' && (
          <Chip
            tone={line.outcome === 'right' ? 'teal' : 'red'}
            icon={line.outcome === 'right' ? 'check' : 'x'}
            className={styles.outcome}
            data-testid="reveal-outcome"
          >
            {t.outcome[line.outcome]}
          </Chip>
        )}
      </div>
    </div>
  );
};
