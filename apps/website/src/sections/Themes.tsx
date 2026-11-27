import { useMemo, useState, type CSSProperties } from 'react';
import { BUILT_IN_THEMES, DEFAULT_PREFS, resolveTheme } from '@cookcode/theme-engine';

/**
 * Previews are rendered from the real theme engine tokens, so what is shown
 * here is exactly what the app applies.
 */
export function Themes() {
  const [active, setActive] = useState(BUILT_IN_THEMES[0]!.id);
  const resolved = useMemo(() => new Map(BUILT_IN_THEMES.map(t => [t.id, resolveTheme(t, DEFAULT_PREFS).vars])), []);
  const theme = BUILT_IN_THEMES.find(t => t.id === active)!;

  return (
    <section id="themes" className="bg-paper px-[18px] py-24 md:px-[34px]" aria-labelledby="themes-title">
      <div className="mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-10">
          <div>
            <span className="chip">Thèmes</span>
            <h2 id="themes-title" className="mt-5 max-w-[640px] text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
              Onze matières, pas onze couleurs
            </h2>
          </div>
          <p className="max-w-[380px] text-[15px] leading-relaxed text-sage">
            Chaque thème change la matière, la lumière, les arrondis, la typographie et le rythme des animations. Transparence, flou, densité et accent se règlent ensuite à votre goût, ou partent d’une base pour créer le vôtre.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div
            className="tw-preview relative aspect-[16/10] overflow-hidden rounded-[18px] p-[3%]"
            style={resolved.get(active) as CSSProperties}
            aria-label={`Aperçu du thème ${theme.name}`}
            role="img"
          >
            <div className="flex h-full gap-[2.5%]">
              <div className="tw-glass flex w-[9%] flex-col items-center gap-[6%] pt-[4%]" style={{ borderRadius: 'var(--cc-radius-lg)' }}>
                {[0, 1, 2, 3, 4].map(i => (
                  <i key={i} className="block aspect-square w-[55%]" style={{ borderRadius: '30%', background: i === 0 ? 'var(--cc-accent)' : 'var(--cc-surface-3)', boxShadow: i === 0 ? 'var(--cc-glow)' : undefined }} />
                ))}
              </div>
              <div className="tw-glass flex w-[26%] flex-col gap-[4%] p-[3%]" style={{ borderRadius: 'var(--cc-radius-lg)' }}>
                <b style={{ fontFamily: 'var(--cc-font-display)', fontWeight: 'var(--cc-display-weight)' as never, letterSpacing: 'var(--cc-display-tracking)', fontSize: 'clamp(10px,1.3vw,17px)' }}>Conversations</b>
                {[80, 62, 74, 55].map((w, i) => (
                  <span key={i} className="block h-[5%] rounded" style={{ width: `${w}%`, background: i === 0 ? 'var(--cc-accent-soft)' : 'var(--cc-surface-3)' }} />
                ))}
              </div>
              <div className="tw-glass flex flex-1 flex-col gap-[4%] p-[3.5%]" style={{ borderRadius: 'var(--cc-radius-lg)' }}>
                <b style={{ fontFamily: 'var(--cc-font-display)', fontWeight: 'var(--cc-display-weight)' as never, letterSpacing: 'var(--cc-display-tracking)', fontSize: 'clamp(13px,2vw,28px)' }}>Bonjour</b>
                <span className="block self-end rounded-[var(--cc-radius-md)] px-[4%] py-[2%] text-[clamp(8px,0.9vw,12px)]" style={{ background: 'var(--cc-accent-soft)', border: '1px solid var(--cc-accent-ring)' }}>
                  Compare ces deux modèles
                </span>
                {[90, 76, 84].map((w, i) => (
                  <span key={i} className="block h-[3.5%] rounded" style={{ width: `${w}%`, background: 'var(--cc-text-subtle)', opacity: 0.55 }} />
                ))}
                <span className="mt-auto block h-[13%] rounded-[var(--cc-radius-xl)]" style={{ background: 'var(--cc-surface-2)', border: '1px solid var(--cc-border)' }}>
                  <i className="float-right m-[1.5%] block h-[70%] w-[14%] rounded-[var(--cc-radius-md)]" style={{ background: 'var(--cc-accent)' }} />
                </span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-[25px] font-medium tracking-[-0.03em]">{theme.name}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-sage">{theme.description}</p>
            <dl className="mono mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-[10.5px] text-sage2">
              <dt>Mode</dt>
              <dd className="text-ink">{theme.scheme === 'dark' ? 'Sombre' : 'Clair'}</dd>
              <dt>Flou du verre</dt>
              <dd className="text-ink">{theme.glass.blur ? `${theme.glass.blur} px` : 'Aucun, surfaces pleines'}</dd>
              <dt>Arrondi</dt>
              <dd className="text-ink">{theme.shape.radius} px</dd>
              <dt>Titres</dt>
              <dd className="text-ink">{theme.type.display.split(',')[0]!.replace(/'/g, '').replace(' Variable', '')}</dd>
            </dl>
            <div className="mt-8 flex flex-wrap gap-2" role="radiogroup" aria-label="Choisir un thème à prévisualiser">
              {BUILT_IN_THEMES.map(t => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={t.id === active}
                  onClick={() => setActive(t.id)}
                  className={`mono flex items-center gap-2 rounded border px-2.5 py-1.5 text-[10.5px] transition-colors ${t.id === active ? 'border-ink bg-ink text-white' : 'border-rule bg-white hover:border-ink'}`}
                >
                  <i className="block h-3 w-3 rounded-full" style={{ background: t.palette.accent, boxShadow: `inset 0 0 0 2px ${t.palette.bg}` }} />
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
