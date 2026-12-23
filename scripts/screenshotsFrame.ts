import sharp from 'sharp';

export type Device = 'tv' | 'phone';

type Frame = { bezel: number; outerRadius: number; screenRadius: number; margin: number; stand: number };

const FRAMES: Record<Device, Frame> = {
  tv: { bezel: 20, outerRadius: 22, screenRadius: 6, margin: 4, stand: 74 },
  phone: { bezel: 14, outerRadius: 56, screenRadius: 42, margin: 6, stand: 0 },
};
const TV_WIDTH = 1440;
const BODY = '#26262e';
const EDGE = '#8a8a99';

const rect = (box: { x: number; y: number; width: number; height: number; radius: number }, style: string): string =>
  `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="${box.radius}" ${style}/>`;

const tvStand = (centerX: number, top: number): string =>
  rect({ x: centerX - 70, y: top - 4, width: 140, height: 60, radius: 0 }, `fill="${BODY}"`) +
  rect(
    { x: centerX - 260, y: top + 52, width: 520, height: 18, radius: 9 },
    `fill="${BODY}" stroke="${EDGE}" stroke-width="3"`,
  );

const phoneButtons = (right: number): string =>
  rect({ x: right - 2, y: 190, width: 6, height: 90, radius: 3 }, `fill="${EDGE}"`);

/** Draws a TV or a phone around a screenshot, on a transparent background. GitHub removes CSS from a README, so the frame is part of the picture. */
export const frameScreenshot = async (screenshot: Buffer, device: Device): Promise<Buffer> => {
  const { bezel, outerRadius, screenRadius, margin, stand } = FRAMES[device];
  const resized = device === 'tv' ? sharp(screenshot).resize({ width: TV_WIDTH }) : sharp(screenshot);
  const { data, info } = await resized.png().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const body = { x: margin, y: margin, width: width + 2 * bezel, height: height + 2 * bezel, radius: outerRadius };
  const canvas = { width: body.width + 2 * margin, height: body.height + 2 * margin + stand };
  const extras = device === 'tv' ? tvStand(canvas.width / 2, body.y + body.height) : phoneButtons(body.x + body.width);
  const svg = (size: { width: number; height: number }, content: string): Buffer =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">${content}</svg>`,
    );
  const roundedScreen = await sharp(data)
    .composite([
      { input: svg(info, rect({ x: 0, y: 0, width, height, radius: screenRadius }, 'fill="#fff"')), blend: 'dest-in' },
    ])
    .png()
    .toBuffer();

  return sharp(svg(canvas, extras + rect(body, `fill="${BODY}" stroke="${EDGE}" stroke-width="3"`)))
    .composite([{ input: roundedScreen, left: margin + bezel, top: margin + bezel }])
    .png({ palette: true })
    .toBuffer();
};
