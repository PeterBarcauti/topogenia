<!-- 168-la-photo-pour-detailler-une-etape.md -->
<!-- The photo of a whiteboard read for the detail of a step (3.7, lot B): two routes of the map for the reading, by the facilitator, under the classification of the project, the step judged before anything is sent; two routes of the step for the preview and the writing, on the path of the replacement of a detail; the lanes read brought to the lanes of the map of the step; the photos joined to the new detail in the same operation -->

# 168 - La photo pour détailler une étape

Statut : acceptée le 29/12/2026 au cadrage du lot B de la 3.7 (cadrage gardé hors du dépôt), écrite le 30/12/2026
d'après le code. Prolonge les ADR 108 (un fichier `.pmap` inséré ou remplaçant un détail), 079 (la version de structure
lue par un aperçu), 161 et 162 (les pièces jointes et leurs images sans métadonnées) et 163 (le format `.pmap` 1.7).
Elle ne change ni le format `.pmap`, ni le paquet `.topogenia`, ni le cœur.

## Contexte

- Depuis la 3.6, la photo d'un tableau blanc se lit pour ouvrir un projet neuf : la route est à l'administrateur, juge
  la classification « Interne » et ne connaît aucun projet.
- En atelier, le besoin le plus courant est plus petit : une étape déjà sur la carte, dont on a dessiné le détail au
  tableau. L'animateur doit pouvoir le faire, sans être administrateur, et la photo d'un projet confidentiel ne doit pas
  partir sous la règle d'un projet interne.
- Le remplacement d'un détail par un fichier existe (ADR 108) : il garde les couloirs du fichier tels quels. Une
  réponse lue sur une photo nomme des couloirs que la carte de l'étape connaît déjà, souvent avec une autre casse.

## Décision

1. **La lecture est liée à la carte** : `GET` et `POST /api/maps/{id}/assistant/capture`. Le droit est celui de
   l'animateur du projet (`PhotoCaptureAccessQuery`), jugé avant que le corps, donc les photos, soit lu. La
   classification jugée est celle du projet de la carte ; l'état de la voie la rend (`classification`). L'ancienne route
   `/api/assistant/capture` ne change pas, et y rend `classification` à `null`.
2. **L'étape visée est jugée avant tout envoi payant.** Le corps nomme l'étape (`step_id`). Ce que l'écriture
   refuserait quel que soit le fichier est refusé avant que rien ne parte chez le fournisseur : carte supprimée, étape
   non vivante ou étrangère à la carte, étape qui ne se détaille pas, plus aucun niveau sous sa carte, cadre de remontée
   ouvert sous l'ancien détail. Les photos ne sont décodées qu'ensuite, après le fournisseur et la classification.
3. **Le coût reste à l'administrateur**, comme pour un échange sur une carte. La phrase de demande de cette voie se
   termine par « N'écris pas project.code. » ; la consigne embarquée et son empreinte ne changent pas.
4. **L'écriture suit le chemin du remplacement d'un détail**, sans second moteur : `POST
   /api/steps/{id}/photo-detail/preview` puis `POST /api/steps/{id}/photo-detail`, dont l'`If-Match` est la version de
   structure que l'aperçu a lue. `PhotoDetailCommand` hérite de `PmapDetailCommand` et appelle les mêmes pas que
   `ReplaceDetailCommand` (`PmapDetailCommand.Replace`). Les fiches du fichier sont toujours écrites. `replace-pmap` et
   son aperçu ne changent pas d'une ligne.
5. **L'aperçu refuse ce que l'écriture refuserait**, hors la version et les photos, et dit trois choses de plus que
   l'aperçu d'une insertion : l'étape visée (`step`), le sort de chaque couloir lu (`lane_matches`), et ce que l'ancien
   détail tient sur toute sa descendance (`replaced`). `replaced.maps` vaut 0 dès que le détail ne tient ni étape, ni
   note, ni image : « tout à zéro » dit exactement « détail absent ou vide ».
