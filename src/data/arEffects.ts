import type { ArEffectId } from '../types';

export type ArCategory = 'None' | 'Head' | 'Eyes' | 'Face & Mesh';

export interface ArEffectSpec {
  id: ArEffectId;
  name: string;
  shortName: string;
  code: string;
  category: ArCategory;
  description: string;
  badgeColor: string;
  reactiveHint?: string;
}

export const AR_EFFECTS: ArEffectSpec[] = [
  {
    id: 'none',
    name: 'No AR Effect',
    shortName: 'Off',
    code: 'AR-00',
    category: 'None',
    description: 'Clean optical capture without face overlays',
    badgeColor: '#6B675E',
  },
  // Head (Forehead / Temple anchors)
  {
    id: 'party-hat',
    name: 'Birthday Party Hat',
    shortName: 'Party Hat',
    code: 'HD-01',
    category: 'Head',
    description: 'Striped paper cone hat with crimson pom-pom',
    badgeColor: '#D9381E',
  },
  {
    id: 'vintage-beret',
    name: 'Vintage Beret',
    shortName: 'Beret',
    code: 'HD-02',
    category: 'Head',
    description: 'Tilted Parisian wool beret with crown stem',
    badgeColor: '#8C2D23',
  },
  {
    id: 'cowboy-hat',
    name: 'Cowboy Hat',
    shortName: 'Cowboy',
    code: 'HD-03',
    category: 'Head',
    description: 'Curved suede brim with stitched leather band',
    badgeColor: '#9C6234',
  },
  {
    id: 'bunny-ears',
    name: 'Bunny / Cat Ears',
    shortName: 'Bunny Ears',
    code: 'HD-04',
    category: 'Head',
    description: 'Soft studio plush ears anchored to head tilt',
    badgeColor: '#C77D8A',
  },
  {
    id: 'halo-horns',
    name: 'Angel Halo / Devil Horns',
    shortName: 'Halo/Horns',
    code: 'HD-05',
    category: 'Head',
    description: 'Golden halo that shifts to crimson horns when smiling',
    badgeColor: '#C9962B',
    reactiveHint: 'Smile to summon horns',
  },
  // Eyes (Pupil distance & angle)
  {
    id: 'y2k-shades',
    name: 'Y2K Rimless Tinted Shades',
    shortName: 'Y2K Shades',
    code: 'EY-06',
    category: 'Eyes',
    description: 'Wraparound amber-rose rimless lenses with glint',
    badgeColor: '#C45A8E',
  },
  {
    id: 'pixel-glasses',
    name: 'Pixel Thug Life Glasses',
    shortName: '8-Bit Shades',
    code: 'EY-07',
    category: 'Eyes',
    description: 'Crisp 8-bit stepped monochrome pixel shades',
    badgeColor: '#181816',
  },
  {
    id: 'cat-eye',
    name: 'Retro Cat-Eye Sunglasses',
    shortName: 'Cat-Eye',
    code: 'EY-08',
    category: 'Eyes',
    description: '1960s tortoiseshell upswept acetate frames',
    badgeColor: '#8A4824',
  },
  {
    id: 'round-wire',
    name: 'Round Wire Glasses',
    shortName: 'Round Wire',
    code: 'EY-09',
    category: 'Eyes',
    description: 'Minimal brushed brass circular optical frames',
    badgeColor: '#A6874B',
  },
  {
    id: 'heart-glasses',
    name: 'Heart-Shaped Glasses',
    shortName: 'Heart Specs',
    code: 'EY-10',
    category: 'Eyes',
    description: 'Ruby acetate heart rims with rose-tinted glass',
    badgeColor: '#D9381E',
  },
  // Face Mesh & Blendshapes
  {
    id: 'matte-lipstick',
    name: 'Velvet Matte Lipstick',
    shortName: 'Lipstick',
    code: 'FM-11',
    category: 'Face & Mesh',
    description: 'Lip polygon contour rendered with multiply velvet tint',
    badgeColor: '#9E1F2A',
  },
  {
    id: 'igari-blush',
    name: 'Igari Sunburn Blush',
    shortName: 'Igari Blush',
    code: 'FM-12',
    category: 'Face & Mesh',
    description: 'Warm peach-rose flush across nose bridge & upper cheeks',
    badgeColor: '#DE6E62',
  },
  {
    id: 'cute-freckles',
    name: 'Cute Nose/Cheek Freckles',
    shortName: 'Freckles',
    code: 'FM-13',
    category: 'Face & Mesh',
    description: 'Organic sun-kissed freckle cluster tracked to face mesh',
    badgeColor: '#9C6342',
  },
  {
    id: 'mini-tattoos',
    name: 'Cheek & Temple Mini Tattoos',
    shortName: 'Mini Tattoos',
    code: 'FM-14',
    category: 'Face & Mesh',
    description: 'Fine-line stars, tiny heart & butterfly ink stamps',
    badgeColor: '#2E3A4D',
  },
  {
    id: 'comic-reactive',
    name: 'Reactive Comic Blush / Tears',
    shortName: 'Comic React',
    code: 'FM-15',
    category: 'Face & Mesh',
    description: 'Animated anime blush lines & tears triggered by smile or jaw drop',
    badgeColor: '#3A7BB8',
    reactiveHint: 'Smile or open mouth!',
  },
];

export const AR_EFFECT_MAP: Record<ArEffectId, ArEffectSpec> =
  AR_EFFECTS.reduce(
    (acc, e) => {
      acc[e.id] = e;
      return acc;
    },
    {} as Record<ArEffectId, ArEffectSpec>
  );
