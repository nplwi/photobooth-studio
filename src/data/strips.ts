import type { FrameStyleId, QuickPreset, StripTemplateId } from '../types';

export interface StripSlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StripTemplate {
  id: StripTemplateId;
  name: string;
  shortName: string;
  filmCode: string;
  description: string;
  shotCount: number;
  cols: number;
  rows: number;
  /** High-resolution export canvas dimensions (px) */
  canvasWidth: number;
  canvasHeight: number;
  /** Slot aspect ratio (width / height) for viewfinder crop guide */
  slotAspect: number;
  slots: StripSlotRect[];
  /** Bounding area for bottom stamp, caption, and doodle pad */
  footerRect: StripSlotRect;
}

function buildGridSlots(
  canvasWidth: number,
  paddingX: number,
  paddingTop: number,
  gapX: number,
  gapY: number,
  cols: number,
  rows: number,
  slotHeight: number
): StripSlotRect[] {
  const usableW = canvasWidth - paddingX * 2 - gapX * (cols - 1);
  const slotWidth = Math.floor(usableW / cols);
  const slots: StripSlotRect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        x: paddingX + c * (slotWidth + gapX),
        y: paddingTop + r * (slotHeight + gapY),
        width: slotWidth,
        height: slotHeight,
      });
    }
  }
  return slots;
}

export const STRIP_TEMPLATES: StripTemplate[] = [
  {
    id: 'classic-1x4',
    name: 'Classic 1×4 Strip',
    shortName: '1×4 Classic',
    filmCode: 'STRIP-4 // ISO 400',
    description: '4 vertical frames + archival bottom stamp margin',
    shotCount: 4,
    cols: 1,
    rows: 4,
    canvasWidth: 640,
    canvasHeight: 1920,
    slotAspect: 560 / 385,
    slots: buildGridSlots(640, 40, 44, 0, 24, 1, 4, 385),
    footerRect: { x: 40, y: 1680, width: 560, height: 210 },
  },
  {
    id: 'trio-1x3',
    name: 'Trio 1×3 Strip',
    shortName: '1×3 Trio',
    filmCode: 'TRIO-3 // 120MM',
    description: '3 vertical frames with generous editorial cadence',
    shotCount: 3,
    cols: 1,
    rows: 3,
    canvasWidth: 640,
    canvasHeight: 1640,
    slotAspect: 560 / 420,
    slots: buildGridSlots(640, 40, 44, 0, 28, 1, 3, 420),
    footerRect: { x: 40, y: 1388, width: 560, height: 220 },
  },
  {
    id: 'duo-1x2',
    name: 'Duo 1×2 Note Strip',
    shortName: '1×2 Duo',
    filmCode: 'DUO-2 // NOTE',
    description: '2 vertical photos + expansive signature & note pad',
    shotCount: 2,
    cols: 1,
    rows: 2,
    canvasWidth: 640,
    canvasHeight: 1440,
    slotAspect: 560 / 455,
    slots: buildGridSlots(640, 40, 44, 0, 28, 1, 2, 455),
    footerRect: { x: 40, y: 1010, width: 560, height: 390 },
  },
  {
    id: 'postcard-2x2',
    name: 'Postcard 2×2 Grid',
    shortName: '2×2 Grid',
    filmCode: 'CARD-4 // 4×6 IN',
    description: '2×2 matte postcard layout for portraits & duos',
    shotCount: 4,
    cols: 2,
    rows: 2,
    canvasWidth: 1080,
    canvasHeight: 1360,
    slotAspect: 486 / 470,
    slots: buildGridSlots(1080, 44, 48, 20, 22, 2, 2, 470),
    footerRect: { x: 44, y: 1044, width: 992, height: 276 },
  },
  {
    id: 'contact-2x3',
    name: 'Contact Sheet 2×3',
    shortName: '2×3 Contact',
    filmCode: 'PROOF-6 // 35MM',
    description: '6-frame darkroom proof sheet with frame markers',
    shotCount: 6,
    cols: 2,
    rows: 3,
    canvasWidth: 1080,
    canvasHeight: 1640,
    slotAspect: 484 / 405,
    slots: buildGridSlots(1080, 46, 54, 20, 30, 2, 3, 405),
    footerRect: { x: 46, y: 1360, width: 988, height: 240 },
  },
  {
    id: 'polaroid-1x1',
    name: 'Polaroid 1×1 Instant',
    shortName: '1×1 Polaroid',
    filmCode: 'SX-70 // INSTANT',
    description: 'Single wide classic frame with signature chin',
    shotCount: 1,
    cols: 1,
    rows: 1,
    canvasWidth: 960,
    canvasHeight: 1180,
    slotAspect: 848 / 790,
    slots: buildGridSlots(960, 56, 56, 0, 0, 1, 1, 790),
    footerRect: { x: 56, y: 868, width: 848, height: 270 },
  },
];

