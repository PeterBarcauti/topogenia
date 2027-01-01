<!-- 167-les-vignettes-des-images.md -->
<!-- The thumbnails of the images (3.7, lot A): made by the page, held by the host to their bounds without any decoder, kept as a cache beside the core, one per content and per project; the one command that takes the lock of the project and leaves its structure version -->

# 167 - Les vignettes des images : un cache à côté du cœur, écrit sans avancer la version

Statut : acceptée le 29/12/2026 au cadrage du lot A de la 3.7 (cadrage gardé hors du dépôt), révisée le 30/12/2026 sur
la version de structure (point 4), écrite le 30/12/2026 d'après le code. Prolonge les ADR 006 (concurrence par version
entière), 014 (aucun appel sortant), 042 (gabarit de commande) et 129 (projet en fichier partagé). **Complète l'ADR 165
sans la réviser** : la 165 dit qu'aucune vignette ne voyage dans un paquet ; celle-ci dit où une vignette est gardée,
qui la fabrique et comment elle se refait après un échange. La table est décrite dans `docs/modele-donnees.md`
(§ 6.41) : cette décision ne recopie pas ses colonnes.

## Contexte

- Le bandeau des documents de la 3.7 montre jusqu'à 60 images à la fois (ADR 166). Un contenu peut peser 10 Mio : les
  lire tous pour les dessiner petits serait lent, sur un poste comme sur un serveur.
- L'hôte ne décode aucune image : il reconnaît un PNG, un JPEG ou un WebP par ses premiers octets (`ImageHeaders`,
  ADR 162). Le navigateur, lui, a déjà décodé l'image qu'il affiche.
- La version de structure d'un projet est lue par tout ce qui veut savoir si le projet a changé : un aperçu ouvert, une
  autre page, un projet en fichier partagé.

## Décision

1. **La page fabrique la vignette** (`thumbnail.ts`). Le navigateur redessine l'image en petit, ce qui ne garde aucune
   métadonnée de prise de vue (seul un profil de couleur peut subsister) : en WebP, ou en JPEG sur le papier du produit
   là où le navigateur n'écrit pas de WebP. Jamais en PNG. Chaque côté fait 520 pixels au plus, le fichier 64 Kio au
   plus (65 536 octets) ; la page essaie des qualités puis des tailles décroissantes, et renonce si rien ne passe.
2. **L'hôte tient les octets reçus à ces bornes, sans décodeur** (`AttachmentThumbnail.Read`, par `ImageHeaders`) :

   | Ce que porte le corps | Refus |
   |---|---|
   | Plus de 65 536 octets | 413, par la route, sans lire (`AttachmentApi.ThumbnailBodyLimit`) |
   | Rien, autre chose qu'une image, un PNG | `VALEUR_INVALIDE` sur `media_type` |
   | Un côté au-delà de 520 pixels | `VALEUR_INVALIDE` sur `width_px` ou `height_px` |
   | Autre chose que l'image et son profil de couleur | `PIECE_METADONNEES` (`CapturePhotoRules.EnsurePictureAlone`) |

   Le droit est jugé avant qu'un octet du corps soit lu. Rien ne compare la vignette à l'image qu'elle réduit : c'est le
   même animateur qui a choisi l'image.
3. **Un cache à côté du cœur.** La table `attachment_thumbnail` est un enregistrement de la persistance
   (`AttachmentThumbnailRow`) ; le cœur ne connaît aucune vignette.
   - **Sa clé est le projet et la marque du contenu réduit**, non la sienne : un contenu a une vignette, quel que soit
     le nombre d'en-têtes qui le citent (une image montrée sous plusieurs étapes, ADR 166).
   - **Clé étrangère sans cascade vers `attachment_content`.** Les trois endroits qui effacent un contenu effacent sa
     vignette juste avant, dans la même transaction (`MilestoneContentStore.EraseAttachmentsAsync`, les deux chemins de
     `TrashPurge`). Une vignette ne survit jamais à son contenu et ne le précède jamais.
   - **Aucun paquet, aucun jalon, aucun état cible ne la porte** (ADR 165). Elle n'entre dans aucune des bornes des
     pièces jointes.
