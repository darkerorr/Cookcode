# Design system

## Jetons

Le moteur (`packages/theme-engine`) transforme un `ThemeDefinition` + des `AppearancePrefs` en variables CSS `--cc-*` appliquées sur `<html>` : couleurs (fond, arrière-plan, surfaces 1-3, bordures, texte ×3, accents, états), verre (`--cc-glass-filter`, `--cc-specular`, grain), formes (rayons sm→xl), profondeur (ombres, lueur), typographie (sans, display, mono, graisse, interlettrage, taille), mouvement (durées, courbes), densité.

Un thème est une identité complète : matière (verre ou solide), lumière, géométrie, typographie, mouvement. Les tests imposent que les 11 thèmes diffèrent sur ces axes et respectent les contrastes WCAG (texte ≥ 7:1, secondaire ≥ 4,5:1, discret ≥ 3:1, libellés de bouton d’accent ≥ 4,5:1).

Polices embarquées (Fontsource, OFL) : Geist, Space Grotesk, Fraunces, Chakra Petch, JetBrains Mono — aucune requête à un service externe.

## Échelles

Toutes les tailles viennent de jetons calculés par le moteur de thèmes ; aucun composant n’utilise de valeur arbitraire.

| Famille | Jetons | Valeurs à 100 % |
|---|---|---|
| Typographie | `--cc-text-xs` → `--cc-text-3xl` | 11,5 · 12,5 · 14 · 15 · 17 · 20 · 24 · 30 px (suivent le réglage « Taille du texte ») |
| Espacement | `--cc-space-1` → `--cc-space-16` | grille de 4 px (4, 8, 12, 16, 20, 24, 32, 40, 48, 64), suit la densité |
| Graisses | `--cc-weight-regular/medium/semibold` | 420, 520, 600 |
| États | `--cc-hover`, `--cc-pressed`, `--cc-disabled-opacity`, `--cc-accent-ring` | survol, appui, désactivé, focus |
| Rayons | `--cc-radius-sm/md/lg/xl` | dérivés du thème |
| Mouvement | `--cc-dur-fast/base/slow`, `--cc-ease` | coupés en mouvement réduit |

## Matières : contenu et chrome

- **Contenu** (`.glass`, panneaux, cartes) : surface du thème. Le flou n’est appliqué que si la surface est translucide (`--cc-glass-filter` vaut `none` sur les surfaces opaques).
- **Chrome** (`.chrome` : barre latérale, menus, dialogues, notifications) : seul endroit où le verre est utilisé (`--cc-chrome-bg`, `--cc-chrome-filter`).

Thème par défaut : **CookCode** (graphite, surfaces pleines, accent cobalt `#8ab4ff`, second accent sarcelle `#5eead4`, repris du logo).

## Marques des fournisseurs

Les logos viennent de `@cookcode/brand` (voir son README pour la provenance de chaque fichier). `BrandMark` place chaque logo dans une tuile carrée de taille fixe, choisit la variante claire ou sombre selon `data-scheme`, et affiche des initiales neutres quand aucun logo officiel ne peut être utilisé.

## Composants d’interface

| Composant | Rôle |
|---|---|
| `BrandMark` / `ProviderMark` | identité d’un fournisseur ou du laboratoire d’un modèle |
| `Menu` | menu déroulant accessible (flèches, Échap, clic extérieur, retour du focus) |
| `[data-tooltip]` | infobulle des boutons à icône seule (délai 350 ms) |
| `.page`, `.page__head` | pages de type document (Vue d’ensemble, Fournisseurs, GitHub, Apparence, Données) |
| `.pane`, `.column` | espaces de travail en panneaux (Chat, Comparer, Modèles, explorateur GitHub) |
| `.statcard`, `.panel`, `.row-item`, `.timeline`, `.checklist` | tableau de bord |
| `.pcard` | carte fournisseur |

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
