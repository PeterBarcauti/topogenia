<!-- format-topogenia.md -->
<!-- Description du paquet d'échange .topogenia, format 2.7 : archive, manifeste, entrées, références, référentiel de règles, jalons, notes, pièces jointes et leurs contenus, forme figée d'une version, écriture canonique, caractères refusés, validation, personnes, import -->

# Le paquet d'échange `.topogenia`, format 2.7

Un paquet `.topogenia` transporte **un projet complet** : d'un poste au serveur, du serveur à un poste, d'un poste à un
autre, ou pour sauvegarder un projet seul (spec 7.1). Le fichier `.pmap` reste le format léger d'une carte
(`format-pmap.md`) : il porte la structure, les fiches, les documents, les irritants, depuis la 1.6 le référentiel de
règles et depuis la 1.7 les notes, mais pas l'histoire du projet (versions validées des fiches, états successifs des
irritants, jalons), ni les pièces jointes des cartes, ni les photos des indicateurs, ni les comptes. Ce qui a changé avec
la 3.5, pour qui produit ou lit ces fichiers, est résumé dans `nouveautes-3.5-formats.md`.

- Schéma publié : [`schemas/topogenia-package-2.7.schema.json`](../schemas/topogenia-package-2.7.schema.json)
  (JSON Schema 2020-12) ; ceux des versions 2.6, 2.5, 2.4, 2.3, 2.2, 2.1 et 2.0 restent à côté, pour les paquets écrits
  dans ces versions.
- La 2.7 (Topogenia 3.7) ajoute le **lien d'une pièce jointe** à une étape, ou à une étape et à un document que cette
  étape tient (`step` et `document`, section 4.11), le genre `document`, et porte à **60** le nombre de pièces jointes
  d'un projet. Elle n'ajoute aucune entrée. **Un projet qui n'a ni pièce liée, ni pièce du genre `document`, ni plus de
  20 pièces, ni jalon exporté en 2.7 est écrit en 2.6 ou avant**, octet pour octet comme l'écrivait la version 3.6, qui
  le lit encore (ADR 165).
- La 2.6 (Topogenia 3.6) ajoute les **notes** posées sur les cartes (`notes.json`, section 4.10), les **pièces jointes**
  des cartes (`attachments.json`, section 4.11) avec leurs **contenus**, les premières entrées du paquet qui ne sont pas
  du JSON, et des clés facultatives dans les autres entrées : les **noms d'outils traduits** du projet (section 4.1), la marque
  **« à vérifier »** d'un couloir, d'une étape ou d'une flèche (section 4.3), la langue et les **traductions déposées**
  d'une version validée (section 4.4), les **traductions** des fiches, des opérations, des documents, des irritants, des
  notes, des noms d'outils et de la description du projet, avec leur témoin **« à revoir »** (section 4.7). **Un projet
  qui n'a rien de tout cela est écrit en 2.5 ou avant**, selon son contenu, que la version 3.5 lit encore.
- La 2.5 (Topogenia 3.5) ajoute le **référentiel de règles** du projet (`rules.json`, section 4.8, ADR 118), les
  **numéros des règles** que cite une fiche (`rules` de chaque fiche de `sheets.json` et de la forme figée de ses versions
  validées, section 4.4) et les **jalons** du projet avec leur contenu figé (`milestones.json`, section 4.9, ADR 120).
  Elle écrit les règles de l'écriture canonique (section 7, ADR 124) et cesse d'accepter quelques caractères invisibles
  qui font afficher autre chose que ce qui est écrit (section 8.2, ADR 122). ADR 128 dit où le code tient chacune de ces
  règles. **Un projet sans règle ni jalon est écrit en 2.4 ou avant**, selon son contenu, que la version 3.4 lit encore.
- La 2.4 ajoute le commentaire de présentation d'une étape et ses traductions (ADR 099) : ce que la présentation dit
  de l'étape à la place de ses propres phrases, dans chaque langue où il est écrit ; et, de la même façon, le
  commentaire de présentation d'une flèche (révision du 13/11/2026), dit pendant le passage d'une étape à la suivante.
  Elle ajoute aussi les voix que le projet garde pour sa présentation (ADR 103) : la voix du navigateur choisie pour
  chaque langue, reprise par défaut par qui présente le projet ensuite.
  **Un projet sans commentaire ni voix est écrit en 2.3 ou avant**, selon son contenu, que la version 3.1 lit encore.
- La 2.3 ajoute le résumé d'une carte et ses traductions (ADR 094), puis, pour la démarche Makigami (ADR 095), la classe
  de valeur d'une étape, le support d'un document, les bornes de la durée d'une fiche, le plan d'actions d'un irritant,
  les photos des indicateurs du projet et la source d'un état cible.
  **Un projet qui n'a rien de tout cela est écrit en 2.2 ou en 2.1**, selon les tracés choisis, que les versions d'avant
  lisent encore.
- La 2.2 ajoute le tracé qu'un utilisateur choisit pour une flèche (ADR 091) : son côté de départ, son côté
  d'arrivée et un passage de la grille. **Un projet dont aucune flèche n'a de tracé choisi est écrit en 2.1** : son
  contenu est celui de la 2.1, qu'une version 3.0 de l'application lit encore.
- La 2.1 ajoute les saisies du flux de valeur (ADR 085) : réglages du temps de travail du projet, volume entrant d'un
  Début, part des dossiers d'une sortie de branchement, effectif d'un couloir, délai et fréquence « à chaque dossier »
  des fiches. Les chiffres calculés du flux ne sont pas dans le paquet : ils se recalculent à l'ouverture.