4. **Écrire une vignette prend le verrou du projet et n'avance pas sa version de structure.**
   - `ProjectCommand.MovesStructureVersion`, vrai par défaut, est faux pour `WriteThumbnailCommand` **seulement**.
   - Le gabarit prend alors `IUnitOfWork.HoldProjectAsync` au lieu de `LockProjectAsync` : la ligne du projet est écrite
     avec la valeur qu'elle a, ce qui pose le même verrou d'écriture jusqu'à la validation. L'écriture reste donc en file
     avec toute opération de structure du projet, et la réponse rend la version inchangée.
   - **La porte ne peut pas servir à une vraie opération** : le gabarit refuse, comme une faute du code
     (`InvalidOperationException`), une commande qui laisse la version et change un enregistrement, nomme une carte,
     déclare un événement d'audit ou oublie les opérations du journal (`CommandRunner`). Un refus d'une telle commande
     n'est jamais journalisé, quoi qu'elle en dise (`LogsRefusal`) : l'unité qui le ferait avance la version
     (`HeldProjectGuardTests`).
   - **Pas d'`If-Match`** sur `PUT /api/attachments/{id}/thumbnail` (exemption inscrite dans `IfMatchRequirementTests`),
     réservée à l'animateur. La vignette est écrite à la place de la précédente : la même écrite deux fois n'est pas un
     conflit. Rien n'entre au journal des opérations, la version de l'image ne bouge pas.
   - Le magasin demande d'abord si le projet garde encore le contenu, sous le verrou : sinon rien n'est écrit et la
     réponse est `PIECE_JOINTE_ILLISIBLE`, un refus de l'application et non une faute de la base.
   - La réponse nomme toutes les images vivantes du projet qui montrent ce contenu (`ids`) : la page sait qu'elles ont
     leur vignette et n'en refait aucune.
5. **Lire une vignette** : `GET /api/attachments/{id}/thumbnail`, ouvert au lecteur. `ETag` est le SHA-256 des octets de
   la vignette, non de l'image : une vignette refaite est renvoyée, une vignette inchangée ne l'est pas (304).
   `Cache-Control: private, no-cache`, comme pour l'image. 404 tant que le contenu n'a pas de vignette.
   - La vue d'une image dit `has_thumbnail`, lu à côté du cœur à chaque lecture de la carte (`AttachmentViews`).
   - Sans vignette, la page montre l'image entière, que le navigateur réduit (`useThumbnailUrl.ts`). Elle ne la lit
     pas tant que la vignette est en route (point 6) : la case reste vide jusqu'au verdict, puis montre la vignette,
     ou l'image entière si l'essai a échoué. Révisé le 30/12/2026 : l'image entière était lue pour être montrée en
     attendant, une seconde fois pour qui la fabrique, et pour rien quand une autre page l'avait déjà écrite.
6. **Le rattrapage** (`thumbnails.ts`). Une vignette est envoyée après qu'une image est jointe ou remplacée. Pour une
   image qui n'en a pas (un projet d'avant, un import), la page de qui peut écrire la fabrique quand le bandeau est
   montré : une image après l'autre, chacune une fois par visite, échec compris. L'hôte est interrogé d'abord, pour ne
   pas lire ni écrire de nouveau ce qu'une autre page a rattrapé entre-temps. Dès qu'une image entre dans la file, la
   page la sait « demandée » (`asked`), puis « écrite » ou « échouée » : c'est ce que lit l'affichage pour attendre.

## Conséquences

- Un projet venu de la 3.6, ou ouvert depuis un paquet, n'a aucune vignette. Le premier animateur qui montre le bandeau
  les refait. D'ici là, un lecteur voit les images entières, réduites par son navigateur : plus lourd, jamais faux.
