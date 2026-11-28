import { describe, expect, it } from 'vitest';
import { diffLines, normalizeRelPath, unifiedDiff, MemoryWorkspace } from './index';

const apply = (before: string, ops: ReturnType<typeof diffLines>['ops']) => ops.filter(o => o.kind !== 'del').map(o => o.text).join('\n');

describe('diffLines', () => {
  const cases: Array<[string, string]> = [
    ['', ''],
    ['', 'a\nb'],
    ['a\nb', ''],
    ['a\nb\nc', 'a\nb\nc'],
    ['a\nb\nc', 'a\nx\nc'],
    ['a\nb\nc\nd\ne', 'b\nc\nX\ne\nf'],
    ['x\ny\nz', 'z\ny\nx'],
  ];
  for (const [a, b] of cases) {
    it(`rebuilds the target from ${JSON.stringify(a)} → ${JSON.stringify(b)}`, () => {
      const d = diffLines(a, b);
      expect(apply(a, d.ops)).toBe(b);
      expect(d.ops.filter(o => o.kind !== 'add').map(o => o.text).join('\n')).toBe(a);
    });
  }
  it('counts minimal edits', () => {
    expect(diffLines('a\nb\nc', 'a\nx\nc')).toMatchObject({ added: 1, removed: 1 });
    expect(diffLines('a\nb', 'a\nb\nc')).toMatchObject({ added: 1, removed: 0 });
  });
});

describe('unifiedDiff', () => {
  it('produces hunks with correct headers', () => {
    const before = Array.from({ length: 20 }, (_, i) => `l${i + 1}`).join('\n');
    const after = before.replace('l3', 'L3').replace('l18', 'L18');
    const text = unifiedDiff('f.ts', before, after, 2);
    expect(text.split('\n').filter(l => l.startsWith('@@'))).toEqual(['@@ -1,5 +1,5 @@', '@@ -16,5 +16,5 @@']);
    expect(text).toContain('-l3\n+L3');
    expect(unifiedDiff('f.ts', 'same', 'same')).toBe('');
    expect(unifiedDiff('new.ts', '', 'a\nb')).toContain('@@ -0,0 +1,2 @@');
  });
});

describe('paths', () => {
  it('mirrors native path rules', () => {
    expect(normalizeRelPath('./src//a.ts')).toBe('src/a.ts');
    for (const bad of ['../x', '/etc/passwd', 'C:\\win', 'a/../../b', '']) expect(() => normalizeRelPath(bad), bad).toThrow();
  });
});

describe('MemoryWorkspace (test double)', () => {
  it('lists, reads and applies with concurrency checks', async () => {
    const ws = new MemoryWorkspace({ 'src/a.ts': 'A', 'README.md': 'R' });
    expect((await ws.list('w', '')).entries.map(e => [e.name, e.kind]).sort()).toEqual([['README.md', 'file'], ['src', 'dir']]);
    await expect(ws.applyChanges('w', [{ path: 'src/a.ts', action: 'modify', content: 'B', expected: 'stale' }], 's')).rejects.toThrow(/changé/);
    await ws.applyChanges('w', [{ path: 'src/a.ts', action: 'modify', content: 'B', expected: 'A' }], 's');
    expect((await ws.read('w', 'src/a.ts')).content).toBe('B');
  });
});
