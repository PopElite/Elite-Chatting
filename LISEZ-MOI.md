# Telegram CMS

Interface web (React + Vite) pour gérer des conversations Telegram avec une petite
équipe : messagerie, scripts, médias, ventes, statistiques, envois en masse.

## ⚠️ Sécurité avant tout

- Le fichier `.env` ne doit **jamais** être commité ni partagé. Il contient l'accès à ton compte Telegram.
- Si des identifiants ont déjà circulé (capture d'écran, message, dépôt public) :
  - régénère l'`API_HASH` sur https://my.telegram.org ;
  - change `APP_PASSWORD` ;
  - déconnecte les sessions inconnues dans Telegram (Appareils).
- `data/session.txt` et la variable `TG_SESSION` donnent un accès complet au compte : à traiter comme un mot de passe.
- En production, sers toujours l'outil en **HTTPS** (Netlify + Render le font automatiquement).

## Lancer en local

1. Installe Node.js 18 ou plus : https://nodejs.org
2. Copie `.env.example` en `.env` et remplis au minimum :
   - `API_ID` et `API_HASH` (https://my.telegram.org > API development tools)
   - `APP_PASSWORD` (long et unique)
3. Dans ce dossier :

```bash
npm install
npm run build
npm start
```

4. Ouvre http://localhost:3000, entre le mot de passe admin, puis ton numéro Telegram et le code reçu.
5. Après le premier login, les logs affichent `TG_SESSION=...`. Copie cette valeur dans
   ton `.env` (ou dans les variables d'environnement de l'hébergeur) pour conserver la
   session après un redémarrage.

Développement front avec rechargement à chaud :

```bash
npm run dev
```

Vite relaie `/api` vers `http://localhost:3000` (modifiable via `VITE_PROXY_TARGET`).

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `API_ID` / `API_HASH` | oui | Identifiants API Telegram |
| `APP_PASSWORD` | oui | Mot de passe du compte admin |
| `TG_SESSION` | recommandé | Session Telegram persistante (cloud) |
| `PORT` | non | Port d'écoute (défaut `3000`, Render l'injecte) |
| `HOST` | non | Interface d'écoute (défaut `0.0.0.0`) |
| `CORS_ORIGIN` | oui en cloud | URL(s) du front autorisées, séparées par des virgules |
| `DATA_DIR` | non | Dossier de `store.json` + médias (défaut `./data`) |
| `SUPABASE_URL` | recommandé | URL du projet Supabase (stockage durable) |
| `SUPABASE_SERVICE_ROLE_KEY` | recommandé | Clé service_role (serveur uniquement) |
| `SUPABASE_BUCKET` | non | Bucket Storage (défaut `media`) |
| `VITE_API_URL` | oui sur Netlify | URL du serveur Node, ex. `https://mon-api.onrender.com` |
| `GOOGLE_TRANSLATE_KEY` | non | Traduction via Google (sinon MyMemory) |
| `FFMPEG_PATH` | non | Force un exécutable ffmpeg (sinon `ffmpeg-static`) |

## Étape 1 — Bases gratuites

### Supabase
1. Crée un projet gratuit sur https://supabase.com.
2. SQL Editor > colle le contenu de `supabase/schema.sql` > Run.
   Cela crée `employees`, `notes`, `scripts`, `sales`, `media` et le bucket Storage privé `media`.
3. Récupère dans Project Settings > API : `Project URL`, clé `anon` (front) et clé
   `service_role` (serveur uniquement, jamais côté navigateur).

> Le serveur est maintenant branché sur Supabase : renseigne `SUPABASE_URL` et
> `SUPABASE_SERVICE_ROLE_KEY` pour activer le stockage durable (état complet dans
> `app_state`, médias dans le bucket `media`). Sans ces variables, il retombe
> automatiquement sur `data/store.json` + `data/media` en local.
>
> Au premier démarrage avec Supabase, les médias présents dans `data/media` sont
> téléversés automatiquement dans le bucket, et le contenu de `store.json` initialise
> `app_state`. Les tables `employees`, `notes`, `scripts`, `sales` et `media` sont
> synchronisées à chaque sauvegarde pour tes requêtes/reporting SQL.

### GitHub
```bash
git init
git add .
git commit -m "Telegram CMS prêt pour le déploiement"
git remote add origin https://github.com/TON_COMPTE/telegram-cms.git
git push -u origin main
```
Le `.gitignore` exclut déjà `.env`, `node_modules`, `dist` et `data`. Vérifie avec
`git status` qu'aucun secret n'apparaît avant de pousser.

### Netlify (front-end)
1. New site from Git > choisis le dépôt.
2. Build command : `npm run build` — Publish directory : `dist` (déjà dans `netlify.toml`).
3. Environment variables : `VITE_API_URL = https://TON-API.onrender.com`.
4. Tu obtiens une URL de test `https://....netlify.app`.

## Étape 2 — Code prêt pour le cloud (fait)

- Écoute sur `process.env.PORT || 3000` et `0.0.0.0`.
- Front : toutes les URL d'API passent par `VITE_API_URL` (plus de `localhost` codé en dur).
- Session Telegram : support de `TG_SESSION` en plus du fichier local.
- Données et médias persistés sur Supabase (état `app_state` + bucket `media`), avec repli local.
- Cloud : bibliothèque de médias indépendante des scripts, sélection multiple pour créer un script.
- PPV : aperçu flouté généré à l'upload (`sharp` + `ffmpeg` pour les vidéos), déverrouillage après preuve photo du paiement.
- CORS configurable via `CORS_ORIGIN`.
- Écriture de `store.json` atomique (fichier temporaire + renommage).
- Endpoint de santé public : `GET /api/health`.

## PPV flouté et déverrouillage

1. **Admin** : Cloud > Bibliothèque de médias > ajoute photos, vidéos ou audios. Chaque
   fichier reçoit automatiquement un aperçu verrouillé : photo floutée, vraie image de
   la vidéo floutée (ffmpeg), ou visuel cadenas pour les audios/fichiers. Le média peut
   rester dans la bibliothèque ou être ajouté à un script.
2. **Chatteur** : dans une conversation, bouton PPV > sélectionne le(s) média(s), le prix
   et le texte. « Flouter l’aperçu envoyé au client » est coché par défaut. Le client
   reçoit l’aperçu flouté avec le prix.
3. Le client paie **hors CMS** et envoie sa photo de preuve dans Telegram.
4. **Chatteur** : fiche du fan > PPV en attente > « Dernière photo du client » (récupère
   automatiquement la photo reçue dans Telegram) ou « Ajouter la preuve photo » (import
   manuel), puis « Déverrouiller ». Le serveur envoie le média réel et enregistre la
   vente. Le déverrouillage est bloqué sans preuve photo.
5. Si l’option de flou est décochée, le média réel part immédiatement ; l’offre reste à
   marquer payée pour le suivi.

Les preuves photo sont stockées dans le même bucket Storage privé (`media`) et ne
figurent pas dans la bibliothèque publique.

## Étape 3 — Héberger le serveur Node

### Option A — gratuit, pour tester
**Render** : connecte le dépôt, Render détecte `render.yaml` (ou crée un Web Service
Node : build `npm install && npm run build`, start `npm start`). Renseigne les variables
`API_ID`, `API_HASH`, `APP_PASSWORD`, `TG_SESSION`, `CORS_ORIGIN`.

Limites de l'offre gratuite : mise en veille après inactivité (le bot Telegram se
déconnecte) et disque éphémère. La session survit grâce à `TG_SESSION`, mais les
médias et `store.json` sont perdus à chaque redéploiement → migration Supabase conseillée.

