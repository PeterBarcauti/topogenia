<!-- README.md -->
<!-- Presentation of the product, how to build and run it, in French then in English -->

# Topogenia

**[topogenia.com](https://topogenia.com)** · [English](https://topogenia.com/en/)

<a href="https://www.saashub.com/topogenia?utm_source=badge&utm_campaign=badge&utm_content=topogenia&badge_variant=color&badge_kind=approved"><img src="https://cdn-b.saashub.com/img/badges/approved-color.png?v=1" alt="Topogenia on SaaSHub" width="150"></a>

## Français

Topogenia décrit un processus avec ceux qui le font : carte en couloirs (un couloir par
acteur), étapes, décisions, branches parallèles, cartes détaillées imbriquées, fiche par étape
jusqu'aux micro-tâches, documents échangés et leur qualité (%C&A), irritants, RACI, cartes et
fiches traduites dans les langues de la configuration. Ces informations servent ensuite de
contexte à l'IA pour automatiser le travail décrit.

La carte se présente à l'écran, étape par étape, et sort en images, PDF, diapositives, vidéo,
classeur, Markdown et BPMN 2.0. L'interface existe en 18 langues ; l'aide et le manuel, en
français, en anglais et en japonais.

**Pour l'utiliser sans rien construire** : la version publiée est d'usage libre et gratuit. Elle
se trouve sur [topogenia.com](https://topogenia.com) et, pour le mode Poste, sur le Microsoft
Store.

Deux modes, un seul code :

- **Poste** : un exécutable autonome pour Windows 64 bits (x64), un fichier de données SQLite, un
  seul utilisateur, aucune installation de base de données, aucune écoute réseau hors de
  `127.0.0.1`. Une voix locale (français, anglais, japonais) lit la présentation et la vidéo
  sans connexion, sur un processeur avec AVX2.
- **Serveur** : IIS, SQL Server, authentification Windows, plusieurs utilisateurs. Ce mode ne
  livre pas de voix locale.

L'assistant IA est éteint tant que l'administrateur ne l'a pas configuré, et rien ne part vers
l'IA sans un clic. Sans IA configurée, les mêmes demandes passent par copier-coller.

Une seule autre fonction peut faire sortir du texte : en présentation, une voix en ligne du
navigateur, qui remet les phrases à lire à l'éditeur de ce navigateur. Elle est éteinte par
défaut, choisie par la personne qui présente, et réservée aux projets dont la classification
l'autorise (`docs/securite.md`, section 4).

### La version 3.7

- **Bandeau des documents et images liées aux étapes** (et aux documents de leur fiche, jusqu'à
  60 images par projet), **fenêtre de lecture** à côté de la carte, cahier **Documents** en
  option dans le PDF du projet et affichage à la demande en présentation.
- **Détailler une étape depuis la photo d'un tableau blanc**, avec reprise des couloirs de la
  carte de l'étape, aperçu avant écriture et annulation par un seul Ctrl+Z, par l'IA configurée
  ou par copier-coller.
- **Avertissement de qualité d'une photo**, mesuré sur le poste avant l'envoi, **consigne de
  lecture version 7**, renvoi vers la capture depuis l'assistant et message distinct quand le
  fournisseur d'IA refuse le compte.

Notes de version et limites connues : [français](docs/notes-version-3.7.fr.md),
[anglais](docs/notes-version-3.7.en.md), [japonais](docs/notes-version-3.7.ja.md).

### Formats

Trois formats de fichier, chacun avec sa description et ses schémas (JSON Schema 2020-12) :

- **`.topogenia` 2.7 : un projet entier.** Une archive ZIP d'entrées JSON, avec les images
  jointes aux cartes et liées aux étapes sous `attachments/<sha256>`. Son `manifest.json`
  (`"format": "topogenia-package"`)
  donne la taille et l'empreinte SHA-256 des autres entrées. Elle porte les cartes, les fiches et
  leurs versions validées, les documents, les irritants, les règles, les notes, les traductions
  et les jalons ; les personnes, seulement sur demande. Elle sert à passer un projet d'un poste
  ou d'un mode à l'autre. Description : `docs/format-topogenia.md` ; schéma :
  `schemas/topogenia-package-2.7.schema.json`.
- **`.pmap` 1.7 : une carte et ses sous-cartes.** Un seul fichier texte, du JSON en UTF-8
  (`"format": "topogenia"`) : couloirs, étapes, flèches, RACI, flux de valeur, fiches, règles et,
  en 1.7, notes, marques « À vérifier » et traductions des fiches, des notes, de la description
  du projet et des noms d'outils. Ni image ni jalon. C'est le format léger, qu'une personne, un
  outil ou une IA peut lire et écrire. Description : `docs/format-pmap.md` ; schéma :
  `schemas/pmap-1.7.schema.json` ; guide à donner à une IA : `docs/pmap/PMAP_GUIDE_IA.md`.
- **`.pmaps` 1.0 : une collection de modèles.** Un fichier texte, du JSON en UTF-8
  (`"format": "topogenia-collection"`), qui réunit de 1 à 50 `.pmap` complets. À l'ouverture,
  chaque processus coché devient un projet. Description : `docs/format-collection.md` ; schéma :
  `schemas/topogenia-collection-1.0.schema.json`.

Des exemples des trois formats sont dans `samples/`. La 3.7 lit les paquets depuis la version 2.0
et les `.pmap` depuis la 1.1. Elle n'écrit le paquet en 2.7 que si une image est liée à une étape
ou à un document, porte le genre « document », si le projet dépasse 20 images ou emporte un jalon
en 2.7 ; sinon elle l'écrit en 2.6, que la 3.6 ouvre. Elle n'écrit la 2.6 ou la 1.7 que si le
fichier porte un contenu propre à la 3.6, sinon une version que la 3.5 ouvre. À l'export,
l'option « Compatible 3.5 » écrit un fichier que la 3.5 ouvre, et la fenêtre dit ce qui n'y sera
pas.

### Construire et tester

Le cœur du domaine (`Topogenia.Domain`) est fermé : le dépôt public ne contient pas ses
sources. Il se construit avec le paquet `Topogenia.Core`, remis avec une licence écrite
(`Peter.Barcauti@topogenia.com`) et posé dans `artifacts/core-feed` (ou le dossier donné par
la propriété `CoreFeed`). Sans ce paquet, la restauration échoue.

Prérequis : SDK .NET 10, Node 24, le paquet du cœur. SQL Server local (authentification
Windows) pour la moitié SQL Server de la matrice de tests. Les paquets de l'interface
s'installent d'abord : les tests .NET en lisent certains (`web/node_modules`).

```
cd web && npm ci && cd ..
dotnet build Topogenia.sln
dotnet test --solution Topogenia.sln
cd web && npm run typecheck && npm run lint && npm test
```

Un paquet se fabrique ensuite par mode :

```
node build/package.mjs <Desktop|Server|Store> [--voice <dossier>]
```

Les paquets `Desktop` et `Store` portent la voix locale. Ses fichiers (moteurs, bibliothèques,
voix) ne sont pas dans le dépôt : ils se posent dans `artifacts/voice`, ou dans le dossier donné
par `--voice`, et la construction contrôle leur taille et leur empreinte. Le paquet `Server`
n'en porte aucun (`docs/decisions/160-licences-de-la-voix-locale.md`).

Documentation : `docs/` (architecture, sécurité, modèle de données, formats, exploitation,
décisions d'architecture dans `docs/decisions/`).

Une anomalie, une traduction fautive :
[github.com/PeterBarcauti/topogenia/issues](https://github.com/PeterBarcauti/topogenia/issues).

### Licence

Apache-2.0 (`LICENSE`, `NOTICE`), sauf le cœur du domaine (`Topogenia.Domain`), sous licence
propriétaire : ses sources ne sont pas publiées et son paquet ne se réutilise qu'avec une
licence écrite. Les versions publiées de l'exécutable, qui contiennent le cœur, sont d'usage
libre et gratuit ; la licence du cœur est livrée avec elles (`licenses/CORE-LICENSE.md`).

Les composants tiers et leurs licences sont listés dans `THIRD-PARTY-NOTICES.md`. Ceux de la
voix locale gardent leurs propres licences.

## English

Topogenia maps a process together with the people who run it: swimlane map (one lane per
actor), steps, decisions, parallel branches, nested detailed maps, a sheet per step down to
micro-tasks, exchanged documents and their quality (%C&A), pain points, RACI, maps and sheets
translated into the configured languages. This information then serves as context for AI to
automate the described work.

The map is presented on screen, step by step, and comes out as images, PDF, slides, video,
workbook, Markdown and BPMN 2.0. The interface exists in 18 languages; the help and the manual,
in French, English and Japanese.

**To use it without building anything**: the published version is free to use. It is on
[topogenia.com](https://topogenia.com/en/) and, for Desktop mode, in the Microsoft Store.

Two modes, one code base:

- **Desktop**: a self-contained executable for 64-bit Windows (x64), a SQLite data file, a single
  user, no database installation, no network listening outside `127.0.0.1`. A local voice
  (French, English, Japanese) reads the presentation and the video with no connection, on a
  processor with AVX2.
- **Server**: IIS, SQL Server, Windows authentication, many users. This mode ships no local
  voice.

The AI assistant is off until the administrator configures it, and nothing goes to the AI
without a click. With no AI configured, the same requests go through copy and paste.

Only one other function can send text out: in a presentation, an online voice of the browser,
which hands the sentences to read to the publisher of that browser. It is off by default, chosen
by the person presenting, and kept to the projects whose classification allows it
(`docs/securite.md`, section 4, in French).

### Version 3.7

- **Document strip and images linked to steps** (and to the documents of their sheets, up to 60
  images per project), **reading window** beside the map, optional **Documents** section in the
  project PDF, and display on request in a presentation.
- **Detailing a step from the photo of a whiteboard**, taking up the lanes of the map of the
  step, with a preview before writing and a single Ctrl+Z to undo, with the configured AI or by
  copy and paste.
- **Photo quality warning**, measured on the computer before sending, **version 7 reading
  prompt**, a way to the whiteboard capture from the assistant, and a separate message when the
  AI provider refuses the account.

Release notes and known limits: [English](docs/notes-version-3.7.en.md),
[French](docs/notes-version-3.7.fr.md), [Japanese](docs/notes-version-3.7.ja.md).

### Formats

Three file formats, each with its description and its schemas (JSON Schema 2020-12):

- **`.topogenia` 2.7: a whole project.** A ZIP archive of JSON entries, with the images attached
  to maps and linked to steps under `attachments/<sha256>`. Its `manifest.json`
  (`"format": "topogenia-package"`) gives the
  size and the SHA-256 digest of the other entries. It carries the maps, the sheets and their
  validated versions, the documents, the pain points, the rules, the notes, the translations and
  the milestones; the people, only on request. It serves to move a project between computers or
  modes. Description: `docs/format-topogenia.md`; schema:
  `schemas/topogenia-package-2.7.schema.json`.
- **`.pmap` 1.7: a map and the maps below it.** A single text file, JSON in UTF-8
  (`"format": "topogenia"`): lanes, steps, arrows, RACI, value stream, sheets, rules and, in 1.7,
  notes, “To check” marks and translations of the sheets, the notes, the description of the
  project and the names of tools. No image and no milestone. It is the light format, which a
  person, a tool or an AI can read and write. Description: `docs/format-pmap.md`; schema:
  `schemas/pmap-1.7.schema.json`; guide to give to an AI: `docs/pmap/PMAP_GUIDE_IA.md`.
- **`.pmaps` 1.0: a collection of templates.** A text file, JSON in UTF-8
  (`"format": "topogenia-collection"`), which gathers 1 to 50 complete `.pmap` documents. On
  opening, each process ticked becomes a project. Description: `docs/format-collection.md`;
  schema: `schemas/topogenia-collection-1.0.schema.json`.

The descriptions and the guide are in French. Samples of the three formats are in `samples/`.
Version 3.7 reads packages from version 2.0 on, and `.pmap` files from 1.1 on. It writes a 2.7
package only if an image is linked to a step or to a document, has the “document” kind, if the
project holds more than 20 images or takes along a 2.7 milestone; otherwise it writes 2.6, which
3.6 opens. It writes 2.6 or 1.7 only if the file carries something specific to 3.6, otherwise a
version that 3.5 opens. When exporting, the “Compatible with 3.5” option writes a file that 3.5 opens, and the window says
what will not be in it.

### Build and test

The core of the domain (`Topogenia.Domain`) is closed: the public repository does not hold its
sources. It builds with the `Topogenia.Core` package, delivered with a written licence
(`Peter.Barcauti@topogenia.com`) and placed in `artifacts/core-feed` (or the folder given by
the `CoreFeed` property). Without this package, the restore fails.

Requirements: .NET 10 SDK, Node 24, the core package. A local SQL Server (Windows
authentication) for the SQL Server half of the test matrix. Install the packages of the
interface first: the .NET tests read some of them (`web/node_modules`).

```
cd web && npm ci && cd ..
dotnet build Topogenia.sln
dotnet test --solution Topogenia.sln
cd web && npm run typecheck && npm run lint && npm test
```

A package is then built per mode:

```
node build/package.mjs <Desktop|Server|Store> [--voice <folder>]
```

The `Desktop` and `Store` packages carry the local voice. Its files (engines, libraries,
voices) are not in the repository: they are placed in `artifacts/voice`, or in the folder given
by `--voice`, and the build checks their size and digest. The `Server` package carries none
(`docs/decisions/160-licences-de-la-voix-locale.md`).

Documentation: `docs/` (architecture, security, data model, formats, operation, architecture
decisions in `docs/decisions/`), most of it in French.

A defect, a faulty translation:
[github.com/PeterBarcauti/topogenia/issues](https://github.com/PeterBarcauti/topogenia/issues).

### Licence

Apache-2.0 (`LICENSE`, `NOTICE`), except the core of the domain (`Topogenia.Domain`), under a
proprietary licence: its sources are not published and its package may be reused only under a
written licence. The published releases of the executable, which contain the core, are free to
use; the core licence ships with them (`licenses/CORE-LICENSE.md`).

The third-party components and their licences are listed in `THIRD-PARTY-NOTICES.md`. Those of
the local voice keep their own licences.
