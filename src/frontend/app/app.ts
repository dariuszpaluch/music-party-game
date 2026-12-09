// Boot: two screens, picked by the address. The server serves `/host` only to the host. No router: two pages
// with no links between them do not need one.
import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { HostScreen } from '../host/HostScreen';
import { PhoneScreen } from '../phone/PhoneScreen';

const root = document.getElementById('app');
if (root) {
  const screen = location.pathname.startsWith('/host') ? HostScreen : PhoneScreen;
  createRoot(root).render(createElement(StrictMode, null, createElement(screen)));
}
