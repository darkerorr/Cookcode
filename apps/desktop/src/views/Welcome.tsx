import { useMemo } from 'react';
import { DepthText, OrbitImages } from '@cookcode/ui-effects';
import { PROVIDER_PRESETS } from '@cookcode/providers';
import { useApp } from '../state/store';
import { monogramSvg } from '../lib/marks';
import { Button, Icon } from '../components/ui';

/** First-run screen: the providers CookCode can connect to, orbiting the name. */
export function Welcome() {
  const { setView, prefs, themes } = useApp();
  const images = useMemo(
    () => PROVIDER_PRESETS.map(p => ({ src: monogramSvg(p.identity.monogram, p.identity.color), alt: p.name })),
    [],
  );
  // Extrusion in the secondary accent so it never melts into the face colour.
  const theme = themes.find(t => t.id === prefs.themeId);
  const depthColor = theme?.palette.accent2 ?? '#c99bff';
  return (
    <section className="welcome glass" aria-labelledby="welcome-title">
      <div className="welcome__orbit">
        <OrbitImages
          images={images}
          shape="ellipse"
          radiusX={560}
          radiusY={150}
          rotation={-9}
          duration={60}
          itemSize={82}
          itemRadius={24}
          depth={0.7}
          shadow={0.4}
          paused={prefs.motion === 'off'}
          pathColor="color-mix(in srgb, currentColor 16%, transparent)"
          showPath
          centerContent={
            <h1 id="welcome-title" className="welcome__title">
              <DepthText
                text="CookCode"
                layers={22}
                depth={1.6}
                depthColor={depthColor}
                tilt={6}
                autoOrbit={false}
                fontSize="clamp(3rem, 8vw, 6.5rem)"
                fontWeight={800}
              />
            </h1>
          }
        />
      </div>
      <div className="welcome__body">
        <p className="welcome__lead">
          Un seul espace pour tous vos modèles. Connectez vos fournisseurs avec vos propres clés&nbsp;: CookCode découvre les modèles
          auxquels vous avez réellement accès et vous laisse les essayer, les comparer et les garder sous la main.
        </p>
        <div className="row row--center">
          <Button variant="primary" onClick={() => setView('providers')}><Icon name="plus" size={16} />Connecter un premier fournisseur</Button>
          <Button variant="ghost" onClick={() => setView('privacy')}>Où vont mes données ?</Button>
        </div>
        <p className="welcome__fine">{PROVIDER_PRESETS.length} fournisseurs préconfigurés, plus tout endpoint compatible OpenAI. Les clés restent dans le trousseau de votre système.</p>
      </div>
    </section>
  );
}
