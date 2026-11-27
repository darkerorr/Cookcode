import { isObject, num, str, strArray, type JsonObject } from '@cookcode/shared';
import type {
  GhBranch,
  GhCommit,
  GhCommitFile,
  GhContributor,
  GhIssue,
  GhLabel,
  GhPerson,
  GhPull,
  GhRelease,
  GhRepo,
  GhUser,
  GhWorkflowRun,
} from './types';

/** Only links to github.com are kept: GitHub content is untrusted input. */
const ghUrl = (v: unknown): string | undefined => {
  const s = str(v);
  return s && /^https:\/\/(github\.com|[a-z0-9-]+\.githubusercontent\.com)\//i.test(s) ? s : undefined;
};

const int = (v: unknown): number => {
  const n = num(v);
  return n !== undefined && n >= 0 ? Math.floor(n) : 0;
};

const optional = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : ({ [key]: value } as { [P in K]: V }));

export function toUser(raw: unknown): GhUser | undefined {
  if (!isObject(raw) || typeof raw.id !== 'number' || !str(raw.login)) return undefined;
  return {
    id: raw.id,
    login: str(raw.login)!,
    htmlUrl: ghUrl(raw.html_url) ?? `https://github.com/${str(raw.login)}`,
    ...optional('name', str(raw.name)),
    ...optional('avatarUrl', ghUrl(raw.avatar_url)),
    ...optional('bio', str(raw.bio)),
    ...optional('company', str(raw.company)),
    ...optional('location', str(raw.location)),
    ...optional('publicRepos', num(raw.public_repos)),
    ...optional('followers', num(raw.followers)),
    ...optional('following', num(raw.following)),
    ...optional('createdAt', str(raw.created_at)),
  };
}

function person(raw: unknown): GhPerson {
  if (!isObject(raw)) return {};
  return { ...optional('login', str(raw.login)), ...optional('avatarUrl', ghUrl(raw.avatar_url)) };
}

export function toRepo(raw: unknown): GhRepo | undefined {
  if (!isObject(raw) || typeof raw.id !== 'number' || !str(raw.full_name)) return undefined;
  const owner = isObject(raw.owner) ? raw.owner : {};
  const license = isObject(raw.license) ? (str(raw.license.spdx_id) ?? str(raw.license.name)) : undefined;
  return {
    id: raw.id,
    fullName: str(raw.full_name)!,
    name: str(raw.name) ?? str(raw.full_name)!.split('/')[1]!,
    owner: { login: str(owner.login) ?? str(raw.full_name)!.split('/')[0]!, ...optional('avatarUrl', ghUrl(owner.avatar_url)) },
    private: raw.private === true,
    fork: raw.fork === true,
    archived: raw.archived === true,
    htmlUrl: ghUrl(raw.html_url) ?? `https://github.com/${str(raw.full_name)}`,
    defaultBranch: str(raw.default_branch) ?? 'main',
    stars: int(raw.stargazers_count),
    forks: int(raw.forks_count),
    openIssuesAndPulls: int(raw.open_issues_count),
    topics: strArray(raw.topics) ?? [],
    ...optional('description', str(raw.description)),
    ...optional('language', str(raw.language)),
    ...optional('license', license && license !== 'NOASSERTION' ? license : undefined),
    ...optional('pushedAt', str(raw.pushed_at)),
    ...optional('updatedAt', str(raw.updated_at)),
  };
}

function toFile(raw: unknown): GhCommitFile | undefined {
  if (!isObject(raw) || !str(raw.filename)) return undefined;
  return {
    filename: str(raw.filename)!,
    status: str(raw.status) ?? 'modified',
    additions: int(raw.additions),
    deletions: int(raw.deletions),
    changes: int(raw.changes),
    ...optional('patch', typeof raw.patch === 'string' ? raw.patch : undefined),
    ...optional('previousFilename', str(raw.previous_filename)),
  };
}

export function toCommit(raw: unknown): GhCommit | undefined {
  if (!isObject(raw) || !str(raw.sha)) return undefined;
  const c: JsonObject = isObject(raw.commit) ? raw.commit : {};
  const gitAuthor: JsonObject = isObject(c.author) ? c.author : {};
  const gitCommitter: JsonObject = isObject(c.committer) ? c.committer : {};
  const stats = isObject(raw.stats) ? { additions: int(raw.stats.additions), deletions: int(raw.stats.deletions), total: int(raw.stats.total) } : undefined;
  const files = Array.isArray(raw.files) ? raw.files.map(toFile).filter((f): f is GhCommitFile => !!f) : undefined;
  const verification = isObject(c.verification) ? c.verification : undefined;
  return {
    sha: str(raw.sha)!,
    message: typeof c.message === 'string' ? c.message : '',
    author: { ...person(raw.author), ...optional('name', str(gitAuthor.name)) },
    committer: { ...person(raw.committer), ...optional('name', str(gitCommitter.name)) },
    htmlUrl: ghUrl(raw.html_url) ?? '',
    parents: Array.isArray(raw.parents) ? raw.parents.flatMap(p => (isObject(p) && str(p.sha) ? [str(p.sha)!] : [])) : [],
    ...optional('date', str(gitAuthor.date) ?? str(gitCommitter.date)),
    ...optional('verified', typeof verification?.verified === 'boolean' ? verification.verified : undefined),
    ...optional('stats', stats),
    ...optional('files', files),
  };
}

