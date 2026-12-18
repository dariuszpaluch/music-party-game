import type { PwaManifest } from './server';

export type ManifestOptions = {
  name: string;
  shortName?: string;
  description: string;
  backgroundColor: string;
  /** Default: `backgroundColor`. */
  themeColor?: string;
  /** Also offers `icon-512.png` as a maskable icon: only for an icon that keeps its content in the safe zone. */
  maskable?: boolean;
};

const icon = (size: number, purpose: 'any' | 'maskable') => ({
  src: `/public/icons/icon-${size}.png`,
  sizes: `${size}x${size}`,
  type: 'image/png',
  purpose,
});

/** Expects the icons that `pnpm icons` generates (`public/icons/icon-192.png` and `icon-512.png`). */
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
