import { ProviderError, isObject, num, safeJsonParse } from '@cookcode/shared';
import { errorFromResponse, normalizeUnknownError, readAll, type Transport } from '@cookcode/providers';
import {
  toBranch,
  toCommit,
  toContributor,
  toIssue,
  toPull,
  toRelease,
  toRepo,
  toUser,
  toWorkflowRun,
} from './normalize';
import type {
  GhBranch,
  GhCommit,
  GhContributor,
  GhIssue,
  GhPull,
  GhRateLimit,
  GhRelease,
  GhRepo,
  GhUser,
  GhWorkflowRun,
  Page,
} from './types';

export const GITHUB_API = 'https://api.github.com';
/** Native credential binding used for the GitHub token. */
export const GITHUB_BINDING_ID = 'github';
const API_VERSION = '2022-11-28';
const TIMEOUT_MS = 30_000;

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

/** Validates `owner/repo` so untrusted strings can never alter the API path. */
export function parseFullName(fullName: string): { owner: string; repo: string } {
  const [owner, repo, extra] = fullName.split('/');
  const dots = (x: string) => x === '.' || x === '..';
  if (!owner || !repo || extra !== undefined || !NAME.test(owner) || !NAME.test(repo) || dots(owner) || dots(repo)) {
    throw new ProviderError({ kind: 'config', message: `Nom de dépôt invalide : « ${fullName} ».` });
  }
  return { owner, repo };
}

/** Parses `<url?page=3>; rel="next"` from the Link header. */
export function nextPageFromLink(link: string | undefined): number | undefined {
  if (!link) return undefined;
  for (const part of link.split(',')) {
    const m = /<([^>]+)>\s*;\s*rel="next"/.exec(part);
    if (m) {
      const page = new URL(m[1]!).searchParams.get('page');
      const n = Number(page);
      return Number.isInteger(n) && n > 0 ? n : undefined;
    }
  }
  return undefined;
}

export interface ViewerInfo {
  user: GhUser;
  /** Classic token scopes (`X-OAuth-Scopes`). Fine-grained tokens report none. */
  scopes: string[];
}

export type TokenKind = 'personal' | 'fine-grained' | 'oauth';

/** Token type from its documented prefix. Used for display only, the token is never stored by the app. */
export function tokenKind(token: string): TokenKind | undefined {
  if (token.startsWith('github_pat_')) return 'fine-grained';
  if (token.startsWith('ghp_')) return 'personal';
  if (token.startsWith('gho_')) return 'oauth';
  return undefined;
}

export class GithubClient {
  constructor(
    private readonly transport: Transport,
    private readonly baseUrl = GITHUB_API,
    private readonly bindingId = GITHUB_BINDING_ID,
  ) {}

  private async request(path: string, query: Record<string, string | number | undefined> = {}, signal?: AbortSignal) {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    let res;
    try {
      res = await this.transport.request({
        providerId: this.bindingId,
        method: 'GET',
        url: url.toString(),
        headers: { accept: 'application/vnd.github+json', 'x-github-api-version': API_VERSION },
        timeoutMs: TIMEOUT_MS,
        ...(signal && { signal }),
      });
    } catch (err) {
      throw normalizeUnknownError(err);
    }
    if (res.status === 204) return { json: [] as unknown, headers: res.headers, status: 204 };
    if (res.status < 200 || res.status >= 300) throw await githubError(res);
    const json = safeJsonParse(await readAll(res.body));
    if (json === undefined) throw new ProviderError({ kind: 'invalid_response', message: 'Réponse GitHub illisible.' });
    return { json, headers: res.headers, status: res.status };
  }

  private async page<T>(path: string, map: (raw: unknown) => T | undefined, query: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<Page<T>> {
    const { json, headers } = await this.request(path, query, signal);
    const list = Array.isArray(json) ? json : [];
    const next = nextPageFromLink(headers.link ?? headers.Link);
    return { items: list.map(map).filter((x): x is T => x !== undefined), ...(next !== undefined && { nextPage: next }) };
  }

  async viewer(signal?: AbortSignal): Promise<ViewerInfo> {
    const { json, headers } = await this.request('/user', {}, signal);
    const user = toUser(json);
    if (!user) throw new ProviderError({ kind: 'invalid_response', message: 'Profil GitHub illisible.' });
    const scopes = (headers['x-oauth-scopes'] ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return { user, scopes };
  }

  async rateLimit(signal?: AbortSignal): Promise<GhRateLimit> {
    const { json } = await this.request('/rate_limit', {}, signal);
    const core = isObject(json) && isObject(json.resources) && isObject(json.resources.core) ? json.resources.core : undefined;
    if (!core) throw new ProviderError({ kind: 'invalid_response', message: 'Limites GitHub illisibles.' });
    return {
      limit: num(core.limit) ?? 0,
      remaining: num(core.remaining) ?? 0,
      used: num(core.used) ?? 0,
      resetAt: new Date((num(core.reset) ?? 0) * 1000).toISOString(),
    };
  }

  /** Repositories the authenticated user can access (owned, collaborator, organization member). */
  listRepos(opts: { page?: number; sort?: 'updated' | 'pushed' | 'full_name' | 'created' } = {}, signal?: AbortSignal): Promise<Page<GhRepo>> {
    return this.page('/user/repos', toRepo, { per_page: 100, page: opts.page ?? 1, sort: opts.sort ?? 'pushed', affiliation: 'owner,collaborator,organization_member' }, signal);
  }

  async searchRepos(q: string, signal?: AbortSignal): Promise<GhRepo[]> {
    const query = q.trim();
    if (!query) return [];
    const { json } = await this.request('/search/repositories', { q: query, per_page: 30 }, signal);
    const items = isObject(json) && Array.isArray(json.items) ? json.items : [];
    return items.map(toRepo).filter((r): r is GhRepo => !!r);
  }

  async repo(fullName: string, signal?: AbortSignal): Promise<GhRepo> {
    const { owner, repo } = parseFullName(fullName);
    const r = toRepo((await this.request(`/repos/${owner}/${repo}`, {}, signal)).json);
    if (!r) throw new ProviderError({ kind: 'invalid_response', message: 'Dépôt GitHub illisible.' });
    return r;
  }

  branches(fullName: string, page = 1, signal?: AbortSignal): Promise<Page<GhBranch>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/branches`, toBranch, { per_page: 100, page }, signal);
  }

  commits(fullName: string, opts: { page?: number; branch?: string; author?: string } = {}, signal?: AbortSignal): Promise<Page<GhCommit>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/commits`, toCommit, { per_page: 50, page: opts.page ?? 1, sha: opts.branch, author: opts.author }, signal);
  }

