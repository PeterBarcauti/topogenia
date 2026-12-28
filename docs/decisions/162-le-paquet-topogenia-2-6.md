<!-- 162-le-paquet-topogenia-2-6.md -->
<!-- The exchange package 2.6 (3.6, lot 13): written only when the content needs it, what it adds and what it never carries, the identifiers local to the package drawn from the content, the images as binary entries read by their header without a decoder, the bounds, the milestones of the 2.5 and of the 2.6 side by side, and the export « compatible 3.5 » that counts what it leaves out -->

# 162 - Le paquet d'échange `.topogenia`, format 2.6

Statut : acceptée le 23/12/2026 au cadrage du lot 13 de la 3.6 (cadrage gardé hors du dépôt), écrite le 24/12/2026
d'après le code. Prolonge les ADR 051 (format du paquet), 053 (montée de version), 122 (caractères retirés),
124 (écriture canonique), 128 (formats de la 3.5) et 161 (ce que la 3.6 ajoute au cœur). **Révise l'ADR 052** (taille du
paquet reçu), **l'ADR 072 (point sur IIS)** et **l'ADR 128, points 1 et 3**. **Le document du format fait foi** :
`docs/format-topogenia.md` et `schemas/topogenia-package-2.6.schema.json`. Cette décision dit pourquoi le format est
ainsi, et ne recopie pas ses tableaux.

## Contexte

- L'ADR 161 ajoute au projet des notes, des pièces jointes, un nom d'outil par projet, une marque « à vérifier », des
  traductions nommées par objet et par champ, leur marque « à revoir », et ce que lit le lecteur d'une version validée.
  Le paquet doit tout emporter : exporter, importer puis exporter de nouveau donne le même contenu (ADR 051).
- Une version 3.5 refuse un paquet plus récent qu'elle (`PAQUET_TROP_RECENT`). Un projet qui n'emploie rien de la 3.6
  doit donc continuer de partir dans un format qu'elle lit.
- Une image n'est pas du JSON, et un contenu reçu peut être autre chose que l'image qu'il annonce.

## Décision

1. **La 2.6 n'est écrite que si le contenu l'exige** (`ExportScope.Carries26`, `PackageWriter.VersionOf`). L'exigent :
   une note, une pièce jointe, un nom d'outil traduit, une marque « à vérifier », une traduction d'un genre d'objet ou
   d'un champ que la 2.5 ne nomme pas, une marque « à revoir », une traduction déposée pour une version validée, une
   version validée d'une autre langue que sa fiche, un jalon dont le contenu figé est en 2.6. Sinon le paquet est en 2.5
   ou avant, par la règle qui valait déjà.
   - **Les noms d'outils sont portés tous dès qu'un seul est traduit, aucun sinon** : sans traduction, ils ne disent rien
     de plus que les fiches, d'où l'import les tire (`ProjectTools.Sync`).
   - **L'identifiant d'une ligne du déroulé ou d'un document n'est écrit que si une traduction le nomme.**
   - **La traduction d'un acteur qui copie celle de son couloir n'est pas écrite** (`TranslationEntries`). L'acteur d'une
     fiche est prérempli avec le nom de son couloir : enregistrer une fiche sous un couloir traduit écrit cette copie en
     base, et elle aurait à elle seule fait passer le paquet et les jalons en 2.6. Elle est omise quand la fiche et le
     couloir ont la même langue d'origine, que l'acteur porte le nom du couloir et que les deux traductions ont le même
     texte et la même source, sans marque « à revoir ». L'ouverture la récrit (`TranslationRules.FollowEveryLane`), à
     l'import comme à la relecture d'un contenu figé ; seule sa date change. **Une exception** : la fiche d'une étape
     dissoute garde la sienne, parce que cette étape revient sur le premier couloir de sa carte, qui peut être un autre.
2. **Ce que la 2.6 ajoute** : deux entrées, `notes.json` et `attachments.json`, absentes sans contenu ; une entrée
   binaire par image, `attachments/<empreinte>` ; des clés facultatives dans les entrées qui existaient. Une clé absente
   vaut son défaut : une marque n'est écrite que posée, la langue d'une version que si elle diffère de celle de sa fiche.
   - **Une image est écrite une fois**, sous l'empreinte SHA-256 de ses octets, que la citent une carte, un jalon ou les
     deux. Une image retirée de la carte et gardée par un jalon part avec lui et revient quand on l'ouvre.
   - **Le paquet ne porte pas** la corbeille, le journal d'annulation, ni aucun identifiant de la base (ADR 051), ni une
     traduction dont l'original est vide.
   - **La description d'un projet donnée à l'assistant garde la forme de la 2.5** (`PackageExporter.Describe`) : ni
     personne, ni règle, ni traduction, ni note, ni pièce jointe, ni marque.
