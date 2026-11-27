# Design system

## Jetons

Le moteur (`packages/theme-engine`) transforme un `ThemeDefinition` + des `AppearancePrefs` en variables CSS `--cc-*` appliquées sur `<html>` : couleurs (fond, arrière-plan, surfaces 1-3, bordures, texte ×3, accents, états), verre (`--cc-glass-filter`, `--cc-specular`, grain), formes (rayons sm→xl), profondeur (ombres, lueur), typographie (sans, display, mono, graisse, interlettrage, taille), mouvement (durées, courbes), densité.

Un thème est une identité complète : matière (verre ou solide), lumière, géométrie, typographie, mouvement. Les tests imposent que les 11 thèmes diffèrent sur ces axes et respectent les contrastes WCAG (texte ≥ 7:1, secondaire ≥ 4,5:1, discret ≥ 3:1, libellés de bouton d’accent ≥ 4,5:1).

Polices embarquées (Fontsource, OFL) : Geist, Space Grotesk, Fraunces, Chakra Petch, JetBrains Mono — aucune requête à un service externe.

## Ajouter un thème

1. Ajouter un objet à `BUILT_IN_THEMES` (`packages/theme-engine/src/themes.ts`) en renseignant **tous** les champs.
2. `pnpm test` : les tests de contraste et d’unicité s’appliquent automatiquement.
3. Si le thème doit activer un effet décoratif (ex. `ElectricBorder`), le déclarer dans `effects`.

Les thèmes utilisateur sont une base + surcharges validées (`createCustomTheme`), stockés dans la table `themes`.

## Composants React Bits

| Composant | Usage dans CookCode |
|---|---|
| `DepthText` | Titre de l’écran d’accueil (extrusion dans le second accent du thème) |
| `OrbitImages` | Orbite des fournisseurs sur l’écran d’accueil (monogrammes générés, pas de logos officiels) |
| `ElectricBorder` | Réponse mise en avant en comparaison, seulement pour les thèmes qui l’activent (Cyberpunk, Neon) et si les animations ne sont pas coupées |
| `LogoLoop` | Réservé au site vitrine |

Sources copiées à l’identique depuis `cookcode.txt` (test d’intégrité), typées par des `.d.ts`. Tous respectent `prefers-reduced-motion` et suspendent leur boucle hors écran.

## Composants Arc UI

`packages/ui-arc` contient les composants gratuits d’Arc UI (MIT) copiés sans modification, figés par empreinte SHA-256 (`src/sources.sha256`, vérifié par un test). `src/arc-tokens.css` relie leurs variables (`--foreground`, `--surface`, `--space-*`…) aux jetons `--cc-*` : ils suivent donc tous les thèmes. Utilisés aujourd’hui dans le centre GitHub (EmptyState, Badge, Avatar, AvatarGroup, ExpandingSearch, UsageMeter). La prop `status` d’Avatar n’est jamais renseignée (pas de présence réelle).

## Ajouter un composant

Composant d’application : `apps/desktop/src/components/`, styles via jetons uniquement. Composant React Bits : copier la variante JS + CSS dans `packages/ui-effects/src/<Nom>/`, ajouter un `.d.ts`, l’exporter dans `index.ts`, l’ajouter au test d’intégrité si sa source est versionnée dans le dépôt, et vérifier la licence.

## Règles d’interface

- Pas de bouton décoratif : chaque contrôle fait quelque chose.
- Pas de donnée inventée : « Non communiqué » plutôt qu’une estimation.
- Les erreurs disent ce qui s’est passé et quoi faire ; elles ne s’excusent pas.
- Focus clavier visible partout ; animations réduites selon le système ou les préférences.