export const STRIP_TEMPLATE_MAP: Record<StripTemplateId, StripTemplate> =
  STRIP_TEMPLATES.reduce(
    (acc, t) => {
      acc[t.id] = t;
      return acc;
    },
    {} as Record<StripTemplateId, StripTemplate>
  );

export interface FrameStyleSpec {
  id: FrameStyleId;
  name: string;
  shortName: string;
  swatchBg: string;
  swatchAccent: string;
  backgroundHex: string;
  /** Background color for the footer / DoodlePad area when it differs from main substrate */
  footerSurfaceHex: string;
  textColor: string;
  mutedTextColor: string;
  slotBorderColor: string;
  defaultInkColor: string;
  description: string;
}

export const FRAME_STYLES: FrameStyleSpec[] = [
  {
    id: 'white-matte',
    name: 'White Matte',
    shortName: 'Matte',
    swatchBg: '#FAF8F4',
    swatchAccent: '#D6D1C4',
    backgroundHex: '#FAF8F4',
    footerSurfaceHex: '#FAF8F4',
    textColor: '#181816',
    mutedTextColor: '#6E6A62',
    slotBorderColor: '#E2DDD2',
    defaultInkColor: '#181816',
    description: 'Archival cotton museum border',
  },
  {
    id: 'darkroom-black',
    name: 'Darkroom Black',
    shortName: 'Darkroom',
    swatchBg: '#161614',
    swatchAccent: '#363430',
    backgroundHex: '#161614',
    footerSurfaceHex: '#161614',
    textColor: '#F2EFE8',
    mutedTextColor: '#9A958B',
    slotBorderColor: '#2E2D2A',
    defaultInkColor: '#F5F2EB',
    description: 'Deep carbon print border with silver stamp',
  },
  {
    id: 'vintage-paper',
    name: 'Crumpled Vintage Paper',
    shortName: 'Vintage',
    swatchBg: '#E9DFC9',
    swatchAccent: '#C5B594',
    backgroundHex: '#EAE0CA',
    footerSurfaceHex: '#EAE0CA',
    textColor: '#3B2F22',
    mutedTextColor: '#7A6852',
    slotBorderColor: '#C9BA9B',
    defaultInkColor: '#3B2F22',
    description: 'Aged stock paper with subtle creases & fibers',
  },
  {
    id: 'film-35mm',
    name: '35mm Film Roll',
    shortName: '35mm Film',
    swatchBg: '#121211',
    swatchAccent: '#D97B1E',
    backgroundHex: '#121211',
    footerSurfaceHex: '#121211',
    textColor: '#E89B3C',
    mutedTextColor: '#A86E29',
    slotBorderColor: '#2A2825',
    defaultInkColor: '#E89B3C',
    description: 'Sprocket perforations with amber Kodak edge codes',
  },
  {
    id: 'gingham-grid',
    name: 'Gingham Grid',
    shortName: 'Gingham',
    swatchBg: '#F6EFE6',
    swatchAccent: '#C94A38',
    backgroundHex: '#F7F1E8',
    footerSurfaceHex: '#FAF6EF',
    textColor: '#2A211D',
    mutedTextColor: '#7D5C54',
    slotBorderColor: '#D6B7AE',
    defaultInkColor: '#8B261A',
    description: 'Tactile woven café check pattern in warm crimson',
  },
  {
    id: 'thermal-receipt',
    name: 'Thermal Receipt',
    shortName: 'Receipt',
    swatchBg: '#FAF9F5',
    swatchAccent: '#1F1E1C',
    backgroundHex: '#FAF9F5',
    footerSurfaceHex: '#FAF9F5',
    textColor: '#1D1D1B',
    mutedTextColor: '#66645E',
    slotBorderColor: '#CFCBC2',
    defaultInkColor: '#1D1D1B',
    description: 'Serrated thermal receipt paper with dot-matrix header & barcode',
  },
  {
    id: 'blueprint-cyanotype',
    name: 'Blueprint Cyanotype',
    shortName: 'Blueprint',
    swatchBg: '#1B365D',
    swatchAccent: '#DCE8F5',
    backgroundHex: '#1B365D',
    footerSurfaceHex: '#1B365D',
    textColor: '#F2F6FA',
    mutedTextColor: '#9CB6D4',
    slotBorderColor: 'rgba(255, 255, 255, 0.45)',
    defaultInkColor: '#F5F7FA',
    description: 'Prussian blue architectural grid with crosshair registration marks',
  },
  {
    id: 'kraft-cardboard',
    name: 'Kraft Cardboard',
    shortName: 'Kraft',
    swatchBg: '#B89778',
    swatchAccent: '#705238',
    backgroundHex: '#B89778',
    footerSurfaceHex: '#B89778',
    textColor: '#241911',
    mutedTextColor: '#543C29',
    slotBorderColor: '#8C6D50',
    defaultInkColor: '#241911',
    description: 'Recycled kraft board with wood fibers & rubber stamp box',
  },
  {
    id: 'vintage-newsprint',
    name: 'Vintage Newsprint',
    shortName: 'Newsprint',
    swatchBg: '#E5DEC9',
    swatchAccent: '#4A463E',
    backgroundHex: '#E5DEC9',
    footerSurfaceHex: '#E5DEC9',
    textColor: '#1F1D19',
    mutedTextColor: '#5C584E',
    slotBorderColor: '#3A3730',
    defaultInkColor: '#1F1D19',
    description: 'Broadsheet halftone stock with double-rule frame borders',
  },
  {
    id: 'film-120-medium',
    name: '120 Medium Format',
    shortName: '120 Film',
    swatchBg: '#141413',
    swatchAccent: '#E07A22',
    backgroundHex: '#141413',
    footerSurfaceHex: '#141413',
    textColor: '#E89B3C',
    mutedTextColor: '#B5792E',
    slotBorderColor: '#3A352E',
    defaultInkColor: '#F5F2EB',
    description: '120mm Portra 400 negative stock with sequential frame numbers',
  },
  {
    id: 'composition-notebook',
    name: 'Composition Notebook',
    shortName: 'Notebook',
    swatchBg: '#1A1A1A',
    swatchAccent: '#F4F3EF',
    backgroundHex: '#1A1A1A',
    footerSurfaceHex: '#FFFFFF',
    textColor: '#1A1A1A',
    mutedTextColor: '#5E5E5E',
    slotBorderColor: '#1A1A1A',
    defaultInkColor: '#1A1A1A',
    description: 'Classic marbled cover with ruled white label plaque',
  },
  {
    id: 'botanical-pressed',
    name: 'Botanical Pressed',
    shortName: 'Botanical',
    swatchBg: '#F4EFE6',
    swatchAccent: '#5E7858',
    backgroundHex: '#F4EFE6',
    footerSurfaceHex: '#F4EFE6',
    textColor: '#2B3328',
    mutedTextColor: '#677362',
    slotBorderColor: '#CFC8B8',
    defaultInkColor: '#2B3328',
    description: 'Ivory cotton rag paper with pressed fern & wildflower motifs',
  },
  {
    id: 'checkerboard-diner',
    name: '50s Diner Checkerboard',
    shortName: 'Diner Check',
    swatchBg: '#1C1C1C',
    swatchAccent: '#D9381E',
    backgroundHex: '#F2EFE9',
    footerSurfaceHex: '#F2EFE9',
    textColor: '#1C1C1C',
    mutedTextColor: '#6B675E',
    slotBorderColor: '#D9381E',
    defaultInkColor: '#1C1C1C',
    description: 'Ivory & charcoal checkerboard with crimson borders & plaque',
  },
  {
    id: 'graph-engineering-pad',
    name: 'Graph Engineering Pad',
    shortName: 'Graph Pad',
    swatchBg: '#F7F3D7',
    swatchAccent: '#2E7D5B',
    backgroundHex: '#F7F3D7',
    footerSurfaceHex: '#F7F3D7',
    textColor: '#1D2923',
    mutedTextColor: '#4E6B5D',
    slotBorderColor: '#2E7D5B',
    defaultInkColor: '#1D2923',
    description: 'Engineering yellow grid pad with double red margin rule',
  },
  {
    id: 'silver-gelatin',
    name: 'Darkroom Silver Gelatin',
    shortName: 'Silver Print',
    swatchBg: '#111110',
    swatchAccent: '#D8D4CA',
    backgroundHex: '#111110',
    footerSurfaceHex: '#111110',
    textColor: '#EAE8E2',
    mutedTextColor: '#9C9A93',
    slotBorderColor: '#D8D4CA',
    defaultInkColor: '#F5F2EB',
    description: 'Hand-coated darkroom paper with deckled brush emulsion edges',
  },
];