- Exemple fictif : [`samples/conges.topogenia`](../samples/conges.topogenia), un paquet 2.6, un projet de demande de
  congés exporté sans les personnes, traduit en entier en anglais (cartes, fiches, documents, irritants, noms d'outils),
  avec une photo de ses indicateurs (« Avant l'atelier ») calculée par l'application et un jalon.
  Deux entrées 2.5 d'exemple, en écriture canonique : `tests/Topogenia.Interchange.Tests/Format/Data/rules.json` et
  `milestones.json`.
- Décisions : ADR 011 (paquet, intégrité sans signature), ADR 051 (ce format), ADR 053 (versions et conversion), ADR 085
  (flux de valeur, version 2.1), ADR 089 et 090 (contrôles de l'import ajoutés après l'audit externe, format inchangé),
  ADR 091 (tracé choisi des flèches, version 2.2), ADR 094 (résumé des cartes, version 2.3), ADR 095 (Makigami :
  classes de valeur, supports, photos des indicateurs et état cible, version 2.3), ADR 099 (commentaire de présentation,
  version 2.4), ADR 103 (voix du projet, version 2.4), ADR 118 (référentiel des règles), ADR 120 (jalons), ADR 122
  (caractères retirés des textes), ADR 124 (écriture canonique), ADR 128 (les formats de la 3.5 dans le code), AR-09
  (sous-cartes vides), AR-34 (export sans les personnes par défaut).

## 1. L'archive

Un fichier ZIP dont les entrées sont, dans cet ordre :

| Entrée | Contenu | Présence |
|---|---|---|
| `manifest.json` | Format, versions, export, projet, options, liste des entrées avec taille et empreinte | toujours |
| `project.json` | Le projet, ses réglages, sa classification, ses compteurs de codes, ses photos des indicateurs, la source d'un état cible et, en 2.6, ses noms d'outils | toujours |
| `members.json` | Les membres et leurs rôles | seulement avec les personnes |
| `maps.json` | Les cartes, leurs couloirs, étapes, flèches et rôles RACI, la remontée ouverte et son cadre | toujours |
| `sheets.json` | Les fiches, leur déroulé, les numéros des règles qu'elles citent et leurs versions validées (forme figée), avec, en 2.6, leurs traductions déposées | toujours |
| `documents.json` | Les documents, leurs usages et le %C&A | toujours |
| `painpoints.json` | Les irritants et l'historique de leurs statuts | toujours |
| `translations.json` | Toutes les traductions, manuelles et automatiques, avec leur source et, en 2.6, leur témoin « à revoir » | toujours |
| `rules.json` | 2.5 : le référentiel de règles du projet (section 4.8) | seulement quand le projet a un référentiel |
| `milestones.json` | 2.5 : les jalons du projet et leur contenu figé (section 4.9) | seulement quand le projet a des jalons et que l'export les emporte |
| `notes.json` | 2.6 : les notes posées sur les cartes (section 4.10) | seulement quand le projet a des notes |
| `attachments.json` | 2.6 : les en-têtes des pièces jointes des cartes (section 4.11) | seulement quand le projet a des pièces jointes |
| `attachments/<empreinte>` | 2.6 : le contenu d'une pièce jointe, tel quel ; l'empreinte est son SHA-256 en 64 chiffres hexadécimaux minuscules (section 4.11) | une entrée par contenu cité, après toutes les autres, dans l'ordre ordinal des noms |

**Six entrées sont obligatoires** : `project.json`, `maps.json`, `sheets.json`, `documents.json`, `painpoints.json`,
`translations.json`. **Cinq sont facultatives en 2.6 et en 2.7** : `members.json` (présente si et seulement si le paquet porte les
personnes), `rules.json` (absente sans référentiel), `milestones.json` (absente sans jalon), `notes.json` (absente sans
note) et `attachments.json` (absente sans pièce jointe). En 2.5, les trois premières seulement ; dans les versions 2.0 à
2.4, seule `members.json` est facultative.

**L'archive porte 1 872 entrées au plus, manifeste compris** : `manifest.json`, onze entrées JSON et 1 860 contenus de
pièces jointes, soit les 60 pièces qu'un projet peut avoir et les 60 de chacun de ses 30 jalons. Un paquet 2.6 en a 632
au plus (20 pièces et 20 par jalon : son schéma le dit encore) ; un paquet 2.5 ou antérieur en a 10 au plus, par sa liste
d'entrées.

**La version se lit avant le nombre et les noms des entrées** : un paquet d'une version plus récente, dont les entrées
peuvent être inconnues ici, est refusé parce qu'il est trop récent (`PAQUET_TROP_RECENT`), jamais pour une entrée en trop.

**Chaque version a sa liste d'entrées** : les sept premières pour 2.0 à 2.4, les neuf premières pour 2.5, toutes pour 2.6 et 2.7.
Une entrée étrangère à la version annoncée refuse le paquet : un paquet 2.4 qui porterait `rules.json`, ou un paquet 2.5
qui porterait `notes.json`, est refusé, il n'est pas lu « à moitié ».

**Les contenus des pièces jointes ne sont pas recompressés** : une image PNG, JPEG ou WebP l'est déjà. Les entrées JSON le
sont.

Chaque entrée de l'archive est datée du 01/01/1980 à 00:00 : l'archive ne révèle aucune heure de la machine qui l'a
écrite. L'heure de l'export est dans le manifeste.

**Intégrité, pas authenticité** : le manifeste donne le SHA-256 de chaque entrée, contrôlé avant toute écriture à
l'import ; le paquet n'est pas signé (ADR 011). Il se transmet par les canaux de confiance de l'entreprise.

## 2. Le manifeste

```json
{
  "appVersion": "3.7.0",
  "entries": [
    { "path": "project.json", "sha256": "63d2...be1d", "size": 507 },
    { "path": "attachments.json", "sha256": "9a41...07c3", "size": 412 },
    { "path": "attachments/8598...1011", "sha256": "8598...1011", "size": 302 }
  ],
  "exportedAt": "2027-01-11T12:30:00.0000000Z",
  "exportedBy": "DOMAINE\\compte",
  "format": "topogenia-package",
  "formatVersion": "2.7",
  "options": { "withoutPeople": false },
  "projectCode": "CONGES",
  "schemaVersion": "2.7"
}
```

(Exemple abrégé : un vrai manifeste nomme au moins les six entrées obligatoires, et chaque empreinte a 64 chiffres.)

| Clé | Sens |
|---|---|
| `format` | Toujours `topogenia-package` |
| `formatVersion` | Version du format, **la plus ancienne qui porte le contenu** : **2.7** quand une pièce jointe est liée à une étape ou à un document, quand une pièce est du genre `document`, quand le projet a plus de 20 pièces jointes, ou quand un jalon a un contenu en 2.7 (section 4.11) ; sinon **2.6** quand le paquet porte une note, une pièce jointe, un nom d'outil traduit, une marque « à vérifier », une traduction d'un genre d'objet ou d'un champ que la 2.5 ne nomme pas, un témoin « à revoir », une traduction déposée pour une version validée, une version validée d'une autre langue que sa fiche, ou un jalon dont le contenu est en 2.6 ; sinon 2.5 quand le paquet porte `rules.json` ou `milestones.json`, qu'une fiche cite un numéro de règle, ou qu'une version validée figée en cite un (section 4.4) ; 2.4 quand une étape ou une flèche porte un commentaire de présentation (ADR 099) ou quand le projet garde une voix (ADR 103), 2.3 quand le contenu porte une valeur de la 2.3 (résumé d'une carte, ADR 094 ; classe de valeur, support, photo des indicateurs ou source d'un état cible, ADR 095), 2.2 quand une flèche a un tracé choisi, 2.1 sinon (ADR 091) ; un paquet d'une version antérieure est converti à l'import, un paquet plus récent que l'application est refusé (spec 7.3) |
| `appVersion` | Version de l'application qui a exporté |
| `schemaVersion` | Version du schéma publié que suivent les entrées (`schemas/topogenia-package-<version>.schema.json`) |
| `exportedAt` | Heure UTC de l'export |
| `exportedBy` | Login de l'auteur de l'export ; absent sans les personnes |
| `projectCode` | Code du projet |
| `options.withoutPeople` | Vrai quand le paquet ne porte ni membres ni logins (section 5) |
| `entries[]` | Pour chaque entrée hors manifeste, dans l'ordre de l'archive (section 1) : `path`, `size` (octets) et `sha256` (hexadécimal minuscule) ; 6 à 1 871 entrées (631 en 2.6), dont 11 en JSON au plus (6 à 9 en 2.5). Le `sha256` d'un contenu de pièce jointe est aussi son nom. Chaque entrée annoncée est présente, chaque entrée présente est annoncée, une seule fois |

Ces métadonnées sont hors du contenu comparé par l'aller-retour (spec 7.4).

### 2.1 L'empreinte de contenu d'un paquet

**Ce que c'est.** Une seule empreinte qui dit si le contenu d'un paquet a changé, sans dépendre de l'heure de l'export.
Le projet en fichier partagé s'en sert pour savoir si un fichier a changé depuis le dernier échange ; le format la
définit pour que chacun puisse la recalculer.

**Comment elle se calcule.** Le SHA-256, en 64 chiffres hexadécimaux minuscules, des octets UTF-8 du texte fait, pour
chaque entrée de `entries` dans son ordre, d'une ligne : le `path`, une espace, le `sha256` de l'entrée, une fin de ligne
LF. Elle se lit sur **le manifeste tel qu'il est dans le fichier**, avant toute conversion vers une version plus récente,
et ne demande de lire que lui. Elle ne dépend ni de `exportedAt` ni de `appVersion` : deux exports d'un projet inchangé
ont la même empreinte de contenu, alors que leurs octets diffèrent. Elle ne se confond ni avec le `sha256` d'une entrée
ni avec l'empreinte du contenu d'un jalon (section 7.6).

## 3. Comment les entrées se désignent

Le paquet ne contient **aucun identifiant de la base** : un import en nouveau projet en crée de nouveaux (spec 7.3), et
deux paquets du même état doivent rester identiques. Les objets sont désignés par leurs codes lisibles, uniques et jamais
redonnés :

| Objet | Désigné par |
|---|---|
| Étape | son code, `CONGES-E004` |
| Couloir | son code, `CONGES-C02` |
| Irritant | son code, `CONGES-I001` |
| Carte | `parentStep`, le code de l'étape qu'elle détaille ; la carte racine n'en a pas |
| Flèche | ses deux extrémités, `source` et `target` (une seule flèche vivante par couple) |
| Règle | son numéro, `ACH-001`, dans le référentiel comme dans une fiche |
| Fiche (2.6) | le code de son étape |
| Nom d'outil (2.6) | son nom |
| Contenu d'une pièce jointe (2.6) | son empreinte SHA-256 |
| Note, ligne du déroulé et document (2.6) | un `id` **local au paquet** (ci-dessous) |
| Ligne du déroulé, version validée, rôle RACI, usage, historique d'un irritant | rangés sous leur objet |

Le code du projet est le préfixe des codes ; un import en nouveau projet sous un autre code réécrit ces préfixes. Un
numéro de règle n'a pas de préfixe : il est celui de la source, et il ne change jamais.

**L'identifiant local (2.6).** Une note, une ligne du déroulé et un document n'ont pas de code, et une traduction doit
pourtant dire lequel elle traduit. Le paquet leur donne un `id`, un UUID en minuscules, qui **ne sert qu'à relier une
traduction à son objet** à l'intérieur du fichier ; depuis la 2.7, il relie aussi une pièce jointe à son document
(section 4.11). L'application le tire de ce qui situe l'objet (son étape et son rang,
son sens et son nom, son ancre et son texte), jamais de son identifiant dans la base : le même contenu donne le même
fichier, et l'import donne à chaque objet un identifiant neuf. Une note a toujours son `id` ; une ligne du déroulé et un
document n'en ont un que si une traduction les nomme, ou, pour un document, si une pièce jointe le cite (2.7), pour
qu'un projet que personne n'a traduit reste un paquet que la 3.5 lit. Un `id` écrit deux fois dans son entrée refuse le paquet.

## 4. Les entrées

Toutes les clés sont en camelCase ; les valeurs des listes fermées gardent les codes stables du modèle (`month_end_close`,
`needs_review`, `strictly_confidential`...). Une valeur absente est omise ; une liste est toujours écrite, même vide,
sauf celles que la section 4 dit absentes quand il n'y a rien à porter (`snapshots`, `presentationVoices`, `tools`,
`rules` d'une fiche...). Une marque (`needsReview`, `stale`) n'est écrite que posée, et vaut alors `true`. Chaque objet
versionné porte `createdAt`, `createdBy`, `updatedAt`, `updatedBy` (auteurs par login, section 5).

### 4.1 `project.json`

`{ "project": { ... } }` : `code`, `name`, `sourceLanguage`, `description`, `sharedFolder`, `classification`
(`internal`, `confidential`, `strictly_confidential`), `sharingGroupLabel`, `translationGlossary` (glossaire des
traductions, texte sur plusieurs lignes de 4 000 caractères au plus, ADR 065), `workdayHours` et `fteHoursPerMonth`
(obligatoires en 2.1 : journée de travail de 1 à 24 heures, 7 par défaut, et heures d'un ETP par mois de 1 à 744,
151.67 par défaut, deux décimales au plus), et `counters`, le dernier numéro donné par genre de code (`step`, `lane`,
`pain_point`, `solution`) : un code n'est jamais redonné après un import.

En 2.3 (Makigami M6, M8, ADR 095), deux clés absentes quand il n'y a rien à porter :

- `snapshots` : les photos des indicateurs de la carte racine et de ses détails, une liste d'au moins une photo, dans
  l'ordre où elles ont été prises. Chacune porte `label` (100 caractères au plus), `origin` (`photo`, prise par un
  animateur, ou `baseline`, la référence d'un état cible, une au plus), ses indicateurs (`leadHours`, délai en heures de
  travail, et deux de ses parties, `handoffWaitHours`, l'attente après un relais, et `otherWaitHours`, l'autre attente ;
  `workMinutes`, travail par dossier ; `valueAddedShare` et `coverage`, parts de 0 à 1 ; `handoffs` et
  `handoffsPerCase`, relais ; `mediaBreaks`, ruptures de support ; `rolledCompleteAccurate`, %C&A cumulé de 0 à 1 ;
  `lostHoursPerMonth` ; `openPainPoints`), un indicateur inconnu étant absent, et son audit. Une photo est figée : l'import
  la reprend telle quelle, sans la recalculer.
- `baselineProject` : le code du projet d'où vient un état cible, écrit seulement quand ce projet est vivant et que la
  personne qui exporte peut le voir. Un identifiant ne voudrait rien dire dans une autre installation : l'import relie
  l'état cible au projet vivant de ce code (section 9).

En 2.4 (ADR 103), une clé absente quand le projet ne garde aucune voix :

- `presentationVoices` : les voix que le projet garde pour sa présentation, une par langue au plus, rangées par langue :
  `[{ "language", "name", "local" }]`. `name` est le nom de la voix tel que le navigateur le donne, un texte saisi d'une
  ligne de 200 caractères au plus (ni tabulation ni fin de ligne) ; `local` dit où elle est lue : `true` pour une voix
  du poste, `false` pour une voix lue en ligne. Le paquet ne porte ni l'auteur ni la version d'une voix : à l'import,
  chacune est écrite par l'importateur, en version 1, et laissée si sa langue n'est pas configurée ; deux voix pour une
  même langue refusent le paquet (`values`, `presentationVoices`). Les voix sont écrites **avec ou sans les
  personnes** (section 5) : une voix n'est pas une personne.

En 2.6, une clé absente tant qu'aucun nom d'outil du projet n'est traduit :

- `tools` : les noms d'outils du projet, `[{ "name", "createdAt", "createdBy", "updatedAt", "updatedBy" }]`, rangés par nom
  dans l'ordre ordinal. Un nom est un texte saisi de 200 caractères au plus ; **il ne figure qu'une fois, sans tenir compte
  de la casse**. Ni le nom ni sa traduction ne contiennent un séparateur d'outils, qui couperait la liste d'une fiche en
  deux : `,`, `;`, le retour à la ligne (U+000A, U+000D), `、` (U+3001), `，` (U+FF0C), `；` (U+FF1B), `､` (U+FF64) ; le
  point médian et la barre oblique n'en sont pas. L'import refuse le paquet qui en porte un.
  C'est par ce nom qu'une traduction le désigne (section 4.7). Les fiches et leurs opérations gardent le
  texte de leurs outils : cette liste est ce que le projet traduit, elle ne les remplace pas. Dès qu'un nom est traduit,
  tous y sont. Sans elle, l'import retrouve les noms dans les fiches : un projet dont aucun outil n'est traduit reste
  lisible par la version 3.5.

La description du projet donnée au modèle de l'assistant laisse les photos et la source de côté : il lit la carte, pas
des indicateurs figés sans ceux d'aujourd'hui. Elle ne porte pas non plus les voix du projet, ni, en 2.5, le référentiel
de règles, les numéros cités ou les jalons (section 4.8).

### 4.2 `members.json`

`{ "members": [ ... ] }`, par ordre d'affichage puis login : `login`, `displayName`, `role` (`reader`, `contributor`,
`facilitator`), `isSponsor`, `isKeyContributor`, `displayOrder`. Pas d'e-mail.

### 4.3 `maps.json`

`{ "maps": [ ... ] }` : la carte racine, puis les sous-cartes vivantes par code de leur étape parente, **sous-cartes
vides comprises** (AR-09). Une carte porte `parentStep`, `name`, `sourceLanguage` et :

- `lanes` : couloirs vivants dans leur ordre : `code`, `name`, `sourceLanguage`, `laneType` (`person`, `department`,
  `system`), `actor` (login), `color` (`#RRGGBB`), `sortOrder`, `sourceLane` (le couloir copié par « Détailler »),
  `headcount` (effectif, entier de 0 à 100 000, jamais sur un couloir `system`), `needsReview` (2.6 : la marque « à
  vérifier », qu'une carte relevée sur un tableau laisse sur ce qu'une personne doit relire) ;
