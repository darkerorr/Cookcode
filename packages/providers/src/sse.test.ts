import { describe, expect, it } from 'vitest';
import { parseSse } from './sse';

async function* from(parts: string[]) {
  for (const p of parts) yield p;
}
const collect = async (parts: string[]) => {
  const out = [];
  for await (const ev of parseSse(from(parts))) out.push(ev);
  return out;
};

describe('parseSse', () => {
  it('handles events split across arbitrary chunk boundaries', async () => {
    const events = await collect(['da', 'ta: {"a"', ':1}\n', '\ndata: two\r', '\n\r\n']);
    expect(events).toEqual([{ data: '{"a":1}' }, { data: 'two' }]);
  });
  it('ignores comments, joins multi-line data and keeps event names', async () => {
    const events = await collect([': OPENROUTER PROCESSING\n\nevent: message_start\ndata: l1\ndata: l2\n\n']);
    expect(events).toEqual([{ event: 'message_start', data: 'l1\nl2' }]);
  });
  it('flushes a final event without trailing blank line', async () => {
    expect(await collect(['data: last'])).toEqual([{ data: 'last' }]);
  });
});
