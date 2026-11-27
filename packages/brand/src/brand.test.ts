import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROVIDER_PRESETS } from '../../providers/src/presets';
import { PROVIDER_BRANDS, brandForModel, getProviderBrand, initialsOf } from './index';

const assetsDir = join(import.meta.dirname, '..', 'assets');

describe('provider brand registry', () => {
  it('covers every provider preset', () => {
    for (const p of PROVIDER_PRESETS) expect(getProviderBrand(p.id), p.id).toBeDefined();
  });

  it('points only at bundled files that exist', () => {
    for (const b of Object.values(PROVIDER_BRANDS)) {
      if (!b.logo) {
        expect(b.unavailableReason, b.id).toBeTruthy();
        continue;
      }
      for (const url of [b.logo.onLight, b.logo.onDark]) expect(existsSync(fileURLToPath(url)), url).toBe(true);
      expect(b.logo.source).toMatch(/https:\/\//);
    }
  });

  it('ships no active or external content in SVG logos', () => {
    for (const f of readdirSync(assetsDir).filter(f => f.endsWith('.svg'))) {
      const svg = readFileSync(join(assetsDir, f), 'utf8');
      expect(svg, f).not.toMatch(/<script|\son[a-z]+\s*=|javascript:|<foreignObject|href="https?:|@import|url\(https?:/i);
    }
  });

  it('every bundled file is referenced', () => {
    const used = new Set(Object.values(PROVIDER_BRANDS).flatMap(b => (b.logo ? [b.logo.onLight, b.logo.onDark] : [])).map(u => fileURLToPath(u).split('/').pop()));
    for (const f of readdirSync(assetsDir)) expect(used.has(f), f).toBe(true);
  });

  it('maps model families to official brands only', () => {
    expect(brandForModel('anthropic/claude-x')?.id).toBe('anthropic');
    expect(brandForModel('gpt-x')?.id).toBe('openai');
    expect(brandForModel('meta-llama/Llama-3')).toBeUndefined();
    expect(initialsOf('NVIDIA NIM')).toBe('NN');
    expect(initialsOf('Cohere')).toBe('CO');
  });
});
