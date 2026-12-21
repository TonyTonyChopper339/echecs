# Problèmes d'échecs

Une petite appli web de problèmes d'échecs, sans fin. La difficulté suit le niveau de chaque joueur, avec plusieurs profils sur le même appareil.

- **Problèmes à l'infini** : ils viennent de la base publique de Lichess (plus de 5 millions de problèmes), chargés à la demande.
- **Difficulté progressive** : chaque joueur a un classement (façon Elo). Une réussite fait monter les points, un raté les fait baisser, et les problèmes suivants sont choisis autour de ce classement. Un niveau tous les 100 points, et des rangs : Pion, Cavalier, Fou, Tour, Dame, Roi, Grand maître.
- **Profils** : chacun a son avatar, son niveau, sa série, son historique et ses statistiques. Tout est enregistré dans le navigateur de l'appareil.
- **Aides** : indice en deux temps (la pièce à jouer, puis la case d'arrivée), solution animée, possibilité de rejouer un problème pour s'entraîner.
- Fonctionne sur ordinateur, tablette et téléphone (clic ou glisser-déposer).
- **Sprint** (règles du Puzzle Rush de Chess.com) : 3 min, 5 min ou Survie (sans chrono). Les problèmes commencent très faciles et durcissent à chaque fois, avec la même progression pour tout le monde ; 3 erreurs et c'est fini. Un record par mode, sans effet sur le classement.
- **Confort de jeu** : prémoves, flèches et cases colorées au clic droit (façon Chess.com), flèches ◀ ▶ (ou touches du clavier) pour revoir les coups, passage automatique au problème suivant.
- **Personnalisation** : 12 couleurs d'échiquier, 4 jeux de pièces (Maestro, Classique, Cardinal, Merida), 7 sons de pièces.
- **Analyse Stockfish** : à la fin d'un problème, bouton « Analyser » : barre d'évaluation, flèches des meilleurs coups, 3 meilleures suites ; on peut jouer des coups pour explorer. Le moteur tourne dans le navigateur.
- **Défis du jour** : 3 défis tirés au sort chaque jour pour chaque joueur (résoudre N problèmes, trouver des mats, faire une série, marquer N points en sprint…).
- **Trophées** : 111 trophées à débloquer (problèmes résolus, séries, rangs, thèmes, régularité, sprint…), avec une barre de progression pour chacun.
- **Parties en ligne** : onglet « En ligne ». Crée une partie (1 min à 15 | 10, ou sans pendule), choisis ta couleur et envoie le lien ou le code à 6 caractères à un ami. Coups en direct, prémoves, pendule tenue par le serveur, nulle, abandon, revanche, puis analyse de la partie avec Stockfish.
- **Duel de problèmes** : vous recevez les mêmes problèmes en même temps, 3 minutes, 3 erreurs et tu es éliminé ; tu vois le score de l'autre monter en direct.
- **Classement en ligne** : onglet « Classement » avec 7 tableaux (points, problèmes résolus, meilleure série, sprint 3 min, sprint 5 min, survie, trophées). Les scores sont envoyés automatiquement ; chaque profil peut se cacher du classement. Hébergé sur Supabase (offre gratuite), voir `supabase/classement.sql` (et `supabase/en-ligne.sql` pour les parties).

## Mettre en ligne sur GitHub Pages

1. Sur github.com, crée un nouveau dépôt **public**, par exemple `echecs`.
2. Dans le dépôt, clique sur **Add file → Upload files** et glisse **le contenu** de ce dossier : `index.html`, `README.md` et les dossiers `css`, `js` et `img`. `index.html` doit être à la racine du dépôt.
3. Clique sur **Commit changes**.
4. Va dans **Settings → Pages**. Sous « Build and deployment », choisis **Source : Deploy from a branch**, puis la branche **main** et le dossier **/ (root)**. Clique sur **Save**.
5. Après une ou deux minutes, le site est en ligne à l'adresse `https://TON-PSEUDO.github.io/echecs/`.

Si tu as déjà un site `TON-PSEUDO.github.io`, tu peux aussi mettre ces fichiers dans un sous-dossier `echecs/` de ce dépôt.

### Tester sur ton ordinateur

Ouvrir `index.html` par un double-clic ne marche pas : les navigateurs bloquent les modules JavaScript en `file://`. Lance plutôt un petit serveur dans ce dossier :

```
python3 -m http.server 8000
```

Ensuite, ouvre http://localhost:8000 dans ton navigateur.

## Les profils

- Les profils sont enregistrés **dans le navigateur de l'appareil** (localStorage). Un profil créé sur l'ordinateur n'apparaît pas sur le téléphone.
- Pour transférer un profil, clique sur l'icône de téléchargement de sa carte (ou passe par **Réglages → Exporter mon profil**). Ensuite, sur l'autre appareil, clique sur **Importer un profil**.
- Si l'historique du navigateur est effacé (« données de site »), les profils sont effacés aussi. Pense à les exporter de temps en temps.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `index.html` | Structure de la page |
| `css/style.css` | Apparence |
| `js/app.js` | Écrans, profils, déroulement d'un problème |
| `js/board.js` | Échiquier interactif |
| `js/puzzles.js` | Chargement des problèmes depuis Lichess et choix de la difficulté |
| `js/rating.js` | Classement, niveaux, rangs |
| `js/trophies.js` | Liste des trophées et conditions |
| `js/challenges.js` | Défis du jour |
| `js/storage.js` | Enregistrement des profils (le seul fichier à réécrire pour passer à de vrais comptes en ligne) |
| `js/sound.js` | Sons |
| `js/engine.js` | Analyse Stockfish |
| `js/online.js` | Parties en ligne et duels de problèmes |
| `js/net.js` | Échanges avec le serveur (Supabase) et temps réel |
| `js/leaderboard.js` | Classement en ligne |
| `js/vendor/chess.js` | Règles des échecs (bibliothèque chess.js) |

Pour déboguer, ajoute `?debug` à l'adresse : l'état de l'appli est alors accessible depuis la console via `window.__echecs`.

## Crédits et licences

- Problèmes : [base de problèmes de Lichess](https://database.lichess.org/#puzzles), domaine public (CC0). Chargés via l'API publique de lichess.org et, au-delà de ~1900 (l'API sans compte s'arrête vers 2000), via la copie officielle de la base sur Hugging Face ([Lichess/chess-puzzles](https://huggingface.co/datasets/Lichess/chess-puzzles)).
- Moteur d'analyse : [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19 « lite », licence GPLv3 (voir `js/vendor/stockfish/COPYING-GPL3.txt`).
- Temps réel : [supabase-js](https://github.com/supabase/supabase-js), licence MIT (voir `js/vendor/supabase/LICENSE`).
- Règles des échecs : [chess.js](https://github.com/jhlywa/chess.js), licence BSD-2 (voir `js/vendor/chess.js.LICENSE.txt`).
- Pièces : jeu « cburnett » de Colin M.L. Burnett (GPLv2+) et 3 autres jeux sous licence libre (GPL, Apache, MIT, CC BY, CC0) : détail dans `img/sets/CREDITS.md`.
- Sons des pièces : « SFX Kit » de Wyzowl (https://github.com/wyzowl/sfx-kit), domaine public (CC0), voir `sounds/LICENSE-CC0.txt`.
