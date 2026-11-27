import { isHexColor, mix, readableOn, rgba } from './color';
import type { AppearancePrefs, CustomThemeOverrides, Density, ThemeDefinition } from './types';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const DENSITY: Record<Density, { control: number; space: number }> = {
  compact: { control: 30, space: 0.82 },
  comfortable: { control: 36, space: 1 },
  spacious: { control: 42, space: 1.18 },
};

const TYPE_SCALE: Record<string, number> = { xs: 11.5, sm: 12.5, base: 14, md: 15, lg: 17, xl: 20, '2xl': 24, '3xl': 30 };

function typeScale(scale: number): Record<string, string> {
  return Object.fromEntries(Object.entries(TYPE_SCALE).map(([k, v]) => [`--cc-text-${k}`, `${(v * scale).toFixed(2)}px`]));
}

const SPACE_STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16];

function spaceScale(density: number): Record<string, string> {
  return Object.fromEntries(SPACE_STEPS.map(n => [`--cc-space-${n}`, `${Math.round(n * 4 * density * 10) / 10}px`]));
}

/** Builds a user theme from a built-in base plus validated overrides. */
export function createCustomTheme(id: string, base: ThemeDefinition, overrides: CustomThemeOverrides): ThemeDefinition {
  const palette = { ...base.palette };
  for (const [key, value] of Object.entries(overrides.palette ?? {})) {
    const k = key as keyof ThemeDefinition['palette'];
    if (typeof value === 'number' && (k === 'surfaceAlpha' || k === 'borderAlpha')) palette[k] = clamp(value, 0, 1);
    else if (typeof value === 'string' && k !== 'surfaceAlpha' && k !== 'borderAlpha') {
      if (k === 'backdrop' || isHexColor(value)) (palette as Record<string, string | number>)[k] = value;
    }
  }
  return {
    ...base,
    id,
    name: overrides.name?.trim() || `${base.name} (perso)`,
    description: `Thème personnalisé basé sur ${base.name}.`,
    palette,
    glass: { ...base.glass, ...overrides.glass },
    shape: { ...base.shape, ...overrides.shape },
    depth: { ...base.depth, ...overrides.depth },
  };
}

export interface ResolvedTheme {
  id: string;
  scheme: ThemeDefinition['scheme'];
  vars: Record<string, string>;
  reducedMotion: boolean;
}

/**
 * Turns a theme + user preferences into CSS custom properties (`--cc-*`).
 * `systemReducedMotion` is the current value of `prefers-reduced-motion`.
 */