3. **L'identifiant d'un objet sans code est local au paquet et tiré de son contenu** (`ExportScope.LocalId`). Une ligne
   du déroulé, un document et une note n'ont pas de code, et leurs traductions doivent les nommer.
   - Il vient de l'empreinte de ce qui situe l'objet : l'étape et la position d'une ligne ; l'étape, le sens, la date et
     le nom d'un document ; la carte, l'ancre, le rang, la date et le texte d'une note. Deux objets que cela confond sont
     départagés par tout le reste de ce qui est écrit d'eux. Un identifiant de la base ne départage que deux objets dont
     tout ce qui est écrit est pareil : le fichier est alors le même dans les deux cas.
   - Une note n'est pas nommée par son rang parmi toutes les notes : en ajouter une ailleurs n'en renomme aucune.
   - À l'import, chaque objet reçoit un identifiant neuf. Un identifiant écrit deux fois, ou une traduction qui nomme un
     objet absent, refuse le paquet (`PAQUET_INVALIDE`, raison `reference`).
4. **Une image est contrôlée sans être décodée** (`ImageHeaders`, `AttachmentContents26`). Un lecteur en C# pur lit
   l'en-tête d'un PNG, d'un JPEG ou d'un WebP et en tire le type et les dimensions. Il n'appelle aucun code natif.
   - **La même garde sert à l'écriture et à la lecture** : les images présentes sont exactement les images citées (raison
     `entries`) ; le nom d'une entrée est l'empreinte de ses octets (raison `hash`) ; la taille, le type et les dimensions
     sont ceux que dit chaque en-tête qui la cite (raison `image`). (À l'import, l'image est aussi parcourue jusqu'à sa fin :
     voir la seconde révision.)
   - Les images sont rangées dans l'archive sans compression : elles sont déjà compressées.
   - **Une image perdue ou abîmée en base** : l'export et la création d'un état cible sont refusés (`PAQUET_INVALIDE`, 400,
     avec le nom de l'entrée) ; l'ouverture d'un jalon qui la cite l'est aussi (`JALON_ILLISIBLE`, 409). Rien n'est écrit.
     Avant ce contrôle, l'ouverture copiait l'image abîmée dans un projet que l'export refusait ensuite. (Le code de
     l'export et de l'état cible est révisé, voir la fin.)
5. **Les bornes** (`PackageLimits`, une seule source pour l'écriture, la lecture et la route d'import) : 120 Mio pour le
   fichier reçu, 10 Mio par image, 60 Mio pour toutes les images du paquet, jalons compris, 620 images (vingt pour le
   projet et vingt pour chacun des trente jalons). Restent 1 Mio pour le manifeste, 200 Mio pour une entrée JSON,
   500 Mio en tout et 64 niveaux. IIS admet 121 Mio (`web.config`). Au-delà, l'écriture refuse (`FICHIER_TROP_GROS`) :
   un paquet écrit est toujours relisible (ADR 128, point 8).
   - **Une carte de plus de 500 notes passe** : cette borne vaut pour la personne qui ajoute une note. L'import ne tient
     que les 2 000 notes du projet.
6. **Les versions d'avant se lisent toujours** (`Package25To26`). La 2.6 ne fait qu'ajouter : la conversion depuis la 2.5
   ne récrit rien.
   - **Un jalon garde la version de son contenu** : 2.5 si le contenu n'emploie rien de la 3.6, 2.6 sinon. Un même paquet
     porte les deux, et un contenu figé n'est jamais récrit, son empreinte étant celle de ce qui est rangé.
7. **« Compatible 3.5 » écrit en 2.5 au plus et compte ce qu'il laisse** (`PackageOptions.Compatible35`,
   `PackageLeftOut`) : traductions, marques « à revoir », notes, pièces jointes, marques « à vérifier », noms d'outils,
   jalons en 2.6. Il ne lit aucune image. La langue d'une version validée, quand elle diffère de celle de sa fiche, est
   laissée aussi, sans compte à elle.
   - La boîte d'export le propose par la case « Compatible 3.5 », éteinte au départ (`compatible_35` à la route d'export,
     `ExportChoices` dans la couche Application). Avant l'export, `POST /api/projects/{id}/export/left-out` rend le compte
     de ce qui sera laissé ; après, l'en-tête `X-Package-Left-Out` le redit.