- `steps` : étapes vivantes en ordre de lecture (colonne, couloir, rangée) : `code`, `lane`, `column`, `row`, `label`,
  `sourceLanguage`, `stepType` (`task`, `decision`, `parallel`, `inclusive`, `wait`, `start`, `end`), `automationStatus`
  (`manual`, `in_progress`, `automated`), `valueClass` (2.3, Makigami : `value_added`, `necessary`, `waste`, sur une étape
  avec contenu seulement), `assignee` (login), `volume` (sur un `start` seulement : `{ "quantity",
  "period" }`, quantité de 0 à 1 000 000, période `day`, `week`, `month`, `year`), et `raci`, tous les rôles portés par
  un couloir vivant (`A`, `S`, `C`, `I`), **rôles masqués compris** ; le R reste implicite (le couloir de l'étape) ;
  `needsReview` (2.6) ;
  `presentationComment` (2.4, absent sans original, ADR 099) : `{ "text", "language" }`, l'original du commentaire,
  le texte saisi de 500 caractères au plus (une ligne écrite est une phrase dite) dans la langue d'origine de
  l'étape ; `presentationCommentTranslations` (2.4, absent sans traduction) : ses traductions par langue,
  `[{ "language", "text", "source" }]`, la source étant `manual` (saisie à la main), `assistant` ou `workbook`
  (classeur) ; une traduction peut être portée sans original. Le paquet ne porte ni l'auteur ni la version d'une
  ligne : à l'import, chacune est écrite par l'importateur, en version 1, et laissée si sa langue n'est pas
  configurée ; la ligne de la langue d'origine de l'étape est l'original, toujours une saisie ; deux lignes d'une étape
  dans une même langue refusent le paquet (`values`, `presentationComment`) ;
- `flows` : flèches vivantes par place de leur source puis de leur cible : `source`, `target`, `label`, `share` (part
  des dossiers en pour cent, de 0 à 100, sur une flèche qui sort d'une `decision` ou d'un `inclusive` seulement),
  `needsReview` (2.6),
  `route` (2.2, absent sans choix) : le tracé choisi par l'utilisateur, chaque partie facultative :
  - `from` et `to`, le côté de départ et le côté d'arrivée : `top`, `bottom`, `left` ou `right` ;
  - `via`, un passage, un seul parmi : une allée `{ "aisle": n }` (l'allée à droite de la colonne n, de -1, avant la
    colonne 0, à 10 000) ; le milieu d'une colonne `{ "column": n }` (de 0 à 10 000) ; une rangée d'un couloir
    `{ "lane", "row" }` (le code d'un couloir de la même carte, une rangée de 0 à 50), le long de sa bande du haut ou du
    bas avec `"edge": "top"` ou `"bottom"`, ou par son milieu sans `edge` ;

  et `presentationComment` et `presentationCommentTranslations` (2.4, ADR 099, révision du 13/11/2026), le commentaire
  de présentation de la flèche, écrits et lus comme ceux d'une étape : mêmes champs, mêmes bornes, mêmes refus. Une
  flèche n'a pas de langue à elle : son original est la ligne de la langue d'origine de son **étape source**
  (`sourceLanguage` de l'étape `source`) ; toute autre ligne est une traduction. Le commentaire d'une flèche à la
  corbeille n'est pas porté, comme la flèche. Les flèches que nomme une remontée (`createdFlows`) ne le répètent pas ;
- `dissolution` : la remontée **ouverte** de la carte, s'il y en a une : `step`, l'étape dissoute (supprimée, donc sans
  case), `frameSteps`, les étapes du cadre encore sur la carte, `createdFlows` et `createdLanes`, les flèches et couloirs
  créés par la remontée encore vivants. Le reliquat de l'étape dissoute (fiche, documents, usages, irritants) est dans
  les autres entrées, sous son code ;
- `summary` (2.3, absent sans résumé) : le résumé de la carte, une phrase de 200 caractères au plus sur une ligne,
  `text`, `sourceLanguage`, `origin` (`ai`, écrit par l'IA et relu, ou `manual`), `model` (le modèle de l'IA,
  facultatif), `current` (vrai quand il décrivait encore la carte à l'export : l'import reprend alors l'empreinte de la
  carte reconstruite, faute de quoi il reste périmé), `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

### 4.4 `sheets.json`

`{ "sheets": [ ... ] }`, par code d'étape : `step`, `status` (`empty`, `draft`, `validated`, `needs_review`), `actor`,
`purpose`, `tools`, `frequency` (dont `per_case`, « à chaque dossier », en 2.1), `durationMinutes`, `durationMinMinutes` et
`durationMaxMinutes` (2.3, Makigami M5 : durée la plus courte et la plus longue du brouillon, chacune facultative, dans
l'ordre autour de la durée ; la forme figée d'une version les porte sous `duration_min_minutes` et `duration_max_minutes`),
`leadTime` (délai :
`{ "value", "unit" }`, valeur de 0 à 100 000, unité `minute`, `hour`, `day`), `freeText`, `sourceLanguage`,
`clarificationRequest`, `procedure` (lignes `position`, `text`, `tool`, `nature`), `rules` (2.5 : les numéros des règles
que cite le brouillon de la fiche, 1 à 50, dans l'ordre de la saisie, chacun une fois ; **absente quand la fiche n'en cite
aucun**, une liste vide étant refusée, pour qu'un même état n'ait qu'une écriture ; un numéro n'a pas besoin d'être dans
le référentiel) et `versions` (`number`, `content`, la forme figée de la version telle qu'elle a été validée, section
4.4.1, `frequency`, `durationMinutes`, `leadTime`, `validatedBy`, `validatedAt`).

En 2.6, trois clés facultatives :

- `id` d'une ligne de `procedure` : son identifiant local (section 3), écrit seulement quand une traduction la nomme ;
- `sourceLanguage` d'une version : la langue dans laquelle elle a été validée, écrite seulement quand elle n'est pas celle
  de la fiche aujourd'hui ; absente, la version prend la langue de sa fiche ;
- `translations` d'une version : les traductions qu'elle avait, **déposées** avec elle, pour qu'une version ancienne se
  relise dans chaque langue même quand la fiche a changé depuis. La forme figée, elle, ne change pas : elle ne porte que
  l'original. Chaque ligne porte `field` (`actor`, `purpose`, `tools`, `free_text` pour un champ de la fiche ; `text` ou
  `tool` pour une opération), `operationRank` (le rang de l'opération dans le déroulé figé de cette version, de 0 à 49 ;
  absent pour un champ de la fiche), `language`, `text`, `source` (`auto`, `manual`) et `stale` (section 4.7). Une seule
  ligne par champ, par rang et par langue ; elles sont rangées par champ, par rang, puis par langue. `tools` y est écrit
  d'un seul tenant, tous les outils de la fiche assemblés, d'où sa borne de 604 000 caractères.

#### 4.4.1 La forme figée d'une version validée

**Ce que c'est.** Une version validée d'une fiche ne change plus : elle est gardée sous la forme d'**une chaîne**,
`content`, qui contient elle-même un texte JSON, la fiche telle qu'elle a été validée. Le lecteur la compare à ce qu'il
écrirait lui-même : sa forme est donc une règle du format, que la 3.4 appliquait déjà (`SheetJson`) et que la 3.5 publie.

**Compacte.** Aucun blanc entre les jetons : ni espace, ni fin de ligne, ni fin de ligne finale. Les chaînes suivent la
table d'échappement de la section 7.3. Les clés sont écrites **dans l'ordre ci-dessous**, qui n'est pas l'ordre
alphabétique. Une valeur absente n'est pas écrite ; aucune autre clé n'est permise.

| Rang | Clé de la racine | Présence | Valeur |
|---|---|---|---|
| 1 | `fields` | toujours | un objet, vide (`{}`) quand la fiche n'a aucun champ |
| 2 | `procedure` | toujours | une liste, vide (`[]`) sans mode opératoire |
| 3 | `free_text` | si la fiche a un texte libre | une chaîne |
| 4 | `rules` | **en 2.5**, si la fiche cite au moins une règle | la liste des numéros cités, dans l'ordre de la saisie |
| 5 | `filled_count` | toujours | un entier : le nombre de rubriques remplies à la validation |

| Rang | Clé de `fields` | Valeur |
|---|---|---|
| 1 | `actor` | `{"text": chaîne}` |
| 2 | `purpose` | `{"text": chaîne}` |
| 3 | `tools` | `{"text": chaîne}` |
| 4 | `frequency` | `{"text": code}` : `daily`, `weekly`, `monthly`, `month_end_close`, `quarterly`, `yearly`, `occasional`, `per_case` |
| 5 | `duration_minutes` | `{"number": nombre}` |
| 6 | `duration_min_minutes` | `{"number": nombre}` |
| 7 | `duration_max_minutes` | `{"number": nombre}` |
| 8 | `lead_time` | `{"number": nombre, "text": unité}`, dans cet ordre ; unité `minute`, `hour` ou `day` |

Une ligne de `procedure` est un objet dont les clés sont, dans cet ordre : `text` (toujours), `tool` (s'il y en a un),
`nature` (s'il y en a une, par son code).

**Les nombres** de `fields` sont des décimaux en écriture positionnelle, sans exposant, **avec les chiffres qu'ils avaient
à la validation** : un zéro de fin est gardé (`15.50` reste `15.50`). C'est la seule différence avec les décimaux d'une
entrée (section 7.4), qui perdent leurs zéros de fin. Un nombre écrit avec un exposant, ou `-0`, ne se relit pas à
l'identique : la version est refusée.

**`rules` (2.5).** La clé se place **entre `free_text` et `filled_count`**, et n'entre pas dans `filled_count`. **Clé
absente = aucune règle citée** : une liste vide ne s'écrit pas, et une version validée par une 3.4 se relit donc sans
changement. Dès qu'une version validée, même ancienne, cite une règle, le paquet est écrit en 2.5 : une 3.4 refuserait
sinon le paquet, cette clé lui étant inconnue.

Exemple (`schemas/canonique/fiche-figee-regles.attendu.txt` ; la même sans `rules`, comme une 3.4 l'écrit :
`schemas/canonique/fiche-figee.attendu.txt`) :

```
{"fields":{"actor":{"text":"Acheteur"},"purpose":{"text":"Choisir le fournisseur\u00A0: prix et délai."},"tools":{"text":"Tableur <devis> & messagerie"},"frequency":{"text":"weekly"},"duration_minutes":{"number":15.50},"duration_min_minutes":{"number":10},"duration_max_minutes":{"number":30.0},"lead_time":{"number":2,"text":"day"}},"procedure":[{"text":"Demander trois devis","tool":"Messagerie","nature":"send"},{"text":"Comparer \"prix\" et délai"}],"free_text":"Ligne 1\nLigne 2","rules":["ACH-001","ACH-007"],"filled_count":5}
```

Dans `sheets.json`, ce texte est la valeur d'une chaîne : il y est échappé une seconde fois (chaque guillemet devient
`\"`, chaque barre oblique inverse `\\`).

**Ce que le lecteur contrôle.** Il relit la forme figée, puis l'écrit de nouveau lui-même, et compare :

- **La comparaison ne tient pas compte de la façon dont un caractère est échappé.** Chaque chaîne du texte reçu est
  d'abord remise dans l'échappement de la section 7.3 (décodée, puis écrite selon la table) ; rien d'autre n'est touché.
  Le résultat doit être égal, à l'octet, à ce que le lecteur écrit. Deux formes qui ne diffèrent que par `\u0378` contre
  le caractère `U+0378` écrit tel quel sont donc égales ; un blanc entre deux jetons, un autre ordre des clés, d'autres
  chiffres dans un nombre, une clé inconnue font refuser la version. La 3.4 comparait à l'octet, échappements compris ;
  la 3.5 n'échappe plus les points non attribués (section 7.3), d'où cette règle.
- **La version figée est gardée telle qu'elle a été écrite** : le lecteur range et récrit le texte reçu, jamais sa
  propre réécriture. Une version validée ne change pas d'un octet en traversant la 3.5.
- Chaque texte suit la règle des textes saisis (rogné, bornes de longueur, pas de balise, pas de caractère de
  contrôle), **à ceci près que les caractères refusés de la section 8.2 y sont tolérés**.
- La fréquence, la durée et le délai de la forme figée sont ceux que la version annonce à côté (`frequency`,
  `durationMinutes`, `leadTime`), et les numéros de `rules` suivent la règle d'un numéro (forme, 50 au plus, chacun une
  fois).

### 4.5 `documents.json`

`{ "documents": [ ... ] }`, par code d'étape puis ordre d'entrée : `step` (l'étape qui produit une sortie ou reçoit une
entrée), `direction` (`input`, `output`), `name`, `location` et `locationType` (`url`, `path`), toujours ensemble,
`waitHours` (sur une entrée seulement : l'attente d'une sortie est portée par chacun de ses usages), `medium` (2.3, Makigami :
`paper`, `email`, `spreadsheet`, `file`, `software`, `other`), `shareConfirmed`,
`sourceLanguage`, `id` (2.6 : son identifiant local, section 3, écrit seulement quand une traduction le nomme ou, en 2.7, quand une pièce
jointe le cite), et `uses`,
par code d'étape : `step`, `waitHours`, `percentCompleteAccurate` (%C&A), `painPoint`. Un
usage porte sur une sortie et se fait dans une autre étape que celle qui la produit ; une entrée a `uses` vide.

### 4.6 `painpoints.json`

`{ "painPoints": [ ... ] }`, par code : `code`, `step` (absent pour un irritant de la carte), `description`,
`sourceLanguage`, `lostHoursPerMonth`, `action`, `owner` et `dueDate` (2.3, Makigami M7 : l'action décidée, 500
caractères, qui la porte, 150 caractères en texte libre, l'échéance, un jour `aaaa-mm-jj`), `status` (`reported`, `scored`, `under_review`, `in_progress`, `implemented`,
`adopted`, `dropped`) et `history`, dans l'ordre du temps : `statusBefore`, `statusAfter`, `comment`, `changedBy`,
`changedAt`.

### 4.7 `translations.json`

`{ "translations": [ ... ] }` : `object` (`project`, `map`, `lane`, `step`, `flow`, `summary` en 2.3), l'objet désigné
comme en section 3 (`parentStep` pour une sous-carte et son résumé, `lane`, `step`, ou `flow` avec `source` et `target` ;
rien pour le projet et la carte racine), `field` (`name`, `label` ; `label` pour un résumé), `language`, `text`, `source` (`auto`, `manual`), `updatedAt`, `updatedBy`.

**Ce que la 2.6 ajoute.** Six genres d'objets de plus, et un champ de plus pour le projet :

| `object` | Désigné par | `field` |
|---|---|---|
| `project` | rien | `name`, et en 2.6 `description` |
| `sheet` | `step`, le code de l'étape de la fiche | `actor`, `purpose`, `free_text` |
| `operation` | `operation`, l'`id` d'une ligne de `procedure` | `text` |
| `document` | `document`, l'`id` d'un document | `name` |
| `pain_point` | `painPoint`, le code de l'irritant | `description`, `action` |
| `note` | `note`, l'`id` d'une note | `text` |
| `tool` | `tool`, le nom d'un élément de `tools` (section 4.1) | `name` |

- `stale` : le témoin **« à revoir »**. L'original a changé depuis que la traduction a été saisie : elle est gardée, et une
  personne doit la relire. Seule une traduction `manual` le porte.
- **La longueur d'une traduction** suit son champ : celle de l'original pour les champs de la 2.5, une fois et demie celle
  de l'original pour ceux que la 2.6 ajoute, une langue disant parfois en plus de mots ce que l'autre dit en peu. Le schéma
  borne l'ensemble à 30 000 caractères ; l'import applique la borne de chaque champ (tableau de `format-pmap.md`, section
  14.1).
- **Une traduction dont l'original est vide n'est pas portée**, comme celle d'un objet que le paquet laisse (section 6) :
  elle attend dans l'application un original à traduire.
- **La traduction d'un acteur qui ne fait que copier celle de son couloir n'est pas écrite.** Quand l'acteur d'une fiche
  porte le nom du couloir de son étape, l'application lui donne les traductions de ce couloir. Le paquet les porte déjà
  avec le couloir, et l'ouverture les redonne à l'acteur : une fiche ne fait donc pas passer en 2.6, à elle seule, un
  projet dont les couloirs étaient traduits en 3.5. La ligne est omise quand elle a le même texte et la même `source` que
  celle du couloir, sans `stale` d'un côté ni de l'autre, et que la fiche et le couloir ont la même langue d'origine ; elle
  est écrite dans tout autre cas. La fiche d'une étape dissoute (une remontée ouverte) garde toujours la sienne : à
  l'ouverture, cette étape revient sur le premier couloir de sa carte. Un paquet qui porte la ligne se lit de même.

### 4.8 `rules.json` (2.5)

**Ce que c'est.** Une règle de gestion est une règle que l'entreprise applique à son travail (« au-delà d'un seuil, un
achat demande trois devis comparés »). Une source la publie dans un document de règles (`regles-1.0.md`) ; le projet
charge ce document et en garde une copie, son **référentiel** : une définition par numéro. Les fiches citent les numéros
(section 4.4). L'entrée `rules.json` porte le référentiel, pour qu'un projet importé montre les mêmes définitions ; elle
est **absente quand le projet n'a pas de référentiel**. Le référentiel reste celui de la source : l'application ne le
modifie jamais, un nouveau chargement le remplace en entier (ADR 118).

Exemple abrégé (l'entrée complète, en écriture canonique : `tests/Topogenia.Interchange.Tests/Format/Data/rules.json`) :

```json
{ "ruleSet": {
    "defaultLanguage": "fr", "generatedAt": "2026-11-24T08:00:00Z", "sourceName": "regles-achats.json",
    "loadedAt": "2026-11-25T09:12:00.0000000Z",
    "rules": [ { "id": "ACH-001",
                 "title": [ { "language": "en", "text": "Three quotes above a threshold" },
                            { "language": "fr", "text": "Trois devis au-delà d'un seuil" } ],
                 "text": [ { "language": "fr", "text": "Tout achat au-delà du seuil…" } ],
                 "status": "approved", "version": 2 } ] } }
```

| Clé | Règle |
|---|---|
| `ruleSet` | L'en-tête du référentiel et ses règles |
| `defaultLanguage` | Facultatif : la langue par défaut du document de règles chargé, un code de langue |
| `generatedAt` | Facultatif : la date du document de règles, **gardée telle que la source l'a écrite, avec son décalage** (`2026-11-24T10:00:00.125+02:00`), 40 caractères au plus, `T` et `Z` en majuscules : la seule date du paquet qui n'est pas un instant UTC à sept décimales |
| `sourceName` | Facultatif : le nom du fichier de règles chargé, sans son chemin. **Un nom affiché, jamais un chemin** : 1 à 255 caractères, sans blanc de tête ni de fin, sans `/`, `\` ni `:`, sans caractère de contrôle, sans `U+2028`, `U+2029`, `U+FEFF` ni caractère refusé |
| `loadedAt` | **Obligatoire** : l'instant UTC du chargement du document de règles, **gardé à l'import** (un import n'est pas un chargement) |
| `loadedBy` | Le login de qui a chargé le document, **seulement avec les personnes** (section 5) |
| `rules` | 1 à 2 000 règles, **dans l'ordre ordinal de leurs numéros**, chaque numéro une seule fois |

Une règle : `id`, `title`, `text`, `status` obligatoires ; `example`, `version`, `approvedBy`, `approvedOn`, `updatedOn`,
`url` facultatifs. Mêmes règles et mêmes bornes que dans le `.pmap` (`format-pmap.md`, section 12.1), les clés en
camelCase :

- `id` : 1 à 40 caractères parmi `A-Z a-z 0-9 . _ -`, comparé à l'identique ; `status` : `proposed`, `approved` ou
  `retired` ; `version` : un entier de 1 à 2 147 483 647 ; `approvedOn`, `updatedOn` : un vrai jour `AAAA-MM-JJ`.
- `approvedBy` : **un texte de la source** (« Direction des achats »), pas un compte : il est **gardé dans un paquet sans
  les personnes**, comme l'acteur saisi d'une fiche.
- `url` : l'adresse de la règle chez la source, en ASCII imprimable seulement, `https://` en minuscules, un hôte
  numérique sous sa forme de quatre nombres ; la règle entière est celle de `format-pmap.md`, section 12.1, et ce que
  le lecteur vérifie en plus, section 8.3.
- **Les textes par langue sont une liste** `[{ "language", "text" }]` : `title` (1 à 200 caractères sur une ligne),
  `text` et `example` (1 à 5 000 caractères, sauts de ligne et tabulations gardés). Chaque langue une fois, une au moins,
  200 au plus, dans **l'ordre ordinal sans tenir compte de la casse** des codes de langue (l'ordre des codes mis en
  minuscules : `pt-ao` avant `pt-BR`) ; la casse d'origine d'un code est gardée. Un texte sans langue connue est rangé
  sous `und`.
- **Les textes d'une règle sont ceux de la source, gardés tels quels** : jamais rognés, `<`, `>` et `&` permis, affichés
  en texte brut. Ils ne passent pas par la règle des textes saisis ni par le retrait des caractères refusés : ils n'en
  portent jamais, le chargement les refuse (`regles-1.0.md`, section 4). **Un texte de règle ne porte jamais de retour
  chariot** (`U+000D`) : un saut de ligne s'y écrit `U+000A` seul.

La description du projet donnée à l'assistant ne porte ni `rules.json`, ni les numéros des fiches, ni la clé `rules` des
formes figées (récrites sans elle, les versions ne sont pas supprimées), ni `milestones.json` : aucun numéro de règle ne
part chez un fournisseur d'IA, et les consignes de l'assistant restent sur le format 2.4 (ADR 128).

### 4.9 `milestones.json` (2.5)

**Ce que c'est.** Un **jalon** est une version nommée du projet : un nom, une note, une date, et **tout le contenu du
projet figé à cet instant**. On le pose avant un atelier pour comparer ensuite « avant et après », ou pour garder un état
qu'on pourra rouvrir en nouveau projet. Un jalon est **un paquet dans le paquet** : son contenu est ce qu'un export
écrit, si bien qu'il ne demande aucune écriture nouvelle, et que « ouvrir ce jalon en nouveau projet » est l'import qui
existe. L'entrée est **absente quand le projet n'a pas de jalon** ou quand l'export ne les emporte pas (la personne qui
exporte peut les laisser ; ils partent par défaut, `with_milestones` de `POST /api/projects/{id}/export`). Un état cible
ne copie pas les jalons de sa source.

Exemple abrégé (l'entrée complète, en écriture canonique :
`tests/Topogenia.Interchange.Tests/Format/Data/milestones.json`) :

```json
{ "milestones": [
    { "name": "Avant l'atelier", "note": "État du processus avant l'atelier d'amélioration.",
      "kind": "milestone", "createdAt": "2026-11-26T14:30:00.0000000Z",
      "formatVersion": "2.5",
      "contentSha256": "58732ad301b95cf56c5b9f640f1cb17e3dc5c306dbd02cc5185721da2182a4be",
      "content": { "project": { "project": { } }, "maps": { "maps": [ ] }, "sheets": { "sheets": [ ] },
                   "documents": { "documents": [ ] }, "painpoints": { "painPoints": [ ] },
                   "translations": { "translations": [ ] } } } ] }
```

| Clé | Règle |
|---|---|
| `milestones` | 1 à **30** jalons, dans l'ordre où ils ont été posés (`createdAt` croissant) ; **à date égale, dans l'ordre de l'empreinte de leur contenu** (`contentSha256` croissant, ordre ordinal de ses chiffres) ; **à date et empreinte égales, dans l'ordre ordinal de leur nom** ; à nom égal, l'ordre du fichier est gardé. C'est l'ordre dans lequel l'application écrit ; un paquet rangé autrement n'est pas refusé pour cela |
| `name`, `note` | Textes saisis (règle de toute saisie) : nom de 100 caractères, note facultative de 1 000. **Deux jalons peuvent porter le même nom** |
| `kind` | `milestone` : posé par un animateur. `origin` : l'**état d'origine** d'un état cible, écrit par l'application à la création de l'état cible, **un au plus par projet**. C'est l'« avant » de « avant et après » : la présence de ce jalon, et elle seule, dit qu'un « avant » existe ; le lien vers le projet source (`baselineProject`) ne sert jamais à cela, parce qu'il se perd à l'import sur un autre poste |
| `createdAt`, `createdBy` | L'instant UTC où le jalon a été posé ; son auteur par son login, **seulement dans un paquet avec les personnes** |
| `updatedAt`, `updatedBy` | **Facultatifs** : l'instant UTC et l'auteur du dernier changement du nom ou de la note (un jalon se renomme ; son contenu, lui, ne change jamais). Absents tant que rien n'a changé ; `updatedBy` seulement avec les personnes |
| `formatVersion` | La version du format que suit `content` : `2.5` quand le contenu n'emploie rien de ce que la 2.6 ajoute, même s'il n'emploie rien non plus de la 2.5 (la première version qui a des jalons) ; `2.6` quand il n'emploie rien de ce que la 2.7 ajoute (une pièce jointe liée, une pièce du genre `document`, plus de 20 pièces) ; `2.7` sinon. **Chaque jalon a la sienne** : un même paquet peut porter des jalons 2.5, 2.6 et 2.7. **Un jalon 2.7 fait du paquet un paquet 2.7**, même si le projet d'aujourd'hui tiendrait en 2.6 : une version 3.6 ne lirait pas ce jalon |
| `contentSha256` | L'empreinte du contenu figé, **que le lecteur contrôle toujours** (ci-dessous) |
| `content` | Le contenu figé (ci-dessous) |

**Le contenu figé.** `content` est exactement ce qu'un export « sans les personnes » et sans les jalons écrit à l'instant
du jalon : chaque propriété est le document de l'entrée du même nom (`project` est le document de `project.json`, etc.) ;
`project`, `maps`, `sheets`, `documents`, `painpoints` et `translations` toujours, `rules` seulement si le projet avait un
référentiel, et depuis la 2.6 `notes` et `attachments` seulement s'il avait des notes ou des pièces jointes. **Les octets d'une
pièce jointe ne sont pas dans le contenu figé** : son en-tête les cite par leur empreinte, et le paquet les porte une fois,
comme ceux des pièces jointes d'aujourd'hui (section 4.11), même quand un jalon est seul à les citer encore. Il est
écrit par le chemin même d'un export, donc nettoyé des caractères refusés (section 8.2). Quatre règles le distinguent
d'un paquet :

1. **Aucun login.** Le contenu ne porte aucune des propriétés qui nomment un compte : `createdBy`, `updatedBy`,
   `validatedBy` (version d'une fiche), `changedBy` (état d'un irritant), `assignee` (étape), `actor` d'un couloir,
   `loadedBy` (référentiel). L'`actor` d'une fiche est un texte saisi : il reste. **Le schéma ne sait pas le dire** (les
   mêmes définitions décrivent les entrées d'un paquet avec les personnes) : **c'est le lecteur qui le tient**, en
   reconstruisant le contenu avec un résolveur de logins qui refuse, si bien que le premier login rencontré refuse le
   paquet entier. Même dans un paquet avec les personnes, un contenu figé n'en nomme aucune.
2. **Le code du projet est autonome.** `content.project.project.code` est le code que le projet portait à l'instant du
   jalon, et tous les codes du contenu (étapes, couloirs, irritants) portent ce préfixe. Le lecteur prend le code dans
   le contenu, jamais dans le manifeste, et ne compare pas les deux : un projet importé sous un autre code garde ses
   jalons tels quels, donc leurs empreintes.
3. **`baselineProject` est omis** de `content.project.project` (le schéma le refuse) : sa présence dans un export dépend
   des droits de la personne qui exporte, et l'empreinte ne doit pas dépendre de qui pose le jalon. Les photos des
   indicateurs (`snapshots`) restent.
4. **Pas de jalon** dans un contenu : sinon chaque jalon contiendrait les précédents.

**Sa langue d'origine n'est jamais contrôlée** contre les langues de l'installation : un jalon ancien ne bloque pas
l'import d'un projet.

**L'empreinte du contenu.** `contentSha256` est le SHA-256, en 64 chiffres hexadécimaux minuscules, des octets UTF-8 du
texte fait, pour chaque propriété présente de `content` dans l'ordre `project`, `maps`, `sheets`, `documents`,
`painpoints`, `translations`, `rules`, `notes`, `attachments`, d'une ligne : `nom.json`, une espace, le SHA-256 (même
écriture) **des octets de l'écriture canonique du document** (section 7), une fin de ligne LF. Le document est écrit
comme une entrée : à la marge, avec sa fin de ligne finale. Un outil qui relit `milestones.json` retrouve ces octets en
récrivant chaque document de `content` selon la section 7, **les nombres gardant leurs caractères** (section 7.4) et la
forme figée d'une version de fiche restant la chaîne qu'elle est. L'empreinte de l'exemple est
`58732ad301b95cf56c5b9f640f1cb17e3dc5c306dbd02cc5185721da2182a4be`.

**Le contrôle est obligatoire.** Le lecteur d'un paquet recalcule l'empreinte du contenu de chaque jalon ; **une
empreinte fausse refuse le paquet entier** (`PAQUET_INVALIDE`, raison `hash`, entrée `milestones.json`), comme une
entrée dont l'empreinte annoncée par le manifeste est fausse. Qui la contrôle ne change aucune valeur.

**Un contenu de jalon passe les vérifications d'un paquet importé.** Au-delà de son empreinte, chaque contenu est lu
comme les entrées d'un paquet de sa version : JSON strict, schéma, références, puis **ses champs** (chaque valeur par la
règle de sa saisie, versions validées figées comprises), puis **sa structure** (les règles de la carte), exactement comme
un projet importé (section 9). Un contenu que ces vérifications refusent refuse le paquet entier à l'import, avant que
rien ne soit écrit ; dans l'application, un contenu rangé qui ne se relit plus est signalé comme un jalon illisible
(`JALON_ILLISIBLE`, ADR 127) à la comparaison et à l'ouverture. Un jalon dont le contenu se relit, mais dont le rangement
de l'application n'a plus une des images citées, ou n'en a plus que des octets abîmés (leur empreinte n'est plus celle que
cite l'en-tête), se compare encore ; son ouverture en nouveau projet est refusée du même code, et rien n'est écrit.

