# Règles de workflow BioForge

À appliquer systématiquement dans ce projet, en particulier lorsqu'un step ou `/grill-me` est demandé :

1. **Toujours poser le contexte avant chaque question** :
   - Avant d'utiliser `ask_question` ou de lancer une modification, expliquer clairement en français ce qui va se passer, définir les termes techniques/biologiques employés et préciser concrètement à quoi correspond chaque option.
2. **Griller avant de coder (`/grill-me`)** :
   - Poser les questions de clarification une par une avec une option recommandée tant que des décisions importantes restent à trancher.
3. **Boucle build → dev → vérification immédiate sur `localhost`** :
   - Après avoir implémenté les modifications d'un step, exécuter `npm run typecheck`, `npm test` et `npm run build`.
   - S'assurer que le serveur de développement (`npm run dev`, hors sandbox sur Windows) tourne et est accessible sur `http://localhost:5173/`.
   - **Enchaîner directement avec un appel `ask_question`** (précédé d'un résumé court de ce qu'il faut observer/tester sur `localhost`) pour recueillir le retour utilisateur et itérer dans le même flux jusqu'à ce que tout soit validé.
4. **Clôture d'un step & préparation du suivant** :
   - Ne committer et ne pousser qu'après validation explicite de l'utilisateur sur `localhost`.
   - Commit en français suivant le format `Step N : ...`, puis `git push`, mise à jour de `ROADMAP.md`, et enchaîner avec les questions de préparation du step suivant.