## Ce que cela révise

| ADR | Ce qui change |
|---|---|
| 052 | Le paquet reçu fait 120 Mio au plus, et non 100 Mo ; les images ont leurs propres bornes et leurs propres refus |
| 072, IIS | `maxAllowedContentLength` passe de 101 à 121 Mio |
| 128, point 1 | Les textes à nettoyer sont localisés par le schéma 2.6, pour toute version écrite |
| 128, point 3 | La version d'un contenu figé n'est plus toujours celle du format courant : c'est la plus ancienne, à partir de la 2.5, qui le porte |

## Conséquences

- Un projet sans rien de la 3.6 s'exporte comme en 3.5, et une 3.5 l'ouvre. La traduction de ses couloirs n'y change rien.
- Traduire une fiche, poser une note ou joindre une photo ferme le paquet à la 3.5, sauf « compatible 3.5 ».
- Un projet dont les jalons et les cartes citent plus de 60 Mio d'images ne s'exporte pas. Le cœur compte déjà les images
  des jalons dans les 60 Mio du projet : seule une base modifiée hors de l'application peut en arriver là.
- À l'export, un refus sur une image reprend la phrase du lecteur d'un paquet, qui parle d'import : l'écriture lève les
  mêmes raisons que la lecture.

## Alternatives écartées

- **Écrire toujours en 2.6** : tout projet d'une 3.6 aurait été fermé aux postes restés en 3.5.
- **Écrire l'identifiant de la base** : deux exports du même contenu auraient différé après un import, et un second import
  aurait rencontré les identifiants du premier.
- **Écrire l'acteur qui copie son couloir** : la première fiche enregistrée sous un couloir traduit fermait le projet à la
  3.5, sans qu'aucun texte de la 3.6 ait été traduit.
- **Décoder les images côté hôte** : une dépendance native de plus, face à des fichiers reçus, pour un contrôle auquel
  l'en-tête suffit.
- **Récrire en 2.6 les jalons de la 3.5** : leur empreinte ne serait plus celle de ce qui a été figé.

## Essais

- Échanges : `Format26RoundTripTests` (aller-retour, version écrite, contenus hostiles, bornes, jalons des deux versions,
  « compatible 3.5 »), `ActorMirrorPackageTests`, `LiveText26Tests`, `PackageSchemaTests`, `DescribeTests`.
- Domaine : `ImportedReopeningTests`, `ImportedToolNamesTests`.
- Application : `ImageHeadersTests`, `PackageExportAttachmentsTests`, `AttachmentContentsOfCopiesTests`.
- Persistance : `AttachmentContentStoreTests`.
- Hôte : `ReopeningRoundTripTests`, `ActorMirrorPackageRoutesTests`, `MilestoneLostPhotoRoutesTests`.
- Architecture : `PublicationRulesTests` (la borne d'IIS est celle de l'hôte, plus 1 Mio).

## Révision (24/12/2026, relecture indépendante des droits et des données) : le refus d'une image perdue en base

Le point 4 refusait l'export et l'état cible par `PAQUET_INVALIDE` (400) quand la base avait perdu une image ou la gardait
abîmée. La phrase de ce code parle d'un paquet reçu et dit que rien n'a été importé, alors que la personne n'a envoyé aucun
fichier. L'hôte rend désormais un conflit de sa propre base (409). Trois chemins, trois codes :

| Ce qui s'est passé | Code | Ce que la personne lit |
|---|---|---|
| L'image d'une pièce jointe vivante manque dans la base, ou n'y est plus celle de son empreinte (export, état cible) | `PIECE_JOINTE_ILLISIBLE`, détails `attachment` (l'identifiant de la pièce) et `name` (`AttachmentErrors`, code neuf) | « L'image « tableau.png » ne peut pas être relue : elle a peut-être été abîmée. Retirez-la ou remplacez-la sur sa carte pour continuer. » |
| L'image qu'un jalon est seul à citer manque ou est abîmée (export avec les jalons) | `JALON_ILLISIBLE` sur ce jalon, détail `milestone`, comme à son ouverture | « Le contenu de ce jalon ne peut pas être relu : il a peut-être été abîmé. Les autres jalons restent utilisables. » |
| L'image a été lue entière, puis effacée avant sa copie dans l'état cible (`TargetStateCommands.CopyContentsAsync`) | `CONFLIT_INTEGRITE`, sans détail | « La carte a changé entre-temps : l'action n'a pas été faite. Recharger la carte. » |

