import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ASSETS } from '../lib/assets';
import { ease } from '../story/engine';

const CARDS = [
  {
    label: '[Fournisseurs]',
    title: ['Connecter', 'vos fournisseurs'],
    body: 'Seize services préconfigurés ou toute URL compatible. CookCode teste la connexion et découvre les modèles réellement listés pour votre clé.',
    bg: { backgroundImage: `url("${ASSETS.mast}")`, backgroundPosition: '22% 70%', backgroundSize: '260%' },
    href: '#fournisseurs',
  },
  {
    label: '[Catalogue]',
    title: ['Explorer', 'tous les modèles'],
    body: 'Recherche instantanée, filtres par capacités, favoris, fiche détaillée. Ce que le fournisseur ne publie pas reste « non communiqué ».',
    bg: { backgroundImage: `url("${ASSETS.island}")`, backgroundPosition: '50% 50%', backgroundSize: '190%' },
    href: '#docs',
  },
  {
    label: '[Comparaison]',
    title: ['Comparer', 'côte à côte'],
    body: 'Le même message envoyé à deux, trois ou quatre modèles en parallèle, avec des erreurs et des délais gérés modèle par modèle.',
    bg: { backgroundImage: `url("${ASSETS.mast}")`, backgroundPosition: '62% 30%', backgroundSize: '230%' },
    href: '#telecharger',
  },
];

const STATS: Array<{ value: number; label: string; decimals?: number; suffix?: string }> = [
  { value: 16, label: 'Fournisseurs préconfigurés' },
  { value: 11, label: 'Thèmes intégrés' },
  { value: 3, label: 'Protocoles d’API' },
  { value: 100, label: 'Données stockées sur votre machine', suffix: ' %' },
];

function Card({ c }: { c: (typeof CARDS)[number] }) {
  const [tilt, setTilt] = useState<CSSProperties>({});
  const onMove = (e: PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    setTilt({ transform: `perspective(1000px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)` });
  };
  return (
    <a className="card" href={c.href} style={tilt} onPointerMove={onMove} onPointerLeave={() => setTilt({})}>
      <div className="card__bg" style={c.bg} aria-hidden="true" />
      <div className="left-[18px] right-[18px] top-[18px] flex items-center justify-between">
        <span className="mono">{c.label}</span>
        <span className="card__go" aria-hidden="true">
          →
        </span>
      </div>
      <div className="card__body bottom-[18px] left-[18px] right-[18px]">
        <h3 className="text-[25px] font-medium leading-[1.05] tracking-[-0.03em]">
          {c.title[0]}
          <br />
          {c.title[1]}
        </h3>
        <p className="mt-2 text-[13.5px] leading-snug text-white/85">{c.body}</p>
      </div>
    </a>
  );
}

export function Features() {
  const panel = useRef<HTMLElement>(null);
  const [t, setT] = useState(0);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let raf = 0;
    const run = () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setT(1);
      const start = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / 1600);
        setT(ease(k));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const check = () => {
      if (el.getBoundingClientRect().top < innerHeight * 0.6) {
        removeEventListener('scroll', check);
        run();
      }
    };
    addEventListener('scroll', check, { passive: true });
    check();
    return () => {
      removeEventListener('scroll', check);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section id="fonctionnalites" ref={panel} className="panel" aria-labelledby="features-title">
      <div className="mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-10">
          <div>
            <span className="chip">Fonctionnalités</span>
            <h2 id="features-title" className="mt-5 max-w-[640px] text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
              Ce que fait CookCode, aujourd’hui
            </h2>
          </div>
          <p className="max-w-[360px] text-[15px] leading-relaxed text-sage">
            Une application de bureau qui parle directement à chaque fournisseur. Vos conversations restent sur votre ordinateur et vos clés dans le trousseau du système.
          </p>
        </div>
        <div className="mt-[54px] grid gap-[14px] md:grid-cols-3">
          {CARDS.map(c => (
            <Card key={c.label} c={c} />
          ))}
        </div>
        <dl className="mt-[60px] grid grid-cols-2 border-t border-rule md:grid-cols-4">
          {STATS.map(s => (
            <div key={s.label} className="flex flex-col-reverse pt-[22px]">
              <dt className="mono mt-3 text-[10.5px] text-sage2">{s.label}</dt>
              <dd className="text-[44px] font-medium leading-none tracking-[-0.04em] tabular-nums">
                {Math.round(s.value * t).toLocaleString('fr-FR')}
                {s.suffix}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