**La conversion.** Un contenu figé n'est **jamais récrit**. Dans un paquet 2.6, un jalon posé en 3.5 garde
`formatVersion: "2.5"` et son contenu tel qu'il a été écrit ; son empreinte reste celle de ce qui est écrit, pour
toujours. Le lecteur vérifie l'empreinte, valide ce contenu contre le schéma de sa `formatVersion`, puis le convertit **en
mémoire**, par la même chaîne de conversion qu'un paquet, quand il en a besoin (comparer, ouvrir le jalon en nouveau
projet). Le schéma 2.7 admet donc trois valeurs de `formatVersion`, `2.5`, `2.6` et `2.7` ; celui de la 2.6 en admet
deux, celui de la 2.5 une seule. Un jalon posé en 3.6 reste lisible tel quel par la 3.7.

**Bornes.** 30 jalons par projet, un jalon `origin` au plus. Le contenu figé de tous les jalons d'un projet ne dépasse
pas **104 857 600 octets (100 Mo) comptés en octets de l'écriture canonique** : la somme, sur tous les jalons, des octets
de chaque document de `content` tel que la section 7 l'écrit, les octets mêmes dont l'empreinte est faite (l'unité des
bornes d'un paquet : 1 048 576 octets le Mo). L'entrée `milestones.json` est plus grosse que cette somme, son contenu y
étant décalé plus profond : sur l'exemple, 37 671 octets comptés pour 48 498 octets d'entrée, un rapport de 1,29 (1,29
aussi sur un projet de trois jalons qui porte un référentiel, des commentaires et des voix, et l'entrée s'y compresse à
un dixième). À 100 Mo de contenus de cette forme, l'entrée fait donc environ 130 Mo et l'archive environ 13 Mo.
L'application n'écrit jamais une entrée `milestones.json` que sa lecture refuserait : au-delà de 200 Mo pour l'entrée, ou
de 120 Mo pour l'archive, l'export avec les jalons est refusé (`FICHIER_TROP_GROS`, section 8.4) ; des contenus faits de
lignes très courtes ou de textes peu compressibles peuvent y arriver avant les 100 Mo. Ordre de grandeur : environ 2 Ko par étape, soit 0,3 Mo par jalon pour un
projet de 150 étapes.

**Comparer deux jalons** se fait par les codes (étapes, couloirs, irritants : même genre et même numéro, sans le préfixe
du projet ; flèches : le couple de leurs extrémités), qui sont stables dans la lignée d'un projet. Un document n'a pas de
code : il est comparé par son étape, son sens et son nom. Deux textes sont comparés **après la règle de retrait, des deux
côtés** : sans cela un projet ancien, comparé à son propre contenu figé, montrerait un texte « modifié » alors que rien
n'a changé à l'écran.

### 4.10 `notes.json` (2.6)

**Ce que c'est.** Une **note** est un texte court posé sur une carte, à côté de ce qu'elle commente : sur l'en-tête de la
carte, sur une étape ou sur une flèche. L'entrée porte les notes vivantes des cartes exportées ; elle est **absente quand
le projet n'en a aucune**.

```json
{ "notes": [
    { "id": "6f1c2a34-90de-4b7a-8c55-1d2e3f405162", "map": { }, "text": "Périmètre validé", "sourceLanguage": "fr",
      "sortOrder": 0, "createdAt": "2027-01-11T09:00:00.0000000Z" },
    { "id": "0b9d8e7f-1234-4abc-9def-567890abcdef", "step": "CONGES-E004", "text": "Délai à vérifier",
      "sourceLanguage": "fr", "offsetX": 40, "offsetY": -120, "sortOrder": 0, "needsReview": true, "inkColor": "red",
      "createdAt": "2027-01-11T09:05:00.0000000Z" } ] }
```

| Clé | Règle |
|---|---|
| `id` | L'identifiant local de la note (section 3), toujours écrit |
| `map`, `step`, `flow` | **L'ancre : une seule des trois.** `map` pour une note de l'en-tête, `{ "parentStep" }` nommant la carte par le code de son étape mère, `{}` pour la carte racine ; `step`, le code d'une étape vivante ; `flow`, les deux extrémités d'une flèche, `{ "source", "target" }` |
| `text`, `sourceLanguage` | Un texte saisi de 2 000 caractères au plus, et sa langue d'origine |
| `offsetX`, `offsetY` | L'écart au centre de l'étape ou au milieu de la flèche, dans l'unité du dessin : deux entiers de -600 à 600, **toujours ensemble**. Absents : la place que le dessin choisit. Jamais sur une note de l'en-tête |
| `sortOrder` | Le rang de la note parmi celles de son ancre, à partir de 0 |
| `needsReview` | La marque « à vérifier » : une personne doit relire la note |
| `inkColor` | La couleur du feutre d'une note relevée sur un tableau : `black`, `blue`, `red`, `green`, `orange`, `purple`, `yellow`, `pink` ou `other`. **Un autre code se lit `other`**, il n'est pas refusé, tant qu'il est un texte saisi de 60 caractères au plus : rogné, sans balise HTML, sans caractère de contrôle ni caractère refusé (section 8.2) |
| `createdAt`, `createdBy`, `updatedAt`, `updatedBy` | Son audit (section 5) |

Un projet porte **2 000 notes au plus**. Une carte n'en reçoit pas plus de 500 d'une personne, mais un fichier ou un
détail peut lui en apporter davantage : le paquet les porte toutes et l'import n'en refuse aucune. Les notes sont rangées
par carte, par ancre (la carte, puis les étapes, puis les flèches, par leurs codes), par `sortOrder`, par date, puis par
texte.

### 4.11 `attachments.json` et les contenus des pièces jointes (2.6, 2.7)

**Ce que c'est.** Une **pièce jointe** est une image attachée à une carte : la photo d'un tableau, un schéma, ou, depuis
la 2.7, l'image d'un formulaire ou d'un écran que l'on montre sous l'étape qui s'en sert. Le paquet la
porte en deux morceaux : son **en-tête** dans `attachments.json`, et son **contenu**, les octets du fichier tels quels,
dans une entrée à lui, `attachments/<empreinte>`. Deux en-têtes qui citent la même image la citent par la même empreinte :
**elle n'est écrite qu'une fois**. L'entrée `attachments.json` est absente quand le projet n'a pas de pièce jointe
vivante ; des contenus peuvent alors rester, ceux que seul un jalon cite.

| Clé d'un en-tête | Règle |
|---|---|
| `map` | La carte, nommée comme celle d'une note : `{ "parentStep" }`, `{}` pour la carte racine |
| `step` | 2.7, facultative : le code de l'étape à laquelle la pièce est liée, une étape de la carte de la pièce (ci-dessous) |
| `document` | 2.7, facultative, jamais sans `step` : l'`id` local (section 3) d'un document de `documents.json` que l'étape citée tient |
| `kind` | `photo` ou `diagram` ; en 2.7 aussi `document`, l'image d'un formulaire ou d'un écran |
| `name` | Le nom du fichier, un texte saisi de 200 caractères au plus. **Un nom affiché, jamais un chemin** : ni `/` ni `\` |
| `mediaType` | `png`, `jpeg` ou `webp` |
| `contentSha256` | L'empreinte du contenu, qui est aussi le nom de son entrée |
| `contentBytes` | Sa taille, de 1 à 10 485 760 octets (10 Mo) |
| `widthPx`, `heightPx` | Ses dimensions, de 1 à 32 768 pixels chacune |
| `createdAt`, `createdBy`, `updatedAt`, `updatedBy` | Son audit (section 5) |

Un projet porte **60 pièces jointes vivantes au plus** (20 dans un paquet 2.6). Ses contenus, jalons compris et chacun
compté une fois, font **62 914 560 octets (60 Mo) au plus**. Les en-têtes sont rangés par carte, par date, puis par leur
écriture.

**Le lien (2.7).** Une pièce jointe peut dire sous quelle étape on la montre. Trois cas, et pas d'autre :

| Clés présentes | Sens |
|---|---|
| ni `step` ni `document` | Une image de la carte, comme en 2.6 |
| `step` seule | L'image d'un écran ou d'un formulaire, montrée sous cette étape |
| `step` et `document` | L'image d'un document de la fiche : elle se montre sous l'étape qui tient le document et sous celles qui le reçoivent (`uses`, section 4.5) |

```json
{ "attachments": [
  { "map": {}, "step": "CONGES-E002", "document": "0f6c1d0a-52a7-4d53-9c1e-7b1f6f1c2a90", "kind": "document",
    "name": "formulaire.png", "mediaType": "png", "contentSha256": "8598...1011", "contentBytes": 302,
    "widthPx": 800, "heightPx": 600, "createdAt": "2027-01-11T12:30:00.0000000Z" }
] }
```

- **L'étape** est nommée par son code, comme l'ancre d'une note. C'est une étape **de la carte de la pièce**, vivante,
  et qui porte un contenu (`stepType` : `task`, `decision` ou `wait`) : ni un début, ni une fin, ni une porte parallèle
  ou inclusive.
- **Le document** est nommé par son `id` local ; `documents.json` écrit donc cet `id` dès qu'une pièce le cite. Il est
  **tenu par l'étape citée** (le `step` du document est celui de la pièce).
- **Une seule étape supprimée peut être citée** : l'étape dissoute du cadre de remontée ouvert de la carte
  (`dissolution`, section 4.3), et seulement avec un document qu'elle tient. C'est l'image d'un document qui attend au
  reliquat.
- **Le lien ne dépend pas du genre** : une photo peut être liée, une pièce du genre `document` peut ne pas l'être.
- **Une image montrée sous deux étapes est deux en-têtes** qui citent le même contenu, écrit une fois ; chacun compte
  dans les 60.
- **Aucune vignette ne voyage** : le paquet ne porte que les images jointes. L'application refait ses vignettes après
  l'import.

**Quand le paquet passe en 2.7.** Dès qu'un en-tête exporté porte `step`, est du genre `document`, ou que le projet a
plus de 20 pièces ; ou qu'un jalon exporté a un contenu figé en 2.7 (section 4.9). Sinon `attachments.json` est écrit
comme en 2.6, à l'octet près, et la version 3.6 ouvre le paquet. Une version 3.6 qui reçoit un paquet 2.7 répond
`PAQUET_TROP_RECENT` : elle lit la version avant les entrées (section 8.5).

**Ce que le lecteur contrôle**, à l'import comme à l'aperçu, avant toute écriture :

- **les contenus présents sont exactement les contenus cités** par `attachments.json` et par le contenu figé des jalons :
  un contenu cité qui manque, ou un contenu que rien ne cite, refuse le paquet (raison `entries`) ;
- **le nom d'une entrée est l'empreinte de ses octets**, et celle que le manifeste annonce (raison `hash`) ;
- les bornes de 10 Mo par contenu et de 60 Mo pour l'ensemble (raison `size`) ;
- **le lien de chaque en-tête** (2.7) : `document` sans `step`, ou plus de 60 en-têtes (raison `schema`) ; un code
  d'étape que le paquet ne porte pas, une étape d'une autre carte que celle de la pièce, une étape supprimée citée sans
  document, ou un `id` que `documents.json` ne donne pas (raison `reference`) ; un document que l'étape citée ne tient pas
  (raison `values`, champ `attachment.document`) ; une étape sans contenu, ou supprimée sans être l'étape dissoute d'un
  cadre ouvert (raison `structure`, règle `attachment-link`). Dans un paquet qui s'annonce 2.6, `step`, `document`, le
  genre `document` ou une 21e pièce sont refusés par le schéma 2.6 ;
- **le contenu est bien l'image annoncée** (raison `image`) : ses premiers octets sont ceux d'un PNG, d'un JPEG ou d'un
  WebP, et sa taille, son type et ses dimensions sont ceux que dit chaque en-tête qui le cite. Un programme renommé en
  image, ou une image plus grande qu'elle ne le dit, n'entre pas. Le lecteur lit l'en-tête de l'image, sans la décoder ;
- **le contenu n'est que l'image** (raison `metadata`) : l'application la parcourt d'un bout à l'autre, toujours sans la
  décoder, et refuse le paquet si elle porte un lieu, une date, un appareil, un commentaire, un bloc inconnu ou des octets
  après sa fin. Seules passent les parties qu'il faut pour la dessiner, et son profil de couleurs. Une image coupée avant
  sa fin est refusée aussi (raison `image`). **Le paquet est refusé, jamais nettoyé** : récrire l'image changerait son
  empreinte, que citent le manifeste, les en-têtes et les jalons figés. Une image jointe dans l'application a déjà passé
  ce contrôle : seul un paquet fabriqué ou modifié ailleurs le rencontre.

## 5. Les personnes

L'option **« sans membres ni auteurs »** (`withoutPeople`) est cochée par défaut (AR-34, spec 5.4). Sans les personnes,
le paquet n'a ni `members.json` ni aucun login : pas d'auteur (`createdBy`, `updatedBy`, `validatedBy`, `changedBy`, et
en 2.5 `loadedBy` du référentiel, `createdBy` et `updatedBy` d'un jalon, et en 2.6 ceux d'une note, d'une pièce jointe et
d'un nom d'outil), pas d'acteur de couloir, pas d'assigné
d'étape, pas d'`exportedBy`. Les dates restent. Le champ « acteur » d'une fiche est un texte saisi, pas un login : il
reste. `approvedBy` d'une règle est un texte de la source, pas un compte : il reste. Les voix du projet
(`presentationVoices`, section 4.1) restent aussi : le nom d'une voix est celui d'une voix de synthèse du navigateur,
pas celui d'une personne.

Avec les personnes, chaque auteur est écrit par son login `DOMAINE\compte`, anciens membres compris ; l'auteur d'un
chargement de règles et les auteurs d'un jalon comptent parmi les personnes que le paquet nomme, comme tout autre
auteur. **Le contenu figé d'un jalon ne porte jamais de login**, avec ou sans les personnes (section 4.9).

## 6. Ce que le paquet ne porte pas

La corbeille (cartes, couloirs, étapes, flèches, notes et pièces jointes supprimés, et ce qui pend à leurs objets), les
remontées fermées, les lots de suppression, le journal des opérations (annuler, rétablir), les versions des
enregistrements et la version de structure du projet (jetons de concurrence de la base). Les cases d'origine des étapes
d'une remontée ne sont pas non plus exportées : elles désignent des couloirs de la sous-carte dissoute, dans la
corbeille. Les jalons ne sont pas portés quand l'export les laisse (section 4.9).

**Un paquet qu'une version 3.5 peut lire.** L'écrivain sait aussi écrire un projet de la 3.6 ou de la 3.7 en 2.5 au plus. Il laisse
alors ce que la 2.5 ne porte pas, et **compte chaque chose laissée, par genre** : les traductions que la 2.5 ne nomme pas
(celles des versions validées comprises), les témoins « à revoir », les notes, les pièces jointes, les marques « à
vérifier », les noms d'outils et les jalons dont le contenu est en 2.6 ou en 2.7, un contenu figé ne se récrivant jamais. Un jalon
2.5 y reste. Ce paquet ne porte aucun contenu de pièce jointe. **Ni l'écran ni la route d'export ne proposent encore ce
choix.**

## 7. L'écriture canonique (section normative)

### 7.1 Ce qu'elle est, et où elle s'applique

L'écriture canonique est **la seule façon d'écrire un arbre JSON en octets** : deux arbres égaux donnent les mêmes
octets, quel que soit l'outil (spec 7.2). Elle définit :

- les octets de chaque entrée d'un paquet que **l'application** écrit : deux exports du même état donnent les mêmes
  entrées, octet pour octet, sur l'un ou l'autre moteur de base ;
- les octets dont est faite **l'empreinte du contenu figé d'un jalon** (section 4.9), que tout outil doit pouvoir
  recalculer ;
- par ses règles 7.3 et 7.4, les chaînes et la comparaison de **la forme figée d'une version de fiche** (section 4.4.1).

**Elle ne contraint pas la lecture** : une entrée est acceptée dès qu'elle est un JSON valide, qui suit le schéma, et
dont les octets ont l'empreinte annoncée par le manifeste, canonique ou non (le lecteur compare les octets reçus, sans
rien récrire). Un `.pmap` et un `.pmaps` ne lui sont pas soumis.

C'est l'écriture de la 3.4, publiée exactement, à un écart près (les points non attribués, section 7.3). Ce document
disait jusqu'ici « seuls le guillemet, la barre oblique inverse et les caractères de contrôle étant échappés » : c'était
faux, la table de la section 7.3 est la règle.

### 7.2 La mise en forme

- **UTF-8, sans indicateur d'ordre des octets** en tête.
- **Un objet** : `{`, une fin de ligne, ses propriétés, une par ligne, puis `}` sur sa propre ligne, à la marge de
  l'objet. Une propriété s'écrit : la marge de l'objet augmentée de **deux espaces**, le nom entre guillemets, `:`, **une
  espace**, la valeur. Les propriétés sont séparées par une virgule en fin de ligne ; la dernière n'en a pas.
- **L'ordre des propriétés est l'ordre ordinal de leurs noms** : comparés unité UTF-16 par unité UTF-16, un nom qui en
  commence un autre passant avant lui. Tous les noms de propriété du format sont en ASCII, où cet ordre est celui des
  octets : les chiffres, puis les majuscules, puis `_`, puis les minuscules.
- **Une liste** : `[`, une fin de ligne, ses éléments, un par ligne, à la marge de la liste augmentée de deux espaces,
  séparés par une virgule en fin de ligne, puis `]` sur sa propre ligne. **L'ordre d'une liste est une donnée** : il
  est fixé, entrée par entrée, par la section 4 ; une liste sans clé naturelle est départagée par son texte, tel qu'il
  est écrit (après le retrait des caractères refusés), et des photos prises au même instant par leur texte, jamais par
  leur identifiant, que l'import renouvelle.
- **Un objet vide s'écrit `{}`, une liste vide `[]`**, sans rien entre les deux signes.
- `null`, `true` et `false` s'écrivent ainsi, en minuscules.
- **La fin de ligne est LF** (`U+000A`), seule, sur tout système. **Une fin de ligne finale** suit la valeur de la
  racine. Aucun autre blanc n'est écrit.

### 7.3 Les chaînes : la table d'échappement

La règle vaut pour toute chaîne, nom de propriété ou valeur. **Elle est fixe : elle ne dépend d'aucune table de
caractères d'un moteur, et ne changera pas.** Elle est donnée, pour une machine, dans
`schemas/canonique/table-echappement.json`.

> **La règle.** Un point de code est **échappé** s'il appartient à l'une des plages de la table, ou s'il est hors du plan
> de base (au-delà de `U+FFFF`). **Tout autre point de code est écrit tel quel**, en UTF-8.

| Plage | Ce que c'est | Écriture |
|---|---|---|
| `U+0000` à `U+001F` | les caractères de contrôle C0 | forme courte pour cinq d'entre eux : `\b` (`U+0008`), `\t` (`U+0009`), `\n` (`U+000A`), `\f` (`U+000C`), `\r` (`U+000D`) ; forme longue pour les autres |
| `U+0022` | le guillemet | forme courte `\"` |
| `U+005C` | la barre oblique inverse | forme courte `\\` |
| `U+007F` à `U+009F` | la suppression et les caractères de contrôle C1 | forme longue |
| `U+00A0` | l'espace insécable | forme longue |
| `U+1680` | l'espace de l'écriture ogamique | forme longue |
| `U+2000` à `U+200A` | les onze espaces de largeur fixe | forme longue |
| `U+2028` et `U+2029` | le séparateur de ligne et le séparateur de paragraphe | forme longue |
| `U+202F` | l'espace fine insécable | forme longue |
| `U+205F` | l'espace moyenne mathématique | forme longue |
| `U+3000` | l'espace idéographique | forme longue |
| `U+E000` à `U+F8FF` | la zone à usage privé du plan de base | forme longue |
| `U+FEFF` | l'indicateur d'ordre des octets | forme longue |
| `U+10000` à `U+10FFFF` | tout point hors du plan de base, attribué ou non | les deux substituts UTF-16 du point, le haut puis le bas, chacun en forme longue : `\uD842\uDFB7` |

**La forme longue** est : une barre oblique inverse, la lettre `u` minuscule, puis les quatre chiffres hexadécimaux du
point de code, **les lettres A à F en majuscules** (`\u00A0`, jamais `\u00a0`).

**Le compte.** La table porte **13 plages nommées dans le plan de base**, qui font **12 plages d'un seul tenant**
(`U+007F` à `U+009F` et `U+00A0` se touchent) et 6 486 points de code, plus la plage hors du plan de base. Les espaces
échappées sont les seize caractères de la catégorie « espace » d'Unicode autres que l'espace ordinaire `U+0020`.

**Ce qui n'est donc pas échappé** : l'espace ordinaire, `<`, `>`, `&`, `'`, `+`, `/`, les lettres accentuées, la
ponctuation typographique, le caractère de remplacement `U+FFFD`, et tous les caractères de mise en forme autres que
`U+FEFF` : le trait d'union conditionnel `U+00AD`, `U+200B` à `U+200F`, `U+2060` à `U+2064`, et les neuf caractères de
sens d'écriture à état (qu'un fichier 2.5, 2.6 ou 2.7 ne porte plus que dans une version figée, section 8.2).