export const FRAME_STYLE_MAP: Record<FrameStyleId, FrameStyleSpec> =
  FRAME_STYLES.reduce(
    (acc, f) => {
      acc[f.id] = f;
      return acc;
    },
    {} as Record<FrameStyleId, FrameStyleSpec>
  );

export const QUICK_PRESETS: QuickPreset[] = [
  {
    id: 'preset-classic-booth',
    label: 'Classic Mall 1×4',
    filmCode: 'DISP-98',
    description: '4-shot vertical strip · 1998 Disposable · White Matte',
    templateId: 'classic-1x4',
    filterId: 'disposable-1998',
    arEffectId: 'none',
    frameStyle: 'white-matte',
  },
  {
    id: 'preset-noir-contact',
    label: 'Darkroom Proof 2×3',
    filmCode: 'NOIR-400',
    description: '6-frame contact sheet · Classic Noir · 35mm Film Roll',
    templateId: 'contact-2x3',
    filterId: 'classic-noir',
    arEffectId: 'round-wire',
    frameStyle: 'film-35mm',
  },
  {
    id: 'preset-y2k-duo',
    label: 'Y2K Cyber Duo',
    filmCode: 'Y2K-00',
    description: '2-shot note strip · Y2K Cyber Gloss · Tinted Shades',
    templateId: 'duo-1x2',
    filterId: 'y2k-cyber',
    arEffectId: 'y2k-shades',
    frameStyle: 'darkroom-black',
  },
  {
    id: 'preset-polaroid-sun',
    label: 'Instant SX-70',
    filmCode: 'POL-600',
    description: 'Single instant frame · Retro Polaroid · Vintage Paper',
    templateId: 'polaroid-1x1',
    filterId: 'retro-polaroid',
    arEffectId: 'cute-freckles',
    frameStyle: 'vintage-paper',
  },
];
