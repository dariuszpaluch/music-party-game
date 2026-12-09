// lite skips validating the style definition: it ships with the package, so it is trusted (and the bundle is ~20 KB smaller)
import { Avatar, Style, type StyleOptions } from '@dicebear/core/lite';
import bears from '@dicebear/styles/bears.json';
import type { ReactNode } from 'react';

import type { PLAYER_COLORS } from '../../shared/game';

type BearLook = StyleOptions<typeof bears>;

const style = new Style(bears);
const cache = new Map<string, string>();

// The seed alone gave look-alike bears, so each colour has its own hand-picked fur and accessory
const PLAIN: BearLook = {
  headwearProbability: 0,
  glassesProbability: 0,
  tuftProbability: 0,
  browsProbability: 0,
  cheeksProbability: 0,
};
const LOOKS: Record<(typeof PLAYER_COLORS)[number], BearLook> = {
  '#5CC8FF': {
    headwearVariant: 'partyHat',
    headwearProbability: 100,
    furColor: '#eadcc6',
    eyesVariant: 'happy',
    mouthVariant: 'bigSmile',
    clothingVariant: 'hoodie',
  },
  '#FF9F43': {
    glassesVariant: 'sunglasses',
    glassesProbability: 100,
    furColor: '#6b4430',
    mouthVariant: 'smirk',
    clothingVariant: 'blazer',
  },
  '#B8F15A': {
    headwearVariant: 'beanie',
    headwearProbability: 100,
    furColor: '#b5733f',
    eyesVariant: 'wink',
    mouthVariant: 'tongue',
    clothingVariant: 'stripes',
  },
  '#3DDBB0': {
    glassesVariant: 'round',
    glassesProbability: 100,
    tuftVariant: 'swoop',
    tuftProbability: 100,
    furColor: '#9a8579',
    eyesVariant: 'dots',
    mouthVariant: 'smile',
    clothingVariant: 'sweater',
  },
  '#E8C9A0': {
    headwearVariant: 'bow',
    headwearProbability: 100,
    cheeksVariant: 'blush',
    cheeksProbability: 100,
    furColor: '#624d43',
    eyesVariant: 'lashes',
    mouthVariant: 'softSmile',
    clothingVariant: 'peterPan',
  },
  '#B79CFF': {
    headwearVariant: 'headband',
    headwearProbability: 100,
    furColor: '#c88d48',
    eyesVariant: 'joy',
    mouthVariant: 'laugh',
    clothingVariant: 'tank',
  },
  '#FF7A6B': {
    headwearVariant: 'flower',
    headwearProbability: 100,
    cheeksVariant: 'freckles',
    cheeksProbability: 100,
    furColor: '#eadcc6',
    eyesVariant: 'sparkle',
    mouthVariant: 'open',
    clothingVariant: 'dungarees',
  },
  '#7C8CFF': {
    glassesVariant: 'square',
    glassesProbability: 100,
    tuftVariant: 'spikes',
    tuftProbability: 100,
    browsVariant: 'raised',
    browsProbability: 100,
    furColor: '#8a5a3b',
    eyesVariant: 'oval',
    mouthVariant: 'flat',
    clothingVariant: 'shirtTie',
  },
  '#FFB3D9': {
    tuftVariant: 'curl',
    tuftProbability: 100,
    furColor: '#b9785a',
    eyesVariant: 'bright',
    mouthVariant: 'grin',
    clothingVariant: 'bowtie',
  },
  '#9AA4B8': {
    tuftVariant: 'three',
    tuftProbability: 100,
    furColor: '#eadcc6',
    eyesVariant: 'closed',
    // The party horn brings the confetti
    mouthVariant: 'horn',
    clothingVariant: 'varsity',
  },
};

/**
 * The bear of a player's colour, on that colour.
 * @param color - The player's colour.
 * @returns the avatar as a data URI.
 */
const avatarUri = (color: string): string => {
  const cached = cache.get(color);
  if (cached) return cached;
  const look = LOOKS[color as keyof typeof LOOKS] ?? {};
  const uri = new Avatar(style, { seed: color, backgroundColor: color, ...PLAIN, ...look }).toDataUri();
  cache.set(color, uri);
  return uri;
};

/**
 * The player's avatar; the size and shape come from `className`.
 * @param props - The player's colour and the class that sizes the image.
 * @returns the image.
 */
export const PlayerAvatar = ({ color, className }: { color: string; className?: string }): ReactNode => (
  <img className={className} src={avatarUri(color)} alt="" draggable={false} />
);
