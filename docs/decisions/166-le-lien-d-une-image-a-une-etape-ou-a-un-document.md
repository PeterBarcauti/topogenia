<!-- 166-le-lien-d-une-image-a-une-etape-ou-a-un-document.md -->
<!-- The link of an image to a step or to a document of that step (3.7, lot A): carried by the header of the attachment, one rule for what a link may cite, a second header to show an image under another step, sixty headers by project, and what each gesture, replay and purge does to a link -->

# 166 - Le lien d'une image à une étape ou à un document

Statut : acceptée le 29/12/2026 au cadrage du lot A de la 3.7 (cadrage gardé hors du dépôt), écrite le 30/12/2026
d'après le code. Prolonge les ADR 004 (règles dans le domaine), 005 (journal des opérations), 042 (gabarit de commande)
et 063 (détail et remontée). **Révise l'ADR 161, points sur le nombre de pièces et sur leurs genres.** Le paquet
d'échange qui porte ce lien est l'affaire de l'ADR 165 ; les vignettes, de l'ADR 167. Les colonnes, les gardes et la
migration sont décrites dans `docs/modele-donnees.md` (§ 6.36 et § 7.8) : cette décision dit pourquoi, et ne recopie pas
ses tableaux.

## Contexte

- En 3.6, une image appartient à une carte et à rien d'autre (ADR 161) : deux genres, `diagram` et `photo`, 20 pièces
  par projet.
- La 3.7 montre une image là où elle sert : sous l'étape qui emploie l'écran ou le formulaire photographié, ou comme
  l'image d'un document de la fiche de cette étape.
- Une étape se supprime, change de type, change de carte, se remonte ; un document s'efface ou change d'étape ; tout cela
  s'annule et se rétablit. Le lien doit tenir à travers chacun de ces gestes, sans qu'une image soit perdue pour autant.

## Décision

1. **Le lien est porté par l'en-tête de la pièce.** `MapAttachment` reçoit `StepId` et `DocumentId`, tous deux
   facultatifs (`step_id` et `document_id` dans `map_attachment`). Sans étape ni document, l'image est celle de la
   carte, comme en 3.6. Aucune table de liaison n'est ajoutée.
   - **Un troisième genre**, `document`, s'ajoute à `diagram` et `photo`. Le genre dit ce que l'image montre ; il est
     indépendant du lien. Une pièce reste une image PNG, JPEG ou WebP (`PIECE_FORMAT` sinon).
2. **Une seule règle dit ce qu'un lien peut citer** : `AttachmentAnchors.EnsureLink` pour un geste,
   `StructureInvariants.HoldsLink` pour l'état que laissent une annulation, un rétablissement et un import. Refus, dans
   cet ordre :

   | Ce que demande le lien | Refus |
   |---|---|
   | Un document sans son étape | `CHAMP_OBLIGATOIRE` sur `step_id` |
   | Une étape qui n'est pas une étape vivante de la carte de l'image (une sous-carte du même projet comprise) | `ETAPE_HORS_CARTE` |
   | Une étape vivante sans contenu : début, fin, porte parallèle ou inclusive | `ETAPE_SANS_CONTENU` |
   | Un document absent, ou que cette étape ne tient pas | `VALEUR_INVALIDE` sur `document_id` |

   Une décision porte une fiche, donc des images. Un document est tenu par une étape quand il est le sien
   (`AttachmentAnchors.IsHeldBy` : sa sortie ou son entrée externe) ; la règle n'est écrite qu'à cet endroit.
3. **Montrer une image sous une autre étape aussi, c'est un second en-tête sur le même contenu**
   (`AttachmentOperations.AttachAlso`) : aucun octet n'est copié, chaque en-tête se délie ou se retire seul. Refusé
   quand un en-tête vivant montre déjà ce contenu sous cette étape (`VALEUR_INVALIDE` sur `step_id`).
4. **60 pièces vivantes par projet** au lieu de 20 (`StructureInvariants.AttachmentsPerProjectMax`, que
   `AttachmentRules.MaxPerProject` reprend). Les 60 Mio de contenus distincts par projet, jalons compris, et les 10 Mio
   par contenu ne changent pas. Le message `PIECES_LIMITE` porte la borne en paramètre (`{max}`).
