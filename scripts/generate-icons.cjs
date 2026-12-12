// Draws the neon jukebox icons of the app (canvas DS-AppIcon) from one SVG template, so they differ only in tile, scale
// and stroke. The root `pnpm icons` skips this app: its source is `icon-source.svg`, not `icon.svg`.
// Usage: node apps/music-party/scripts/generate-icons.cjs
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'src', 'public', 'icons');
const BG = '#0E0F1A';
/** The mark's own box (canvas `UI-Logo`): 40 x 46 units. */
const MARK_W = 40;
const MARK_H = 46;

/**
 * The icon as SVG: the mark centred on the dark tile.
 * @param {{ size: number, share: number, radius: number, stroke: number, glow: boolean }} icon - Size in px, share of
 * the tile the mark's width takes, corner radius in px, stroke of the arch, and whether the neon glow is drawn.
 */
const svgOf = ({ size, share, radius, stroke, glow }) => {
  const width = size * share;
  const height = (width * MARK_H) / MARK_W;
  const f = (id) => (glow ? ` filter="url(#${id})"` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs>
  <filter id="pink" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="1.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="${size}" height="${size}" rx="${radius}" fill="${BG}"/>
<svg x="${(size - width) / 2}" y="${(size - height) / 2}" width="${width}" height="${height}" viewBox="0 0 ${MARK_W} ${MARK_H}" overflow="visible"><g fill="none" stroke-linecap="round">
<path d="M4 44V20a16 16 0 0 1 32 0v24z" stroke="#FB81B5" stroke-width="${stroke}"${f('pink')}/>
<g${f('soft')}><circle cx="20" cy="20" r="9.5" stroke="#FFD23F" stroke-width="2"/><circle cx="20" cy="20" r="5.5" stroke="#FFF6CF" stroke-width="1.4" stroke-dasharray="10 7"/></g>
<path d="M11 36h18M11 40h18" stroke="#B992FF" stroke-width="1.8"${f('soft')}/>
</g></svg>
</svg>`;
};

const ICONS = [
  { file: 'icon-512.png', size: 512, share: 0.56, radius: 112, stroke: 2.4, glow: true },
  // Android crops it to a circle: the mark stays inside 80% of the tile
  { file: 'icon-maskable-512.png', size: 512, share: 0.46, radius: 0, stroke: 2.4, glow: true },
  { file: 'icon-192.png', size: 192, share: 0.56, radius: 42, stroke: 2.4, glow: true },
  // iOS draws the corners itself and has no transparency
  { file: 'icon-180.png', size: 180, share: 0.56, radius: 0, stroke: 2.4, glow: true },
  { file: 'icon-32.png', size: 32, share: 0.72, radius: 7, stroke: 3.4, glow: false },
  { file: 'icon-16.png', size: 16, share: 0.8, radius: 3, stroke: 3.4, glow: false },
];

(async () => {
  fs.writeFileSync(path.join(DIR, 'icon-source.svg'), svgOf(ICONS[0]));
  for (const { file, ...icon } of ICONS) {
    await sharp(Buffer.from(svgOf(icon)))
      .png()
      .toFile(path.join(DIR, file));
    console.log('OK', file);
  }
})();
