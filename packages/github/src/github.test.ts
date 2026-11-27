import { describe, expect, it } from 'vitest';
import { MockTransport } from '@cookcode/providers';
import { ProviderError } from '@cookcode/shared';
import { GithubClient, nextPageFromLink, parseFullName, tokenKind } from './index';

const json = (body: unknown, headers: Record<string, string> = {}, status = 200) => ({ body: JSON.stringify(body), headers, status });

describe('helpers', () => {
  it('validates repository names against path injection', () => {
    expect(parseFullName('darkerorr/Cookcode')).toEqual({ owner: 'darkerorr', repo: 'Cookcode' });
    for (const bad of ['a', 'a/b/c', '../x', 'a/..', 'a/b?x=1', 'a b/c', '/x']) {
      expect(() => parseFullName(bad), bad).toThrow(ProviderError);
    }
  });
  it('reads the next page from the Link header', () => {
    expect(nextPageFromLink('<https://api.github.com/user/repos?page=2&per_page=100>; rel="next", <https://api.github.com/user/repos?page=5>; rel="last"')).toBe(2);
    expect(nextPageFromLink('<https://api.github.com/x?page=1>; rel="prev"')).toBeUndefined();
    expect(nextPageFromLink(undefined)).toBeUndefined();
  });
  it('recognizes token kinds by documented prefix', () => {
    expect([tokenKind('github_pat_11AA'), tokenKind('ghp_x'), tokenKind('gho_x'), tokenKind('abc')]).toEqual(['fine-grained', 'personal', 'oauth', undefined]);
  });
});

