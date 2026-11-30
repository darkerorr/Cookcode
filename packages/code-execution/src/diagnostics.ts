/** A problem reported by a compiler, linter or test runner in command output. */
export interface Diagnostic {
  path: string;
  line: number;
  column?: number;
  severity: 'error' | 'warning';
  message: string;
  code?: string;
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

const TSC = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s*(.+)$/;
const GNU = /^([^\s:][^:]*?):(\d+):(\d+):\s*(?:fatal\s+)?(error|warning)(?:\[([^\]]+)\])?:\s*(.+)$/i;
const RUST_HEAD = /^(error|warning)(?:\[(\w+)\])?:\s*(.+)$/;
const RUST_LOC = /^\s*-->\s*(.+?):(\d+):(\d+)\s*$/;
const STYLISH_ROW = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s{2,}([\w@/-]+))?\s*$/;
const PATHLIKE = /^(?:[A-Za-z]:)?[^\s:]*[/\\.][^\s]*$/;

/**
 * Extracts diagnostics from command output in the common formats
 * (tsc, rustc/cargo, gcc/clang, ESLint "unix" and "stylish").
 * Nothing is inferred: a line that matches no format is ignored.
 */
export function parseDiagnostics(output: string, limit = 500): Diagnostic[] {
  const out: Diagnostic[] = [];
  const seen = new Set<string>();
  const push = (d: Diagnostic) => {
    const key = `${d.path}:${d.line}:${d.column ?? ''}:${d.message}`;
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push(d);
  };
  let rust: { severity: Diagnostic['severity']; code?: string; message: string } | null = null;
  let stylishFile: string | null = null;

  for (const raw of output.replace(ANSI, '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m: RegExpExecArray | null;
    if ((m = TSC.exec(line.trim()))) {
      push({ path: m[1]!, line: +m[2]!, column: +m[3]!, severity: m[4] as Diagnostic['severity'], code: m[5]!, message: m[6]! });
      rust = null;
      continue;
    }
    if ((m = RUST_HEAD.exec(line))) {
      // "warning: 3 warnings emitted" and similar summaries carry no location; they are dropped when no --> follows.
      rust = { severity: m[1] as Diagnostic['severity'], ...(m[2] && { code: m[2] }), message: m[3]! };
      continue;
    }
    if (rust && (m = RUST_LOC.exec(line))) {
      push({ path: m[1]!, line: +m[2]!, column: +m[3]!, severity: rust.severity, message: rust.message, ...(rust.code && { code: rust.code }) });
      rust = null;
      continue;
    }
    if ((m = GNU.exec(line.trim()))) {
      push({ path: m[1]!, line: +m[2]!, column: +m[3]!, severity: m[4]!.toLowerCase() as Diagnostic['severity'], message: m[6]!, ...(m[5] && { code: m[5] }) });
      continue;
    }
    if (stylishFile && (m = STYLISH_ROW.exec(line))) {
      push({ path: stylishFile, line: +m[1]!, column: +m[2]!, severity: m[3] as Diagnostic['severity'], message: m[4]!, ...(m[5] && { code: m[5] }) });
      continue;
    }
    if (line && !/^\s/.test(line) && PATHLIKE.test(line)) stylishFile = line;
  }
  return out;
}
