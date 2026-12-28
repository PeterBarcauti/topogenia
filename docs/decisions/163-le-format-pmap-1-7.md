<!-- 163-le-format-pmap-1-7.md -->
<!-- The file format .pmap 1.7 (3.6, lot 13): written only when the document needs it, the notes, the marks « to check » and the translations of the 3.6 it carries, one language per file and the texts turned towards it, what it never carries and counts instead, the bounds and the proposals of the assistant, and the copy « compatible 3.5 » -->

# 163 - Le format de fichier `.pmap`, version 1.7

Statut : acceptée le 23/12/2026 au cadrage du lot 13 de la 3.6 (cadrage gardé hors du dépôt), écrite le 24/12/2026
d'après le code. Prolonge les ADR 054 (le `.pmap`), 081 et 082 (les propositions), 105 (la copie entière), 128 (la 1.6)
et 161 (ce que la 3.6 ajoute au cœur). **Révise l'ADR 105, points 3, 5 et 6, l'ADR 128 pour la version courante du
format, et les ADR 081, 082 et 083 pour ce qu'une proposition traduit.** **Le document du format fait foi** : `docs/format-pmap.md` (section 14) et `schemas/pmap-1.7.schema.json`. Cette
décision dit pourquoi le format est ainsi, et ne recopie pas ses tableaux.

## Contexte

- Le `.pmap` est le format léger, lisible et écrivable par une personne ou par une IA (ADR 054). Il sert à la copie d'un
  projet ou d'une carte, à la duplication, au PDF de projet, à la vue et à l'export BPMN, et aux échanges avec
  l'assistant.
- Sans évolution, une copie ou une duplication aurait perdu les notes, les marques « à vérifier » et les traductions que
  l'ADR 161 ajoute, et une proposition ouverte en nouveau projet aurait perdu les notes de sa carte d'origine.
- Un `.pmap` est un seul texte, de 8 388 608 caractères au plus, et part aussi vers un assistant. Une 3.5 refuse en
  entier un fichier d'une version plus récente qu'elle.

## Décision

1. **La 1.7 n'est écrite que si le document l'exige** (`PmapAdditions.In`, `PmapWriter.VersionOf`) : une note, une marque
   « à vérifier », ou une traduction d'un texte que la 3.6 traduit. Sinon le fichier est en 1.6 ou avant, par la règle qui
   valait déjà. L'identifiant d'une ligne du déroulé (`procedure[].id`) est de la 1.7, mais seul il ne la fait pas
   écrire : il est alors retiré, et le fichier est celui de la 3.5.
