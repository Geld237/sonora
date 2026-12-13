# Enora — musique, films, radio et YouTube sans publicité

[![Vérifications](https://github.com/Geld237/sonora/actions/workflows/ci.yml/badge.svg)](https://github.com/Geld237/sonora/actions/workflows/ci.yml) · Licence MIT · [Contribuer](CONTRIBUTING.md) · [Version web](https://geld237.github.io/sonora/) · [Télécharger](https://github.com/Geld237/sonora/releases/latest)

> **Les contributions sont les bienvenues !** Lisez le [guide de contribution](CONTRIBUTING.md) pour installer le projet en 5 minutes et proposer une amélioration.

Application d'écoute **en ligne et hors-ligne** pour **Windows** et **iPhone** (un seul code).

## Fonctionnalités

| Onglet | Ce qu'il fait | Source |
|---|---|---|
| 📚 Bibliothèque | Musique et vidéos **hors-ligne** (import de fichiers, glisser-déposer sur Windows), **favoris**, **playlists** | Stockage local (IndexedDB) |
| 🎵 Musique | Des milliers d'albums d'artistes indépendants, recherche, genres, **téléchargement pour le hors-ligne (⬇)** | Internet Archive (gratuit, légal) |
| 🎬 Films | Films du domaine public en streaming, catégories, téléchargement | Internet Archive |
| 📻 Radio | Plus de 40 000 radios en direct, par pays et par genre | Radio Browser |
| ▶️ YouTube | YouTube complet avec **bloqueur de publicités** | youtube.com |
| 🌐 Sites | Vos **liens de sites de streaming** (ajout, modification, suppression), ouverts dans l'app avec **bloqueur de pubs et de pop-ups** | Liens ajoutés par l'utilisateur (Arte.tv et Internet Archive pré-remplis) |

Lecteur : lecture/pause, suivant/précédent, aléatoire, répétition (tout / un titre), barre de progression, volume, file d'attente, **minuterie de sommeil**, commandes sur l'écran verrouillé, lecture en arrière-plan (iPhone), raccourcis clavier (Espace, Ctrl+←/→).

**Aucune publicité, aucune clé API, aucun compte nécessaire.**

## Nouveautés 1.12.3
- **iPhone** : source **SideStore** officielle (`enora-source.json`, publiée avec chaque version). Une fois ajoutée dans SideStore, chaque mise à jour d'Enora s'installe d'un toucher, sans ordinateur.

## Nouveautés 1.12.7
- **Plein écran pour les films** : bouton plein écran en haut du lecteur pour les films classiques et les vidéos (ou double-clic sur l'image). Sur iPhone, c'est le lecteur plein écran d'Apple.
- **Plein écran pour les sites de films et TV** : sur ordinateur, bouton plein écran dans la barre du site (Échap pour revenir). Sur iPhone, le bouton plein écran des lecteurs des sites est maintenant autorisé (iOS 15.4 et plus). Sur Android, le bouton plein écran des sites fonctionnait déjà.

## Nouveautés 1.12.6
- **Blind test plus rapide** : les recherches de titres d'une catégorie partent toutes en même temps (avant : l'une après l'autre), et chaque extrait démarre directement au bon moment du titre au lieu de commencer au début puis de sauter (un seul chargement au lieu de deux). Même chose sur les téléphones des joueurs en mode « son sur tous les téléphones ».
- **Moins d'extraits sautés** : un extrait a maintenant 15 s pour démarrer (une publicité YouTube peut passer avant) ; une vraie erreur passe toujours tout de suite au titre suivant.

## Nouveautés 1.12.5
- **Préchargement des titres suivants** (Réglages → Lecture, 2 titres par défaut) : pendant l'écoute, les 2, 3 ou 5 prochains titres Audius, Internet Archive et podcasts sont chargés en mémoire, puis effacés quand ils ne sont plus dans la file. Le passage au titre suivant se fait sans attente, et le fondu enchaîné fonctionne aussi avec eux. En aléatoire, les titres suivants sont tirés au sort à l'avance pour pouvoir être préchargés. Désactivé en économie de données. YouTube n'est pas concerné : ses règles interdisent de récupérer le son à l'avance.

## Nouveautés 1.12.4
- **iPhone : la musique joue dans l'application.** Sous l'adresse interne `capacitor://localhost`, YouTube refuse son lecteur intégré (erreur 153) ; Enora ouvrait alors YouTube dans une nouvelle fenêtre et le blind test échouait. Le lecteur officiel est maintenant hébergé par une page relais en https (`www/yt-relay.html`, publiée sur GitHub Pages) que l'application pilote par messages.

## Nouveautés 1.12.2
- **Musique** : plus de barre « Vidéo / Audio seul / Compilations » en haut ; les compilations et mix se montrent ou se masquent depuis la ligne en bas de la liste.
- **Lecteur** : le choix « Vidéo / Audio seul » se fait dans le lecteur, pendant la lecture d'un clip.
- **Windows et Mac** : les boutons du lecteur et des paroles ne passent plus sous les boutons de la fenêtre (réduire, agrandir, fermer).

## Nouveautés 1.12.0
- **Lecture en arrière-plan et écran verrouillé** : titres indépendants, radios, podcasts et fichiers continuent de jouer, avec les commandes sur l'écran de verrouillage et le casque. Android : service de lecture avec notification (`PlaybackService.java`) ; iPhone : mode audio en arrière-plan. Les clips YouTube se mettent en pause, car les règles de YouTube interdisent la lecture de son lecteur en arrière-plan ; la lecture automatique passe alors aux titres suivants qui peuvent jouer.
- **Musique : une seule liste** qui mélange clips (YouTube) et artistes indépendants (Audius) ; la fiche « Infos du titre » indique la source. Si YouTube ne répond pas, les titres indépendants s'affichent quand même.
- **Réglages et Infos dans le même onglet** (Infos devient un sous-onglet des Réglages ; le raccourci vers les Réglages dans la Bibliothèque est retiré).
- **Changer de langue n'arrête plus la musique** (la page n'est plus rechargée).

## Nouveautés 1.11.0
- **Blind test en soirée** : l'organisateur joue aussi (il répond sur son appareil) ; deux règles au choix, « Compétition » (points de rapidité) ou « Le premier qui trouve ».
- **Téléphone** : glisser sur le titre (barre de lecture ou lecteur) pour passer au titre suivant ou précédent.
- **Corrections** : plus de musique qui continue après avoir quitté une partie ; les films (sites ouverts dans l'application) et la musique ne jouent plus en même temps.
- **Audit indépendant du code** : 15 constats corrigés — données reçues d'un salon ou d'une partie vérifiées avant affichage, liens externes limités à http(s), fenêtre principale verrouillée, règle Firestore `rooms` resserrée (chaque document n'est modifiable que par son auteur : **mettez à jour la règle ci-dessous**, elle exige la version 1.11.0 ou plus récente sur tous les appareils), réponses d'une partie précédente ignorées, salle d'attente qui se remet à jour, saut automatique après erreur annulable, fondu enchaîné et paroles cohérents.

## Nouveautés 1.10.0
- **Salons d'écoute** : l'hôte choisit ce que les invités peuvent faire — écouter seulement, ajouter des titres à la file, choisir le prochain titre, ou être DJ (lancer un titre, pause, suivant). Les invités voient la file du salon.
- **Paroles** : bouton « Paroles » pour les afficher ou non ; à droite du lecteur ou en dessous sur grand écran ; mode plein écran. Corrigés : la ligne en cours n'était pas mise en valeur en thème clair, et la page revenait sans cesse sur les paroles.
- **Blind test à distance** : option « Son : sur chaque téléphone », chaque joueur entend l'extrait sur son appareil.
- **Compilations et mix** : filtre plus strict, et jamais dans le blind test.

## Nouveautés 1.9.0
- **Bloqueur de publicités renforcé (ordinateur)** : moteur open source de Ghostery (`@ghostery/adblocker-electron`) avec les listes **EasyList**, **Peter Lowe** et **uBlock Origin** (dont les filtres YouTube). Les listes sont téléchargées au lancement, gardées sur l'appareil et renouvelées tous les 4 jours ; sans connexion, la liste intégrée continue de bloquer. Code : `electron/adblock-lists.js`.
- **Android** : le bloqueur charge aussi les domaines publicitaires de ces listes (`FilterLists.java`), en plus de la liste intégrée.
- **Version web** : un site ne peut pas bloquer les publicités d'un autre site ; Enora y indique le bon bloqueur à installer selon l'appareil.

## Nouveautés 1.8.2
- **Logo définitif** : une note de musique dont la tête est un « e », d'après le croquis de l'auteur.

## Nouveautés 1.8.0
- **Signalement des titres créés par IA** : dans la fiche « Infos du titre », chacun vote avec la flèche haute (c'est de l'IA) ou la flèche basse (ce n'en est pas). Le nombre de signalements est affiché, et rappelé dans les listes (« IA · 12 »). **Un vote par appareil et par titre, sans compte** : il faut la connexion « Anonyme » de Firebase et la règle `aivotes` ci-dessous.
- **Logo** : un « e » qui devient une note de musique (tête de note, hampe et deux crochets de double croche).

## Nouveautés 1.7.0
- **Blind test en soirée** : l'appareil de l'hôte diffuse la musique et affiche un **QR code** ; chacun répond sur son téléphone (version web, sans installation). Classement en direct, **équipes** (2 à 4) ou chacun pour soi.
- **Réglages du jeu** : nombre d'extraits, temps par extrait, nombre de réponses, titre ou artiste à deviner.
- **Nuage de mots** (Bibliothèque → Historique → « Mon nuage musical ») : l'humeur musicale déduite, sur l'appareil, des styles écoutés, de leur rythme, des heures et du temps d'écoute. Image à enregistrer ou partager.
- **Dix langues** : français, anglais, espagnol, allemand, portugais, chinois, arabe (affichage de droite à gauche), hindi, bengali, russe. Les traductions se corrigent dans `scripts/i18n-core.py` (puis `python3 scripts/i18n-core.py`) et `www/js/i18n-en.js`.
- **Nouveau logo** : `resources/logo.svg` ; toutes les icônes se régénèrent avec `python3 scripts/make-icons.py`.
- **Une seule barre sur ordinateur** : les onglets servent de barre de titre (Windows et Mac).
- **Infos** : l'origine du nom Enora.

### Jouer en soirée sans compte
Pour que les invités rejoignent une partie sans créer de compte, activez dans Firebase **Authentication → Sign-in method → Anonyme**. Sinon, chaque joueur doit être connecté à un compte Enora. La règle Firestore `rooms` (voir « Compte et synchronisation ») est nécessaire dans les deux cas.

## Nouveautés 1.6.0
- **Nouvelle source : Audius** (Musique → « Indépendants ») : des artistes indépendants qui publient eux-mêmes leur musique, en écoute complète, via l'API publique d'Audius. Si Audius demande un jour une clé, ajoutez le secret GitHub `AUDIUS_API_KEY` (gratuit).
- **Parcourir par humeur, moment de la journée, activité ou époque**, en plus du style.
- **Compilations et mix en option** : masqués par défaut, un bouton les réaffiche.
- **Infos de chaque titre** : année, nombre d'écoutes, source, et mention « IA » (déclarée sur Audius ; « IA ? » sur YouTube quand une IA est citée dans le titre, la chaîne ou la description — YouTube ne publie pas d'indicateur fiable).
- **Blind test** (onglet Jeu, à la place de l'onglet YouTube) : un extrait, quatre réponses, un chrono, des séries qui doublent les points. YouTube sans publicité reste accessible dans Réglages → Sources.
- **Nom d'utilisateur** aléatoire ou choisi : l'adresse e-mail n'est jamais montrée aux autres.
- **Réglages en onglets** : Compte, Apparence, Lecture, Sources, Données.

## Nouveautés 1.5.0
- **Paroles automatiques** : affichées et synchronisées toutes seules quand elles existent ([LRCLIB](https://lrclib.net), base ouverte).
- **Pour vous** : suggestions calculées sur l'appareil à partir de l'historique et des favoris (aucun serveur, aucune collecte).
- **Radio d'un titre** et **lecture continue** : des titres proches s'enchaînent à la fin d'une liste.
- **Écoute à plusieurs** : un code de salon, tout le monde entend le même titre au même moment (compte Enora nécessaire, voir la règle Firestore plus bas).
- **Partage de playlist** par lien ou QR code, et **import** d'une liste de titres (texte ou CSV exporté d'un autre service).
- **Rétrospective** : bilan du mois ou de l'année en image à partager.
- **Podcasts** (onglet Radio) : recherche, abonnements, téléchargement hors-ligne, reprise là où l'on s'était arrêté.
- **Ordinateur** : mini-lecteur flottant et touches multimédia du clavier.
- **Économie de données**, **fondu enchaîné** (fichiers de l'appareil), **thème clair / sombre automatique**, **version anglaise** (Réglages → Apparence et langue).

Pour compléter la traduction anglaise : `www/js/i18n-en.js` (une ligne par phrase).

## Nouveautés 1.3.0 (inspirées du [benchmark](docs/BENCHMARK.md))
- **Paroles synchronisées** : importez `Titre.mp3` et `Titre.lrc` ensemble, ou ajoutez le `.lrc` depuis le lecteur.
- **Égaliseur** (6 préréglages) et **normalisation du volume** pour vos fichiers.
- **Historique et statistiques** d'écoute (Bibliothèque → Historique).
- **File d'attente → playlist** en un clic.
- **Recherche globale** : Ctrl+K (⌘K sur Mac).
- **Sauvegarde et restauration** de vos données dans un fichier (Réglages → Sauvegarde).
- Versions **Mac** et **Linux**.

## Le bloqueur de publicités

1. **Blocage réseau** : les requêtes vers les serveurs publicitaires (doubleclick.net, googlesyndication.com, youtube.com/pagead, /api/stats/ads…) sont annulées avant de partir.
   - Windows : `session.webRequest.onBeforeRequest` d'Electron (`electron/main.js`)
   - iPhone : règles `WKContentRuleList` de WebKit, le même moteur que les bloqueurs Safari (`scripts/setup-ios.js`)
2. **Nettoyage des données** : le script `adblock/youtube-adblock.js` est injecté au début de chaque page YouTube. Il retire les champs `adPlacements`, `playerAds` et `adSlots` des réponses JSON avant que le lecteur ne les lise : la pub n'est jamais programmée.
3. **Bloqueur de pop-ups** (onglet Sites) : seules les fenêtres du même site s'ouvrent, et les régies de pop-ups (popads, propellerads, exoclick, adsterra…) sont bloquées.
4. **Filet de sécurité** : une feuille de style masque les emplacements publicitaires. Si une pub vidéo passe quand même, elle est coupée, avancée jusqu'à la fin et le bouton « Passer » est cliqué automatiquement.

## Lancer sur Windows

**Version prête à l'emploi :** décompressez `Enora-Windows.zip`, puis double-cliquez sur `Enora.exe`.
Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même** (l'application n'est pas signée, c'est normal pour un projet étudiant).

**Depuis le code source** (Node.js 20+ requis) :
```bash
npm install
npm start            # lance l'application
npm run build:win    # recrée Enora.exe dans dist/
```

## Installer sur Mac

Téléchargez `Enora-Mac-x.y.z.dmg` depuis la page **Releases**. Il fonctionne sur les Mac Intel comme sur Apple Silicon (M1, M2, M3…). Ouvrez-le, puis glissez Enora dans **Applications**.
Au premier lancement, macOS signale un « développeur non identifié », parce que l'app n'est pas signée par Apple : faites un **clic droit sur Enora → Ouvrir → Ouvrir**. Si macOS bloque encore, allez dans **Réglages Système → Confidentialité et sécurité → Ouvrir quand même**.
Les nouvelles versions sont proposées dans l'app par un bandeau « Nouvelle version ».

## Installer sur Linux

- **AppImage** (toutes distributions) : `chmod +x Enora-Linux-x.y.z.AppImage`, puis lancez-le. Les mises à jour sont automatiques.
- **Debian / Ubuntu** : `sudo apt install ./Enora-Linux-x.y.z.deb`.

## Lancer sur iPhone (Mac + Xcode obligatoires)

1. Sur un Mac, installez **Xcode** (App Store) et **Node.js** (nodejs.org).
2. Dans le dossier du projet :
   ```bash
   npm install
   npm run ios:sync
   npm run ios:open
   ```
3. Dans Xcode : cliquez sur **App** (à gauche), puis sur l'onglet **Signing & Capabilities**. Dans **Team**, choisissez votre identifiant Apple (bouton *Add Account* s'il n'y est pas ; un compte gratuit suffit). Si Xcode signale un conflit d'identifiant, remplacez `com.sonora.app` par `com.votrenom.sonora`.
4. Branchez l'iPhone en USB, sélectionnez-le en haut de Xcode, puis cliquez sur **▶ (Run)**.
5. Sur l'iPhone :
   - activez **Réglages → Confidentialité et sécurité → Mode développeur** (l'iPhone redémarre) ;
   - faites confiance au certificat dans **Réglages → Général → VPN et gestion de l'appareil**.

Le premier lancement de Xcode télécharge Capacitor (quelques minutes, internet nécessaire).

### Publication sur l'App Store (plus tard)
Elle demande un compte **Apple Developer** (99 $/an). Dans Xcode, passez par **Product → Archive**, puis **Distribute App → App Store Connect**. Remplissez ensuite la fiche dans App Store Connect et soumettez l'app : la validation par Apple prend de 1 à 3 jours.
⚠️ Apple refuse les applications qui bloquent les publicités de YouTube (règles 5.2.2 et 5.2.3). Pour une publication, il faudrait retirer l'onglet YouTube. Le reste de l'application (Internet Archive, radios, fichiers locaux) est conforme.

## Structure du projet

```
www/                     Interface commune (HTML/CSS/JavaScript)
  js/app.js              Vues : bibliothèque, musique, films, radio, YouTube
  js/player.js           Lecteur audio/vidéo, file d'attente, minuterie
  js/api.js              Internet Archive + Radio Browser
  js/db.js               Stockage hors-ligne (IndexedDB)
  js/platform.js         Détection Windows / iPhone
adblock/youtube-adblock.js   Script anti-pub (partagé Windows + iPhone)
electron/main.js         Application Windows + blocage réseau
plugins/youtube-adblock/ Plugin iOS en Swift (navigateur YouTube anti-pub)
ios/                     Projet Xcode (Capacitor)
scripts/setup-ios.js     Copie le script anti-pub dans le plugin + configure Info.plist
```

## Technologies
- **Electron** (Windows) et **Capacitor 8** (iPhone) : un seul code web pour les deux plateformes
- **HTML5 Audio/Video**, **Media Session API**, **IndexedDB**
- **Swift / WebKit** : `WKWebView`, `WKContentRuleList`, `WKUserScript`

## Installer sur iPhone (gratuit, avec mises à jour)

La méthode recommandée est **SideStore** : un « magasin » installé sur l'iPhone qui renouvelle lui-même la signature et propose les mises à jour d'Enora.

1. **Une seule fois, sur l'ordinateur** : installez **iloader** (github.com/nab138/iloader), branchez l'iPhone en USB, faites-lui confiance, connectez-vous avec votre identifiant Apple et installez **SideStore**. iloader installe aussi **LocalDevVPN** (gratuit, sur l'App Store), dont SideStore a besoin.
2. **Sur l'iPhone** :
   - activez **Réglages → Confidentialité et sécurité → Mode développeur** (l'iPhone redémarre) ;
   - faites confiance à votre identifiant dans **Réglages → Général → VPN et gestion de l'appareil**.
3. **Ajouter la source Enora** : dans SideStore, ouvrez **Sources → +** et collez :
   ```
   https://github.com/Geld237/sonora/releases/latest/download/enora-source.json
   ```
   Ouvrez Enora dans la source et touchez **Installer**.
4. **Mises à jour** : chaque nouvelle version apparaît dans l'onglet **Mises à jour** de SideStore. Touchez **Mettre à jour** ; vos données sont conservées.
5. **Tous les 7 jours** (identifiant Apple gratuit) : ouvrez SideStore et touchez **Actualiser tout**, LocalDevVPN activé. Aucun ordinateur n'est nécessaire. Limite Apple : 3 apps installées de cette façon en même temps.

**Autre méthode** : installer le fichier `Enora-iPhone-x.y.z.ipa` de la page Releases avec **Sideloadly** depuis l'ordinateur, mais il faut alors le rebrancher pour chaque mise à jour et tous les 7 jours.

---

## Publier sur GitHub (Windows, Android, iPhone en une fois)

1. Envoyez tout le projet dans votre dépôt GitHub, y compris le dossier `.github`.
2. **Android** : ajoutez les 4 secrets de la clé de signature (**Settings → Secrets and variables → Actions**, voir `SECRETS-GITHUB.txt` dans `Enora-cle-Android.zip`). **Ne mettez jamais la clé elle-même dans le dépôt.**
3. Ouvrez l'onglet **Actions**, puis **Release** → **Run workflow**. Entrez le numéro de version (ex. `1.0.0`). Comptez 20 à 30 minutes.
4. La page **Releases** du dépôt contient alors :
   - `Enora-Setup-x.y.z.exe` et `Enora-Portable-x.y.z.exe` (Windows)
   - `Enora-Android-x.y.z.apk` (Android, à installer directement)
   - `Enora-PlayStore-x.y.z.aab` (pour la Google Play Console)
   - `Enora-iPhone-x.y.z.ipa` (iPhone) et `enora-source.json` (source SideStore)

## Mises à jour

Pour publier une mise à jour, relancez **Release** avec un numéro plus grand (ex. `1.1.0`).

| Version installée | Mise à jour |
|---|---|
| Windows (installateur) | Automatique : téléchargée en arrière-plan, puis installée au redémarrage (bouton « Redémarrer et installer ») |
| Windows portable | Enora affiche « Nouvelle version », un clic télécharge la nouvelle version |
| Android (APK GitHub) | Enora affiche « Nouvelle version », un clic télécharge l'APK, il suffit de l'ouvrir pour l'installer |
| Android (Play Store) | Automatique, par le Play Store (envoyez le nouveau `.aab` dans la Play Console) |
| iPhone (SideStore) | La mise à jour apparaît dans SideStore, bouton « Mettre à jour » (source `enora-source.json`) |
| iPhone (Sideloadly) | Enora affiche « Nouvelle version » : téléchargez le nouveau `.ipa` et réinstallez-le avec Sideloadly |

## iPhone depuis GitHub

Apple ne permet pas d'installer une application directement depuis GitHub ou depuis un site. Il y a deux façons de faire :
- **Gratuit** : avec **SideStore** et la source Enora (voir plus haut), les mises à jour arrivent directement sur l'iPhone ; il faut seulement actualiser dans SideStore tous les 7 jours.
- **App Store ou TestFlight** : il faut un compte Apple Developer (99 $/an), et l'onglet YouTube sans pub doit être retiré (règles d'Apple).

## Publier sur le Play Store

1. Créez un compte développeur sur **play.google.com/console** (25 $, une seule fois). Comptez quelques jours pour la vérification d'identité.
2. Cliquez sur **Créer une application**, choisissez le nom Enora et la langue français, et cochez « Application » et « Gratuite ».
3. Remplissez la fiche : description, icône 512×512 (`resources/icon.png`), captures d'écran, catégorie Musique et audio. Ajoutez une **politique de confidentialité** (page web obligatoire) et remplissez le questionnaire de classification du contenu.
4. Allez dans **Tests → Tests internes** (ou Production) → **Créer une version**, puis importez `Enora-PlayStore-x.y.z.aab`. Acceptez la « signature d'application par Google Play ».
5. Envoyez la version en examen : comptez quelques heures à quelques jours. Pour un nouveau compte personnel, Google demande d'abord un **test fermé avec 12 testeurs pendant 14 jours** avant la production.

ℹ️ La **version Play Store** (fichier `.aab`) est construite sans l'onglet YouTube sans pub, parce que Google refuse les applications qui bloquent les publicités de YouTube. Dans cette version, les liens YouTube s'ouvrent dans l'appli YouTube officielle. La musique (lecteur officiel YouTube), la radio, les films et vos sites restent disponibles. La version complète est l'APK publié sur GitHub.

## Compte et synchronisation (Firebase, gratuit)

Le compte permet de retrouver sur l'ordinateur, Android et l'iPhone les **favoris, playlists, sites de streaming et réglages**. Les fichiers hors-ligne restent sur chaque appareil.

**À faire une seule fois par le développeur :**
1. Sur **console.firebase.google.com**, cliquez sur **Créer un projet** (vous pouvez refuser Google Analytics).
2. **Authentication** → **Commencer** → **E-mail/Mot de passe** → Activer.
3. **Firestore Database** → **Créer une base de données** (choisissez la région la plus proche). Dans l'onglet **Règles**, collez le texte ci-dessous, puis cliquez sur **Publier** :
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
       // Écoute à plusieurs : les salons sont lisibles et modifiables par les utilisateurs connectés
       // Salons d'écoute et parties de blind test : chacun ne modifie que ses propres documents
       match /rooms/{room} {
         allow read: if request.auth != null;
         allow create: if request.auth != null && request.resource.data.owner == request.auth.uid;
         allow update: if request.auth != null && resource.data.owner == request.auth.uid
           && request.resource.data.owner == request.auth.uid;
         allow delete: if request.auth != null && resource.data.owner == request.auth.uid;
       }
       // Signalements « créé par IA » : un vote par titre et par appareil
       match /aivotes/{vote} {
         allow read: if request.auth != null;
         allow create, update: if request.auth != null
           && vote == request.resource.data.track + '__' + request.auth.uid
           && request.resource.data.v in [1, -1];
         allow delete: if request.auth != null
           && vote == resource.data.track + '__' + request.auth.uid;
       }
     }
   }
   ```
4. Dans **⚙ Paramètres du projet → Général**, copiez la **Clé d'API Web** et l'**ID du projet**. Ajoutez-les comme secrets du dépôt GitHub (**Settings → Secrets and variables → Actions**) : `FIREBASE_API_KEY` et `FIREBASE_PROJECT_ID`. Elles sont intégrées automatiquement à chaque publication (Windows, Android, iPhone, PWA) : les utilisateurs voient seulement « Créer un compte / Se connecter ».

**Pour les utilisateurs :** dans **Réglages → Compte et synchronisation**, cliquez sur **Créer un compte**, puis connectez-vous avec la même adresse sur chaque appareil.

## Version web installable (PWA) — gratuite, iPhone et Android

Adresse : **https://<votre-pseudo>.github.io/sonora/**. Elle est publiée automatiquement par GitHub Pages à chaque envoi sur `main` et à chaque Release.
- **iPhone** : ouvrez le lien dans **Safari**, puis **Partager → Sur l'écran d'accueil**.
- **Android** : ouvrez le lien dans Chrome, puis **⋮ → Installer l'application**.
- **Ordinateur** : dans Chrome ou Edge, cliquez sur l'icône « Installer » dans la barre d'adresse.

L'application s'ouvre même sans connexion et se met à jour toute seule. Ses limites, imposées par les navigateurs :
- pas de bloqueur de publicités (YouTube et les sites s'ouvrent dans un onglet) ;
- les titres YouTube nécessitent une clé API gratuite (Musique → « Source des titres ») ;
- seules les radios en https sont proposées.

**À activer une seule fois** : dans le dépôt GitHub, **Settings → Pages → Source : « GitHub Actions »**.

### Publier une nouvelle version (méthode simple)
1. Augmentez `"version"` dans `package.json` (ex. `1.1.0`).
2. Envoyez ce changement sur la branche **`release`**. Vous pouvez aussi passer par **Actions → Release → Run workflow**.

## Sites préconfigurés (onglet Films & TV)

Pour que des sites apparaissent chez tous les utilisateurs sans qu'ils aient à les ajouter, créez dans GitHub une **variable** (ou un secret) nommée `SONORA_SITES`, dans **Settings → Secrets and variables → Actions**, onglet « Variables » ou « Secrets ». Mettez un site par ligne :
```
France TV direct | https://www.france.tv/direct/
Arte en direct | https://www.arte.tv/fr/direct/
```
Ces sites s'affichent avec le badge « SONORA » et ne peuvent pas être supprimés. Les utilisateurs peuvent toujours ajouter leurs propres sites. Les adresses sont intégrées à l'application, donc visibles par tous ses utilisateurs.