5. **Ce que chaque geste fait d'un lien** est écrit une fois, dans `AttachmentAnchors`, que les règles des étapes, des
   documents, des remontées et de la sélection appellent :

   | Ce qui arrive | Ce que devient l'image | Où |
   |---|---|---|
   | L'étape est supprimée | Ses images vivantes partent dans le lot de l'opération et reviennent avec elle | `SoftDeleteWith` |
   | L'étape devient un début, une fin ou une porte parallèle ou inclusive | Ses images redeviennent des images de la carte | `Unlink` |
   | Des étapes changent de carte | Leurs images les suivent sur cette carte | `FollowSteps` |
   | Un document est effacé | Tout en-tête qui le citait le perd, corbeille comprise ; l'image vivante reste sous son étape si elle est vivante, sinon devient une image de la carte | `ForgetDocument` |
   | Un document passe à une autre étape (le rangement d'un document du reliquat, seul endroit où cela arrive) | Tout en-tête qui le cite passe sous cette étape, sur sa carte, corbeille comprise | `FollowDocument` |
   | Le fichier d'une image est remplacé | Le nouvel en-tête garde le lien de l'ancien | `ReplaceAttachmentCommand` |

6. **Le temps du reliquat.** À la remontée d'un détail (`DissolveNotes`), les images de la sous-carte passent sur la
   carte parente. Celles de l'étape remontée seule redeviennent des images de la carte. Celles qui citent un document
   **restent liées à l'étape remontée**, qui est en corbeille : c'est la seule étape en corbeille qu'une image vivante
   peut citer, seulement avec un document, et seulement tant que le cadre de cette remontée est ouvert sur la carte
   (`StructureInvariants.IsDissolvedInOpenFrame`). La garde « jamais un document sans son étape » tient donc aussi
   pendant le reliquat.
   - La vue d'une image ne nomme qu'une étape vivante : pour une telle image elle rend `step_id` nul et garde
     `document_id` (`AttachmentViews`). La page la montre avec son document dans le volet du reliquat
     (`RemainderImages.tsx`), en lecture seule.
   - Le document rangé sous une étape y emmène ses images ; le document écarté laisse les siennes à la carte.
7. **Après une annulation ou un rétablissement, chaque lien est réparé** (`AttachmentAnchors.Repair`, appelé par
   `UndoReplay`) : un rejeu écrit une étape, un document ou une carte sans passer par les primitives du point 5.
   - **Une image vivante** retrouve un lien entier : une étape absente ou sans contenu la rend à la carte ; un document
     effacé, ou que son étape ne tient plus, est retiré ; une étape vivante sur une autre carte l'emmène sur sa carte ;
     une étape en corbeille l'emmène dans le lot du rejeu, sauf l'image d'un document du reliquat d'un cadre ouvert.
   - **Un en-tête en corbeille** n'est suivi que pour le document qu'il cite : un document absent est retiré, un document
     passé à une autre étape l'emmène sous elle. Son étape et sa carte sont laissées, et réparées quand une annulation
     le ramène.
8. **La base garde ce qu'elle sait garder seule.** Deux clés étrangères sans cascade, chacune avec son index ; la garde
   `CK_map_attachment_link` (un document sans étape est refusé) ; la garde du genre, qui admet `document`. Une migration
   par moteur, `AttachmentLinks`, scellée. Elle n'écrit aucune donnée : les images d'une base de la 3.6 restent là, sans
   lien.
   - **La purge détache avant d'effacer** (`PurgeScope.DetachAttachments`) : un en-tête que la purge garde et qui cite
     un document qu'elle efface perd ce document seulement, et garde son étape et sa version. Défense en profondeur :
     les gestes et la réparation n'en laissent pas.
9. **Trois écritures, toutes de l'animateur**, chacune une entrée du journal, donc une annulation :

   | Route | Ce qu'elle fait | `If-Match` |
   |---|---|---|
   | `POST /api/maps/{id}/attachments` (`step_id`, `document_id` dans l'adresse) | Joint l'image et la lie dans le même geste | non, c'est une création |
   | `PUT /api/attachments/{id}/link` | Lie, déplace ou délie (les deux à nul) ; opération `lier_image` | oui, la version de l'image |
   | `POST /api/attachments/{id}/also` | Montre l'image sous une autre étape aussi ; opération `associer_image` | non : un en-tête est créé, celui qui est nommé ne change pas |

## Ce que cela révise

| ADR | Ce qui change |
|---|---|
| 161, bornes des pièces jointes | 60 pièces vivantes par projet au lieu de 20 ; les 10 Mio par pièce et les 60 Mio par projet restent |
| 161, genres d'une pièce | Trois genres au lieu de deux : `document` s'ajoute |
| 161, ce qu'une pièce cite | Sa carte, et désormais une étape de cette carte et un document de cette étape, tous deux facultatifs |

## Conséquences

- Une image montrée sous deux étapes est deux en-têtes pour un contenu : elle compte deux fois dans les 60, une fois
  dans les 60 Mio.
- Le cœur lie l'image d'un document à l'étape qui tient ce document. La page la montre aussi sous chaque étape qui
  reçoit ce document (`stripModel.ts`, `showsUnder`) : cet affichage se lit dans la vue de la carte, il n'ajoute aucun
  lien.
- Une image n'est jamais supprimée parce que son lien tombe : elle redevient une image de la carte, ou part en corbeille
  avec son étape et en revient avec elle.
- Un en-tête en corbeille que la réparation a changé n'est plus celui que sa suppression avait laissé : l'annulation de
  cette suppression est refusée `OPERATION_DEPASSEE`.
- Un lien, le genre `document` ou une 21e pièce font écrire le paquet d'échange en 2.7 (ADR 165).
- Dans les pages optionnelles « Documents » du PDF du projet (`documentEntries.ts`), une image montrée sous plusieurs
  étapes d'une carte (par son document ou par un second en-tête) n'est écrite qu'une fois, avec toutes ces étapes
  nommées : la vue ne portant pas l'empreinte des octets, la page reconnaît un même contenu à son type, son poids, ses
  dimensions et son nom.
- Une base migrée par `AttachmentLinks` porte une migration que la 3.6 ne connaît pas : la 3.6 refuse de l'ouvrir
  (`BASE_PLUS_RECENTE`) sans la modifier. Ce cas précis est tenu par `AttachmentLinksMigrationTests`
  (`A_post_of_the_3_6_refuses_a_database_migrated_by_the_3_7_as_newer`) ; `SchemaRefusalTests` tient la règle générale
  (une migration inconnue de l'application).

## Alternatives écartées

- **Une table de liaison entre images et étapes** : un objet de plus à mettre en corbeille, à journaliser, à réparer
  après un rejeu et à échanger. L'en-tête est déjà séparé de ses octets ; un second en-tête donne l'image sous une autre
  étape sans rien de neuf.
- **Une cascade ou une mise à nul par la base** sur `step_id` et `document_id` : la base aurait changé ou effacé un
  en-tête hors du cœur et de son journal (ADR 004, ADR 005), et une annulation n'aurait pas su le rendre.
- **Délier de son étape l'image d'un document qui attend au reliquat** (étape nulle, document gardé) : il aurait fallu
  admettre un document sans étape, dans le cœur comme dans la base. L'image garde l'étape remontée ; seule la vue la
  tait.
- **Ne suivre que les en-têtes vivants** : un en-tête en corbeille qui cite un document effacé aurait fait refuser
  l'effacement par la clé étrangère (relecture de la tâche A.1).
- **Réparer en entier un en-tête en corbeille** (son étape, sa carte) : il n'est montré nulle part ; il est réparé quand
  une annulation le ramène.
- **Admettre un autre fichier qu'une image** (un PDF) : une pièce reste une image, que l'hôte reconnaît par son en-tête
  sans rien décoder (ADR 162). Le genre `document` est l'image d'un document, non le document.

## Essais

- Domaine : `AttachmentLinkTests` (joindre avec son lien, chaque faute d'un lien, lier, déplacer, délier, un en-tête de
  plus qui compte dans les 60 et pas dans le volume, l'étape remontée citée seulement avec un document),
  `AttachmentStepLifeTests`, `AttachmentRemainderTests` (remontée, rangement, document écarté, fin du cadre, import d'un
  projet au reliquat ouvert), `AttachmentRepairTests` (en-têtes en corbeille, carte de l'étape, purge d'un document),
  `AttachmentReplayTests`.
- Application et hôte : `AttachmentLinkCommandsTests`, `AttachmentLinkRoutesTests` (droits, versions, refus des trois
  routes), `IfMatchRequirementTests` (l'exemption de `also`).
- Persistance, sur les deux moteurs : `AttachmentLinksMigrationTests`, `SchemaMigrationTests` (l'empreinte scellée),
  `AttachmentLinkForeignKeyTests`, `AttachmentLinkRoundTripTests`, `CheckConstraintTests`, `DetachedAttachmentPurgeTests`.
- Page : `stripModel.test.ts`, `linkModel.test.ts`, `documentEntries.test.ts`.
- Échange : ceux de l'ADR 165.
