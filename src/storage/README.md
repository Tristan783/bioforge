# Module `storage/`

Persistance locale et partage de mondes BioForge (Step 6) :
- `validation.ts` : validation structurelle et sérialisation/désérialisation sûre des fichiers `.bioforge.json`.
- `shareUrl.ts` : encodage et décodage compacts de la graine RNG et des paramètres de monde dans l'URL (`?seed=...&size=...`).
- `worldDb.ts` : persistance locale dans **IndexedDB** (`bioforge-db`), incluant l'autosave silencieux (`__autosave__`) et la bibliothèque de mondes nommés.
- `fileIO.ts` : export téléchargeable et lecture locale de fichiers `.bioforge.json`.
