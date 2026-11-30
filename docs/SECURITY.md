# Sécurité

## Modèle de menace

| Menace | Mesure |
|---|---|
| Fuite de clé sur disque | Clés uniquement dans le trousseau OS (`keyring` : Keychain macOS, Credential Manager Windows, Secret Service Linux). SQLite ne contient que `secret_ref`. Un test vérifie l’absence de colonne de clé. |
| Fuite de clé via l’interface (XSS dans une réponse de modèle) | Le webview ne relit jamais une clé. Markdown rendu sans HTML brut, images distantes bloquées, liens ouverts hors de l’app (https uniquement). CSP stricte : `connect-src ipc:` — le webview ne peut joindre aucun hôte. |
| Exfiltration d’une clé vers un autre hôte | Chaque clé est **liée** à une URL de base et un schéma d’auth (`secrets.rs`). `http_request` refuse toute URL hors de ce préfixe (même schéma, hôte, port ; segments `..` résolus avant comparaison). Changer l’URL ou le schéma exige de ressaisir la clé. |
| Clé transmise par redirection | Redirections désactivées (`Policy::none`). Testé contre un serveur local. |
| En-têtes forgés par le webview | `authorization`, `x-api-key`, `x-goog-api-key`, `cookie`, `host`, `proxy-*`, `sec-*`… refusés. |
| HTTP en clair | Autorisé seulement pour boucle locale et réseaux privés (Ollama, LM Studio, passerelles internes). |
| Clé dans les messages d’erreur | Masquage côté Rust (valeur exacte) et côté TS (motifs connus : `sk-`, `nvapi-`, `hf_`, `gsk_`, `AIza`…). |
| Réponses énormes ou bloquées | Plafond 64 Mio par réponse, délai de connexion 15 s, délai d’inactivité configurable entre fragments, annulation. |
| Données corrompues | Réponses validées par gardes de type ; JSON SQLite corrompu → valeur de repli. |
| Base d’une version plus récente | Refus explicite de rétrograder le schéma. |

## Dossiers de code et commandes

Détail dans `docs/WORKSPACE.md`. En bref : accès limité aux dossiers choisis dans le sélecteur natif ; chemins relatifs validés côté Rust (liens symboliques sortants refusés) ; modifications de l’agent et commandes soumises à une confirmation native ; commandes sans shell (interpréteurs et `sudo` refusés), environnement réduit, délai, plafond de sortie, annulation ; Git en lecture seule ; `.git` jamais modifié.

## Export de conversations

`export_save` écrit uniquement à l’emplacement choisi dans la boîte « Enregistrer sous » native ; le webview propose un nom de fichier (réduit à un nom simple côté Rust), jamais un chemin. Formats Markdown et JSON seulement, 50 Mio au plus. L’export ne contient ni clé, ni URL de fournisseur, ni identifiant interne.

## Jeton GitHub

- Saisi une fois, lié à `https://api.github.com` dans le trousseau (même mécanisme que les clés IA), vérifié via `/user` ; en cas d’échec il est retiré du trousseau et rien n’est enregistré (vérifié en conditions réelles).
- Permissions recommandées : jeton à accès fin, lecture seule (Metadata, Contents, Pull requests, Issues, Actions facultatif).
- La base ne contient que `secret_ref` ; un test vérifie l’absence de colonne de jeton.
- Les réponses GitHub sont non fiables : champs validés, URL limitées à github.com, diffs rendus en texte, noms `owner/repo` validés contre l’injection de chemin (`..` refusé).
- La déconnexion retire le jeton du trousseau ; l’utilisateur est invité à le révoquer sur GitHub.

## Limites connues

- Un fournisseur **sans clé** (`auth: none`) peut être lié à n’importe quelle URL : une XSS hypothétique pourrait s’en servir comme relais. Le risque est limité par la CSP et le rendu Markdown sûr.
- Les commandes SQL sont génériques : le webview peut lire ou modifier la base locale (qui ne contient aucun secret).
- Sous Linux, sans service Secret Service actif, l’enregistrement d’une clé échoue avec un message explicite ; il n’y a volontairement **aucun repli en clair**.
- Les mises à jour automatiques signées ne sont pas encore en place (voir RELEASING.md).

## Signaler une vulnérabilité

Ouvrir une *security advisory* privée sur GitHub plutôt qu’une issue publique.