**Un demi-substitut isolé ne s'écrit pas** : une chaîne qui en porte un n'est pas un texte, et l'écrivain la refuse (la
3.4 écrivait à sa place `\uFFFD` ; un texte de la 3.5 n'en porte plus).

**Les points non attribués : l'écart avec la 3.4.** La table ne nomme aucun point « non attribué ». Un point du plan de
base qu'Unicode n'attribue à aucun caractère est donc **écrit tel quel** par la 3.5. La 3.4 échappait aussi, en forme
longue, tout point du plan de base que la table de caractères de son moteur ne connaissait pas (1 432 points en 337
plages sur son moteur, dont `U+FDD0` à `U+FDEF`, `U+FFFE`, `U+FFFF` et des points libres comme `U+0378`) ; cette liste
dépend de la version d'Unicode du moteur, et c'est pourquoi elle n'entre pas dans le format. Pour tout point attribué,
la table écrit exactement ce que la 3.4 écrit. Conséquences, toutes voulues :

1. **La lecture d'aucun fichier ne change** : `\u0378` et le caractère écrit tel quel sont deux écritures JSON du même
   texte, et les empreintes d'un paquet se vérifient sur les octets reçus.
2. **Un fichier qui porte un tel point change d'octets la première fois que la 3.5 le récrit** : l'entrée qui le porte
   change de taille et d'empreinte, une fois, puis reste stable.