describe('GithubClient', () => {
  it('uses the github binding, API version header and reports scopes', async () => {
    const t = new MockTransport([
      { match: r => r.url === 'https://api.github.com/user', ...json({ id: 7, login: 'octo', name: 'Octo Cat', avatar_url: 'https://avatars.githubusercontent.com/u/7', html_url: 'https://github.com/octo', public_repos: 3 }, { 'x-oauth-scopes': 'repo, read:org' }) },
    ]);
    const { user, scopes } = await new GithubClient(t).viewer();
    expect(user).toMatchObject({ id: 7, login: 'octo', name: 'Octo Cat', publicRepos: 3 });
    expect(scopes).toEqual(['repo', 'read:org']);
    expect(t.calls[0]).toMatchObject({ providerId: 'github', method: 'GET', headers: { 'x-github-api-version': '2022-11-28' } });
    expect(t.calls[0]!.headers).not.toHaveProperty('authorization');
  });

  it('paginates repositories and normalizes fields defensively', async () => {
    const t = new MockTransport([
      {
        match: r => r.url.startsWith('https://api.github.com/user/repos'),
        ...json(
          [
            { id: 1, full_name: 'octo/a', name: 'a', owner: { login: 'octo', avatar_url: 'javascript:alert(1)' }, private: true, html_url: 'https://github.com/octo/a', stargazers_count: 5, license: { spdx_id: 'MIT' }, topics: ['ai'] },
            { full_name: 'broken' },
          ],
          { link: '<https://api.github.com/user/repos?page=2>; rel="next"' },
        ),
      },
    ]);
    const page = await new GithubClient(t).listRepos();
    expect(page.nextPage).toBe(2);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ fullName: 'octo/a', private: true, stars: 5, license: 'MIT', topics: ['ai'], defaultBranch: 'main' });
    expect(page.items[0]!.owner.avatarUrl).toBeUndefined();
    expect(new URL(t.calls[0]!.url).searchParams.get('per_page')).toBe('100');
  });

  it('returns commit details with files and stats', async () => {
    const t = new MockTransport([
      {
        match: r => r.url === 'https://api.github.com/repos/octo/a/commits/abc1234',
        ...json({
          sha: 'abc1234def',
          html_url: 'https://github.com/octo/a/commit/abc1234def',
          commit: { message: 'fix: bug\n\ndetails', author: { name: 'Octo', date: '2026-01-02T00:00:00Z' }, committer: { name: 'GitHub' }, verification: { verified: true } },
          author: { login: 'octo' },
          parents: [{ sha: 'p1' }],
          stats: { additions: 3, deletions: 1, total: 4 },
          files: [{ filename: 'src/a.ts', status: 'modified', additions: 3, deletions: 1, changes: 4, patch: '@@ -1 +1 @@' }],
        }),
      },
    ]);
    const c = await new GithubClient(t).commit('octo/a', 'abc1234');
    expect(c).toMatchObject({ message: 'fix: bug\n\ndetails', author: { login: 'octo', name: 'Octo' }, date: '2026-01-02T00:00:00Z', verified: true, parents: ['p1'], stats: { total: 4 } });
    expect(c.files![0]).toMatchObject({ filename: 'src/a.ts', patch: '@@ -1 +1 @@' });
    await expect(new GithubClient(t).commit('octo/a', 'not-a-sha')).rejects.toThrow(/invalide/);
  });

  it('separates pull requests from issues and reads merge state', async () => {
    const t = new MockTransport([
      { match: r => r.url.includes('/issues'), ...json([{ number: 1, title: 'Bug', state: 'open', user: { login: 'a' }, labels: [{ name: 'bug', color: 'd73a4a' }] }, { number: 2, title: 'PR', pull_request: {} }]) },
      { match: r => r.url.includes('/pulls'), ...json([{ number: 2, title: 'PR', state: 'closed', merged_at: '2026-01-01T00:00:00Z', draft: false, user: { login: 'b' }, head: { ref: 'feat' }, base: { ref: 'main' } }]) },
    ]);
    const gh = new GithubClient(t);
    const issues = await gh.issues('octo/a');
    expect(issues.items.map(i => i.number)).toEqual([1]);
    expect(issues.items[0]!.labels).toEqual([{ name: 'bug', color: '#d73a4a' }]);
    const pulls = await gh.pulls('octo/a', { state: 'all' });
    expect(pulls.items[0]).toMatchObject({ merged: true, head: 'feat', base: 'main' });
  });

  it('handles empty repositories (204) and flags bots among contributors', async () => {
    const t = new MockTransport([
      { match: r => r.url.includes('/empty/contributors'), status: 204, body: '' },
      { match: r => r.url.includes('/a/contributors'), ...json([{ login: 'octo', contributions: 10, type: 'User' }, { login: 'dependabot[bot]', contributions: 3, type: 'Bot' }]) },
    ]);
    const gh = new GithubClient(t);
    expect((await gh.contributors('octo/empty')).items).toEqual([]);
    expect((await gh.contributors('octo/a')).items.map(c => [c.login, c.bot])).toEqual([['octo', false], ['dependabot[bot]', true]]);
  });

  it('turns GitHub rate limits into rate_limit errors with the reset time', async () => {
    const reset = Math.floor(Date.now() / 1000) + 600;
    const t = new MockTransport([{ match: () => true, status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }, body: '{"message":"API rate limit exceeded"}' }]);
    const err = await new GithubClient(t).viewer().catch(e => e);
    expect(err).toMatchObject({ kind: 'rate_limit' });
    expect(err.retryAfterMs).toBeGreaterThan(590_000);
  });

  it('explains auth and permission failures', async () => {
    const t401 = new MockTransport([{ match: () => true, status: 401, body: '{"message":"Bad credentials"}' }]);
    expect(await new GithubClient(t401).viewer().catch(e => e)).toMatchObject({ kind: 'auth' });
    const t403 = new MockTransport([{ match: () => true, status: 403, headers: { 'x-accepted-github-permissions': 'actions=read' }, body: '{"message":"Resource not accessible"}' }]);
    const err = await new GithubClient(t403).workflowRuns('octo/a').catch(e => e);
    expect(err).toMatchObject({ kind: 'permission' });
    expect(err.message).toContain('actions=read');
  });

  it('reads the core rate limit', async () => {
    const t = new MockTransport([{ match: () => true, ...json({ resources: { core: { limit: 5000, remaining: 4990, used: 10, reset: 1800000000 } } }) }]);
    expect(await new GithubClient(t).rateLimit()).toEqual({ limit: 5000, remaining: 4990, used: 10, resetAt: new Date(1800000000 * 1000).toISOString() });
  });
});
