import type { FilterId } from '../types';

export interface FilmFilterParams {
  brightness: number; // 1 = neutral
  contrast: number; // 1 = neutral
  saturation: number; // 1 = neutral
  sepia: number; // 0..1
  grayscale: number; // 0..1
  /** Additive per-channel RGB shift (-40..+40) */
  rgbShift: [number, number, number];
  /** Shadow tint [r, g, b] added proportionally to darker pixels */
  shadowTint: [number, number, number];
  /** Highlight tint [r, g, b] added proportionally to brighter pixels */
  highlightTint: [number, number, number];
  /** Lifted blacks matte fade (0..0.25) */
  fade: number;
  /** Film grain intensity (0..1) */
  grain: number;
  /** Edge vignette strength (0..1) */
  vignette: number;
}

export interface FilmFilterSpec {
  id: FilterId;
  name: string;
  code: string;
  category: 'Analog' | 'Monochrome' | 'Cinema' | 'Pastel' | 'Clean';
  swatchColors: [string, string, string];
  cssFilter: string;
  /** Subtle live-viewfinder CSS tint overlay */
  previewOverlay?: {
    color: string;
    blendMode: 'screen' | 'multiply' | 'soft-light' | 'overlay' | 'color';
    opacity: number;
  };
  params: FilmFilterParams;
}

