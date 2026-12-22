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

/**
 * The TV layout of a Turn and its Reveal: the player `tab` joins the Timeline (`children`) in one L shape, and the
 * `song` sits in the corner of the L. The parts keep their place and size in every step.
 */
export const PlayerBoard = ({
  tab,
  song,
  timelineClassName,
  children,
}: {
  tab: ReactNode;
  song: ReactNode;
  timelineClassName?: string;
  children: ReactNode;
}): ReactNode => (
  <div className={styles.board}>
    <div className={styles.tab} data-testid="player-tab">
      {tab}
    </div>
    <div className={styles.song} data-testid="turn-song">
      {song}
    </div>
    <div className={`${styles.timelineBox} ${timelineClassName ?? ''}`} data-testid="timeline-box">
      {children}
    </div>
  </div>
);
