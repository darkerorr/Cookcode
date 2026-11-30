# Espace de développement et agent de code

L’espace de développement (vue « Espace de développement ») réunit un explorateur de fichiers, un éditeur (CodeMirror 6), un panneau de commandes, un panneau Git en lecture seule et un agent de code. Ce document décrit ce qui est réellement implémenté et les garanties de sécurité.

## Accès aux fichiers

- Un dossier n’est accessible qu’après avoir été **choisi dans le sélecteur natif** (`workspace_pick`, côté Rust). Le webview n’a aucune permission `dialog` ni `fs` : il ne peut ni ouvrir de sélecteur, ni désigner un chemin absolu.
- Le registre des dossiers autorisés est un fichier géré par Rust (`workspaces.json` dans le dossier de données). « Oublier » un dossier le retire du registre sans toucher aux fichiers.
- Chaque chemin reçu du webview est **relatif** au dossier choisi : chemins absolus et segments `..` refusés, puis le chemin canonique est comparé à la racine canonique (un lien symbolique qui sort du dossier est refusé). Voir `apps/desktop/src-tauri/src/workspace.rs`.
- Limites : 5000 entrées par dossier listé, 2 Mio par fichier lu (fichiers binaires détectés et non affichés).
- Enregistrement depuis l’éditeur (`fs_write`, Ctrl/⌘ S, action explicite de l’utilisateur) : écriture atomique (fichier temporaire puis renommage), confinée au dossier, jamais dans `.git`. Cette commande n’affiche pas de confirmation native : l’interface ne l’appelle que pour un onglet que vous avez ouvert et modifié, mais Rust ne vérifie pas qu’il s’agit bien de cet onglet (voir « Limites connues »).

## Recherche dans le dossier

`fs_search` (Rust, lecture seule) parcourt le dossier choisi sans suivre les liens symboliques et ignore `.git`, `node_modules`, `target`, `dist`, `build`, les fichiers binaires et ceux de plus de 1 Mio. Limites : 20 000 fichiers lus, 500 résultats ; l’interface indique quand une limite est atteinte. Un résultat ouvre le fichier à la ligne concernée.

## Modifications proposées par l’agent

- L’agent ne modifie rien lui-même : il **propose** un ensemble de changements (création, modification, suppression ; 40 fichiers au plus par proposition), affichés en diff côte à côte.
- L’application d’une proposition passe par `changes_apply`, qui ouvre une **boîte de confirmation native** (Rust) listant les fichiers. Refuser dans cette boîte n’écrit rien.
- Règles vérifiées côté Rust pour l’ensemble avant toute écriture : 200 changements au plus, `.git` jamais modifié, une création n’écrase jamais un fichier existant, et une modification/suppression échoue si le fichier a changé depuis la lecture par l’agent (contenu attendu comparé).

## Exécution de commandes

- `exec_run` lance **un programme et ses arguments, sans shell** : pas de pipes, redirections, `&&`, ni expansion. Les interpréteurs de shell et outils d’élévation sont refusés (`sh`, `bash`, `zsh`, `fish`, `dash`, `ksh`, `csh`, `tcsh`, `cmd`, `powershell`, `pwsh`, `sudo`, `doas`, `su`).
- Chaque exécution, qu’elle vienne de l’utilisateur ou de l’agent, demande une **confirmation native** affichant la ligne de commande et le dossier.
- Le dossier de travail est toujours à l’intérieur du dossier choisi. L’environnement est vidé puis reconstruit avec une liste courte (`PATH`, `HOME`, `USER`, `LANG`, `TERM`, dossiers temporaires…) plus `CI=1` et `NO_COLOR=1` : les variables du processus CookCode (et donc d’éventuels secrets d’environnement) ne sont pas transmises.
- Délai par défaut 10 min (maximum 1 h), sortie plafonnée à 4 Mio, journal visible en direct, bouton « Arrêter » (le processus est tué).
- Aucun code provenant d’un dépôt ou d’une réponse d’IA n’est exécuté automatiquement.

## Onglet Problèmes

Les erreurs et avertissements sont extraits de la sortie de la **dernière commande terminée** que vous avez lancée (formats tsc, rustc/cargo, gcc/clang, ESLint « unix » et « stylish », `packages/code-execution/src/diagnostics.ts`). Aucune analyse ne tourne en arrière-plan : sans commande, l’onglet est vide. Une ligne qui ne correspond à aucun format est ignorée.

## Git

Lecture seule : `git status --porcelain` et `git show HEAD:<chemin>` (pour le diff avec la dernière version validée). Aucun commit, push ni checkout n’est exécuté depuis l’application.

## Agent de code (`packages/code-agent`)

Boucle tour par tour avec le modèle choisi (n’importe quel fournisseur configuré, via le transport natif : la clé reste dans le trousseau). Chaque réponse du modèle se termine par un bloc ` ```cookcode-action ` JSON validé strictement :

| Action | Effet |
|---|---|
| `plan` | affiche les étapes prévues |
| `list` | liste un dossier (arborescence limitée à 300 entrées, sans `.git`, `node_modules`, `target`…) |
| `read` | lit jusqu’à 8 fichiers (24 000 caractères chacun au plus) |
| `propose` | propose des changements → attente de votre décision |
| `command` | propose une commande → attente de votre décision, puis confirmation native |
| `ask` | pose une question → attente de votre réponse |
| `done` | résumé final |

Limites : 24 étapes par tâche, 3 réponses mal formées tolérées, sortie de commande renvoyée au modèle tronquée à 12 000 caractères. Le contenu des fichiers lus est envoyé au fournisseur choisi : c’est indiqué dans l’interface.

États d’une tâche : `queued`, `planning`, `running`, `waiting_approval`, `completed`, `failed`, `cancelled`. Les tâches et leur journal sont enregistrés (`agent_tasks`, `agent_events`, schéma v3) ; une tâche interrompue par la fermeture de l’application est marquée `failed` au démarrage suivant.

## Limites connues

- Pas de terminal interactif : les programmes qui attendent une saisie reçoivent une entrée fermée.
- Pas de serveur de langage (autocomplétion sémantique, diagnostics en continu) : l’onglet Problèmes dépend des commandes que vous lancez.
- Les commandes autorisées tournent avec les droits de l’utilisateur : la confirmation native est la barrière principale ; lire la commande avant d’accepter.
- `fs_write` est appelable par le webview sans confirmation pour tout fichier du dossier choisi (hors `.git`). Une XSS hypothétique dans le webview pourrait donc écrire dans ce dossier ; le risque est limité par la CSP stricte et le rendu Markdown sans HTML brut. Les écritures de l’agent, elles, passent toujours par `changes_apply` et sa confirmation native.
- Le panneau Git ne montre pas l’historique (voir GitHub Center pour les dépôts distants).
