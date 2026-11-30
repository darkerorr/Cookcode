import { describe, expect, it } from 'vitest';
import { parseDiagnostics } from './diagnostics';

describe('parseDiagnostics', () => {
  it('reads tsc output (with ANSI colours)', () => {
    const out = "\u001b[96msrc/a.ts\u001b[0m(12,5): error TS2345: Argument of type 'string' is not assignable.\nFound 1 error.";
    expect(parseDiagnostics(out)).toEqual([{ path: 'src/a.ts', line: 12, column: 5, severity: 'error', code: 'TS2345', message: "Argument of type 'string' is not assignable." }]);
  });

  it('reads rustc / cargo output and drops summaries without location', () => {
    const out = ['error[E0308]: mismatched types', '  --> src/main.rs:4:18', '   |', 'warning: unused variable: `x`', ' --> src/lib.rs:2:9', 'warning: 1 warning emitted'].join('\n');
    expect(parseDiagnostics(out)).toEqual([
      { path: 'src/main.rs', line: 4, column: 18, severity: 'error', code: 'E0308', message: 'mismatched types' },
      { path: 'src/lib.rs', line: 2, column: 9, severity: 'warning', message: 'unused variable: `x`' },
    ]);
  });

  it('reads gcc/clang and eslint unix lines', () => {
    const out = 'main.c:3:10: fatal error: foo.h: No such file or directory\n/home/u/p/a.js:1:7: warning: x is unused [no-unused-vars]';
    const d = parseDiagnostics(out);
    expect(d[0]).toMatchObject({ path: 'main.c', line: 3, column: 10, severity: 'error', message: 'foo.h: No such file or directory' });
    expect(d[1]).toMatchObject({ path: '/home/u/p/a.js', line: 1, severity: 'warning' });
  });

  it('reads eslint stylish blocks', () => {
    const out = ['/repo/src/a.js', '  1:7   error    "x" is assigned a value but never used  no-unused-vars', '  4:1   warning  Unexpected console statement          no-console', '', '✖ 2 problems'].join('\n');
    expect(parseDiagnostics(out)).toEqual([
      { path: '/repo/src/a.js', line: 1, column: 7, severity: 'error', message: '"x" is assigned a value but never used', code: 'no-unused-vars' },
      { path: '/repo/src/a.js', line: 4, column: 1, severity: 'warning', message: 'Unexpected console statement', code: 'no-console' },
    ]);
  });

  it('ignores ordinary output and deduplicates', () => {
    expect(parseDiagnostics('All tests passed\nDone in 2s')).toEqual([]);
    expect(parseDiagnostics('a.ts(1,1): error TS1: x\na.ts(1,1): error TS1: x')).toHaveLength(1);
  });
});