- **Pourquoi un code neuf.** `CONFLIT_INTEGRITE` invite à recharger la carte. C'est juste pour la course du troisième
  chemin, où la même demande refaite aboutit. Pour une image perdue, recharger ne change rien, et la phrase ne disait pas
  laquelle retirer.
- **Ce que la personne peut faire.** L'export ne porte que les pièces vivantes : une fois l'image retirée de sa carte, il
  aboutit, et l'état cible aussi. Un jalon qui cite l'image garde son refus ; l'export sans les jalons reste possible.
- Le code est tenu par l'application, comme `JALON_ILLISIBLE`, hors des codes du cœur ; sa phrase est écrite dans les
  dix-huit langues.
- Essais : `UnreadableAttachmentRoutesTests` (l'image nommée en français et en anglais, l'export et l'état cible faits une
  fois l'image retirée, la course), `ExportOneStateRoutesTests`, `ReopeningRoundTripTests`, `ErrorMessagesTests`.

Le rédacteur du paquet garde ses contrôles, avec `PAQUET_INVALIDE`, que son lecteur emploie aussi : seul le code rendu
par ces deux routes change. Les lectures de l'export passent dans une seule transaction de lecture (ADR 161, révision) : une
image effacée pendant l'export ne le fait plus échouer.

## Seconde révision (24/12/2026, relecture indépendante des routes) : une image, et rien d'autre

**Invariant : aucune image stockée ni servie ne porte autre chose que l'image.** Ni lieu, ni date de prise de vue, ni
appareil, ni commentaire, ni bloc inconnu, ni octets après sa fin. Seul un profil de couleurs est admis, qu'un navigateur
peut écrire dans l'image qu'il redessine.

- **Ce qui manquait.** L'ajout et le remplacement d'une image tenaient déjà cette règle. Le paquet, lui, n'était lu que par
  son en-tête d'image (point 4) : une archive forgée pouvait faire garder un lieu, ou jusqu'à 10 Mio d'octets quelconques
  derrière une petite image valide, que l'application servait ensuite à tous les membres.
- **Ce qui est décidé : refuser à l'import.** Chaque image du paquet, celles des jalons comprises, passe par la règle de
  l'ajout (`CapturePhotoRules.EnsurePictureAlone`, appelée par `PackageImages`), à l'aperçu, à l'import et au remplacement
  d'un projet. Le refus est `PAQUET_INVALIDE`, avec l'entrée `attachments/<empreinte>` et sa raison : `metadata` pour une image
  qui porte autre chose, `image` pour une image coupée avant sa fin. Rien n'est écrit, et le projet à remplacer reste entier.
- **Une raison à elle.** La phrase de la raison `image` dit que l'image n'est pas lisible, ce qui serait faux ici : celle de
  `metadata` dit ce que l'image porte de trop. Elle est écrite dans les dix-huit langues.
- **Aucun paquet légitime n'est touché.** Les formats 2.1 à 2.5 n'ont pas d'image, et toute image jointe dans l'application a
  déjà passé la règle.
- **Le code de l'ajout et du remplacement change** : `PIECE_METADONNEES` (`AttachmentErrors`), et non plus
  `IA_PHOTO_METADONNEES`, dont la phrase renvoyait à la boîte de capture d'un tableau, qui ne joint pas d'image à une carte.
- **Le contrôle est à la porte, pas dans le rédacteur** : l'export d'un projet n'est pas refusé pour une image qu'une main
  aurait posée dans la base, c'est son import qui l'est.

Écartés : **nettoyer l'image à l'import** (son empreinte changerait, alors que le manifeste et les jalons figés la citent, et
l'hôte devrait embarquer un encodeur) ; **la garder telle quelle et l'écrire dans la documentation** (l'invariant ne tiendrait
plus que par la bonne foi de celui qui envoie le fichier).

Essais : `ReopeningRoundTripTests` (un lieu, des octets après la fin, une image coupée, à chaque porte),
`AttachmentMetadataRoutesTests`, `ErrorMessagesTests`.