2. **Ce que la 1.7 ajoute** : les notes d'une carte, d'une étape et d'une flèche, avec leur couleur, leur marque, leur
   écart et leurs traductions ; la marque des couloirs, des étapes et des flèches ; les traductions de la description du
   projet, des textes d'une fiche, des lignes de son déroulé, de ses documents et de ses irritants ; les noms d'outils
   traduits, une fois pour le projet, seulement ceux que cite une fiche écrite dans le fichier.
   - Une sous-carte sans étape est écrite si elle porte une note.
   - **La fiche écrite est celle que la personne voit** : le brouillon pour l'animateur et pour qui la remplit, la dernière
     version validée pour les autres, avec les traductions de ce contenu-là. Un outil cité par le seul brouillon n'apparaît
     pas dans la copie d'un lecteur.
   - **La traduction d'un acteur qui suit son couloir est écrite**, à l'inverse du paquet (ADR 162, point 1). Qui lit le
     fichier directement (une sortie de l'interface, un autre outil) n'a pas la règle du couloir ; et une étape insérée
     dans un autre couloir garde l'acteur du fichier, qui ne suivrait plus rien et perdrait sa traduction.
3. **Un fichier n'a qu'une langue, celle du projet, et tous ses textes y sont retournés** (`PmapOutline`, `Turned`).
   Un texte d'une autre langue laisse sa place à sa traduction vers celle du fichier et devient lui-même une traduction :
   les deux restent. Sans cette traduction, le texte reste tel quel.
   - **La règle vaut pour la structure comme pour ce que la 3.6 ajoute** : couloir, étape, flèche, résumé d'une carte et
     commentaire de présentation (24/12/2026), avec la note, le document, l'irritant et la fiche. Avant, un couloir venu
     d'un fichier anglais partait en anglais sous la langue française, à côté d'une traduction française que tout lecteur
     ignore : elle était perdue dans une copie et dans une duplication, sans rien dire.
   - **La règle vaut aussi pour les outils** : la ligne `tools` d'une fiche et l'outil de chaque ligne du déroulé, dont la
     version validée avant un changement de langue d'origine garde les anciens noms.
   - **Une traduction plus longue que la borne de l'original n'en prend pas la place** (`TranslationRules.OriginalMaxLength`),
     une traduction pouvant la dépasser de moitié : le fichier serait refusé à l'ouverture. Elle n'est alors pas écrite, et
     la copie le dit (`PmapLeftOutView.Translations`, 25/12/2026). Ce que rien ne rouvre (PDF, `.bpmn`, vue BPMN) n'a pas
     cette borne (`PmapOutlineOptions.Reopened`).
   - **Les copies données à l'assistant suivent la même règle, sans aucune traduction de la 3.6 à côté**, ni note, ni
     marque. Une seule fiche garde ses mots : celle dont on range les notes (`PmapOutlineOptions.AsWritten`, ADR 143).
     **La structure y garde les siens**, avec ses traductions : une proposition se compare à la carte libellé par libellé
     (`ProposalPlan`), et un libellé seulement retourné passerait pour réécrit.
   - **Une proposition ouverte en nouveau projet suit la règle, vers la langue qu'elle déclare** (`PmapCarry`,
     24/12/2026). Sa carte d'origine se lit dans les mots que l'assistant a lus, chacun avec sa langue
     (`PmapOutlineOptions.StructureAsWritten`), pour reconnaître ce que la proposition n'a pas réécrit ; puis le couloir,
     l'étape, la flèche, le résumé et la description reconnus prennent leur texte dans la langue du nouveau projet, et
     leurs mots d'origine deviennent une traduction. Avant, une étape venue d'un fichier anglais restait en anglais dans un
     projet français, et sa traduction française était perdue sans rien dire.
     - Un texte est reconnu à ses mots d'origine, ou à sa traduction connue vers cette langue : l'assistant a pu l'écrire
       lui-même. Une traduction que donne la proposition l'emporte. Un texte réécrit ne reprend rien, une flèche dont le
       libellé est vidé non plus.
     - Une étape se retrouve par son code, une flèche par ses deux bouts, un résumé par sa carte. Un couloir se retrouve
       par son code, sinon par son nom, sur sa carte puis sur les autres : l'assistant en change souvent les
       identifiants. Des couloirs de même nom que rien ne départage ne donnent que les traductions sur lesquelles ils
       s'accordent.
     - Les fiches, les documents, les irritants et les notes repris sont lus directement dans la langue du nouveau projet
       (`PmapOutlineOptions.Language`).
4. **Ce que le fichier ne porte pas est compté, jamais perdu en silence.**
   - Aucune image ni en-tête de pièce jointe : la copie rend le nombre d'images laissées (`PmapCopy.Attachments`).
   - D'une traduction, le texte seul, ni sa source ni sa marque « à revoir » : à l'ouverture elle est tenue pour saisie et
     confirmée, et la copie rend le nombre de celles qui portaient la marque (`PmapCopy.StaleMarks`). Deux exceptions :
     les traductions d'une flèche sans libellé entrent « à revoir », et celles d'un acteur qui suit son couloir sont
     ignorées, puisqu'il prend celles du couloir (`PmapBuild`).
   - Le paquet `.topogenia` porte tout cela (ADR 162).
   - **La duplication d'un projet** passe par le même modèle, sans les fiches ni les images ; elle garde les notes et leurs
     traductions, les marques et les traductions de la description, à tous les niveaux.
