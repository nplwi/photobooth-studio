export type AppStage = 'entrance' | 'booth' | 'workbench' | 'export';

export type StripTemplateId =
  | 'classic-1x4'
  | 'trio-1x3'
  | 'duo-1x2'
  | 'postcard-2x2'
  | 'contact-2x3'
  | 'polaroid-1x1';

export type FrameStyleId =
  | 'white-matte'
  | 'darkroom-black'
  | 'vintage-paper'
  | 'film-35mm'
  | 'gingham-grid'
  | 'thermal-receipt'
  | 'blueprint-cyanotype'
  | 'kraft-cardboard'
  | 'vintage-newsprint'
  | 'film-120-medium'
  | 'composition-notebook'
  | 'botanical-pressed'
  | 'checkerboard-diner'
  | 'graph-engineering-pad'
  | 'silver-gelatin';

export type FilterId =
  | 'disposable-1998'
  | 'nostalgia-sepia'
  | 'retro-polaroid'
  | 'warm-sun-70s'
  | 'faded-memory'
  | 'classic-noir'
  | 'soft-silver'
  | 'dramatic-moody'
  | 'blue-hour'
  | 'y2k-cyber'
  | 'peach-pastel'
  | 'mint-fresh'
  | 'golden-hour'
  | 'tokyo-night'
  | 'crisp-studio';

export type ArEffectId =
  | 'none'
  | 'party-hat'
  | 'vintage-beret'
  | 'cowboy-hat'
  | 'bunny-ears'
  | 'halo-horns'
  | 'y2k-shades'
  | 'pixel-glasses'
  | 'cat-eye'
  | 'round-wire'
  | 'heart-glasses'
  | 'matte-lipstick'
  | 'igari-blush'
  | 'cute-freckles'
  | 'mini-tattoos'
  | 'comic-reactive';

export type CountdownDuration = 3 | 5 | 10;

export type SmoothingPreset = 'off' | 'balanced' | 'smooth';

export interface HeadPose3D {
  /** Horizontal head turn in radians */
  yaw: number;
  /** Vertical head tilt in radians */
  pitch: number;
  /** In-plane head roll in radians */
  roll: number;
  /** Whether pose was derived from MediaPipe 4x4 transformation matrix or 2D landmark heuristics */
  source: 'matrix' | 'heuristic';
}

export interface CapturedShot {
  id: string;
  slotIndex: number;
  /** Captured frame with AR overlay already baked in (before color filter for non-destructive darkroom editing) */
  rawDataUrl: string;
  /** Preview data URL with shot's active color filter applied */
  previewDataUrl: string;
  /** 1.5s pre-shutter motion frames (JPEG data URLs) for Live Strip animated GIF / WebM */
  motionFrames: string[];
  filterId: FilterId;
  arEffectId: ArEffectId;
  timestamp: number;
}

export interface DoodleStroke {
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
}

export interface StripConfig {
  templateId: StripTemplateId;
  frameStyle: FrameStyleId;
  /** 'per-shot' preserves each shot's individual filter; otherwise overrides all shots */
  globalFilterId: FilterId | 'per-shot';
  caption: string;
  footerImprint: string;
  showDateStamp: boolean;
  dateText: string;
  doodleStrokes: DoodleStroke[];
}

export interface QuickPreset {
  id: string;
  label: string;
  filmCode: string;
  description: string;
  templateId: StripTemplateId;
  filterId: FilterId;
  arEffectId: ArEffectId;
  frameStyle: FrameStyleId;
}