6. **Les couloirs lus sont rapprochés de ceux de la carte de l'étape** (`PmapLaneMatch`, dans l'échange) : même nom
   après normalisation NFKC, espaces de bord retirés, espaces repliés, casse ignorée ; les accents distinguent. Un
   couloir reconnu est la copie du couloir de la carte et en garde la source ; un couloir inconnu est créé tel que lu et
   marqué « à vérifier ». Un couloir de la carte est aussi reconnu par sa traduction dans la langue que le fichier
   déclare. Quand plusieurs couloirs de la carte portent le nom lu, la copie est faite sans titulaire ni effectif et
   marquée « à vérifier » ; un nom lu deux fois n'est rapproché qu'une fois. Le couloir provisoire unique d'un tableau
   sans bandes est rapproché du couloir de l'étape, marqué « à vérifier » lui aussi. L'aperçu et la construction passent
   par la même règle. Ce rapprochement est une option de `IPmapFormat.Detail`, fausse partout ailleurs.
7. **Les photos sont jointes à la carte détaillée neuve dans la même opération** : de zéro à quatre, nommées par
   l'hôte (`photo-1.jpg`...), sous la règle de toute image jointe (aucune métadonnée d'appareil, de lieu, de date ni de
   texte, hors un éventuel profil de couleur). Une photo refusée refuse
   toute l'opération : ni détail, ni image. Un seul retour en arrière rend l'ancien détail et retire le neuf avec ses
   photos.
8. **Une borne de corps propre, 42 Mio** (`PhotoDetailApi.BodyLimit`) : celle d'une capture (32 Mio) plus celle d'un
   fichier ouvert (10 Mio). Un essai d'architecture tient l'égalité.
9. **Journal et audit** : genre d'opération `detailler_photo` ; audit `map.file_inserted`, `mode` valant `photo`, avec
   le nombre de photos jointes, sans texte ni image. L'audit de la lecture porte l'identifiant du projet.

## Options écartées

- Ouvrir `/api/assistant/capture` aux animateurs : elle ne connaît aucun projet, donc ni rôle ni classification.
- Un drapeau sur `replace-pmap` : une route existante changerait de comportement et de borne selon un champ.
- Rapprocher les couloirs en ignorant les accents : deux services de noms voisins seraient confondus sans le dire.

## Conséquences

- Quatre routes de plus dans la table des routes, la matrice des droits et le contrat de l'interface ; deux dispenses
  motivées d'`If-Match` (la lecture, l'aperçu) et un cas de couverture (l'écriture).
- Trois types de plus au catalogue des commandes, tous à l'animateur.
- Aucun code d'erreur neuf, aucun message neuf.

## Essais

`Topogenia.Interchange.Tests.Pmap.PmapLaneMatchTests`, `Topogenia.Host.Tests.Assistant.MapCaptureTests`,
`Topogenia.Host.Tests.Exchange.PhotoDetailTests`, `Topogenia.Host.Tests.Security.BodySizeLimitTests`,
`Topogenia.Host.Tests.Api.IfMatchCoverageTests`, `Topogenia.Architecture.Tests.SharedLimitRulesTests`.

La jonction de la page et de l'hôte : `Topogenia.Host.Tests.Exchange.PhotoDetailJunctionTests` rejoue les requêtes que
la page envoie elle-même, et `detailPhotoJunction.test.tsx` donne à la page les réponses que l'hôte sert ; les deux
lisent le même relevé, `web/src/test/oracle/photo-detail-gesture.json`. Une requête ou une réponse changée d'un seul
côté fait tomber l'autre. Les mêmes essais jouent deux animateurs à la fois (le second reçoit `CONFLIT_VERSION`, rien
n'est écrit deux fois) et l'étape supprimée ou le cadre ouvert par un collègue avant la lecture, pendant elle et après
l'aperçu.
