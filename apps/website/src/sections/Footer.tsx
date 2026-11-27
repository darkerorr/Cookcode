import { DepthText } from '@cookcode/ui-effects';
import { REPO_URL } from '../lib/assets';

export function Footer() {
  return (
    <footer id="a-propos" className="bg-ink px-[18px] pb-10 pt-24 text-white md:px-[34px]">
      <div className="mx-auto max-w-[1400px]">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <span className="chip">À propos</span>
            <p className="mt-6 max-w-[620px] text-[clamp(20px,1.9vw,28px)] leading-[1.2] tracking-[-0.02em]">
              CookCode est une application de bureau indépendante dont le code est public sur GitHub. Elle réunit vos fournisseurs d’IA dans un seul espace, sans serveur à elle et sans collecte de données.
            </p>
          </div>
          <nav aria-label="Liens du pied de page" className="mono grid grid-cols-2 content-start gap-3 text-[11px]">
            <a href="#fonctionnalites" className="hover:text-lime">Fonctionnalités</a>
            <a href="#fournisseurs" className="hover:text-lime">Fournisseurs</a>
            <a href="#themes" className="hover:text-lime">Thèmes</a>
            <a href="#telecharger" className="hover:text-lime">Téléchargement</a>
            <a href="#docs" className="hover:text-lime">Documentation</a>
            <a href="#faq" className="hover:text-lime">Questions</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer noopener" className="hover:text-lime">Code source</a>
            <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer noopener" className="hover:text-lime">Signaler un problème</a>
          </nav>
        </div>
        <div className="mt-20 flex justify-center overflow-hidden text-white" aria-hidden="true">
          <DepthText text="CookCode" layers={26} depth={2} depthColor="#a9dd3a" tilt={7} fontSize="clamp(4rem, 15vw, 13rem)" fontWeight={600} autoOrbit={false} />
        </div>
        <div className="mono mt-16 flex flex-wrap justify-between gap-4 border-t border-white/15 pt-6 text-[10px] text-white/55">
          <span>Composants DepthText, ElectricBorder, OrbitImages (Dominik Koch) et LogoLoop : React Bits, licence MIT + Commons Clause.</span>
          <span>Images et vidéo générées avec Higgsfield.</span>
        </div>
      </div>
    </footer>
  );
}