  /** One commit with its statistics and changed files (diff excerpts as provided by GitHub). */
  async commit(fullName: string, sha: string, signal?: AbortSignal): Promise<GhCommit> {
    const { owner, repo } = parseFullName(fullName);
    if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new ProviderError({ kind: 'config', message: 'Identifiant de commit invalide.' });
    const c = toCommit((await this.request(`/repos/${owner}/${repo}/commits/${sha}`, {}, signal)).json);
    if (!c) throw new ProviderError({ kind: 'invalid_response', message: 'Commit GitHub illisible.' });
    return c;
  }

  pulls(fullName: string, opts: { state?: 'open' | 'closed' | 'all'; page?: number } = {}, signal?: AbortSignal): Promise<Page<GhPull>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/pulls`, toPull, { state: opts.state ?? 'open', per_page: 50, page: opts.page ?? 1, sort: 'updated', direction: 'desc' }, signal);
  }

  issues(fullName: string, opts: { state?: 'open' | 'closed' | 'all'; page?: number } = {}, signal?: AbortSignal): Promise<Page<GhIssue>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/issues`, toIssue, { state: opts.state ?? 'open', per_page: 50, page: opts.page ?? 1, sort: 'updated', direction: 'desc' }, signal);
  }

  releases(fullName: string, page = 1, signal?: AbortSignal): Promise<Page<GhRelease>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/releases`, toRelease, { per_page: 30, page }, signal);
  }

  contributors(fullName: string, page = 1, signal?: AbortSignal): Promise<Page<GhContributor>> {
    const { owner, repo } = parseFullName(fullName);
    return this.page(`/repos/${owner}/${repo}/contributors`, toContributor, { per_page: 100, page }, signal);
  }

  async workflowRuns(fullName: string, page = 1, signal?: AbortSignal): Promise<Page<GhWorkflowRun>> {
    const { owner, repo } = parseFullName(fullName);
    const { json, headers } = await this.request(`/repos/${owner}/${repo}/actions/runs`, { per_page: 30, page }, signal);
    const runs = isObject(json) && Array.isArray(json.workflow_runs) ? json.workflow_runs : [];
    const next = nextPageFromLink(headers.link);
    return { items: runs.map(toWorkflowRun).filter((r): r is GhWorkflowRun => !!r), ...(next !== undefined && { nextPage: next }) };
  }
}

/** GitHub signals rate limits with 403/429 plus X-RateLimit headers. */
async function githubError(res: { status: number; headers: Record<string, string>; body: AsyncIterable<string> }): Promise<ProviderError> {
  const remaining = res.headers['x-ratelimit-remaining'];
  const reset = Number(res.headers['x-ratelimit-reset']);
  if ((res.status === 403 || res.status === 429) && (remaining === '0' || res.headers['retry-after'])) {
    const retryAfterMs = res.headers['retry-after'] ? Number(res.headers['retry-after']) * 1000 : Number.isFinite(reset) ? Math.max(0, reset * 1000 - Date.now()) : undefined;
    const when = Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : undefined;
    return new ProviderError({
      kind: 'rate_limit',
      status: res.status,
      message: `Limite de l'API GitHub atteinte${when ? ` : réinitialisation à ${when}` : ''}.`,
      ...(retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && { retryAfterMs }),
    });
  }
  const err = await errorFromResponse(res);
  if (res.status === 401) {
    return new ProviderError({ kind: 'auth', status: 401, message: 'Jeton GitHub refusé : il est invalide, expiré ou révoqué.' });
  }
  if (res.status === 403 || res.status === 404) {
    const needed = res.headers['x-accepted-github-permissions'];
    return new ProviderError({
      kind: res.status === 404 ? 'not_found' : 'permission',
      status: res.status,
      message:
        res.status === 404
          ? "Introuvable : la ressource n'existe pas ou le jeton n'y a pas accès."
          : `Accès refusé par GitHub.${needed ? ` Permission requise : ${needed}.` : ''}`,
      ...(err.providerMessage && { providerMessage: err.providerMessage }),
    });
  }
  return err;
}