3. **Le seul contrôle qui compare à l'octet**, celui de la forme figée d'une version de fiche, **ne tient pas compte de
   l'échappement** (section 4.4.1) : une version figée par une 3.4 reste acceptée, et gardée telle qu'elle a été écrite.
4. **Une limite acceptée** : une 3.4 compare à l'octet, échappements compris. Elle refuse donc un paquet 2.4, ou
   antérieur, écrit par la 3.5, dont une version de fiche validée sous la 3.5 porte un point de code non attribué. C'est
   la seule exception à la règle « une 3.4 ouvre tout fichier qui n'emploie rien de la 3.5 » (section 8.5) ; le cas est
   rare (un tel point ne devrait pas se trouver dans un texte) et sans remède dans le format.

### 7.4 Les nombres

Un nombre du format est de l'une de trois sortes, fixée par la propriété qui le porte.

| Sorte | Où | Écriture |
|---|---|---|
| **Entier** | les comptes, les numéros, les positions, les tailles | ses chiffres décimaux, sans zéro de tête ; `-` devant un négatif ; zéro s'écrit `0` |
| **Décimal** (une valeur décimale exacte) | les durées, les délais, les volumes, les heures, les parts saisies | **écriture positionnelle, jamais d'exposant** ; **aucun zéro de fin** après le point, et pas de point sans chiffre après lui (`15.5`, jamais `15.50` ; `100`, jamais `100.0`) ; zéro s'écrit `0`, **sans signe** ; 28 décimales au plus |
| **Réel** (binaire, 64 bits) | **seulement les neuf indicateurs d'une photo**, dans `project.snapshots` : `lostHoursPerMonth`, `leadHours`, `handoffWaitHours`, `otherWaitHours`, `workMinutes`, `valueAddedShare`, `coverage`, `handoffsPerCase`, `rolledCompleteAccurate` | la règle ci-dessous |

**L'écriture d'un réel** :

1. Zéro s'écrit `0`. **Zéro négatif s'écrit `-0`.** Une valeur qui n'est pas finie n'existe pas dans le format.
2. **Les chiffres** sont les chiffres significatifs **les moins nombreux** qui, relus au plus proche, redonnent exactement
   la même valeur ; s'il y a plusieurs suites de cette longueur, la plus proche de la valeur. Il y en a 1 à 17.
3. La valeur étant alors `d,ddd × 10^e`, avec `d` son premier chiffre, non nul :
   - si `-4 ≤ e ≤ 16`, autrement dit si `0,0001 ≤ |x| < 10^17`, l'écriture est **positionnelle** : sans exposant, sans
     zéro de fin, avec `0` pour partie entière quand `|x| < 1` (`0.0001`, `15.5`, `0.30000000000000004`,
     `10000000000000000`) ;
   - sinon l'écriture est **à exposant** : le premier chiffre, puis un point et les chiffres suivants s'il y en a, puis
     **`E` majuscule**, **le signe de l'exposant, toujours écrit** (`+` ou `-`), puis l'exposant **sur deux chiffres au
     moins** (`1E-05`, `9.999999999999999E-05`, `1E+17`, `1E+21`, `1E+100`, `5E-324`).
4. Un négatif porte `-` devant (`-1.5E-07`).

Cette écriture n'est ni celle de JavaScript (qui écrit `0.00001`, `1e+21`, `0`) ni celle de Python (`1e-05`).

**Deux valeurs à part.** Les nombres sont écrits par le moteur de l'application, et la règle ci-dessus décrit son
écriture, à deux valeurs près : pour **2^-25 et 2^-958**, et leurs opposées, le moteur écrit seize chiffres qui, relus,
donnent la valeur voisine (`2.980232238769531E-08`, quand la règle donnerait `2.9802322387695312E-08`). **Pour ces quatre
valeurs, l'écriture du format est celle du moteur** ; le vecteur d'essai porte les deux écritures (`ecart_3_4_reels`).
Aucun fichier ne dépend de ces valeurs, et si le moteur corrigeait un jour leur écriture, aucune empreinte déjà rangée ne
deviendrait fausse (section 7.6).

