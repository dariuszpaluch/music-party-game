import type { ReactNode } from 'react';

import type { YearAiState, YearCheckStop, YearProvider } from '../../../shared/years';
import panelStyles from '../SettingsPanel.module.css';
import { useTvText } from '../tvLang';
import styles from './YearProviders.module.css';

type Light = 'on' | 'off' | 'failed';

type YearProvidersProps = {
  ai: YearAiState;
  /** The reason that ended the last check early. */
  stopped: YearCheckStop | null;
};

export const YearProviders = ({ ai, stopped }: YearProvidersProps): ReactNode => {
  const t = useTvText();
  const aiLight = ai === 'on' ? 'on' : 'off';
  const row = (provider: YearProvider, light: Light, text: string): ReactNode => (
    <li className={styles.provider} data-light={light} data-testid={`year-provider-${provider}`}>
      <span className={styles.light} aria-hidden="true" />
      <strong>{t.yearProviderNames[provider]}</strong> {light === 'failed' ? t.yearProviderFailed : text}
    </li>
  );

  return (
    <div>
      <h3 className={panelStyles.legend}>{t.yearProviders}</h3>
      <ul className={styles.providers}>
        {row('musicBrainz', stopped === 'look-up-failed' ? 'failed' : 'on', t.yearMusicBrainzOn)}
        {row('ai', stopped === 'ai-failed' ? 'failed' : aiLight, t.yearAiStates[ai])}
      </ul>
    </div>
  );
};
