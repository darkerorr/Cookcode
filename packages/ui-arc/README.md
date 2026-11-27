# @cookcode/ui-arc

Composants gratuits d’[Arc UI](https://uiarc.dev) (licence MIT, © 2026 Elia Kuratli — voir `LICENSE-ARC.md`), copiés **sans modification** depuis leur registre public et thémés par `src/arc-tokens.css`, qui relie les jetons Arc aux jetons `--cc-*` de CookCode.

| Composant | Usage dans CookCode |
|---|---|
| EmptyState | états vides réels (aucun dépôt, aucun résultat…) |
| Badge | statuts (PR ouverte/fusionnée, clé présente, modèle vérifié…) |
| Avatar, AvatarGroup | comptes GitHub, auteurs, contributeurs |
| ScrollArea | listes à hauteur limitée |
| ExpandingSearch | recherche connectée à des données réelles |
| UsageMeter | quotas réels (limite d’API GitHub…) |

Non inclus :
- **Arc Pro** (TOC Progress, Presence Stack, Metric Ticker) : licence payante, jamais reconstruit. CookCode utilise des composants originaux lorsqu’un besoin équivalent existe.
- **Password Strength** : aucun coffre à mot de passe maître n’existe encore dans CookCode.
- **Cookie Consent** : le site vitrine ne dépose aucun cookie et ne charge aucun script facultatif.

`Avatar` et `AvatarGroup` exposent une prop `status` (en ligne / hors ligne) : CookCode ne la renseigne jamais, faute d’infrastructure de présence réelle.

Mise à jour : récupérer `https://uiarc.dev/r/<nom>.json`, remplacer les fichiers, régénérer `src/sources.sha256` (`cd src/arc && find . -type f | sort | xargs sha256sum > ../sources.sha256`).
