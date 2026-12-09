import { useState, type ReactNode } from 'react';

import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import { ConfirmDialog } from './ConfirmDialog';
import styles from './GameSettingsDialog.module.css';
import { Modal } from './Modal';
import { SpeakerControls } from './SettingsPanel';
import panelStyles from './SettingsPanel.module.css';
import type { useMusic } from './useMusic';

const t = DICTIONARY.pl;

/**
 * The host's settings during the game: the speaker and the volume, the song from the start, and ending the game.
 * Decks and target cards stay in the lobby: they make the deck.
 * @param props - The music state of the host screen, whether the game is paused, and what closes the dialog.
 * @returns the dialog.
 */
export const GameSettingsDialog = ({
  music,
  paused,
  onClose,
}: {
  music: ReturnType<typeof useMusic>;
  paused: boolean;
  onClose: () => void;
}): ReactNode => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { status, pickSpeaker, setVolume, setGuessVolume } = music;

  const send = (action: 'replay' | 'restart'): Promise<GameProblem | null> => {
    setBusy(true);
    return postAction(`/api/host/game/${action}`)
      .then((refused) => {
        setProblem(refused);
        return refused;
      })
      .finally(() => setBusy(false));
  };

  return (
    <Modal title={t.settings} onClose={onClose} testId="game-settings">
      {status?.connected && (
        <SpeakerControls
          status={status}
          pickSpeaker={pickSpeaker}
          setVolume={setVolume}
          setGuessVolume={setGuessVolume}
        />
      )}
      {music.problem && (
        <p className={panelStyles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[music.problem]}
        </p>
      )}
      {problem && (
        <p className={panelStyles.problem} role="alert" data-testid="game-settings-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.footer}>
        <button
          type="button"
          className={styles.ghost}
          data-testid="replay-song"
          disabled={busy || paused}
          onClick={() => void send('replay')}
        >
          <Icon name="rotate-ccw" size={18} />
          {t.replaySong}
        </button>
        <button type="button" className={styles.ghost} data-testid="end-game" onClick={() => setConfirming(true)}>
          <Icon name="x" size={18} />
          {t.endGame}
        </button>
        <button type="button" className={styles.close} data-testid="game-settings-close" onClick={onClose}>
          {t.gameSettingsClose}
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t.confirmEndGame}
          lead={t.confirmEndGameLead}
          busy={busy}
          // The lobby replaces this screen, so the dialog closes with it; a refusal shows in the settings
          onConfirm={() => void send('restart').then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
};
