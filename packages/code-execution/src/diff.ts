/**
 * Line diff (Myers, O(ND)) used to summarise and render proposed changes.
 */
export type DiffOp = { kind: 'eq' | 'add' | 'del'; text: string };

export interface LineDiff {
  ops: DiffOp[];
  added: number;
  removed: number;
}

export const splitLines = (s: string): string[] => (s === '' ? [] : s.replace(/\r\n/g, '\n').split('\n'));

export function diffLines(before: string, after: string): LineDiff {
  const a = splitLines(before);
  const b = splitLines(after);
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const v = new Map<number, number>([[1, 0]]);
  const trace: Array<Map<number, number>> = [];
  outer: for (let d = 0; d <= max; d++) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? (v.get(k + 1) ?? 0) : (v.get(k - 1) ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v.set(k, x);
      if (x >= n && y >= m) break outer;
    }
  }
  // Backtrack.
  const ops: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
    const vd = trace[d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && (vd.get(k - 1) ?? -1) < (vd.get(k + 1) ?? -1)) ? k + 1 : k - 1;
    const prevX = vd.get(prevK) ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ kind: 'eq', text: a[x - 1]! });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === prevX) ops.push({ kind: 'add', text: b[y - 1]! });
      else ops.push({ kind: 'del', text: a[x - 1]! });
    }
    x = prevX;
    y = prevY;
  }
  ops.reverse();
  return { ops, added: ops.filter(o => o.kind === 'add').length, removed: ops.filter(o => o.kind === 'del').length };
}

/** Unified diff text (for logs and for sending results back to the model). */
export function unifiedDiff(path: string, before: string, after: string, context = 3): string {
  const { ops } = diffLines(before, after);
  const changed = ops.map((o, i) => (o.kind === 'eq' ? -1 : i)).filter(i => i >= 0);
  if (changed.length === 0) return '';
  // Line numbers of each op in the old (a) and new (b) file, 1-based.
  const aNo: number[] = [];
  const bNo: number[] = [];
  let a = 1;
  let b = 1;
  for (const o of ops) {
    aNo.push(a);
    bNo.push(b);
    if (o.kind !== 'add') a++;
    if (o.kind !== 'del') b++;
  }
  // Group changed indexes into hunks separated by more than 2*context unchanged lines.
  const hunks: Array<[number, number]> = [];
  for (const i of changed) {
    const last = hunks[hunks.length - 1];
    if (last && i - last[1] <= context * 2 + 1) last[1] = i;
    else hunks.push([i, i]);
  }
  const out = [`--- a/${path}`, `+++ b/${path}`];
  for (const [first, lastChanged] of hunks) {
    const from = Math.max(0, first - context);
    const to = Math.min(ops.length - 1, lastChanged + context);
    const slice = ops.slice(from, to + 1);
    const aCount = slice.filter(o => o.kind !== 'add').length;
    const bCount = slice.filter(o => o.kind !== 'del').length;
    const aStart = aCount === 0 ? aNo[from]! - 1 : aNo[from]!;
    const bStart = bCount === 0 ? bNo[from]! - 1 : bNo[from]!;
    out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const o of slice) out.push(`${o.kind === 'add' ? '+' : o.kind === 'del' ? '-' : ' '}${o.text}`);
  }
  return out.join('\n');
}

/** Mirrors the native rule: relative, forward slashes, no `..`, not absolute. */
export function normalizeRelPath(input: string): string {
  const p = input.replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!p || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) throw new Error(`Chemin refusé : « ${input} » doit être relatif au projet.`);
  const parts = p.split('/').filter(seg => seg !== '' && seg !== '.');
  if (parts.some(seg => seg === '..')) throw new Error(`Chemin refusé : « ${input} » sort du projet.`);
  return parts.join('/');
}
