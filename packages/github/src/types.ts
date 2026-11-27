/** Normalized GitHub entities. Every field comes from the GitHub REST API. */

export interface GhUser {
  id: number;
  login: string;
  name?: string;
  avatarUrl?: string;
  htmlUrl: string;
  bio?: string;
  company?: string;
  location?: string;
  publicRepos?: number;
  followers?: number;
  following?: number;
  createdAt?: string;
}

export interface GhRepo {
  id: number;
  fullName: string;
  name: string;
  owner: { login: string; avatarUrl?: string };
  description?: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  htmlUrl: string;
  defaultBranch: string;
  language?: string;
  stars: number;
  forks: number;
  /** GitHub counts open pull requests in this number too. */
  openIssuesAndPulls: number;
  topics: string[];
  license?: string;
  pushedAt?: string;
  updatedAt?: string;
}

export interface GhPerson {
  login?: string;
  name?: string;
  avatarUrl?: string;
}

export interface GhCommitFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  /** Unified diff excerpt; GitHub omits it for large or binary files. */
  patch?: string;
  previousFilename?: string;
}

export interface GhCommit {
  sha: string;
  message: string;
  author: GhPerson;
  committer: GhPerson;
  date?: string;
  htmlUrl: string;
  parents: string[];
  verified?: boolean;
  stats?: { additions: number; deletions: number; total: number };
  files?: GhCommitFile[];
}

export interface GhLabel {
  name: string;
  color?: string;
}

export interface GhPull {
  number: number;
  title: string;
  state: 'open' | 'closed';
  merged: boolean;
  draft: boolean;
  author: GhPerson;
  labels: GhLabel[];
  head?: string;
  base?: string;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  mergedAt?: string;
  htmlUrl: string;
}

export interface GhIssue {
  number: number;
  title: string;
  state: 'open' | 'closed';
  author: GhPerson;
  labels: GhLabel[];
  comments: number;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  htmlUrl: string;
}

export interface GhBranch {
  name: string;
  sha: string;
  protected: boolean;
}

export interface GhRelease {
  id: number;
  tag: string;
  name?: string;
  draft: boolean;
  prerelease: boolean;
  publishedAt?: string;
  htmlUrl: string;
  author: GhPerson;
  assetCount: number;
}

export interface GhContributor {
  login: string;
  avatarUrl?: string;
  htmlUrl?: string;
  contributions: number;
  bot: boolean;
}

export interface GhWorkflowRun {
  id: number;
  name?: string;
  status?: string;
  conclusion?: string;
  branch?: string;
  event?: string;
  createdAt: string;
  htmlUrl: string;
}

export interface GhRateLimit {
  limit: number;
  remaining: number;
  used: number;
  /** ISO date when the window resets. */
  resetAt: string;
}

export interface Page<T> {
  items: T[];
  /** Next page number when GitHub announced one in the Link header. */
  nextPage?: number;
}
