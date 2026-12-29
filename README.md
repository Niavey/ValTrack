# ValTrack

Registre de performances Valorant : classement des joueurs, tournois, records BO3/BO5,
MVP/MJ et classement Elo des équipes. React + Vite, données stockées dans Supabase.

## Démarrer

```bash
npm install
cp .env.example .env   # puis remplis l'URL et la clé publique de ton projet Supabase
npm run dev
```

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build` | build de production dans `dist/` |
| `npm run lint` | analyse du code (oxlint) |
| `npm test` | tests des calculs (Vitest) |

## Organisation du code

```
src/
  App.jsx             état de l'appli : chargement, sauvegarde Supabase, navigation
  pages/              une page par fichier (classement, joueur, équipe, tournois, match…)
  components/         pièces d'interface partagées
    common.jsx        petits composants réutilisés (liens, badges, cartes, historique)
    format.js         utilitaires d'affichage
    context.jsx       droits d'édition, navigation, onglet et période de la page
    modals.jsx        fenêtres de saisie (joueur, profil, connexion, import, équipe)
    MatchEditor.jsx   saisie d'un match
  valtrackDb.js       lecture / écriture Supabase
  supabaseClient.js   connexion Supabase
  domain/             calculs purs, testés
    stats.js          stats joueurs : ajout/retrait d'un match, dérivées (KD, KDA…), tri
    records.js        format BO3/BO5, MVP/MJ, records sur un match
    elo.js            classement Elo des équipes
    filters.js        filtres du classement et des records
supabase/
  securite-rls.sql    règles d'accès : lecture publique, écriture réservée aux connectés
  etape-c-organisations.sql  organisations (correction manuelle du roster)
  etape-e-reglages.sql       agents et maps ajoutés depuis l'appli
  etape-nul-forfait.sql      match nul et forfait / abandon
  etape-index-stats.sql      index des stats de match (sauvegardes plus rapides)
  etape-vainqueurs.sql       plusieurs vainqueurs par tournoi (ex. un par groupe)
```

## Sécurité

La clé `VITE_SUPABASE_ANON_KEY` est publique par nature (elle finit dans le JavaScript du
site). Ce qui protège les données, ce sont les règles RLS de Supabase : voir
`supabase/securite-rls.sql` et le bouton **Connexion** en haut de l'appli.
