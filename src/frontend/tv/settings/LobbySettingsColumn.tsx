import type { ReactNode } from 'react';

import { MAX_TARGET, MIN_TARGET } from '../../../shared/game';
import type { SongTab } from '../../../shared/songs';
import windowStyles from '../../hostControls/settings/Settings.module.css';
import type { HostActions } from '../../hostControls/useHostActions';
import { Icon } from '../../ui/Icon';
import { InfoHint } from '../../ui/InfoHint';
import { RangeControl } from '../../ui/RangeControl';
import { useTvText } from '../tvLang';
import styles from './TvSettingsDialog.module.css';
import { YearsPanel } from './YearsPanel';

const TARGET_TICK_STEP = 5;

/** The settings that make the Deck: the target and the years. `songsTab`: the open tab of the Song list, null when closed. */
export const LobbySettingsColumn = ({
  target,
  changeTarget,
  songsTab,
  onShowUnsure,
}: {
  target: number;
  changeTarget: HostActions<'tv'>['changeTarget'];
  songsTab: SongTab | null;
  onShowUnsure: () => void;
}): ReactNode => {
  const t = useTvText();

  return (
    <div className={windowStyles.column}>
      <RangeControl
        id="target"
        label={t.targetLabel}
        min={MIN_TARGET}
        max={MAX_TARGET}
        unit={` ${t.cardsUnit(target)}`}
        tickStep={TARGET_TICK_STEP}
        saved={target}
        onChange={(value) => void changeTarget({ target: value })}
      />
      <section className={styles.years} aria-labelledby="years-title">
        <div className={styles.yearsHead}>
          <h3 id="years-title" className={styles.yearsTitle}>
            <Icon name="search" size={18} />
            {t.yearsTitle}
          </h3>
          <InfoHint label={t.yearsHintLabel}>{t.yearsHint}</InfoHint>
        </div>
        <YearsPanel refreshKey={songsTab} onShowUnsure={onShowUnsure} />
      </section>
    </div>
  );
};