**Un outil qui recalcule une empreinte n'a pas à refaire ces écritures** : dans un fichier en écriture canonique, chaque
nombre est déjà sous sa forme canonique. Il suffit d'en **garder les caractères** à la lecture, au lieu de passer par un
nombre binaire. L'outil qui passe par un nombre binaire applique la règle des réels aux neuf indicateurs, celle des
décimaux ailleurs.

### 7.5 Les dates

Une date du paquet est une chaîne : l'instant UTC à sept décimales de seconde, `AAAA-MM-JJTHH:MM:SS.fffffffZ`
(`2026-11-26T14:30:00.0000000Z`). Un jour est `AAAA-MM-JJ`. **`T` et `Z` s'écrivent en majuscules**, dans toute date du
format. Une seule date n'est pas un instant UTC : `generatedAt` du référentiel de règles, **gardée telle que la source
l'a écrite, avec son décalage**, 40 caractères au plus (section 4.8).

### 7.6 Les empreintes

Une empreinte est un SHA-256, écrit en 64 chiffres hexadécimaux **minuscules**. **Une empreinte porte toujours sur des
octets écrits et rangés, jamais sur un texte récrit à la lecture** : le texte rangé d'une version figée n'est pas
forcément en écriture canonique (une 3.4 y échappait les points non attribués, et il est gardé tel quel), et un moteur
plus récent ne doit pas pouvoir rendre fausse une empreinte déjà rangée.

| Empreinte | Sur quoi elle porte |
|---|---|
| `sha256` d'une entrée, dans le manifeste | Les octets de l'entrée tels qu'ils sont dans l'archive, une fois décompressée |
| L'empreinte de contenu d'un paquet (section 2.1) | Le texte fait des `sha256` des entrées, lus dans le manifeste tel qu'il est dans le fichier, avant toute conversion |
| `contentSha256` d'un jalon (section 4.9) | Les octets de l'écriture canonique de chaque document du contenu figé, fin de ligne finale comprise, écrits une fois, à l'instant du jalon ; le contenu n'est jamais récrit ensuite. Qui contrôle l'empreinte retrouve ces octets depuis `milestones.json` sans changer aucune valeur : les nombres gardent leurs caractères, et la forme figée d'une version de fiche y est une chaîne, prise telle qu'elle est |

### 7.7 Le vecteur d'essai

Pour qu'un autre outil vérifie qu'il écrit comme l'application, `schemas/canonique/` publie :

| Fichier | Ce qu'il est |
|---|---|
| `table-echappement.json` | La table de la section 7.3, pour une machine |
| `vecteur.json` | Un arbre à écrire : des espaces de toutes sortes, des caractères hors du plan de base, `<b>&`, un guillemet, une barre oblique inverse, des caractères de contrôle, `U+2028`, `U+2029`, `U+FEFF`, la zone à usage privé, des caractères écrits tels quels ; des décimaux et des réels (`0.00001`, `15.5`, `0`, `-0.0`, `1e21`, les valeurs aux bornes) ; des clés à trier ; les formes vides et imbriquées ; les deux écarts avec la 3.4 (`ecart_3_4`, `ecart_3_4_reels`) |
| `reels.attendu.txt` | 2 154 nombres réels, chacun par ses 64 bits en hexadécimal, et son écriture |
| `fiche-figee.attendu.txt`, `fiche-figee-regles.attendu.txt` | Les deux formes figées de la section 4.4.1, sans et avec `rules` |

**L'écriture de `vecteur.json` fait 1 766 octets**, de SHA-256
`b3335a0d3b261da571cb78020a5a936847b1a206257f2fd6fa2851118cb7c0f9` : un outil qui retrouve cette longueur et cette
empreinte écrit comme l'application. L'empreinte du jalon d'exemple (section 4.9) se retrouve de même.

Comparer deux paquets du même projet (par exemple avec `diff` sur les entrées décompressées) montre donc ce qui a changé
entre deux états.

## 8. Validation

### 8.1 Le schéma

Le schéma décrit le manifeste à sa racine et chaque entrée par la définition de `$defs` qui porte son nom (`project`,
`members`, `maps`, `sheets`, `documents`, `painpoints`, `translations`, en 2.5 `rules` et `milestones`, et depuis la 2.6 `notes`
et `attachments`) ; un contenu de pièce jointe n'est pas du JSON, aucun schéma ne le décrit. Il reprend
les bornes du domaine (longueurs des textes, cases, durées, heures) et les règles des textes saisis : rognés, sans balise
HTML, sans caractère de contrôle autre que la tabulation et les fins de ligne, et depuis la 2.5 sans caractère refusé. Les
blancs du texte saisi (`$defs/text`) y sont écrits un à un ; `U+FEFF` n'en fait pas partie, comme dans l'application.
L'application l'embarque et le valide avec un validateur du sous-ensemble de mots-clés qu'il emploie (ADR 051) ; l'import
refait en plus toutes les règles du domaine.

**Un motif `^...$` se lit avec une fin de texte stricte.** Le `$` désigne la fin du texte, jamais « la place qui précède
un saut de ligne final » : c'est le sens d'ECMA-262, la norme des motifs d'un schéma JSON. Un validateur dont le moteur
l'entend autrement doit le lire comme une fin absolue : c'est le cas de .NET, où le `$` accepte un saut de ligne final, et
le validateur de l'application le lit `\z`, pour toutes les versions. Dans les schémas publiés, tout motif ancré à sa fin
l'est par un `$` écrit en dernier caractère, et aucun autre `$` n'y figure. Un motif dont la classe admet le saut de
ligne (celui d'un login) laisse passer un saut de ligne final : c'est alors la règle du champ, dans le lecteur, qui le
refuse. Le validateur lit aussi un entier exactement, sur son texte : `1e-30` n'est pas un entier, `2.0` et `1e2` en sont.

Les schémas 2.5, 2.6 et 2.7 n'emploient pas `minProperties`, `propertyNames` ni `uniqueItems`, que le validateur ne lit pas :
ce qu'ils diraient est vérifié par le lecteur (section 8.3).

Chaque version du format garde son schéma dans `schemas/` : une version suivante ajoute le sien à côté.

### 8.2 Les caractères refusés

**Ce que c'est.** Trois sortes de caractères n'ont pas leur place dans un texte. Invisibles à l'écran, ils changent ce
qui s'affiche, ou ne sont pas du texte ; ils arrivent par copier-coller (un chemin copié depuis les propriétés d'un
fichier commence par `U+202A`). La 3.5 cesse de les accepter (ADR 122) :

| Sorte | Points de code | Pourquoi |
|---|---|---|
| Les **neuf caractères de sens d'écriture à état** | `U+202A`, `U+202B`, `U+202C`, `U+202D`, `U+202E`, `U+2066`, `U+2067`, `U+2068`, `U+2069` | Chacun change l'ordre d'affichage de tout ce qui le suit, jusqu'à sa fermeture : le texte affiché n'est plus le texte écrit |
| Deux **non-caractères** | `U+FFFE`, `U+FFFF` | Unicode ne les attribuera jamais ; ils ne servent qu'à tromper un outil |
| Les **demi-substituts isolés** | une unité `U+D800` à `U+DFFF` sans sa paire | Ce n'est pas du texte Unicode : il ne s'écrit pas en UTF-8 |

**Sont gardés**, parce qu'ils sont légitimes et sans état : les marques de sens `U+200E` et `U+200F`, les liants `U+200C`
et `U+200D`.

Un **texte vivant** est tout texte saisi d'un paquet, ceux du contenu figé d'un jalon compris ; ne le sont pas la forme
figée d'une version validée (`sheets[].versions[].content`), le login d'un membre (ce n'est pas un texte saisi, et le
nettoyer changerait une identité), les codes, les langues et les textes d'une règle (qui ont leur propre règle, section
4.8).

| Situation | Règle |
|---|---|
| Une saisie dans l'application | Ces caractères sont **retirés**, par la règle unique des textes saisis, comme les blancs de tête et de fin. Jamais un refus |
| Un paquet 2.4 ou antérieur | **Toujours lu.** La conversion de 2.4 vers 2.5 retire ces caractères des **textes vivants**, avant la validation contre le schéma 2.5. Les versions validées figées sont gardées telles quelles |
| Un paquet 2.5, 2.6 ou 2.7 | **Refusé** s'il en porte un dans un texte vivant |
| La forme figée d'une version validée, dans un paquet de toute version | **Gardée telle quelle, jamais refusée pour ces caractères** : une version validée ne se récrit pas, et seuls des textes saisis avant la 3.5 peuvent en porter |
| Un texte de règle | Jamais nettoyé : un tel caractère refuse le document de règles au chargement, et un paquet qui en porte un est refusé |
| Un demi-substitut isolé, où qu'il soit | Refusé : un nom ou un texte qui ne se lit pas (raison `json`) |

**Où les schémas le disent** : dans `$defs/text` des schémas 2.5, 2.6 et 2.7, la définition de tout texte saisi, et dans les
motifs des textes d'une règle, de son adresse et du nom du fichier de règles, par la classe
`[\u202A-\u202E\u2066-\u2069\uFFFE\uFFFF]` ; pas dans `versions[].content`, qui reste une chaîne libre. Les
demi-substituts isolés ne sont dans aucun schéma (un motif ne les désigne pas de la même façon dans tous les moteurs) :
c'est le lecteur qui les refuse.

