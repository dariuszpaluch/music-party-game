import type { ReactNode } from 'react';

import type { GameSettings, PublicPlayer } from '../../../shared/game';
import windowStyles from '../../hostControls/settings/Settings.module.css';
import type { HostActions } from '../../hostControls/useHostActions';
import { Select } from '../../ui/Select';
import panelStyles from '../SettingsPanel.module.css';
import { useTvText } from '../tvLang';

export const PhoneHostField = ({
  settings,
  players,
  changeSettings,
}: {
  settings: GameSettings;
  players: PublicPlayer[];
  changeSettings: HostActions<'tv'>['changeSettings'];
}): ReactNode => {
  const t = useTvText();

  return (
    <div className={windowStyles.group}>
      <Select
        label={t.phoneHostLabel}
        className={panelStyles.fill}
        value={settings.phoneHost ?? ''}
        data-testid="phone-host"
        onChange={({ target }) => void changeSettings({ phoneHost: target.value || null })}
      >
        <option value="">{t.phoneHostNobody}</option>
        {players
          .filter(({ phone }) => phone)
          .map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
      </Select>
      <span className={windowStyles.hint}>{t.phoneHostHint}</span>
    </div>
  );
};
