/**
 * Incremental Server-Sent Events parser (WHATWG semantics, subset we need):
 * `data:` lines are joined with "\n", a blank line dispatches the event,
 * lines starting with ":" are comments (OpenRouter keep-alives), CR/LF/CRLF
 * are all valid line endings.
 */
export interface SseEvent {
  event?: string;
  data: string;
}

export async function* parseSse(chunks: AsyncIterable<string>): AsyncGenerator<SseEvent> {
  let buffer = '';
  let data: string[] = [];
  let event: string | undefined;

  const dispatch = (): SseEvent | undefined => {
    if (data.length === 0) {
      event = undefined;
      return undefined;
    }
    const out: SseEvent = { data: data.join('\n') };
    if (event !== undefined) out.event = event;
    data = [];
    event = undefined;
    return out;
  };

  const processLine = (line: string): SseEvent | undefined => {
    if (line === '') return dispatch();
    if (line.startsWith(':')) return undefined;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') data.push(value);
    else if (field === 'event') event = value;
    return undefined;
  };

  for await (const chunk of chunks) {
    buffer += chunk;
    let match: RegExpExecArray | null;
    const lineEnd = /\r\n|\r|\n/g;
    let consumed = 0;
    while ((match = lineEnd.exec(buffer)) !== null) {
      // A lone trailing "\r" may be the first half of "\r\n": wait for more input.
      if (match[0] === '\r' && match.index === buffer.length - 1) break;
      const line = buffer.slice(consumed, match.index);
      consumed = match.index + match[0].length;
      const ev = processLine(line);
      if (ev) yield ev;
    }
    buffer = buffer.slice(consumed);
  }
  if (buffer.length > 0) {
    const ev = processLine(buffer);
    if (ev) yield ev;
  }
  const last = dispatch();
  if (last) yield last;
}
