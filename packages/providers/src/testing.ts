import type { Transport, TransportRequest, TransportResponse } from './transport';

export interface MockRoute {
  match: (req: TransportRequest) => boolean;
  status?: number;
  headers?: Record<string, string>;
  /** Body, or chunks emitted one by one to simulate streaming. */
  body: string | string[];
}

async function* chunks(parts: string[], signal?: AbortSignal): AsyncGenerator<string> {
  for (const part of parts) {
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    await Promise.resolve();
    yield part;
  }
}

/** In-memory transport used by tests and by the UI's offline preview. */
export class MockTransport implements Transport {
  readonly calls: TransportRequest[] = [];
  constructor(private readonly routes: MockRoute[]) {}

  async request(req: TransportRequest): Promise<TransportResponse> {
    this.calls.push(req);
    const route = this.routes.find(r => r.match(req));
    if (!route) return { status: 404, headers: {}, body: chunks(['{"error":{"message":"no mock route"}}']) };
    const parts = typeof route.body === 'string' ? [route.body] : route.body;
    return { status: route.status ?? 200, headers: route.headers ?? {}, body: chunks(parts, req.signal) };
  }
}
