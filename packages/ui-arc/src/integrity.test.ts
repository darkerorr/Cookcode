import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Arc sources must stay identical to the published registry items (MIT).
// To update a component, fetch the new registry JSON and regenerate sources.sha256.
const dir = import.meta.dirname;
const manifest = readFileSync(join(dir, 'sources.sha256'), 'utf8').trim().split('\n');

describe('Arc UI sources', () => {
  it('lists every vendored file', () => {
    expect(manifest.length).toBe(16);
  });
  for (const line of manifest) {
    const [hash, file] = line.split(/\s+/) as [string, string];
    it(`${file} is unchanged`, () => {
      const actual = createHash('sha256').update(readFileSync(join(dir, 'arc', file))).digest('hex');
      expect(actual).toBe(hash);
    });
  }
});
