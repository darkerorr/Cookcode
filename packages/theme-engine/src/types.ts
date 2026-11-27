export type ColorScheme = 'dark' | 'light';

export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
  scheme: ColorScheme;
  palette: {
    /** Solid base colour behind everything (also the window background). */
    bg: string;
    /** CSS background painted under the app: gradients, glows. */
    backdrop: string;
    /** Base colour of panels; transparency comes from `surfaceAlpha`. */
    surface: string;
    surfaceAlpha: number;
    border: string;
    borderAlpha: number;
    text: string;
    textMuted: string;
    textSubtle: string;
    accent: string;
    accent2: string;
    danger: string;
    warning: string;
    success: string;
  };
  glass: {
    /** Backdrop blur in px (0 disables glass). */
    blur: number;
    /** Backdrop saturation in %. */
    saturate: number;
    /** Strength of the top inner highlight that sells "glass", 0..1. */
    specular: number;
    /** Film-grain overlay opacity, 0..1. */
    noise: number;
  };
  shape: { radius: number; borderWidth: number };
  depth: { shadowColor: string; shadowStrength: number; glow: number };
  type: { sans: string; display: string; mono: string; displayWeight: number; displayTracking: string };
  motion: { scale: number; ease: string; spring: string };
  /** Hints for decorative components (e.g. ElectricBorder on highlighted cards). */
  effects: { electric: boolean; electricColor?: string };
}

export type Density = 'compact' | 'comfortable' | 'spacious';
export type MotionPreference = 'system' | 'full' | 'reduced' | 'off';

export interface AppearancePrefs {
  themeId: string;
  /** Accent override (hex) or null for the theme's own. */
  accent: string | null;
  /** Surface opacity override 0.2..1, or null for the theme default. */
  surfaceOpacity: number | null;
  /** Blur override in px 0..60, or null for the theme default. */
  blur: number | null;
  /** Multiplier applied to corner radii, 0.4..1.6. */
  radiusScale: number;
  density: Density;
  motion: MotionPreference;
  /** Multiplier applied to the base font size, 0.85..1.2. */
  fontScale: number;
}

export const DEFAULT_PREFS: AppearancePrefs = {
  themeId: 'liquid-glass',
  accent: null,
  surfaceOpacity: null,
  blur: null,
  radiusScale: 1,
  density: 'comfortable',
  motion: 'system',
  fontScale: 1,
};

/** Partial palette/glass/shape overrides stored for user-made themes. */
export interface CustomThemeOverrides {
  name?: string;
  palette?: Partial<ThemeDefinition['palette']>;
  glass?: Partial<ThemeDefinition['glass']>;
  shape?: Partial<ThemeDefinition['shape']>;
  depth?: Partial<ThemeDefinition['depth']>;
}
