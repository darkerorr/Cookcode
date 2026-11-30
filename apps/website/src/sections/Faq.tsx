import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const QA = [
  {
    q: 'Où sont stockées mes clés API ?',
    a: 'Dans le trousseau de votre système : Trousseau macOS, Gestionnaire d’identification Windows ou Secret Service sous Linux. Elles ne sont jamais écrites dans la base de CookCode, et l’interface ne les relit pas : c’est la couche native qui les ajoute aux requêtes.',
  },
  {
    q: 'Mes conversations passent-elles par un serveur CookCode ?',
    a: 'Non. Il n’y a ni serveur, ni compte, ni télémétrie. Un message part directement de votre ordinateur vers le fournisseur du modèle choisi, et l’historique reste dans une base SQLite locale.',
  },
  {
    q: 'Comment CookCode sait-il quels modèles je peux utiliser ?',
    a: 'Il interroge la liste de modèles de chaque fournisseur avec votre clé. Un modèle listé devient « vérifié » seulement après une vraie réponse. Les prix, contextes et capacités ne s’affichent que si le fournisseur les publie.',
  },
  {
    q: 'Puis-je utiliser des modèles locaux ?',
    a: 'Oui : Ollama et LM Studio sont préconfigurés, et toute URL locale compatible OpenAI peut être ajoutée. Dans ce cas, rien ne quitte votre machine ou votre réseau.',
  },
  {
    q: 'Une clé peut-elle être envoyée à un autre site ?',
    a: 'Chaque clé est liée à l’adresse de son fournisseur. Une requête vers une autre adresse est refusée, les redirections ne sont pas suivies, et changer l’adresse d’un fournisseur exige de saisir la clé à nouveau.',
  },
  {
    q: 'L’agent de code peut-il modifier mes fichiers sans mon accord ?',
    a: 'Non. Il n’accède qu’au dossier que vous avez ouvert, propose ses modifications sous forme de diff et ses commandes en clair. Rien n’est écrit ni exécuté avant votre validation dans une fenêtre native. Les commandes tournent sans shell, avec un environnement réduit, et peuvent être arrêtées.',
  },
  {
    q: 'CookCode est-il gratuit ?',
    a: 'L’application n’a pas d’abonnement. Vous payez uniquement vos fournisseurs, selon leurs propres tarifs. La licence du code sera précisée dans le dépôt.',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const reduce = useReducedMotion();
  return (
    <section id="faq" className="bg-white px-[18px] py-24 md:px-[34px]" aria-labelledby="faq-title">
      <div className="mx-auto grid max-w-[1400px] gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div>
          <span className="chip">Questions</span>
          <h2 id="faq-title" className="mt-5 text-[clamp(34px,3.9vw,58px)] font-medium leading-none tracking-[-0.04em]">
            Ce qu’on nous demande
          </h2>
        </div>
        <ul className="border-t border-rule">
          {QA.map((item, i) => {
            const isOpen = open === i;
            return (
              <li key={item.q} className="border-b border-rule">
                <h3>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-6 py-5 text-left text-[19px] font-medium tracking-[-0.02em] hover:text-moss"
                    aria-expanded={isOpen}
                    aria-controls={`faq-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                  >
                    {item.q}
                    <span className="grid h-6 w-6 flex-none place-items-center rounded bg-lime text-ink" aria-hidden="true">
                      <span className={`transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`}>+</span>
                    </span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`faq-${i}`}
                      initial={reduce ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="max-w-[640px] pb-6 text-[15px] leading-relaxed text-sage">{item.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
