<!-- 165-le-paquet-topogenia-2-7.md -->
<!-- The exchange package 2.7 (3.7, lot A): the link of an image to a step or to a document of that step, the kind document and sixty images; written only when the content needs it, a project without a link still written in 2.6 to the byte; the readers of the 2.6 and of the 2.7; the refusals of a forged link; the milestones of three versions side by side -->

# 165 - Le paquet d'échange `.topogenia`, format 2.7

Statut : acceptée le 29/12/2026 au cadrage du lot A de la 3.7 (cadrage gardé hors du dépôt), écrite le 29/12/2026
d'après le code. Prolonge les ADR 051 (format du paquet), 053 (montée de version), 124 (écriture canonique) et 162
(paquet 2.6). **Révise l'ADR 162, points sur les bornes et sur les versions d'un contenu figé.** **Le document du format
fait foi** : `docs/format-topogenia.md` et `schemas/topogenia-package-2.7.schema.json`. Cette décision dit pourquoi le
format est ainsi, et ne recopie pas ses tableaux.

## Contexte

- La 3.7 lie une pièce jointe à une étape, ou à une étape et à un document que cette étape tient : l'image d'un
  formulaire ou d'un écran se montre sous l'étape qui s'en sert. Le cœur ajoute pour cela deux champs à l'en-tête d'une
  pièce, le genre `document`, et porte de 20 à 60 le nombre de pièces d'un projet.
- Le paquet 2.6 ne sait rien dire de ce lien : son schéma refuse toute clé inconnue, un troisième genre et une 21e
  pièce. Sans nouvelle version, le lien se perdrait à chaque échange, ou le paquet serait refusé.
- Une version 3.6 refuse un paquet plus récent qu'elle (`PAQUET_TROP_RECENT`). Un projet qui n'emploie rien de la 3.7
  doit donc continuer de partir dans un format qu'elle lit.

## Décision

1. **Trois états à l'écriture** (`PackageWriter.VersionOf`, `ExportScope.Carries26` et `Carries27`). La version est
   toujours la plus ancienne qui porte le contenu :
   - **2.7** quand une pièce jointe exportée est liée à une étape, est du genre `document`, quand le projet a plus de 20
     pièces, ou quand un jalon exporté a un contenu figé en 2.7 (`NoteEntries.Attachments`, `MilestoneEntries`) ;
   - **2.6** quand le paquet porte ce que la 3.6 ajoutait et rien de ce qui précède ;
   - **2.5 ou avant** sinon, par la règle qui valait déjà.
   **Un projet sans lien est écrit en 2.6 octet pour octet comme l'écrivait la 3.6.0** : mêmes entrées, même ordre, même
   empreinte de contenu.
2. **Le lien s'écrit par ce qui nomme déjà les objets dans le paquet.** Deux clés facultatives sur l'en-tête d'une pièce :
   `step`, le code de l'étape, comme l'ancre d'une note ; `document`, l'identifiant local du document, celui qu'une
   traduction emploie déjà. Aucun identifiant de la base ne sort.
   - **Un document qu'une pièce cite reçoit son `id`** dans `documents.json`, comme celui qu'une traduction nomme
     (`ExportScope.IsNamed`). L'export « compatible 3.5 », qui n'écrit aucune pièce, ne l'écrit pas.
   - **Deux documents que rien d'autre ne distingue** (même étape, même sens, même nom, mêmes champs) sont départagés par
     les images qui les citent, dites par leur contenu (`ExportScope.ImagesMark`) : le fichier ne dépend pas de l'ordre
     des identifiants de la base. Ce départage n'entre dans le rang que si une image cite le document : un projet sans
     lien garde son écriture.
   - **Le genre et le lien sont indépendants** : une photo peut être liée, une pièce du genre `document` peut ne pas
     l'être.
   - **Aucune vignette ne voyage.** La vignette se refait à partir de l'image ; l'écrire aurait doublé les contenus pour
     rien, et donné au paquet des octets que personne n'a choisis.
3. **Les lecteurs lisent la 2.6 et la 2.7.** La conversion 2.6 -> 2.7 ne change rien (`Package26To27`) : un paquet 2.6
   est validé contre son propre schéma, ses contenus d'images sont lus tels quels, et ses pièces reviennent sans lien.
   Les entrées binaires sont admises dès la 2.6 (`PackageFormat.HoldsContents`), et non plus dans la seule version
   courante. `Package25To26` mène à la 2.6, pas à la version courante.
4. **Un contenu figé a trois versions possibles** (`ContentMarks.ContentVersions`) : 2.5, 2.6 et 2.7. Un jalon posé en
   3.6 garde `formatVersion: "2.6"` et ses octets ; un jalon posé sur un projet qui a un lien est figé en 2.7 et **fait
   du paquet un 2.7**, même si le projet d'aujourd'hui tiendrait en 2.6. L'export « compatible 3.5 » laisse et compte les
   jalons 2.6 et 2.7.
