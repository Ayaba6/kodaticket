# Kodaticket

Réservation de tickets de car. Le voyageur paie en ligne, un agent Kodaticket achète le ticket au guichet et le remet à la gare.

## Essayer sans Supabase

    npm install
    npm run demo

Ouvrir http://localhost:3002. Comptes : `70112233` (agent, par numéro), `superviseur@demo.test`, `admin@demo.test`, `compagnie@demo.test`, `gare@demo.test`, mot de passe `demo1234`.
Les données sont fictives, en mémoire, et effacées à l'arrêt. Pour une commande du jour, l'agent doit d'abord ouvrir sa journée.

## Brancher Supabase

1. Créer un **nouveau** projet Supabase, réservé à Kodaticket.
2. Dans SQL Editor, exécuter dans l'ordre les fichiers de `supabase/migrations`, une seule fois chacun.
3. Dans Authentication, désactiver les inscriptions publiques, puis créer votre utilisateur.
4. Dans SQL Editor, en faire le super administrateur :
   `select public.create_profile('ID-UTILISATEUR', 'Votre nom', 'admin', null, null);`
5. Copier `.env.example` en `.env` et y mettre l'URL et les clés du projet.
6. `npm run check:supabase` vérifie la connexion et les droits.
7. `npm run dev`, puis créer compagnies, gares, horaires et agents dans l'espace administrateur.

La clé `SUPABASE_SERVICE_ROLE_KEY` donne tous les droits : ne jamais la partager ni la publier.
Le GPS exige HTTPS (ou localhost).

## Avant la mise en ligne

`PAYMENT_MODE=simulation` valide les commandes **sans argent**. Ne jamais l'utiliser sur un site public.

## Organisation

- `supabase/migrations` : tables, règles métier et droits
- `app` : pages voyageur, espace équipe (`/espace`) et routes serveur (`/api`)
- `app/espace/console` : console du super administrateur et du superviseur
- `demo` : base locale de démonstration
- `tests` : `npm test`