**Cloudflare Tunnel** (pendant tes sessions de travail) :
```bash
cloudflared tunnel --url http://localhost:3000
```
Cloudflare affiche une URL `https://....trycloudflare.com` à mettre dans `VITE_API_URL`.

### Option B — stable, avec un petit budget
Prends un petit VPS (toujours actif) et lance le serveur avec un gestionnaire de
processus, par exemple `pm2` :
```bash
npm install -g pm2
pm2 start server/index.js --name telegram-cms
pm2 save
pm2 startup
```
Place un reverse proxy HTTPS (Caddy ou Nginx) devant le port 3000.

## Checklist de mise en ligne

- [ ] `API_ID`, `API_HASH`, `APP_PASSWORD` régénérés si exposés
- [ ] `.env` absent du dépôt Git
- [ ] Schéma `supabase/schema.sql` exécuté
- [ ] `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` définis sur Render
- [ ] `VITE_API_URL` défini sur Netlify
- [ ] `CORS_ORIGIN` = URL Netlify sur Render
- [ ] `TG_SESSION` défini sur Render
- [ ] `GET /api/health` répond `{"ok":true,...}`
- [ ] Test : login admin, ouverture d'une conversation, envoi d'un message

## Paiement manuel par lien « Paie-moi ici maintenant »

1. Dans l'onglet **Paiements**, remplis au moins un moyen (PayPal, IBAN, lien d'achat de carte cadeau). Seuls les moyens remplis apparaissent chez le fan.
2. Définis `PUBLIC_URL` (adresse publique du serveur). Sur Render, elle est détectée automatiquement.
3. Dans la fenêtre d'envoi d'une offre, coche **Ajouter le lien « Paie-moi ici maintenant »**. L'aperçu est alors toujours flouté.
4. Le fan ouvre la page `/p/…`, choisit un moyen, paie, puis envoie une capture.
5. Tu reçois une notification, et la capture apparaît dans **Paiements à vérifier**. Rien n'est débloqué tant que tu n'as pas cliqué sur « Argent reçu, envoyer le média ».
6. Si tu utilises Supabase, relance `supabase/schema.sql` : il ajoute la méthode `paypal`.

## Paiement en Stars Telegram (déblocage automatique)

1. Dans Telegram, ouvre @BotFather, crée un robot (`/newbot`) et copie son token dans `BOT_TOKEN`. Donne-lui le nom et la photo de ton profil. Avec `/setdescription`, mets une phrase naturelle du type « Appuie sur Démarrer pour recevoir ton contenu ».
2. Redémarre le serveur. Dans la fenêtre d'offre, la case **Payer en Stars Telegram** apparaît.
3. Choisis les médias (photos ou vidéos, 10 maximum) et un prix en Stars. Le message part avec un aperçu flouté et le lien « Débloquer ici ».
4. Le fan clique, reçoit le média verrouillé dans l'échange qui s'ouvre, paie en Stars, et le contenu se débloque. La vente est enregistrée toute seule et le chatteur est notifié.
5. Le fan ne reçoit le contenu que depuis son propre compte. Les Stars arrivent sur le solde du robot : retrait et conditions dans les réglages Telegram du robot.