export const FILM_FILTERS: FilmFilterSpec[] = [
  {
    id: 'disposable-1998',
    name: '1998 Disposable',
    code: 'DISP-98',
    category: 'Analog',
    swatchColors: ['#D9A66C', '#4D6B53', '#231F1A'],
    cssFilter: 'contrast(1.12) saturate(1.14) sepia(0.16) brightness(1.02) hue-rotate(-4deg)',
    previewOverlay: { color: '#395B45', blendMode: 'screen', opacity: 0.08 },
    params: {
      brightness: 1.02,
      contrast: 1.12,
      saturation: 1.14,
      sepia: 0.14,
      grayscale: 0,
      rgbShift: [6, 5, -6],
      shadowTint: [4, 14, 10],
      highlightTint: [14, 10, -4],
      fade: 0.06,
      grain: 0.42,
      vignette: 0.38,
    },
  },
  {
    id: 'nostalgia-sepia',
    name: 'Nostalgia Sepia',
    code: 'SEP-74',
    category: 'Analog',
    swatchColors: ['#C7A274', '#8A633C', '#2E2014'],
    cssFilter: 'sepia(0.76) contrast(1.06) brightness(0.98) saturate(0.9)',
    previewOverlay: { color: '#8F6438', blendMode: 'soft-light', opacity: 0.14 },
    params: {
      brightness: 0.98,
      contrast: 1.07,
      saturation: 0.88,
      sepia: 0.78,
      grayscale: 0,
      rgbShift: [10, 2, -10],
      shadowTint: [14, 6, -4],
      highlightTint: [16, 10, -6],
      fade: 0.09,
      grain: 0.36,
      vignette: 0.46,
    },
  },
  {
    id: 'retro-polaroid',
    name: 'Retro Polaroid',
    code: 'POL-600',
    category: 'Analog',
    swatchColors: ['#E6CFA8', '#7FA19A', '#2B2B30'],
    cssFilter: 'contrast(0.95) brightness(1.06) saturate(0.92) sepia(0.22)',
    previewOverlay: { color: '#78A29C', blendMode: 'soft-light', opacity: 0.12 },
    params: {
      brightness: 1.05,
      contrast: 0.94,
      saturation: 0.9,
      sepia: 0.18,
      grayscale: 0,
      rgbShift: [4, 6, 2],
      shadowTint: [4, 12, 16],
      highlightTint: [16, 12, -2],
      fade: 0.14,
      grain: 0.28,
      vignette: 0.32,
    },
  },
  {
    id: 'warm-sun-70s',
    name: '70s Warm Sun',
    code: 'SUN-77',
    category: 'Analog',
    swatchColors: ['#E89643', '#D95D39', '#4A2C1D'],
    cssFilter: 'sepia(0.35) saturate(1.32) contrast(1.06) brightness(1.04) hue-rotate(-8deg)',
    previewOverlay: { color: '#E88B2E', blendMode: 'soft-light', opacity: 0.16 },
    params: {
      brightness: 1.04,
      contrast: 1.06,
      saturation: 1.28,
      sepia: 0.28,
      grayscale: 0,
      rgbShift: [18, 6, -14],
      shadowTint: [16, 4, -8],
      highlightTint: [22, 12, -10],
      fade: 0.07,
      grain: 0.34,
      vignette: 0.35,
    },
  },
  {
    id: 'faded-memory',
    name: 'Faded Memory',
    code: 'MEM-82',
    category: 'Analog',
    swatchColors: ['#D4C8B8', '#9A948A', '#4A4641'],
    cssFilter: 'contrast(0.86) brightness(1.08) saturate(0.72) sepia(0.18)',
    previewOverlay: { color: '#C9BEA8', blendMode: 'screen', opacity: 0.12 },
    params: {
      brightness: 1.07,
      contrast: 0.85,
      saturation: 0.72,
      sepia: 0.16,
      grayscale: 0,
      rgbShift: [6, 4, 2],
      shadowTint: [16, 14, 14],
      highlightTint: [10, 8, 4],
      fade: 0.2,
      grain: 0.3,
      vignette: 0.24,
    },
  },
  {
    id: 'classic-noir',
    name: 'Classic Noir (B&W)',
    code: 'NOIR-400',
    category: 'Monochrome',
    swatchColors: ['#E5E3DD', '#6E6D6A', '#111110'],
    cssFilter: 'grayscale(1) contrast(1.38) brightness(0.96)',
    params: {
      brightness: 0.96,
      contrast: 1.38,
      saturation: 0,
      sepia: 0,
      grayscale: 1,
      rgbShift: [0, 0, 0],
      shadowTint: [0, 0, 0],
      highlightTint: [4, 4, 2],
      fade: 0.02,
      grain: 0.45,
      vignette: 0.52,
    },
  },
  {
    id: 'soft-silver',
    name: 'Soft Silver (B&W)',
    code: 'SLVR-100',
    category: 'Monochrome',
    swatchColors: ['#EAEAE8', '#A5A8AD', '#3A3C40'],
    cssFilter: 'grayscale(1) contrast(0.94) brightness(1.08)',
    params: {
      brightness: 1.07,
      contrast: 0.94,
      saturation: 0,
      sepia: 0,
      grayscale: 1,
      rgbShift: [0, 1, 3],
      shadowTint: [4, 6, 10],
      highlightTint: [8, 8, 10],
      fade: 0.13,
      grain: 0.24,
      vignette: 0.26,
    },
  },
  {
    id: 'dramatic-moody',
    name: 'Dramatic Moody',
    code: 'MOOD-800',
    category: 'Cinema',
    swatchColors: ['#9A7D60', '#2E4347', '#111618'],
    cssFilter: 'contrast(1.26) brightness(0.88) saturate(0.78) sepia(0.14)',
    previewOverlay: { color: '#1F3B42', blendMode: 'multiply', opacity: 0.18 },
    params: {
      brightness: 0.9,
      contrast: 1.28,
      saturation: 0.78,
      sepia: 0.1,
      grayscale: 0,
      rgbShift: [-4, 0, 4],
      shadowTint: [-6, 8, 14],
      highlightTint: [14, 6, -4],
      fade: 0.04,
      grain: 0.38,
      vignette: 0.56,
    },
  },
  {
    id: 'blue-hour',
    name: 'Blue Hour',
    code: 'BLUE-200',
    category: 'Cinema',
    swatchColors: ['#7DA2C7', '#355680', '#142033'],
    cssFilter: 'contrast(1.08) brightness(0.95) saturate(1.1) hue-rotate(14deg)',
    previewOverlay: { color: '#27538C', blendMode: 'soft-light', opacity: 0.22 },
    params: {
      brightness: 0.96,
      contrast: 1.09,
      saturation: 1.08,
      sepia: 0,
      grayscale: 0,
      rgbShift: [-12, -2, 18],
      shadowTint: [-6, 4, 24],
      highlightTint: [-4, 4, 14],
      fade: 0.06,
      grain: 0.26,
      vignette: 0.4,
    },
  },
  {
    id: 'y2k-cyber',
    name: 'Y2K Cyber Gloss',
    code: 'Y2K-00',
    category: 'Cinema',
    swatchColors: ['#70E4E8', '#D96CB8', '#22243B'],
    cssFilter: 'contrast(1.2) saturate(1.42) brightness(1.06) hue-rotate(-6deg)',
    previewOverlay: { color: '#6CE3E8', blendMode: 'soft-light', opacity: 0.14 },
    params: {
      brightness: 1.05,
      contrast: 1.2,
      saturation: 1.38,
      sepia: 0,
      grayscale: 0,
      rgbShift: [4, 4, 16],
      shadowTint: [10, -4, 24],
      highlightTint: [8, 16, 18],
      fade: 0.03,
      grain: 0.16,
      vignette: 0.28,
    },
  },
  {
    id: 'peach-pastel',
    name: 'Peach Pastel',
    code: 'PCH-160',
    category: 'Pastel',
    swatchColors: ['#F5C1A8', '#E89B8B', '#6E4C46'],
    cssFilter: 'brightness(1.08) contrast(0.92) saturate(1.12) sepia(0.14) hue-rotate(-10deg)',
    previewOverlay: { color: '#F2A58C', blendMode: 'screen', opacity: 0.13 },
    params: {
      brightness: 1.08,
      contrast: 0.92,
      saturation: 1.08,
      sepia: 0.08,
      grayscale: 0,
      rgbShift: [16, 4, -2],
      shadowTint: [18, 6, 8],
      highlightTint: [18, 10, 2],
      fade: 0.12,
      grain: 0.16,
      vignette: 0.18,
    },
  },
  {
    id: 'mint-fresh',
    name: 'Mint Fresh',
    code: 'MNT-100',
    category: 'Pastel',
    swatchColors: ['#B3DEC9', '#6CB59A', '#2B4A40'],
    cssFilter: 'brightness(1.06) contrast(0.95) saturate(1.06) hue-rotate(8deg)',
    previewOverlay: { color: '#7ED4B4', blendMode: 'soft-light', opacity: 0.16 },
    params: {
      brightness: 1.06,
      contrast: 0.95,
      saturation: 1.04,
      sepia: 0,
      grayscale: 0,
      rgbShift: [-8, 14, 8],
      shadowTint: [-4, 14, 12],
      highlightTint: [-2, 14, 8],
      fade: 0.1,
      grain: 0.14,
      vignette: 0.18,
    },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour Glow',
    code: 'GLD-400',
    category: 'Analog',
    swatchColors: ['#F4C16C', '#D67D3E', '#4F2D19'],
    cssFilter: 'brightness(1.06) contrast(1.08) saturate(1.28) sepia(0.24) hue-rotate(-5deg)',
    previewOverlay: { color: '#F2AE49', blendMode: 'soft-light', opacity: 0.2 },
    params: {
      brightness: 1.05,
      contrast: 1.08,
      saturation: 1.24,
      sepia: 0.2,
      grayscale: 0,
      rgbShift: [18, 8, -12],
      shadowTint: [12, 4, -6],
      highlightTint: [26, 16, -8],
      fade: 0.05,
      grain: 0.22,
      vignette: 0.3,
    },
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    code: 'TKY-800',
    category: 'Cinema',
    swatchColors: ['#E0527F', '#32B3B8', '#151829'],
    cssFilter: 'contrast(1.22) saturate(1.3) brightness(0.93) hue-rotate(-10deg)',
    previewOverlay: { color: '#249BA3', blendMode: 'soft-light', opacity: 0.18 },
    params: {
      brightness: 0.94,
      contrast: 1.24,
      saturation: 1.28,
      sepia: 0,
      grayscale: 0,
      rgbShift: [4, -4, 14],
      shadowTint: [-6, 14, 24],
      highlightTint: [22, -4, 12],
      fade: 0.04,
      grain: 0.35,
      vignette: 0.48,
    },
  },
  {
    id: 'crisp-studio',
    name: 'Crisp Studio',
    code: 'STD-50',
    category: 'Clean',
    swatchColors: ['#FAF9F5', '#B8B4AA', '#282725'],
    cssFilter: 'contrast(1.07) brightness(1.03) saturate(1.04)',
    params: {
      brightness: 1.03,
      contrast: 1.07,
      saturation: 1.04,
      sepia: 0,
      grayscale: 0,
      rgbShift: [1, 1, 0],
      shadowTint: [0, 0, 0],
      highlightTint: [3, 3, 2],
      fade: 0,
      grain: 0.06,
      vignette: 0.1,
    },
  },
];

export const FILM_FILTER_MAP: Record<FilterId, FilmFilterSpec> =
  FILM_FILTERS.reduce(
    (acc, f) => {
      acc[f.id] = f;
      return acc;
    },
    {} as Record<FilterId, FilmFilterSpec>
  );
