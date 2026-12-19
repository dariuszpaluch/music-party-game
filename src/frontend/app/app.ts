import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { PhoneScreen } from '../phone/PhoneScreen';
import { TvGate } from '../tv/TvGate';

const root = document.getElementById('app');
const isTv = location.pathname.startsWith('/admin');

if (root) {
  const screen = isTv ? TvGate : PhoneScreen;
  createRoot(root).render(createElement(StrictMode, null, createElement(screen)));
}

if (import.meta.env.DEV) {
  void import('./clickLog').then(({ installClickLog }) => installClickLog(isTv ? 'tv' : 'phone'));
}