const labels = (v: unknown): GhLabel[] =>
  Array.isArray(v)
    ? v.flatMap(l => (isObject(l) && str(l.name) ? [{ name: str(l.name)!, ...optional('color', /^[0-9a-f]{6}$/i.test(String(l.color)) ? `#${String(l.color)}` : undefined) }] : []))
    : [];

export function toPull(raw: unknown): GhPull | undefined {
  if (!isObject(raw) || typeof raw.number !== 'number') return undefined;
  const mergedAt = str(raw.merged_at);
  return {
    number: raw.number,
    title: str(raw.title) ?? '(sans titre)',
    state: raw.state === 'closed' ? 'closed' : 'open',
    merged: !!mergedAt,
    draft: raw.draft === true,
    author: person(raw.user),
    labels: labels(raw.labels),
    createdAt: str(raw.created_at) ?? '',
    updatedAt: str(raw.updated_at) ?? '',
    htmlUrl: ghUrl(raw.html_url) ?? '',
    ...optional('head', isObject(raw.head) ? str(raw.head.ref) : undefined),
    ...optional('base', isObject(raw.base) ? str(raw.base.ref) : undefined),
    ...optional('closedAt', str(raw.closed_at)),
    ...optional('mergedAt', mergedAt),
  };
}

/** The issues endpoint also returns pull requests; they are filtered out here. */
export function toIssue(raw: unknown): GhIssue | undefined {
  if (!isObject(raw) || typeof raw.number !== 'number' || raw.pull_request !== undefined) return undefined;
  return {
    number: raw.number,
    title: str(raw.title) ?? '(sans titre)',
    state: raw.state === 'closed' ? 'closed' : 'open',
    author: person(raw.user),
    labels: labels(raw.labels),
    comments: int(raw.comments),
    createdAt: str(raw.created_at) ?? '',
    updatedAt: str(raw.updated_at) ?? '',
    htmlUrl: ghUrl(raw.html_url) ?? '',
    ...optional('closedAt', str(raw.closed_at)),
  };
}

export function toBranch(raw: unknown): GhBranch | undefined {
  if (!isObject(raw) || !str(raw.name)) return undefined;
  return { name: str(raw.name)!, sha: isObject(raw.commit) ? (str(raw.commit.sha) ?? '') : '', protected: raw.protected === true };
}

export function toRelease(raw: unknown): GhRelease | undefined {
  if (!isObject(raw) || typeof raw.id !== 'number' || !str(raw.tag_name)) return undefined;
  return {
    id: raw.id,
    tag: str(raw.tag_name)!,
    draft: raw.draft === true,
    prerelease: raw.prerelease === true,
    htmlUrl: ghUrl(raw.html_url) ?? '',
    author: person(raw.author),
    assetCount: Array.isArray(raw.assets) ? raw.assets.length : 0,
    ...optional('name', str(raw.name)),
    ...optional('publishedAt', str(raw.published_at)),
  };
}

export function toContributor(raw: unknown): GhContributor | undefined {
  if (!isObject(raw) || !str(raw.login)) return undefined;
  return {
    login: str(raw.login)!,
    contributions: int(raw.contributions),
    bot: raw.type === 'Bot' || /\[bot\]$/.test(str(raw.login)!),
    ...optional('avatarUrl', ghUrl(raw.avatar_url)),
    ...optional('htmlUrl', ghUrl(raw.html_url)),
  };
}

export function toWorkflowRun(raw: unknown): GhWorkflowRun | undefined {
  if (!isObject(raw) || typeof raw.id !== 'number') return undefined;
  return {
    id: raw.id,
    createdAt: str(raw.created_at) ?? '',
    htmlUrl: ghUrl(raw.html_url) ?? '',
    ...optional('name', str(raw.name) ?? str(raw.display_title)),
    ...optional('status', str(raw.status)),
    ...optional('conclusion', str(raw.conclusion)),
    ...optional('branch', str(raw.head_branch)),
    ...optional('event', str(raw.event)),
  };
}
