import { useHostControls } from '../hostControls/hostControls';
import { useHostActionsFor, type HostActionGroup } from '../hostControls/useHostActions';

/** All host actions. @throws on a screen that is not the TV. */
export const useTvHostActions = (): HostActionGroup<'tv'> => {
  const controls = useHostControls();

  if (controls.sender !== 'tv') {
    throw new Error('Only the TV may send every host action');
  }

  return useHostActionsFor(controls);
};
