import { useMemo } from 'react';
import { PROVIDER_PRESETS } from '@cookcode/providers';
import { getProviderBrand, initialsOf } from '@cookcode/brand';
import { LogoLoop, OrbitImages, type LogoItem } from '@cookcode/ui-effects';

const PROTOCOL: Record<string, string> = {
  'openai-compatible': 'Compatible OpenAI',
  anthropic: 'API Messages',
  gemini: 'API Gemini',
};

/** Official logo on a light app-icon tile; neutral initials when no official asset may be used. */
function SiteMark({ presetId, name }: { presetId: string; name: string }) {
  const logo = getProviderBrand(presetId)?.logo;
  return logo ? (
    <span className="sitemark"><img src={logo.onLight} alt="" /></span>
  ) : (
    <span className="sitemark sitemark--initials">{initialsOf(name)}</span>
  );
}

function orbitImage(presetId: string, name: string): string {
  const logo = getProviderBrand(presetId)?.logo;
  if (logo) return logo.onLight;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><text x="48" y="52" text-anchor="middle" dominant-baseline="middle" font-family="Inter Tight, system-ui, sans-serif" font-size="32" font-weight="600" fill="#52525b">${initialsOf(name)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function Providers() {
  const orbit = useMemo(() => PROVIDER_PRESETS.map(p => ({ src: orbitImage(p.id, p.name), alt: p.name })), []);
  const loop = useMemo<LogoItem[]>(
    () =>
      PROVIDER_PRESETS.map(p => ({
        node: (
          <span className="flex items-center gap-2.5">
            <SiteMark presetId={p.id} name={p.name} />
            <span className="text-[17px] font-medium tracking-[-0.02em]">{p.name}</span>
          </span>
        ),
        title: p.name,
        ariaLabel: `${p.name}, documentation officielle`,
        href: p.docsUrl,
      })),
    [],
  );

  return (
    <section id="fournisseurs" className="bg-white px-[18px] pb-24 md:px-[34px]" aria-labelledby="providers-title">
      <div className="mx-auto max-w-[1400px]">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div>
            <span className="chip">Fournisseurs</span>
            <h2 id="providers-title" className="mt-5 text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
              Seize services prêts à connecter, et le vôtre
            </h2>
            <p className="mt-6 max-w-[520px] text-[15px] leading-relaxed text-sage">
              Collez une clé, CookCode teste la connexion et liste les modèles auxquels elle donne accès. Pour tout autre service, indiquez son URL : les API compatibles OpenAI, Anthropic et Gemini sont prises en charge, ainsi que les serveurs locaux comme Ollama et LM Studio.
            </p>
            <p className="mono mt-6 text-[10.5px] text-sage2">Logos officiels, propriété de leurs détenteurs, affichés pour identifier les intégrations. NVIDIA et Cohere exigent une autorisation écrite : leur nom seul est affiché.</p>
          </div>
          <div className="text-ink">
            <OrbitImages
              images={orbit}
              shape="ellipse"
              radiusX={560}
              radiusY={210}
              rotation={-8}
              duration={50}
              itemSize={92}
              itemRadius={26}
              depth={0.6}
              shadow={0.25}
              showPath
              pathColor="rgba(16,41,26,0.16)"
              centerContent={<span className="mono rounded bg-lime px-3 py-1.5 text-[11px]">Votre clé, votre machine</span>}
            />
          </div>
        </div>
        <div className="mt-14 border-y border-rule py-8">
          <LogoLoop logos={loop} speed={60} logoHeight={30} gap={56} hoverSpeed={0} fadeOut scaleOnHover ariaLabel="Fournisseurs pris en charge" />
        </div>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <caption className="sr-only">Fournisseurs préconfigurés et leur protocole</caption>
            <thead className="mono text-[10.5px] text-sage2">
              <tr>
                <th scope="col" className="pb-3 font-normal">Fournisseur</th>
                <th scope="col" className="pb-3 font-normal">Protocole</th>
                <th scope="col" className="pb-3 font-normal">Découverte des modèles</th>
                <th scope="col" className="pb-3 font-normal">Exécution</th>
              </tr>
            </thead>
            <tbody>
              {PROVIDER_PRESETS.map(p => (
                <tr key={p.id} className="border-t border-rule">
                  <td className="py-2.5 font-medium">
                    <a href={p.docsUrl} target="_blank" rel="noreferrer noopener" className="hover:text-moss">
                      {p.name}
                    </a>
                  </td>
                  <td className="py-2.5 text-sage">{PROTOCOL[p.protocol]}</td>
                  <td className="py-2.5 text-sage">{p.discovery.mode === 'auto' ? 'Automatique' : 'Manuelle (pas de liste publiée)'}</td>
                  <td className="py-2.5 text-sage">{p.local ? 'Sur votre machine' : 'Cloud du fournisseur'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