5. **La lecture** (`PmapReader`, `PmapBuild`) admet les versions 1.1 à 1.7.
   - **La version est contrôlée d'abord** : un fichier plus récent rend ce seul défaut. Une propriété de la 1.7 dans un
     fichier d'une version plus ancienne y est inconnue, et le fait refuser.
   - Un nom d'outil, ou sa traduction, qui contient un séparateur de la liste des outils est un défaut, dès l'aperçu du
     fichier.
   - **2 000 notes par fichier, sans borne par carte** : les 500 notes d'une carte valent pour la personne qui en ajoute
     une. Une couleur hors de la liste se lit `other`.
   - Un nom d'outil traduit que ne cite aucune fiche construite est ignoré : rien ne le garderait.
   - **À l'insertion d'un fichier d'une autre langue, un outil prend le nom que le fichier lui donne dans la langue du
     projet, et son nom d'origine devient sa traduction** (`PmapBuild.WithToolsIn`, décision du 24/12/2026) : un nom
     d'outil est au projet, dans sa langue (ADR 161, point 3), et la traduction y était perdue sans rien dire. Un outil
     déjà là sous ce nom est repris avec sa traduction, et la fiche le cite comme le projet l'écrit ; un outil sans
     traduction vers cette langue garde son nom.
   - **Deux outils cités par les fiches du fichier et qui porteraient le même nom gardent chacun le leur**, et la personne
     le lit (relecture du 24/12/2026) : ni refus, le fichier étant valable, ni fusion, qui perdrait l'un des deux.
     L'aperçu, l'insertion et le remplacement rendent `shared_tools`, le nom commun et ses outils
     (`IPmapDocument.SharedTools`) ; l'écran le dit tant que les fiches sont reprises.
   - **Les deux règles valent pour une proposition ouverte dans une autre langue que son projet d'origine** (même
     fonction). Un outil d'origine que les fiches de la proposition citent aussi, par son ancien nom ou par le nouveau,
     reste un seul outil. L'ouverture ne rend pas `shared_tools`.
   - Une traduction vers une langue que l'installation n'a pas est un défaut à l'ouverture ; elle est laissée de côté à
     l'insertion d'un fichier dans une carte.
6. **Une proposition ne perd aucune note.**
   - Une note de plus de 2 000 caractères est découpée en notes qui se suivent, à une espace si possible, ses traductions
     sur la première. Dans un fichier ordinaire, elle est un défaut.
   - **Ouverte en nouveau projet** (`PmapCarry`, ADR 082), une proposition reçoit les notes de sa carte d'origine : celles
     d'une étape, d'une flèche ou d'un en-tête gardés, avant les siennes ; les autres sur l'en-tête de la carte proposée,
     marquées « à vérifier » et sans écart. Les noms d'outils traduits de l'origine suivent aussi, comme les traductions
     de chaque texte qu'elle n'a pas réécrit, langue par langue (point 3).
   - **Appliquée à la carte ouverte** (`ProposalPlan`), elle ajoute ses notes après celles qui y sont, chacune listée dans
     l'aperçu. Elle n'en retire, n'en change et n'en réunit aucune : deux textes égaux font deux notes. Une note dont
     l'étape ou la flèche n'est pas sur la carte écrite va sur l'en-tête de cette carte, marquée « à vérifier » et sans
     écart. Au-delà de 500 notes sur la carte ou de 2 000 dans le projet, l'aperçu et l'application refusent la proposition
     entière, avec la borne et le compte. Les notes de la carte ne sont pas dans ce que lit l'assistant.
   - Elle pose les marques « à vérifier » qu'elle demande. Elle n'en enlève pas en les passant sous silence ; un libellé
     qu'elle réécrit perd la sienne, comme lorsqu'une personne le réécrit.
   - **Une étape qui a déjà une fiche garde sa fiche entière** et ne prend de la proposition que les traductions, pour les
     textes que la proposition n'a pas réécrits. Les noms d'outils et la description du projet prennent les leurs.
   - **Une proposition de traduction** (ADR 083) traduit aussi les fiches, les documents, les irritants, les notes, les
     noms d'outils et la description. Elle n'ajoute ni fiche, ni note, ni marque, ni outil.
   - Une seule règle, pour l'aperçu et l'application : la traduction qu'une personne a confirmée reste ; une traduction
     automatique, ou saisie puis passée « à revoir », est remplacée. L'acteur qui suit son couloir prend les traductions du
     couloir et aucune à lui.
