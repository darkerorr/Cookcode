import { describe, expect, it } from 'vitest';
import { BUILT_IN_THEMES, DEFAULT_PREFS, contrast, createCustomTheme, getBuiltInTheme, resolveTheme, sanitizePrefs } from './index';

const REQUIRED = ['cookcode', 'liquid-glass', 'frosted-glass', 'visionos', 'amoled', 'minimal-dark', 'minimal-light', 'aurora', 'cyberpunk', 'neon', 'crystal', 'obsidian'];

describe('built-in themes', () => {
  it('ships every requested theme with a unique id', () => {
    expect(BUILT_IN_THEMES.map(t => t.id).sort()).toEqual([...REQUIRED].sort());
  });

  it('themes differ by more than their accent colour', () => {
    const signature = (id: string) => {
      const t = getBuiltInTheme(id)!;
      return JSON.stringify([t.palette.bg, t.palette.surfaceAlpha, t.glass.blur, t.shape.radius, t.type.display, t.depth.glow]);
    };
    expect(new Set(REQUIRED.map(signature)).size).toBe(REQUIRED.length);
  });

  for (const theme of BUILT_IN_THEMES) {
    it(`${theme.id}: body text meets WCAG AA and muted text is readable`, () => {
      expect(contrast(theme.palette.text, theme.palette.bg)).toBeGreaterThanOrEqual(7);
      expect(contrast(theme.palette.textMuted, theme.palette.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.palette.textSubtle, theme.palette.bg)).toBeGreaterThanOrEqual(3);
    });
    it(`${theme.id}: accent buttons get readable labels`, () => {
      const vars = resolveTheme(theme, DEFAULT_PREFS).vars;
      expect(contrast(vars['--cc-accent']!, vars['--cc-accent-contrast']!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('design tokens', () => {
  it('exposes a type scale and a 4px spacing grid that follow user preferences', () => {
    const t = getBuiltInTheme('cookcode')!;
    const base = resolveTheme(t, DEFAULT_PREFS).vars;
    expect(base['--cc-text-base']).toBe('14.00px');
    expect(base['--cc-space-4']).toBe('16px');
    const big = resolveTheme(t, { ...DEFAULT_PREFS, fontScale: 1.1, density: 'compact' }).vars;
    expect(big['--cc-text-base']).toBe('15.40px');
    expect(big['--cc-space-4']).toBe('13.1px');
  });
  it('uses CookCode as the default theme', () => {
    expect(DEFAULT_PREFS.themeId).toBe('cookcode');
  });
});

describe('resolveTheme', () => {
  const glass = getBuiltInTheme('liquid-glass')!;
  it('applies user overrides', () => {
    const r = resolveTheme(glass, { ...DEFAULT_PREFS, accent: '#ff0000', blur: 0, radiusScale: 0.5, density: 'compact' });
    expect(r.vars['--cc-accent']).toBe('#ff0000');
    expect(r.vars['--cc-glass-filter']).toBe('none');
    expect(r.vars['--cc-radius-lg']).toBe('10px');
    expect(r.vars['--cc-control-height']).toBe('30px');
  });
  it('honours reduced motion from the system and from prefs', () => {
    expect(resolveTheme(glass, DEFAULT_PREFS, true)).toMatchObject({ reducedMotion: true });
    expect(resolveTheme(glass, { ...DEFAULT_PREFS, motion: 'full' }, true).reducedMotion).toBe(false);
    expect(resolveTheme(glass, { ...DEFAULT_PREFS, motion: 'off' }).vars['--cc-dur-base']).toBe('0ms');
  });
  it('skips the backdrop filter on opaque surfaces', () => {
    expect(resolveTheme(getBuiltInTheme('cookcode')!, DEFAULT_PREFS).vars['--cc-glass-filter']).toBe('none');
    expect(resolveTheme(getBuiltInTheme('cookcode')!, DEFAULT_PREFS).vars['--cc-chrome-filter']).toMatch(/blur/);
    expect(resolveTheme(getBuiltInTheme('liquid-glass')!, DEFAULT_PREFS).vars['--cc-glass-filter']).toMatch(/blur/);
  });
  it('opaque themes produce opaque surfaces', () => {
    expect(resolveTheme(getBuiltInTheme('amoled')!, DEFAULT_PREFS).vars['--cc-surface-1']).toMatch(/, 1\)$/);
  });
});

describe('custom themes and prefs', () => {
  it('ignores invalid colour overrides', () => {
    const t = createCustomTheme('c1', getBuiltInTheme('aurora')!, { name: 'Mien', palette: { accent: 'javascript:alert(1)', accent2: '#123456', surfaceAlpha: 4 } });
    expect(t.palette.accent).toBe(getBuiltInTheme('aurora')!.palette.accent);
    expect(t.palette.accent2).toBe('#123456');
    expect(t.palette.surfaceAlpha).toBe(1);
    expect(t.name).toBe('Mien');
  });
  it('sanitizes stored prefs', () => {
    expect(sanitizePrefs({ themeId: 'neon', blur: 999, density: 'huge', accent: 'red', fontScale: 3 }, DEFAULT_PREFS)).toEqual({
      ...DEFAULT_PREFS, themeId: 'neon', blur: 60, fontScale: 1.2,
    });
    expect(sanitizePrefs(null, DEFAULT_PREFS)).toBe(DEFAULT_PREFS);
  });
});
