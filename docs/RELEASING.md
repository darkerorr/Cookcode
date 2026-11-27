# Publication

## Aujourd’hui

- Versionnement sémantique ; la version est dans `package.json`, `apps/desktop/package.json`, `src-tauri/Cargo.toml` et `tauri.conf.json` (à garder alignées).
- La CI (`.github/workflows/ci.yml`) exécute typecheck, tests TypeScript, tests Rust et construit le frontend sur chaque push et pull request.

## À mettre en place (non fait)

1. **Clé de signature des mises à jour** : `pnpm tauri signer generate`. La clé privée et son mot de passe vont dans les secrets GitHub (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), la clé publique dans `tauri.conf.json`. Elle ne doit jamais être versionnée.
2. **Plugin updater** (`tauri-plugin-updater`) pointant vers `latest.json` des releases GitHub ; la vérification de signature reste toujours active.
3. **Workflow de release** sur tag `v*` avec `tauri-apps/tauri-action` : builds Linux (AppImage, deb, rpm), Windows (msi/nsis), macOS (dmg, universel), publication en brouillon puis validation manuelle.
4. **Signature de code** des installateurs (certificat Windows, Developer ID + notarisation Apple) — nécessite des comptes du propriétaire.
5. Le site vitrine lira les releases via l’API publique GitHub (aucun backend).
