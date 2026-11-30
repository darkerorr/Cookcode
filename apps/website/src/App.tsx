import { useEffect, useState } from 'react';
import { Story } from './story/Story';
import { Features } from './sections/Features';
import { Workspace } from './sections/Workspace';
import { Providers } from './sections/Providers';
import { Themes } from './sections/Themes';
import { Downloads } from './sections/Downloads';
import { Docs } from './sections/Docs';
import { Faq } from './sections/Faq';
import { Footer } from './sections/Footer';

const MENU = [
  ['Fonctionnalités', '#fonctionnalites'],
  ['Développement', '#developpement'],
  ['Fournisseurs', '#fournisseurs'],
  ['Thèmes', '#themes'],
  ['Documentation', '#docs'],
] as const;

function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const story = document.getElementById('story');
    const on = () => setSolid(!!story && story.getBoundingClientRect().bottom < innerHeight * 0.4);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`nav ${solid ? 'is-solid' : ''}`}>
      <a className="logo" href="#story" aria-label="CookCode, retour en haut">
        <img src="/cookcode-mark.svg" alt="" />
        CookCode
      </a>
      <nav className="menu" aria-label="Navigation principale">
        {MENU.map(([label, href]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </nav>
      <a className="talk" href="#telecharger">
        Télécharger
        <i aria-hidden="true">›</i>
      </a>
    </header>
  );
}

export function App() {
  return (
    <>
      <a href="#fonctionnalites" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded focus:bg-lime focus:px-3 focus:py-2">
        Passer l’animation d’introduction
      </a>
      <Nav />
      <main>
        <Story />
        <Features />
        <Workspace />
        <Providers />
        <Themes />
        <Downloads />
        <Docs />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
