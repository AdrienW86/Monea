# Messagerie, application installable et contenus du site

Trois ajouts à l’espace de gestion (`/admin`), sur le modèle de YMA Racing.

## 1. Messagerie (Admin → Messages)

- Chaque message du formulaire de contact ouvre une conversation (déclencheur SQL, messages existants repris).
- Les e-mails reçus sur l’adresse de l’institut arrivent dans la même boîte, rattachés à la bonne conversation grâce aux en-têtes `Message-ID` / `References`. En cas de doute, une nouvelle conversation est créée (jamais de mélange).
- Réponse et nouveau message envoyés depuis `MONÉA <contact@institut-monea.fr>`, avec pièces jointes (5 × 4 Mo).
- Dossiers Réception / Envoyés / Archivés, recherche, non lu, suppression définitive (RGPD : messages, pièces jointes et demande du site).
- E-mails HTML affichés dans une iframe `sandbox` sans scripts, CSP stricte, images distantes masquées jusqu’à « Afficher les images ».
- Pièces jointes dans le bucket Supabase **privé** `mail-attachments`, téléchargées uniquement via une route admin.
- Fonctionne avec `DATA_PROVIDER=supabase` ; en mode local, l’ancienne liste du formulaire reste affichée.

### Mise en service

1. **Migration** : appliquer `supabase/migrations/20261130120000_mailbox_pwa.sql` sur la base de production (purement additive).
2. **Resend – envoi** : vérifier le domaine `institut-monea.fr` (enregistrements DNS SPF/DKIM fournis par Resend).
3. **Resend – réception** : activer la réception (adresse `…@….resend.app`), puis créer un webhook `email.received` vers
   `https://www.institut-monea.fr/api/webhooks/resend/inbound` (avec **www** : le domaine nu redirige en 308 et Resend ne suit pas les redirections).
4. **Transfert** : dans la boîte `contact@institut-monea.fr`, transférer automatiquement tous les e-mails vers l’adresse de réception Resend.
5. **Variables Vercel** (Production) :

| Variable | Rôle |
| --- | --- |
| `RESEND_API_KEY` | Clé Resend **accès complet** (la lecture des e-mails reçus l’exige) |
| `RESEND_INBOUND_ADDRESS` | Adresse de réception Resend (`…@….resend.app`) |
| `RESEND_INBOUND_WEBHOOK_SECRET` | Secret `whsec_…` du webhook |
| `RESEND_INBOUND_ACCEPTED_RECIPIENTS` | Facultatif : alias supplémentaires acceptés, séparés par des virgules |
| `MAIL_CONTACT_ADDRESS` | Facultatif, défaut `contact@institut-monea.fr` |
| `MAIL_CONTACT_NAME` | Facultatif, défaut `MONÉA` |

Nos propres envois (adresse de contact, `EMAIL_FROM`) sont ignorés à la réception pour éviter les boucles.

## 2. Application installable (PWA) et notifications

- Manifest dédié à l’administration (`/admin-app/manifest.webmanifest`, portée `/admin`), icônes MONÉA, raccourcis Messages / Planning.
- Service worker `/admin-app/sw.js` : notifications push et page « hors connexion ». **Aucune donnée de gestion n’est mise en cache.**
- Bouton « Installer l’application » (Android / ordinateur) ou consigne iPhone (Partager → Sur l’écran d’accueil).
- « Activer les notifications » : nouvel e-mail, réponse d’une cliente, nouveau message du formulaire. Web Push VAPID sans dépendance.

Variables Vercel : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:contact@institut-monea.fr`).
Générer une paire : `node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log(c.getPublicKey('base64url'),c.getPrivateKey('base64url'))"`.

Sur iPhone, les notifications ne fonctionnent qu’une fois l’application ajoutée à l’écran d’accueil (iOS 16.4+).

## 3. Contenus du site (Admin → Contenus du site)

- Textes et photos de l’accueil (bannière, univers, esprit MONÉA, petites attentions, cartes cadeaux, invitation), de l’introduction du catalogue, de la page contact et de la page cartes cadeaux.
- Photos importées comme ailleurs dans l’admin (WebP optimisé, 4 Mo max).
- Seules les valeurs modifiées sont enregistrées (`site_settings.value.content`) ; « d’origine » rétablit le texte ou la photo du site initial. Sans modification, le site reste strictement identique.
- Catégories, prestations, tarifs et planning restent gérés dans leurs sections habituelles.
