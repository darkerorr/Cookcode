import { useEffect, useState } from 'react';
import { ElectricBorder } from '@cookcode/ui-effects';
import { REPO, REPO_URL } from '../lib/assets';
import { detectPlatform, fetchLatestRelease, formatSize, type Platform, type ReleaseState } from '../lib/releases';

const PLATFORM_NAME: Record<Platform, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

export function Downloads() {
  const [state, setState] = useState<ReleaseState | null>(null);
  const [platform] = useState(() => detectPlatform(navigator.userAgent));
  const [reduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    void fetchLatestRelease(REPO).then(setState);
  }, []);

  const release = state?.status === 'ok' ? state.release : null;
  const mine = release?.assets.filter(a => a.platform === platform) ?? [];
  const others = release?.assets.filter(a => a.platform !== platform) ?? [];

  const card = (
    <div className="rounded-[12px] bg-[#1b3122] p-8 text-white md:p-10">
      {!state && <p className="mono text-[11px] text-white/70" aria-live="polite">Recherche de la dernière version…</p>}

      {state?.status === 'none' && (
        <div aria-live="polite">
          <span className="chip">Bientôt</span>
          <h3 className="mt-4 text-[28px] font-medium tracking-[-0.03em]">Aucune version n’est encore publiée</h3>
          <p className="mt-3 max-w-[560px] text-[15px] leading-relaxed text-white/75">
            Les installateurs signés pour Windows, macOS et Linux arriveront avec la première release. En attendant, l’application se compile depuis les sources en quelques minutes.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a className="mono inline-flex h-10 items-center gap-3 rounded bg-lime px-4 text-[11px] text-ink" href={`${REPO_URL}#démarrer`} target="_blank" rel="noreferrer noopener">
              Compiler depuis les sources
            </a>
            <a className="mono inline-flex h-10 items-center rounded border border-white/30 px-4 text-[11px] hover:border-white" href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer noopener">
              Suivre les releases
            </a>
          </div>
        </div>
      )}

      {state?.status === 'error' && (
        <div role="alert">
          <h3 className="text-[24px] font-medium tracking-[-0.03em]">Impossible de vérifier la dernière version</h3>
          <p className="mt-2 text-[15px] text-white/75">{state.message} La page des releases reste accessible directement.</p>
          <a className="mono mt-5 inline-flex h-10 items-center rounded bg-lime px-4 text-[11px] text-ink" href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer noopener">
            Ouvrir les releases sur GitHub
          </a>
        </div>
      )}

      {release && (
        <div aria-live="polite">
          <span className="chip">Version {release.version}</span>
          <h3 className="mt-4 text-[28px] font-medium tracking-[-0.03em]">{release.name}</h3>
          {release.publishedAt && <p className="mono mt-2 text-[10.5px] text-white/60">Publiée le {new Date(release.publishedAt).toLocaleDateString('fr-FR', { dateStyle: 'long' })}</p>}
          {release.assets.length === 0 && <p className="mt-4 text-white/75">Cette version ne contient pas encore d’installateur.</p>}
          {mine.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-3">
              {mine.map(a => (
                <a key={a.url} href={a.url} className="mono inline-flex h-11 items-center gap-3 rounded bg-lime px-4 text-[11px] text-ink">
                  {PLATFORM_NAME[a.platform]} — {a.kind} <span className="opacity-60">{formatSize(a.size)}</span>
                </a>
              ))}
            </div>
          )}
          {others.length > 0 && (
            <ul className="mt-6 grid gap-2 sm:grid-cols-2">
              {others.map(a => (
                <li key={a.url}>
                  <a href={a.url} className="mono flex justify-between rounded border border-white/20 px-3 py-2.5 text-[10.5px] hover:border-white/60">
                    <span>
                      {PLATFORM_NAME[a.platform]} — {a.kind}
                    </span>
                    <span className="opacity-60">{formatSize(a.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <a className="mono mt-6 inline-block text-[10.5px] text-white/70 underline-offset-4 hover:underline" href={release.pageUrl} target="_blank" rel="noreferrer noopener">
            Notes de version et sommes de contrôle sur GitHub
          </a>
        </div>
      )}
    </div>
  );

  return (
    <section id="telecharger" className="overflow-x-clip bg-white px-[18px] py-24 md:px-[34px]" aria-labelledby="dl-title">
      <div className="mx-auto max-w-[1100px]">
        <span className="chip">Téléchargement</span>
        <h2 id="dl-title" className="mt-5 text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
          Installer CookCode
        </h2>
        <p className="mb-10 mt-5 max-w-[620px] text-[15px] leading-relaxed text-sage">
          Les fichiers proviennent uniquement des releases publiques du dépôt GitHub. {platform ? `Vous semblez être sous ${PLATFORM_NAME[platform]}.` : ''}
        </p>
        {reduced ? card : (
          <ElectricBorder color="#c6f35c" borderRadius={12} speed={0.5} chaos={0.3} strands={2} arcs={0.3} intensity={0.55} glow={0.5} theme="light">
            {card}
          </ElectricBorder>
        )}
      </div>
    </section>
  );
}
