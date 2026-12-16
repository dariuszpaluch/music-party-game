import type { PwaManifest } from './server';

export type ManifestOptions = {
  name: string;
  /** Name under the home screen icon, default `name`. */
  shortName?: string;
  description: string;
  /** Splash screen background. */
  backgroundColor: string;
  /** Colour of the browser bar, default `backgroundColor`. */
  themeColor?: string;
  /** Also offer `icon-512.png` as a maskable icon. Turn it on only when the icon keeps its content in the safe zone. */
  maskable?: boolean;
};

const icon = (size: number, purpose: 'any' | 'maskable') => ({
  src: `/public/icons/icon-${size}.png`,
  sizes: `${size}x${size}`,
  type: 'image/png',
  purpose,
});

/**
 * Web app manifest of a PWA served from the app root, with the icons `pnpm icons` generates
 * (`public/icons/icon-192.png` and `icon-512.png`).
 * @param options - Names, description and colours.
 */
export const pwaManifest = ({
  name,
  shortName = name,
  description,
  backgroundColor,
  themeColor = backgroundColor,
  maskable = false,
}: ManifestOptions): PwaManifest => ({
  name,
  short_name: shortName,
  description,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: backgroundColor,
  theme_color: themeColor,
  orientation: 'any',
  icons: [icon(192, 'any'), icon(512, 'any'), ...(maskable ? [icon(512, 'maskable')] : [])],
});