5. **Les bornes.** 60 pièces par projet dans le schéma 2.7 ; l'archive porte donc 1 872 entrées au plus (le manifeste,
   onze entrées JSON, 60 contenus pour le projet et 60 pour chacun de ses 30 jalons). **Le schéma 2.6 ne change pas** :
   20 pièces, 632 entrées. Un paquet qui s'annonce 2.6 et porte un lien, le genre `document` ou une 21e pièce est refusé
   par son schéma.
6. **Les refus d'un lien forgé**, à l'import comme à la relecture du contenu figé d'un jalon :

   | Ce que porte le paquet | Refus | Où |
   |---|---|---|
   | `document` sans `step` | `schema` | schéma 2.7, et `PackageBuild` |
   | Plus de 60 en-têtes | `schema` | schéma 2.7 ; le cœur redit `attachment.count` |
   | Un code d'étape absent du paquet, ou une étape d'une autre carte que celle de la pièce | `reference` | `PackageBuild.LinkOf` |
   | Une étape supprimée citée sans document | `reference` | `PackageBuild.LinkOf` |
   | Un `id` de document que `documents.json` ne donne pas | `reference` | `PackageBuild` |
   | Un document que l'étape citée ne tient pas | `values`, `attachment.document` | `ImportedRecords` |
   | Une étape sans contenu (début, fin, porte), ou supprimée sans être l'étape dissoute d'un cadre ouvert | `structure`, `attachment-link` | `ImportedProjects` |

   **Le refus « étape supprimée » des notes n'est pas repris tel quel** : l'image d'un document qui attend au reliquat
   d'une remontée cite l'étape dissoute, qui est supprimée, et le cœur l'admet. La reconstruction ne refuse donc une étape
   supprimée que citée seule ; avec un document, c'est le cœur qui juge (`StructureInvariants.HoldsLink`).
   **L'appartenance du document à l'étape n'est écrite qu'une fois**, dans le cœur (`AttachmentAnchors.IsHeldBy`) : la
   reconstruction résout les deux références et ne recopie pas la règle.

## Ce que cela révise

| ADR | Ce qui change |
|---|---|
| 162, point sur les bornes | 60 pièces et 1 872 entrées en 2.7 ; 20 et 632 restent les bornes d'un paquet 2.6 |
| 162, contenus figés | Trois versions de contenu figé au lieu de deux ; un jalon 2.7 fait un paquet 2.7 |
| 162, entrées binaires | Admises en 2.6 et en 2.7, et non dans la seule version courante |

## Conséquences

- Un projet de la 3.7 sans image liée s'échange avec une 3.6 comme avant, dans les deux sens.
- Lier une image, choisir le genre `document`, joindre une 21e pièce ou poser un jalon sur un tel projet ferme le paquet
  à la 3.6, qui répond `PAQUET_TROP_RECENT`. Délier les images ne suffit pas tant qu'un jalon 2.7 est exporté.
- Une image montrée sous deux étapes est deux en-têtes pour un seul contenu : elle compte deux fois dans les 60, une
  fois dans les 60 Mio.
- Les formats `.pmap` et `.pmaps`, l'export BPMN et les exports de la carte ne portent pas de pièce jointe : ils ne
  changent pas.
- La version d'un paquet écrit se lit dans le résultat de l'écriture (`WrittenPackage.FormatVersion`) : la version
  courante, `PackageFormat.Version`, n'est plus celle d'un projet sans lien, ni celle des exemples de `samples/`.

## Alternatives écartées

- **Écrire toujours en 2.7** : tout projet d'une 3.7 aurait été fermé aux postes restés en 3.6, pour un lien que la
  plupart n'ont pas.
- **Ajouter les deux clés à la 2.6** : une 3.6 aurait refusé le paquet sur son schéma (`PAQUET_INVALIDE`) au lieu de dire
  qu'il est trop récent, et le schéma 2.6 publié aurait changé sous des fichiers déjà écrits.
- **Nommer le document par son nom et son sens** : deux documents d'une étape peuvent porter le même nom ; l'identifiant
  local existe déjà pour cela.
- **Récrire en 2.7 les jalons de la 3.6** : leur empreinte ne serait plus celle de ce qui a été figé.
- **Porter les vignettes** : des contenus de plus, que l'application sait refaire.
- **Refaire dans la reconstruction la règle « le document est tenu par l'étape »** : deux écritures d'une règle du cœur,
  qui auraient fini par diverger.

## Essais

- Échanges : `Format27RoundTripTests` (aller-retour à l'octet, version écrite, un 2.6 avec images lu, liens forgés,
  jalon qui garde ses liens, 60 images, bornes des deux schémas), `Format27WrittenAs26Tests` (un projet sans lien est
  l'archive de la 3.6.0), `Format26RoundTripTests`, `Package25Tests`, `PackageReaderTests`, `FormatFilesTests` (le
  schéma 2.6 inchangé, le schéma 2.7 épinglé).
- Domaine : `AttachmentRemainderTests`, `AttachmentStepLifeTests` (le lien dans le cœur, que l'import relit).
