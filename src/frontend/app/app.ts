// Boot: two screens, picked by the address: `/admin` is the host screen, any other the phone. No router: two pages
// with no links between them do not need one.
import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { HostScreen } from '../host/HostScreen';
import { PhoneScreen } from '../phone/PhoneScreen';

const root = document.getElementById('app');
const isHost = location.pathname.startsWith('/admin');
if (root) {
  const screen = isHost ? HostScreen : PhoneScreen;
  createRoot(root).render(createElement(StrictMode, null, createElement(screen)));
}
// `pnpm dev` only: a build drops this branch and the module
if (import.meta.env.DEV)
  void import('./clickLog').then(({ installClickLog }) => installClickLog(isHost ? 'host' : 'phone'));
