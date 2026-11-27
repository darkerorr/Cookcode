/**
 * Latest release from the public GitHub API — the only source for downloads.
 * No backend: the browser queries api.github.com directly.
 */
export type Platform = 'windows' | 'macos' | 'linux';

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  platform: Platform;
  kind: string;
}

export interface Release {
  version: string;
  name: string;
  publishedAt: string;
  pageUrl: string;
  assets: ReleaseAsset[];
}

export type ReleaseState =
  | { status: 'ok'; release: Release }
  | { status: 'none' }
  | { status: 'error'; message: string };

const KINDS: Array<[RegExp, Platform, string]> = [
  [/\.msi$/i, 'windows', 'Installateur MSI'],
  [/setup\.exe$|\.exe$/i, 'windows', 'Installateur EXE'],
  [/\.dmg$/i, 'macos', 'Image disque DMG'],
  [/\.AppImage$/i, 'linux', 'AppImage'],
  [/\.deb$/i, 'linux', 'Paquet .deb'],
  [/\.rpm$/i, 'linux', 'Paquet .rpm'],
];

export function classifyAsset(name: string): { platform: Platform; kind: string } | undefined {
  // Updater artefacts and signatures are not user downloads.
  if (/\.(sig|json)$|\.tar\.gz$|\.zip$/i.test(name)) return undefined;
  for (const [re, platform, kind] of KINDS) if (re.test(name)) return { platform, kind };
  return undefined;
}

export function parseRelease(json: unknown): Release | undefined {
  if (typeof json !== 'object' || json === null) return undefined;
  const r = json as Record<string, unknown>;
  if (typeof r.tag_name !== 'string' || typeof r.html_url !== 'string') return undefined;
  const assets: ReleaseAsset[] = [];
  for (const a of Array.isArray(r.assets) ? r.assets : []) {
    if (typeof a !== 'object' || a === null) continue;
    const { name, browser_download_url: url, size } = a as Record<string, unknown>;
    if (typeof name !== 'string' || typeof url !== 'string' || !url.startsWith('https://github.com/')) continue;
    const c = classifyAsset(name);
    if (c) assets.push({ name, url, size: typeof size === 'number' ? size : 0, ...c });
  }
  return {
    version: r.tag_name.replace(/^v/, ''),
    name: typeof r.name === 'string' && r.name ? r.name : r.tag_name,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : '',
    pageUrl: r.html_url,
    assets,
  };
}

export async function fetchLatestRelease(repo: string, fetchImpl: typeof fetch = fetch): Promise<ReleaseState> {
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) return { status: 'none' };
    if (!res.ok) return { status: 'error', message: `GitHub a répondu ${res.status}.` };
    const release = parseRelease(await res.json());
    return release ? { status: 'ok', release } : { status: 'error', message: 'Réponse de GitHub illisible.' };
  } catch {
    return { status: 'error', message: 'GitHub est injoignable pour le moment.' };
  }
}

export function detectPlatform(ua: string): Platform | undefined {
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macos';
  if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return 'linux';
  return undefined;
}

export const formatSize = (bytes: number) => (bytes > 0 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : '');
