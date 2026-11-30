import { describe, expect, it } from 'vitest';
import type { ProtocolId } from '@cookcode/shared';
import { createProviderConfig } from './factory';
import { getAdapter } from './registry';
import { previewEndpoints } from './endpoints';
import { MockTransport } from './testing';

const cases: Array<[ProtocolId, string]> = [
  ['openai-compatible', 'https://api.example.com/v1'],
  ['anthropic', 'https://api.example.com/v1/'],
  ['gemini', 'https://api.example.com/v1beta'],
];

describe('previewEndpoints', () => {
  for (const [protocol, baseUrl] of cases) {
    it(`matches the URLs the ${protocol} adapter really calls`, async () => {
      const provider = createProviderConfig({ name: 'x', protocol, baseUrl, authScheme: 'bearer', discovery: { mode: 'auto' } });
      const transport = new MockTransport([]);
      const adapter = getAdapter(protocol);
      await adapter.listModels({ provider, transport }).catch(() => undefined);
      const stream = adapter.streamMessage({ provider, transport }, { model: 'm-1', messages: [{ role: 'user', content: 'hi' }] });
      try {
        for await (const _ of stream) break;
      } catch {
        /* 404 from the mock is expected */
      }
      const preview = previewEndpoints(protocol, provider.baseUrl);
      const urls = transport.calls.map(c => c.url.split('?')[0]);
      expect(urls[0]).toBe(preview.models.split('?')[0]);
      expect(urls[urls.length - 1]).toBe(preview.chat.replace('{model}', 'm-1').split('?')[0]);
    });
  }

  it('honours a custom discovery path', () => {
    expect(previewEndpoints('openai-compatible', 'https://h.example/api', 'v2/list').models).toBe('https://h.example/api/v2/list');
  });
});
