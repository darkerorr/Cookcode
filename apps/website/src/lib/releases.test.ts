import { describe, expect, it } from 'vitest';
import { classifyAsset, detectPlatform, fetchLatestRelease, parseRelease } from './releases';

const res = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('releases', () => {
  it('reports "no release yet" on 404', async () => {
    expect(await fetchLatestRelease('a/b', res(404, { message: 'Not Found' }))).toEqual({ status: 'none' });
  });
  it('reports network and API errors without throwing', async () => {
    const boom = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect((await fetchLatestRelease('a/b', boom)).status).toBe('error');
    expect(await fetchLatestRelease('a/b', res(403, {}))).toMatchObject({ status: 'error', message: expect.stringContaining('403') });
  });
  it('keeps only installers hosted on github.com', () => {
    const r = parseRelease({
      tag_name: 'v0.2.0',
      html_url: 'https://github.com/x/y/releases/tag/v0.2.0',
      assets: [
        { name: 'CookCode_0.2.0_x64_en-US.msi', browser_download_url: 'https://github.com/x/y/releases/download/v0.2.0/a.msi', size: 10 },
        { name: 'CookCode_0.2.0_amd64.AppImage', browser_download_url: 'https://github.com/x/y/a.AppImage', size: 20 },
        { name: 'CookCode.app.tar.gz', browser_download_url: 'https://github.com/x/y/a.tar.gz' },
        { name: 'latest.json', browser_download_url: 'https://github.com/x/y/latest.json' },
        { name: 'evil.dmg', browser_download_url: 'https://evil.example/evil.dmg' },
      ],
    });
    expect(r?.version).toBe('0.2.0');
    expect(r?.assets.map(a => [a.platform, a.kind])).toEqual([
      ['windows', 'Installateur MSI'],
      ['linux', 'AppImage'],
    ]);
    expect(parseRelease({})).toBeUndefined();
  });
  it('classifies and detects platforms', () => {
    expect(classifyAsset('a.dmg')?.platform).toBe('macos');
    expect(classifyAsset('a.AppImage.sig')).toBeUndefined();
    expect(detectPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14)')).toBeUndefined();
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')).toBe('macos');
  });
});