7. **« Compatible 3.5 » écrit en 1.6 au plus et compte ce qu'il laisse** (`IPmapFormat.Compatible`, `PmapAdditionsLeft`) :
   notes, marques et traductions. La marque d'une note part avec elle et n'est pas comptée deux fois ; les marques « à
   revoir » rendues sont celles des seules traductions restées dans le fichier.
   - La boîte de la copie `.pmap` le propose par la case « Compatible 3.5 », éteinte au départ (`compatible_35` aux routes
     de copie d'un projet et d'une carte, `PmapCopyExport` dans la couche Application). L'en-tête `X-Pmap-Left-Out` de la
     réponse porte les comptes ; pour un projet, `GET /api/projects/{id}/pmap/left-out` les rend avant la copie.

## Ce que cela révise

| ADR | Ce qui change |
|---|---|
| 081, 083 | Une proposition remplace une traduction saisie que son original a laissée « à revoir » ; celle qu'une personne a confirmée reste (point 6) |
| 082 | Une étape qui a déjà une fiche prend les traductions de la fiche proposée (point 6) ; un nouveau projet reprend aussi les traductions des couloirs, des flèches et des résumés, et tous ses textes sont dans sa langue (point 3) |
| 105, point 3 | La plus ancienne version qui porte le contenu peut être la 1.7 |
| 105, point 5 | Une proposition peut porter ce que la 1.7 ajoute : la lecture d'une proposition garde ses notes, ses marques et ses traductions |
| 105, point 6 | La duplication garde aussi les notes, les marques « à vérifier » et les traductions de la description |
| 128 | La version courante du `.pmap` est la 1.7. L'assistant garde sa documentation de la 1.5 (point 5) |

## Conséquences

- Un projet sans rien de la 3.6 se copie comme en 3.5. Une copie sans les fiches ne porte de la 3.6 que les notes, les
  marques et les traductions de la description.
- Une fiche dont l'acteur porte le nom d'un couloir traduit fait écrire la 1.7 à une copie avec les fiches : c'est voulu
  (point 2), et « compatible 3.5 » l'évite.
- Une copie n'est pas une sauvegarde : elle perd les images, la source des traductions et leur marque « à revoir ».

## Alternatives écartées

- **Les images dans le fichier, en base 64** : une ou deux photos dépassent la borne, le texte n'est plus lisible, et les
  photos partiraient vers l'assistant.
- **La source et la marque « à revoir » de chaque traduction** : la forme `{ "en": "…" }`, la même depuis la 1.1, aurait
  changé pour tous ceux qui écrivent un `.pmap`, alors que le paquet porte déjà cet état.
- **La 1.7 dès qu'une fiche a un déroulé**, pour ses identifiants : presque toutes les copies avec fiches auraient été
  fermées à la 3.5 pour rien.
- **Omettre l'acteur qui suit son couloir**, comme dans le paquet : voir le point 2.
- **Refuser une carte de plus de 500 notes ou une couleur inconnue** : une carte née d'une fusion ne se rouvrirait pas, et
  une IA écrit parfois une couleur à elle.

## Essais

- Échanges : `PmapNotesRoundTripTests` (aller-retour, version écrite, comptes, bornes, propositions, duplication),
  `PmapFileLanguageTests`, `PmapOneLanguageTests`, `PmapCarryLanguageTests`, `PmapToolNamesTests`, `PmapProposalTests`,
  `PmapProposalContentsTests`, `PmapDocumentationTests`, `PmapSchemaTests`.
- Cœur : `ProposalNotesTests`, `ProposalContentsTests`, `ProposalActorMirrorTests`, `ManualTranslationGuardTests`.
- Application : `PmapExchangeTests`.
- Hôte : `Pmap17RoutesTests`, `ReopeningRoundTripTests`, `ActorFollowsLaneRoutesTests`, `OriginLanguageKeptRoutesTests`,
  `AssistantSheetNotesTests`, `ProposalNotesRoutesTests`, `ProposalContentsRoutesTests`, `ProposalGuardsRoutesTests`,
  `ProposalOriginNotesRoutesTests`.
