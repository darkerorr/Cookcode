import type { SqlExecutor } from '../executor';
import { optNum, optStr } from '../json';

export type ActivitySource = 'local' | 'github' | 'ai' | 'provider';

export interface ActivityEvent {
  id: number;
  workspaceId?: string;
  source: ActivitySource;
  kind: string;
  title: string;
  detail?: string;
  refType?: string;
  refId?: string;
  createdAt: string;
}

export class ActivityRepository {
  constructor(private readonly db: SqlExecutor) {}

  async record(e: Omit<ActivityEvent, 'id' | 'createdAt'> & { createdAt?: string }): Promise<void> {
    await this.db.execute(
      `INSERT INTO activity_events (workspace_id, source, kind, title, detail, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.workspaceId ?? null, e.source, e.kind, e.title, e.detail ?? null, e.refType ?? null, e.refId ?? null, e.createdAt ?? new Date().toISOString()],
    );
    // Bounded journal: keep the latest 5000 events.
    await this.db.execute('DELETE FROM activity_events WHERE id <= (SELECT id FROM activity_events ORDER BY id DESC LIMIT 1 OFFSET 5000)');
  }

  async list(opts: { workspaceId?: string; source?: ActivitySource; limit?: number } = {}): Promise<ActivityEvent[]> {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (opts.workspaceId) {
      where.push('(workspace_id = ? OR workspace_id IS NULL)');
      params.push(opts.workspaceId);
    }
    if (opts.source) {
      where.push('source = ?');
      params.push(opts.source);
    }
    const rows = await this.db.select<Record<string, unknown>>(
      `SELECT * FROM activity_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, id DESC LIMIT ?`,
      [...params, opts.limit ?? 100],
    );
    return rows.map(r => {
      const workspaceId = optStr(r.workspace_id);
      const detail = optStr(r.detail);
      const refType = optStr(r.ref_type);
      const refId = optStr(r.ref_id);
      return {
        id: Number(r.id),
        source: r.source as ActivitySource,
        kind: String(r.kind),
        title: String(r.title),
        createdAt: String(r.created_at),
        ...(workspaceId && { workspaceId }),
        ...(detail && { detail }),
        ...(refType && { refType }),
        ...(refId && { refId }),
      };
    });
  }
}

export interface UsageEvent {
  providerId?: string;
  providerName: string;
  modelId: string;
  kind: 'chat' | 'compare';
  status: 'success' | 'error' | 'cancelled';
  errorKind?: string;
  latencyMs: number;
  firstTokenMs?: number;
  /** Only set when the provider reported token counts. */
  inputTokens?: number;
  outputTokens?: number;
  createdAt?: string;
}

export interface UsageSummary {
  requests: number;
  errors: number;
  /** Requests whose token counts came from the provider. */
  requestsWithTokens: number;
  inputTokens: number;
  outputTokens: number;
  avgLatencyMs?: number;
}

export interface ProviderUsage {
  providerId?: string;
  providerName: string;
  requests: number;
  errors: number;
  avgLatencyMs?: number;
  lastUsedAt: string;
}

export class UsageRepository {
  constructor(private readonly db: SqlExecutor) {}

  async record(u: UsageEvent): Promise<void> {
    await this.db.execute(
      `INSERT INTO usage_events (provider_id, provider_name, model_id, kind, status, error_kind, latency_ms, first_token_ms, input_tokens, output_tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        u.providerId ?? null, u.providerName, u.modelId, u.kind, u.status, u.errorKind ?? null, Math.max(0, Math.round(u.latencyMs)),
        u.firstTokenMs === undefined ? null : Math.max(0, Math.round(u.firstTokenMs)), u.inputTokens ?? null, u.outputTokens ?? null,
        u.createdAt ?? new Date().toISOString(),
      ],
    );
  }

  /** Requests per provider, most used first. Computed locally from recorded requests. */
  async byProvider(sinceIso?: string): Promise<ProviderUsage[]> {
    const rows = await this.db.select<Record<string, unknown>>(
      `SELECT provider_id, provider_name, COUNT(*) AS requests, SUM(status = 'error') AS errors,
              AVG(CASE WHEN status = 'success' THEN latency_ms END) AS avg_latency, MAX(created_at) AS last_used
       FROM usage_events ${sinceIso ? 'WHERE created_at >= ?' : ''}
       GROUP BY provider_id, provider_name ORDER BY requests DESC, last_used DESC`,
      sinceIso ? [sinceIso] : [],
    );
    return rows.map(r => {
      const providerId = optStr(r.provider_id);
      const avg = optNum(r.avg_latency);
      return {
        providerName: String(r.provider_name),
        requests: Number(r.requests),
        errors: Number(r.errors ?? 0),
        lastUsedAt: String(r.last_used),
        ...(providerId && { providerId }),
        ...(avg !== undefined && { avgLatencyMs: Math.round(avg) }),
      };
    });
  }

  async summary(sinceIso?: string): Promise<UsageSummary> {
    const [r] = await this.db.select<Record<string, unknown>>(
      `SELECT COUNT(*) AS requests,
              SUM(status = 'error') AS errors,
              SUM(input_tokens IS NOT NULL OR output_tokens IS NOT NULL) AS with_tokens,
              COALESCE(SUM(input_tokens), 0) AS input_tokens,
              COALESCE(SUM(output_tokens), 0) AS output_tokens,
              AVG(CASE WHEN status = 'success' THEN latency_ms END) AS avg_latency
       FROM usage_events ${sinceIso ? 'WHERE created_at >= ?' : ''}`,
      sinceIso ? [sinceIso] : [],
    );
    const avg = optNum(r?.avg_latency);
    return {
      requests: Number(r?.requests ?? 0),
      errors: Number(r?.errors ?? 0),
      requestsWithTokens: Number(r?.with_tokens ?? 0),
      inputTokens: Number(r?.input_tokens ?? 0),
      outputTokens: Number(r?.output_tokens ?? 0),
      ...(avg !== undefined && { avgLatencyMs: Math.round(avg) }),
    };
  }
}
