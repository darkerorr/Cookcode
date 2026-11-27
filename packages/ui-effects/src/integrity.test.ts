import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const source = readFileSync(join(root, 'cookcode.txt'), 'utf8');
const dir = join(import.meta.dirname);

describe('React Bits sources', () => {
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(f => /\.(jsx|css)$/.test(f));
  it('ships the four components', () => {
    expect(files.filter(f => f.endsWith('.jsx')).sort()).toEqual(
      ['DepthText/DepthText.jsx', 'ElectricBorder/ElectricBorder.jsx', 'LogoLoop/LogoLoop.jsx', 'OrbitImages/OrbitImages.jsx'],
    );
  });
  for (const f of files) {
    it(`${f} is identical to cookcode.txt`, () => {
      expect(source.includes(readFileSync(join(dir, f), 'utf8'))).toBe(true);
    });
  }
});
