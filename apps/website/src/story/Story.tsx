import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ASSETS } from '../lib/assets';
import { startStory } from './engine';

const words = (text: string) =>
  text.split(' ').map((w, i) => (
    <span className="w" key={i}>
      {w}{' '}
    </span>
  ));

const HOTSPOTS = [
  { left: '12%', top: '58%', label: 'Découverte', value: 'automatique, 24 h' },
  { left: '33%', top: '41%', label: 'Streaming', value: 'jeton par jeton' },
  { left: '70%', top: '66%', label: 'Comparaison', value: '2 à 4 modèles' },
  { left: '83%', top: '47%', label: 'Thèmes', value: '11 + les vôtres' },
];

const FEATURES = [
  { label: 'Clés dans le trousseau du système', href: '#faq' },
  { label: 'Aucun serveur intermédiaire', href: '#faq' },
  { label: 'Découverte réelle des modèles', href: '#fournisseurs' },
  { label: 'Comparaison multi-modèles', href: '#fonctionnalites' },
  { label: 'Onze thèmes, entièrement réglables', href: '#themes' },
];

/** Crop of the rock sprite sheet (1200×678 frame). */
const crop = (x: number, y: number, w: number, h: number): CSSProperties => ({
  width: `${(1200 / w) * 100}%`,
  left: `${(-x / w) * 100}%`,
  top: `${(-y / h) * 100}%`,
});

export function Story() {
  const ref = useRef<HTMLElement>(null);
  const [hot, setHot] = useState<number | null>(null);
  const [feat, setFeat] = useState<number | null>(null);

  useEffect(() => (ref.current ? startStory(ref.current) : undefined), []);

  return (
    <section id="story" ref={ref} aria-label="Présentation de CookCode">
      <div className="stage">
        <div className="cam">
          <canvas id="cv" aria-hidden="true" />
          <img className="plate" src={ASSETS.plate} alt="Une île de roche couverte de mousse flotte dans un ciel brumeux." />
          <div className="mist" aria-hidden="true" />
        </div>
        <video id="push" src={ASSETS.video} muted playsInline preload="auto" crossOrigin="anonymous" aria-hidden="true" />
        <div className="fog" aria-hidden="true">
          <i className="f0" />
          <i className="f1" />
          <i className="f2" />
        </div>

        <div className="layer L0">
          <div className="hero-copy">
            <span className="chip">Espace de travail IA</span>
            <h1>
              <span className="hero-line">
                <span>Tous vos modèles. Un seul espace.</span>
              </span>
            </h1>
          </div>
        </div>

        <div className="cam camF" aria-hidden="true">
          <img src={ASSETS.cutout} alt="" />
        </div>

        <div className="rock rk1" data-x="-.3" data-y="-.6" data-d="1.3" aria-hidden="true">
          <div className="bob">
            <img src={ASSETS.rocks} alt="" style={crop(30, 200, 260, 295)} />
          </div>
        </div>
        <div className="rock rk3" data-x="1" data-y=".55" data-d="1.8" aria-hidden="true">
          <div className="bob">
            <img src={ASSETS.rocks} alt="" style={crop(895, 240, 265, 270)} />
          </div>
        </div>

        <div className="layer L1">
          <div className="hud">
            <span className="cross" aria-hidden="true" />
            <span className="chip">Fournisseurs</span>
            <pre>{'PRÉRÉGLAGES   16\nPROTOCOLES     3\nSERVEUR TIERS  0'}</pre>
          </div>
          <p className="caption mono">
            Vos clés. Vos modèles.
            <br />
            Directement depuis votre machine,
            <br />
            sans serveur intermédiaire.
          </p>
          <p className="hint mono">
            <span className="hint__ring" aria-hidden="true">
              <i />
            </span>
            Défiler pour explorer
          </p>
        </div>

        <div className="layer L2">
          <div className="vision">
            <span className="chip">Notre vision</span>
            <h2>
              {words('Du chaos des API')}
              <br />
              {words('à un espace')}
              <br />
              {words('de travail clair')}
            </h2>
            <p>
              Une application de bureau pour découvrir, comparer
              <br />
              et utiliser les modèles de tous vos fournisseurs.
            </p>
          </div>
        </div>

        <div className="layer L3">
          <p className="acct">
            {words(
              'CookCode interroge chaque fournisseur avec votre clé, normalise ce qu’il déclare et vous montre les modèles réellement accessibles — rien n’est deviné, rien n’est inventé.',
            )}
          </p>
          {HOTSPOTS.map((h, i) => (
            <button
              key={h.label}
              type="button"
              className={`hot ${hot === i ? 'on' : ''}`}
              style={{ left: h.left, top: h.top }}
              onClick={() => setHot(v => (v === i ? null : i))}
              aria-expanded={hot === i}
            >
              <span className="hot__dot" aria-hidden="true" />
              <span className="hot__label">
                {h.label}
                <em>{h.value}</em>
              </span>
            </button>
          ))}
        </div>

        <div className="layer L4">
          <div className="cred">
            <span className="cred__tag mono">✕ Station locale</span>
            <h2>Vos clés restent dans le trousseau de votre système</h2>
          </div>
          <div className="carbon">
            <h4>
              Fournisseurs
              <br />
              préconfigurés
            </h4>
            <p className="carbon__note mono">Plus toute URL compatible</p>
            <p className="num">
              <b>0</b>
              <span className="mono">préréglages</span>
            </p>
            <span className="chip carbon__tag">3 protocoles</span>
            <svg viewBox="0 0 220 70" width="220" height="70" aria-hidden="true">
              <polyline points="0,60 30,55 60,57 90,44 120,46 150,30 180,24 214,10" fill="none" stroke="#c6f35c" strokeWidth="1.6" />
              <circle cx="90" cy="44" r="2.4" fill="#fff" />
              <circle cx="150" cy="30" r="2.4" fill="#fff" />
              <circle cx="214" cy="10" r="3.4" fill="#c6f35c" />
            </svg>
            <p className="carbon__foot mono">OpenAI · Anthropic · Gemini</p>
          </div>
          <ol className="feats">
            {FEATURES.map((f, i) => (
              <li key={f.label} className={feat === i ? 'on' : ''}>
                <a href={f.href} onClick={() => setFeat(i)}>
                  <span className="feats__i">{String(i + 1).padStart(2, '0')}</span>
                  <span>{f.label}</span>
                  <span className="feats__a" aria-hidden="true">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>

        <div className="prog" aria-hidden="true">
          <i />
        </div>
      </div>
    </section>
  );
}
