import { createHostSender, type HostAction } from '../hostControls/hostActions';

export const tvHost = createHostSender<HostAction>({ base: '/api/host', headers: {} });