- Refaire les vignettes d'un projet ne le change pas : sa version de structure ne bouge pas, un aperçu ouvert n'est pas
  périmé, un projet en fichier partagé (ADR 129) n'est pas dit modifié.
- Une autre page n'apprend plus une vignette par la version de structure : elle la voit à sa prochaine lecture de la
  carte. Si elle est d'un animateur, elle peut écrire la même entre-temps, sans conflit.
- La vignette suit son contenu sous chaque en-tête, et non l'image qui le remplace : un fichier remplacé est un autre
  contenu, dont la vignette est à faire.
- Une image reçue dont le projet garde déjà les octets (le même fichier joint une seconde fois, une photo d'un détail
  déjà jointe ailleurs) n'efface pas le contenu pour l'ajouter de nouveau : ses octets sont réécrits à leur place
  (`IMilestoneContentStore.WriteAttachmentsAsync`), ce qui répare un contenu perdu ou abîmé sans retirer sa vignette
  aux images qui le montrent. Révisé le 30/12/2026 : l'effacement suivi d'un ajout emportait la vignette.
- Le verrou sans avance repose sur une écriture de la ligne du projet qui ne change rien. Les essais qui le tiennent
  sont écrits pour les deux moteurs.

## Alternatives écartées

- **Réduire l'image dans l'hôte** : il aurait fallu lui donner un décodeur d'images, une dépendance livrée de plus, et
  lui faire décoder des octets reçus. Le navigateur qui joint ou affiche l'image l'a déjà décodée.
- **Avancer la version de structure à chaque vignette** (première écriture de la tâche A.3, retirée à l'intégration) :
  ouvrir le bandeau d'un projet de 60 images l'aurait avancée 60 fois, périmant les aperçus ouverts et faisant dire
  modifié un projet que personne n'a changé.
- **Écrire la vignette sans le verrou du projet** : une purge aurait pu effacer le contenu entre la question et
  l'écriture, et la clé étrangère aurait répondu à la place de l'application.
- **Une clé étrangère en cascade** : la base aurait effacé seule. Chaque effacement d'un contenu est écrit, avec sa
  vignette, dans la transaction qui le décide.
- **Une vignette par en-tête** : autant de vignettes identiques que d'étapes sous lesquelles l'image est montrée.
- **Un PNG en repli** : c'est ce qu'un navigateur écrit quand il ne sait rien de plus léger. L'hôte le refuse.
- **Porter les vignettes dans le paquet** : écarté par l'ADR 165.
- **Laisser un lecteur écrire la vignette qui manque** : un lecteur n'écrit rien dans un projet ; il voit l'image
  entière.

## Essais

- Application : `CommandCatalogTests` (une seule commande laisse la version de structure), `HeldProjectGuardTests` (les
  trois effets refusés, la lecture seule admise), `AttachmentLinkCommandsTests` (accès, verrou tenu, chargement ; version
  identique, journal vide), `ImageHeadersTests`.
- Persistance, sur les deux moteurs : `UnitOfWorkTests` (tenir le projet laisse sa version), `StructureConcurrencyTests`
  (une opération de structure attend l'unité qui tient le projet), `AttachmentThumbnailStoreTests`,
  `AttachmentThumbnailErasureTests` (les trois effacements), `AttachmentLinkForeignKeyTests`, `CheckConstraintTests`
  (bornes, PNG refusé), `AttachmentLinksMigrationTests`.
- Hôte : `AttachmentThumbnailRoutesTests` (écrite sans version et servie avec la marque de ses octets ; une puis
  soixante écritures laissent la version, une vraie opération l'avance d'un ; refus des octets et du droit ; la vignette
  suit son contenu ; ni la copie d'un projet ni un état cible n'en portent), `BodySizeLimitTests` (64 Kio à l'octet),
  `IfMatchRequirementTests`.
- Page : `thumbnail.test.ts`, `thumbnails.test.ts`, `DocumentStrip.test.tsx`.