export function resolveTheme(theme: ThemeDefinition, prefs: AppearancePrefs, systemReducedMotion = false): ResolvedTheme {
  const p = theme.palette;
  const accent = prefs.accent && isHexColor(prefs.accent) ? prefs.accent : p.accent;
  const surfaceAlpha = prefs.surfaceOpacity === null ? p.surfaceAlpha : clamp(prefs.surfaceOpacity, 0.2, 1);
  const blur = prefs.blur === null ? theme.glass.blur : clamp(prefs.blur, 0, 60);
  const radius = theme.shape.radius * clamp(prefs.radiusScale, 0.4, 1.6);
  const density = DENSITY[prefs.density] ?? DENSITY.comfortable;
  const reducedMotion = prefs.motion === 'off' || prefs.motion === 'reduced' || (prefs.motion === 'system' && systemReducedMotion);
  const motionScale = prefs.motion === 'off' ? 0 : reducedMotion ? 0.01 : theme.motion.scale;
  const dark = theme.scheme === 'dark';
  const step = dark ? 0.05 : 0.18;
  const opaque = surfaceAlpha >= 0.999;
  const raise = (n: number) => (opaque ? mix(p.surface, dark ? '#ffffff' : '#000000', n * (dark ? 0.035 : 0.025)) : p.surface);
  const surf = (n: number) => rgba(raise(n), opaque ? 1 : clamp(surfaceAlpha + n * step, 0, 1));
  const shadow = (y: number, b: number, a: number) => `0 ${y}px ${b}px ${rgba(theme.depth.shadowColor, a * theme.depth.shadowStrength)}`;
  const ms = (base: number) => `${Math.round(base * motionScale)}ms`;

  const vars: Record<string, string> = {
    '--cc-bg': p.bg,
    '--cc-backdrop': p.backdrop,
    '--cc-surface-1': surf(0),
    '--cc-surface-2': surf(1),
    '--cc-surface-3': surf(2),
    '--cc-surface-solid': mix(p.bg, p.surface, dark ? 0.18 : 0.9),
    '--cc-overlay': rgba(dark ? '#000000' : '#0f172a', dark ? 0.55 : 0.28),
    '--cc-border': rgba(p.border, p.borderAlpha),
    '--cc-border-strong': rgba(p.border, clamp(p.borderAlpha * 1.9, 0, 1)),
    '--cc-text': p.text,
    '--cc-text-muted': p.textMuted,
    '--cc-text-subtle': p.textSubtle,
    '--cc-accent': accent,
    '--cc-accent-2': p.accent2,
    '--cc-accent-contrast': readableOn(accent),
    '--cc-accent-soft': rgba(accent, dark ? 0.16 : 0.12),
    '--cc-accent-ring': rgba(accent, 0.55),
    '--cc-danger': p.danger,
    '--cc-danger-soft': rgba(p.danger, 0.14),
    '--cc-warning': p.warning,
    '--cc-warning-soft': rgba(p.warning, 0.14),
    '--cc-success': p.success,
    '--cc-success-soft': rgba(p.success, 0.14),
    '--cc-selection': rgba(accent, 0.3),
    '--cc-blur': `${blur}px`,
    '--cc-saturate': `${theme.glass.saturate}%`,
    // Blur only where it can be seen: opaque surfaces skip the (costly) backdrop filter.
    '--cc-glass-filter': blur > 0 && !opaque ? `blur(${blur}px) saturate(${theme.glass.saturate}%)` : 'none',
    '--cc-specular': theme.glass.specular > 0
      ? `inset 0 1px 0 ${rgba('#ffffff', theme.glass.specular * (dark ? 0.35 : 0.9))}, inset 0 0 0 1px ${rgba('#ffffff', theme.glass.specular * 0.06)}`
      : 'inset 0 0 0 0 transparent',
    '--cc-noise-opacity': String(theme.glass.noise),
    '--cc-radius-sm': `${Math.round(radius * 0.45)}px`,
    '--cc-radius-md': `${Math.round(radius * 0.7)}px`,
    '--cc-radius-lg': `${Math.round(radius)}px`,
    '--cc-radius-xl': `${Math.round(radius * 1.4)}px`,
    '--cc-border-width': `${theme.shape.borderWidth}px`,
    '--cc-shadow-sm': shadow(1, 3, 0.5),
    '--cc-shadow-md': `${shadow(8, 24, 0.6)}, ${shadow(2, 6, 0.4)}`,
    '--cc-shadow-lg': `${shadow(24, 64, 0.8)}, ${shadow(6, 16, 0.5)}`,
    '--cc-glow': theme.depth.glow > 0 ? `0 0 ${Math.round(28 * theme.depth.glow)}px ${rgba(accent, 0.45 * theme.depth.glow)}` : 'none',
    '--cc-font-sans': theme.type.sans,
    '--cc-font-display': theme.type.display,
    '--cc-font-mono': theme.type.mono,
    '--cc-display-weight': String(theme.type.displayWeight),
    '--cc-display-tracking': theme.type.displayTracking,
    '--cc-font-size': `${(14 * clamp(prefs.fontScale, 0.85, 1.2)).toFixed(2)}px`,
    // Type scale (px at 100 %, scaled by the user's font size preference).
    ...typeScale(clamp(prefs.fontScale, 0.85, 1.2)),
    // 4 px spacing grid, scaled by density.
    ...spaceScale(density.space),
    '--cc-weight-regular': '420',
    '--cc-weight-medium': '520',
    '--cc-weight-semibold': '600',
    '--cc-leading-tight': '1.2',
    '--cc-leading-body': '1.55',
    '--cc-hover': rgba(dark ? '#ffffff' : '#0a0a0a', dark ? 0.045 : 0.04),
    '--cc-pressed': rgba(dark ? '#ffffff' : '#0a0a0a', dark ? 0.08 : 0.07),
    '--cc-disabled-opacity': '0.45',
    // Chrome = navigation and floating surfaces: the only places that use glass.
    '--cc-chrome-bg': blur > 0 ? rgba(mix(p.bg, p.surface, 0.6), dark ? 0.72 : 0.7) : mix(p.bg, p.surface, dark ? 0.5 : 0.85),
    '--cc-chrome-filter': blur > 0 ? `blur(${Math.max(blur, 16)}px) saturate(${theme.glass.saturate}%)` : 'none',
    '--cc-control-height': `${density.control}px`,
    '--cc-space': String(density.space),
    '--cc-ease': theme.motion.ease,
    '--cc-spring': theme.motion.spring,
    '--cc-dur-fast': ms(120),
    '--cc-dur-base': ms(220),
    '--cc-dur-slow': ms(420),
  };
  return { id: theme.id, scheme: theme.scheme, vars, reducedMotion };
}

/** Applies a resolved theme to a root element (usually `document.documentElement`). */
export function applyTheme(root: HTMLElement, resolved: ResolvedTheme): void {
  for (const [k, v] of Object.entries(resolved.vars)) root.style.setProperty(k, v);
  root.dataset.theme = resolved.id;
  root.dataset.scheme = resolved.scheme;
  root.dataset.motion = resolved.reducedMotion ? 'reduced' : 'full';
  root.style.colorScheme = resolved.scheme;
}

/** Normalizes stored preferences (unknown keys dropped, ranges clamped). */
export function sanitizePrefs(input: unknown, fallback: AppearancePrefs): AppearancePrefs {
  if (typeof input !== 'object' || input === null) return fallback;
  const o = input as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : d);
  const nullableNum = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : null);
  return {
    themeId: typeof o.themeId === 'string' ? o.themeId : fallback.themeId,
    accent: typeof o.accent === 'string' && isHexColor(o.accent) ? o.accent : null,
    surfaceOpacity: nullableNum(o.surfaceOpacity, 0.2, 1),
    blur: nullableNum(o.blur, 0, 60),
    radiusScale: num(o.radiusScale, 0.4, 1.6, fallback.radiusScale),
    density: o.density === 'compact' || o.density === 'spacious' || o.density === 'comfortable' ? o.density : fallback.density,
    motion: o.motion === 'full' || o.motion === 'reduced' || o.motion === 'off' || o.motion === 'system' ? o.motion : fallback.motion,
    fontScale: num(o.fontScale, 0.85, 1.2, fallback.fontScale),
  };
}
