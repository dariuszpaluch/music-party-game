import type { PhoneHostAction } from '../hostActions';

export type Change = (action: Extract<PhoneHostAction, { name: 'settings' }>) => void;