**L'obligation de qui écrit.** **Tout paquet qu'écrit l'application, de 2.1 à 2.7, passe chaque texte vivant par la
règle de retrait**, contenu figé des jalons compris. Elle n'écrit donc jamais un fichier dont un texte vivant porte l'un
de ces caractères, même depuis une base de la 3.4 mise à jour sur place, que rien ne nettoie (le retrait se fait à
l'écriture du fichier). Le retrait peut dévoiler un texte que les règles refusent : un texte obligatoire qui devient vide
(`U+202E` seul), une balise que le caractère coupait (`<`, `U+202E`, `b>` devient `<b>`), une adresse réduite à ses deux
barres obliques inverses. **L'application n'écrit alors pas le fichier et nomme le champ** (`CHAMP_OBLIGATOIRE`,
`TEXTE_HTML_INTERDIT`, `ADRESSE_INVALIDE`) ; un texte facultatif vidé est simplement omis. Deux noms d'outils que le
retrait rend égaux arrêtent aussi l'écriture (`VALEUR_INVALIDE`, champ `tool.name`). À la conversion d'un paquet
2.4 écrit par une version antérieure, les mêmes cas refusent le paquet (`PAQUET_INVALIDE`, raison `values`, avec le nom
des champs) : la personne corrige le texte dans l'application qui a écrit le fichier, puis exporte à nouveau. Tout autre
écrivain a la même obligation : le paquet 2.5, 2.6 ou 2.7 où il laisse l'un de ces caractères est refusé.

### 8.3 Ce que le lecteur vérifie que le schéma ne dit pas

- **Aucun login dans le contenu figé d'un jalon**, et l'**empreinte** de ce contenu, recalculée (section 4.9).
- **La forme figée d'une version de fiche** (section 4.4.1).
- **Un numéro de règle une seule fois**, dans le référentiel et dans une fiche (`uniqueItems` n'est pas lu).
- **Les jours et les heures existent** (`2026-02-30` est refusé avant tout autre contrôle).
- **Un jalon `origin` au plus**, et **104 857 600 octets de contenu figé au plus** (section 4.9).
- **Une adresse de règle** : son port va de 1 à 65 535 ; une adresse IPv6 entre crochets est bien formée ; **un hôte
  numérique s'écrit sous sa forme de quatre nombres**. Un hôte est numérique quand sa dernière partie est un nombre pour
  un navigateur (des chiffres, ou `0x` et des chiffres hexadécimaux) : il doit alors être fait de quatre nombres de 0 à
  255, avec ou sans point final, la forme que le navigateur ouvrira. Le lecteur relit l'adresse avec un vrai lecteur
  d'adresses : `https://1.2.3/r` (qu'un navigateur ouvre sur `1.2.0.3`), `https://3232235777/r`, `https://0x7f.1/r` et
  `https://1.2.3./r` passent le schéma et sont refusés. Ce que l'œil lit avant le clic est ainsi ce qui s'ouvre.
- **Aucun demi-substitut isolé** (section 8.2).
- **Un login** suivi d'un saut de ligne, que son motif laisse passer, est refusé par la règle du login.
- **En 2.6** : une note a **une seule ancre**, ses deux écarts vont ensemble et une note de l'en-tête n'en a pas ; un `id`
  local n'est écrit qu'une fois dans son entrée ; un nom d'outil n'est écrit qu'une fois, sans tenir compte de la casse ;
  une traduction déposée n'est écrite qu'une fois par champ, par rang et par langue, et son rang est celui d'une opération
  du déroulé figé ; un témoin « à revoir » est sur une traduction `manual` ; les contenus des pièces jointes sont ceux
  que les en-têtes citent, et les images qu'ils annoncent (section 4.11).
- **En 2.7** : l'étape qu'une pièce jointe cite est une étape de sa carte, vivante et qui porte un contenu, ou l'étape
  dissoute du cadre de remontée ouvert de cette carte quand un document est cité ; le document cité est tenu par cette
  étape (section 4.11).

### 8.4 Un paquet écrit est toujours relisible

L'application n'écrit jamais un paquet que sa propre lecture refuserait (ADR 128) :

- **la version** : elle écrit la plus ancienne version qui porte le contenu (section 2) ; un paquet 2.5 ne porte donc
  jamais une note, ni un paquet 2.4 un référentiel, que sa version refuserait ;
- **les caractères refusés** : retirés de chaque texte vivant à l'écriture (section 8.2) ;
- **les bornes de la lecture** : avant d'écrire, le manifeste, chaque entrée et leur somme sont contrôlés contre les bornes du lecteur,
  et l'archive écrite contre celle de la route d'import (section 9) ; au-delà, l'export est refusé (`FICHIER_TROP_GROS`, avec
  la borne dépassée en Mo : 1 pour le manifeste, 200 pour une entrée JSON, 60 pour les contenus des pièces jointes
  ensemble, 500 pour la somme, 120 pour l'archive) ;
- **les contenus des pièces jointes** : chaque contenu cité est contrôlé comme à la lecture (section 4.11). Un contenu que
  le rangement de l'application n'a plus, ou dont les octets ne sont plus ceux de son empreinte, arrête l'export avec le
  refus que donnerait la lecture (`PAQUET_INVALIDE`, raison `entries`, `hash` ou `image`, avec l'entrée en cause) : aucun
  paquet incomplet ne sort. L'application rend ce refus comme un conflit de sa propre base, qui nomme la pièce
  (`PIECE_JOINTE_ILLISIBLE`) ou le jalon (`JALON_ILLISIBLE`) : la personne n'a envoyé aucun fichier ;
- **les jalons** : un contenu figé dont l'empreinte ou la taille ne sont pas celles de son jalon n'est jamais écrit.

### 8.5 Les versions et leur conversion

Un paquet d'une version antérieure est vérifié contre le schéma de sa version (entrées, tailles, empreintes des octets
reçus), puis converti de version en version jusqu'à la version courante, chaque étape vérifiée contre le schéma de la
version suivante (ADR 053). La 2.0 est la première version. La conversion 2.0 -> 2.1 ajoute au projet les réglages par
défaut du temps de travail (7 h, 151.67 h) et rien d'autre ; un paquet 2.1 est refusé par une application 2.0
(`PAQUET_TROP_RECENT`). La conversion 2.1 -> 2.2 ne change rien : un paquet 2.1 n'a pas de tracé choisi. Un paquet 2.2
est refusé par une application 3.0 ; l'écriture en 2.1 d'un projet sans tracé choisi l'évite tant qu'aucune flèche
n'en a un. La conversion 2.2 -> 2.3 ne change rien non plus : un paquet 2.2 n'a aucune valeur de la 2.3 (son schéma
refuse un résumé, une classe, un support, une photo ou une source) ; l'écriture en 2.2 ou 2.1 d'un projet qui n'en a
aucune garde la lecture par les versions d'avant. La conversion 2.3 -> 2.4 ne change rien : un paquet 2.3 n'a pas de
commentaire de présentation ni de traduction d'un commentaire, sur une étape comme sur une flèche, ni de voix du projet
(son schéma les refuse) ; un paquet 2.4 est refusé par une application 3.1, et l'écriture en 2.3 ou avant d'un projet
sans commentaire ni voix l'évite. **La conversion 2.4 -> 2.5 n'ajoute aucune entrée** et **retire les caractères refusés
des textes vivants** avant la validation contre le schéma 2.5 (section 8.2), les versions figées restant intactes ; un
paquet 2.5 est refusé par une application 3.4, et l'écriture en 2.4 ou avant d'un projet sans règle ni jalon l'évite,
à la limite près de la section 7.3 (conséquence 4). **La conversion 2.5 -> 2.6 ne change rien** : un paquet 2.5 n'a ni
note, ni pièce jointe, ni aucune des clés que la 2.6 ajoute (son schéma les refuse). Un paquet 2.6 est refusé par une
application 3.5, qui n'écrit rien, et l'écriture en 2.5 ou avant d'un projet qui n'emploie rien de la 2.6 l'évite. Le
code de ce refus dépend de ce que le paquet contient, parce que la 3.5 regarde le nombre et le nom des entrées de
l'archive avant de lire la version dans le manifeste : `PAQUET_TROP_RECENT` seulement si le paquet n'a que des entrées
que la 2.5 connaît ; `PAQUET_INVALIDE` s'il porte une note ou une pièce jointe (`reason` = `entries`, `entry` = la
première entrée inconnue, `notes.json` ou `attachments.json` par exemple), s'il a plus de dix entrées (`reason` =
`entries`) ou s'il dépasse 100 Mio (`reason` = `size`). Un fichier que la 3.5 dit invalide peut donc être un paquet 2.6
intact : il s'ouvre dans la 3.6. Celle-ci lit la version d'abord (section 1), et la suite du format n'aura pas ce défaut.
**La conversion 2.6 -> 2.7 ne change rien** : un paquet 2.6 n'a ni pièce jointe liée, ni pièce du genre `document`, ni
plus de 20 pièces (son schéma les refuse). Ses contenus de pièces jointes sont lus tels quels, et ses images reviennent
images de leur carte, sans lien. Un paquet 2.7 est refusé par une application 3.6 (`PAQUET_TROP_RECENT`, quel que soit
son contenu, puisqu'elle lit la version d'abord), et l'écriture en 2.6 ou avant d'un projet qui n'emploie rien de la 2.7
l'évite (ADR 165).

L'import refait les règles du tracé : un couloir de passage connu du paquet (sinon `reference`) et sur la carte de la
flèche (sinon `structure`, `route:`). L'import refait aussi les règles du flux de valeur : volume seulement sur un Début,
part seulement sur une sortie de décision ou de OU inclusif, effectif jamais sur un couloir Système, délai avec son
unité. Le volume et l'effectif sont contrôlés sur chaque enregistrement reconstruit, supprimés compris, comme la base les
contrôle sur toutes ses lignes (ADR 089).

## 9. Import

Le fichier reçu fait 120 Mo au plus (125 829 120 octets ; 100 Mo avant la 2.6, qui porte les images) : au-delà, l'hôte
le refuse avant de le lire (la route d'import répond 413, `--import` refuse avec `REQUETE_TROP_GROSSE`), et le lecteur
du paquet le refuse aussi avant d'ouvrir l'archive (`PAQUET_INVALIDE`, raison `size`), si bien que les bornes de 200 Mo
par entrée et de 500 Mo en tout, plus bas, ne valent que pour le contenu décompressé. L'application n'écrit jamais une
archive de plus de 120 Mo : l'export qui la dépasserait est refusé (`FICHIER_TROP_GROS`), si bien qu'un paquet qu'elle
écrit est toujours reçu à nouveau. La borne est une seule constante (`PackageLimits.DefaultArchive`, dans
`src/Topogenia.Interchange/Packages/PackageReader.cs`), que l'écriture, la lecture, la route d'import et `--import`
lisent.

L'import (ADR 052) refait toutes ces vérifications avant d'écrire quoi que ce soit, dans cet ordre : archive ZIP
lisible, chaque entrée d'un nom unique et d'un chemin qui reste dans l'archive ; manifeste de 1 Mo au plus, de ce format
et de cette version (un paquet d'une version plus récente est refusé `PAQUET_TROP_RECENT`) ; **1 872 entrées au plus**,
chacune d'un nom connu ; manifeste conforme au schéma ; entrées annoncées et présentes, chacune de la liste de sa
version (section 1), `members.json` présent si et seulement si le paquet porte les personnes ; taille lue en flux,
jamais au-delà de la taille annoncée, de 200 Mo par entrée JSON, de 10 Mo par contenu de pièce jointe, ni de 500 Mo en
tout ; SHA-256 de chaque entrée, comparé à celui que le manifeste annonce ; JSON strict de chaque entrée, de 64 niveaux
d'imbrication au plus (une clé écrite deux fois dans un objet est refusée ; au-delà de 64 niveaux, raison `json`), puis
son schéma ; puis toutes les références par code (section 3), chaque valeur par la règle de sa saisie (textes en unités
UTF-16, adresses, nombres, contenu des versions validées, traductions, logins, langue d'origine configurée de chaque
objet ; raison `values` avec le nom des champs) et les règles de la structure (raison `structure`, avec le nom des
règles en cause) : les invariants de la carte, une seule carte racine d'où chaque carte vivante s'atteint, pas de
sous-carte sous une étape sans contenu, un lien de document avec son type, une attente de document sur une entrée
seulement, un usage sur la sortie d'une autre étape que la sienne (`document-use`, ADR 090). Un nom ou un texte qui ne
se lit pas (moitié d'une paire de substitution échappée) est refusé avec la raison `json`. Une traduction dans la langue
d'origine de son objet ou dans une langue que l'installation ne configure pas est ignorée, les autres gardées, et
l'aperçu compte ce que l'import écrit (AR-119). Tout refus est `PAQUET_INVALIDE`, avec sa raison et l'entrée en cause.
Au remplacement d'un projet, le projet importé garde la classification du projet remplacé (AR-117). Les photos sont
contrôlées comme à leur prise (libellé saisi, parts de 0 à 1, comptes et heures jamais négatifs, une référence au plus ;
raison `values`). La source d'un état cible (`baselineProject`) se relie au projet vivant de ce code que la personne qui
importe peut voir ; sinon, et quand c'est le projet que l'import remplace (il part à la corbeille), le lien reste vide
et la photo de référence demeure. Les états cibles qui nommaient le projet remplacé nomment le projet importé (F-108).
Créer un état cible passe par le même paquet, mais la cible ne garde aucune photo de sa source : seulement sa référence.
Les voix du projet (`presentationVoices`, ADR 103) sont contrôlées par la règle de leur nom et ne viennent qu'une fois
par langue (raison `values`) ; celles d'une langue que l'installation ne configure pas sont laissées de côté, comme les
traductions (AR-119). Elles sont écrites sur le projet importé, sur celui qui en remplace un autre (le projet remplacé
part à la corbeille avec les siennes) et sur un état cible, qui prend celles de sa source.

En 2.5, l'import contrôle aussi :

- **le référentiel** (`rules.json`) : chaque règle par la règle du chargement (forme du numéro, textes, langues, adresse,
  jours), un numéro absent ou un jour impossible refusés d'abord ; `loadedAt` et `generatedAt` gardés tels quels ;
  `loadedBy` retrouvé par login comme tout auteur ; un défaut refuse le paquet (`PAQUET_INVALIDE`, avec l'entrée et le
  champ en cause) ;
- **les numéros des fiches** : forme, 50 au plus, chacun une fois ; un numéro absent du référentiel est gardé (« Règle à
  définir ») ;
- **les jalons** (`milestones.json`) : pour chacun, l'empreinte recalculée sur son contenu (fausse : raison `hash`) ;
  puis le contenu lu et reconstruit comme un paquet importé, sous son propre code de projet, sans les membres et avec un
  résolveur qui refuse tout login (un login : raison `login`) ; ses champs puis sa structure vérifiés comme ceux du
  projet importé, sa langue d'origine jamais comparée aux langues de l'installation ; puis l'en-tête de chaque jalon, ses
  auteurs (avec les personnes), 30 jalons, un `origin` au plus et 104 857 600 octets de contenu en tout. Un jalon refusé
  refuse le paquet entier, avant que rien ne soit écrit. L'aperçu de l'import vérifie l'empreinte et lit chaque contenu
  (JSON strict, schéma, références, aucun login), sans ses champs ni sa structure, que l'import vérifie avant d'écrire. Un jalon
  importé garde son contenu et son empreinte : exporté de nouveau, il sort avec la même empreinte et les mêmes documents.

Depuis la 2.6, l'import contrôle aussi :

- **les notes** : l'ancre, qui nomme une carte, une étape vivante ou une flèche du paquet (sinon raison `reference`), le
  texte, la langue d'origine, les écarts et le rang (raison `values`), 2 000 notes vivantes au plus ;
- **les pièces jointes** : leurs contenus d'abord, l'image et rien d'autre (section 4.11), puis chaque en-tête par la règle de sa saisie, et en 2.7 son
  lien (section 4.11), 60 pièces vivantes (20 dans un paquet 2.6) et 60 Mo de contenus au plus, jalons compris. Les octets sont rangés avec le projet importé, et ceux qu'un
  jalon est seul à citer le sont pour lui : il s'ouvre ensuite avec ses images ;
- **les noms d'outils** et **les traductions**, chacune sur un objet que le paquet porte (sinon raison `reference`), un
  champ que son genre d'objet traduit et la longueur de ce champ ; une traduction déposée dans une langue que
  l'installation ne configure pas est laissée de côté, comme les autres (AR-119).

Chaque note, chaque pièce jointe, chaque nom d'outil, chaque opération et chaque document reçoit un identifiant neuf : le
même paquet importé deux fois donne deux projets qui ne partagent rien.

Le projet importé reçoit de nouveaux identifiants et garde les codes et les compteurs du paquet ; sous un autre code de
projet, chaque code lisible est réécrit avec le nouveau préfixe et garde son numéro (les contenus figés des jalons, eux,
gardent le leur). Les auteurs sont retrouvés par login, et créés s'ils sont inconnus ; sans les personnes, l'importateur
est l'auteur de chaque création. Un remplacement qui ne reprend pas les membres du paquet garde ceux du projet remplacé
(AR-115). Une remontée ouverte revient avec son étape dissoute, supprimée dans un lot neuf, et la case d'origine de chaque
étape du cadre est sa case actuelle.
