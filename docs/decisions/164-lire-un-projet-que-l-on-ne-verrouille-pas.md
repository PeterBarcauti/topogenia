<!-- 164-lire-un-projet-que-l-on-ne-verrouille-pas.md -->
<!-- Reading a project one does not lock (3.6, lot 13): what is written from another project is read whole in one snapshot before the unit of work, and an answer made of several reads is of one instant -->

# 164 - Lire un projet que l'on ne verrouille pas

Statut : acceptée le 25/12/2026, au lot 13 de la 3.6, après une relecture indépendante du mode Serveur. Prolonge les
ADR 030, 031 et 033. Précise les ADR 095, 105 et 127 pour la lecture du projet source.

## Contexte

- Dans une unité de travail, une commande lit dans la transaction d'écriture. Le verrou du projet y tient la structure
  stable (ADR 015, 031) : personne d'autre n'écrit dans **ce** projet.
- Cinq demandes lisent pourtant un **autre** projet, sans le verrouiller, à l'intérieur de leur unité : dupliquer un
  projet, créer un état cible, actualiser sa référence, ouvrir une proposition avec sa carte d'origine, ouvrir un jalon.
- **En SQL Server, chaque instruction d'une unité voit le dernier état validé au moment où elle commence**
  (`READ COMMITTED` avec `READ_COMMITTED_SNAPSHOT`). Le projet source se lit table par table : si une personne y écrit
  pendant ce temps, les étapes sont d'un instant et les flèches du suivant. Le nouveau projet perd une flèche ou reçoit
  une note de trop, **sans aucune erreur**, ou un jalon sain est dit illisible.
- En SQLite, l'unité tient le verrou d'écriture de toute la base : l'état lu est juste, mais toute autre écriture attend
  la fin de la lecture d'un projet qui n'est pas le sien.
- La même famille touche des lectures seules : l'en-tête d'une image puis ses octets, une carte puis ses commentaires, un
  classeur puis le code de son projet. Chaque lecture était cohérente, leur ensemble ne l'était pas, sur les deux bases.

## Décision

1. **Ce qui s'écrit depuis un projet non verrouillé se lit avant l'unité de travail, en un seul instantané**
   (`UserRequest.PreparesInSnapshot` et `PrepareAsync`, menés par `UserRunner` sur `IReadSnapshot`). L'instantané est
   fermé quand l'unité s'ouvre : SQLite refuse qu'une transaction de lecture devienne une écriture quand la base a changé
   entre-temps, et l'unité de SQL Server reste en `READ COMMITTED`, où une écriture n'est pas exposée au conflit de mise
   à jour d'un instantané (erreur 3960).
2. **Le projet source n'est jamais verrouillé.** Le verrou fait avancer sa version de structure (ADR 015) : une personne
   qui y travaille verrait sa version refusée par une demande qui ne fait que le lire ; deux projets verrouillés dans un
   ordre quelconque s'interbloquent ; et une personne qui a le droit de lire ne doit pas faire attendre celles qui écrivent.
3. **Le droit est contrôlé deux fois** : avant la préparation, puis dans l'unité. Ce dont dépend la décision est relu dans
   l'unité :

   | Demande | Relu dans l'unité |
   |---|---|
   | Dupliquer un projet | droit sur la source, source vivante, code libre, classification de la source |
   | Créer un état cible | droit sur la source, source vivante, code libre, classification de la source, présence des images citées |
   | Ouvrir une proposition | droit sur le projet de la carte d'origine, ce projet vivant, code libre, sa classification |
   | Ouvrir un jalon | droit sur le projet, projet vivant, code libre, classification du projet, personnes, présence des images citées |
   | Actualiser une référence | état cible verrouillé et relu, sa source toujours la même, vivante et visible de la personne |

   Une classification devenue plus stricte s'applique donc au nouveau projet (`SourceBirth.ClassifyAsync` garde la plus
   stricte des deux). Un contenu modifié entre-temps ne change rien : la copie est celle de l'instant lu, comme si elle
   avait été demandée juste avant. De même :
   - une carte détaillée supprimée après la lecture est portée telle que lue par la proposition : c'est le projet de la
     carte qui doit être vivant ;
   - un jalon supprimé après la lecture s'ouvre tel que lu (201), s'il ne citait aucune image ou si le projet garde encore
     celles qu'il citait.
4. **Les octets des images ne sont pas gardés par la préparation.** Un état cible les lit pour contrôler sa copie, puis
   les lâche. Ils se copient dans l'unité, de magasin à magasin, une image à la fois. Une image qui n'y est plus, ou n'y
   est plus intacte, défait tout, et jamais un projet ne naît avec une image perdue :
   - 409 `CONFLIT_INTEGRITE` (`CitedContents.ChangedMeanwhile`) pour un état cible, et pour un jalon supprimé entre-temps
     avec ses images : un jalon sain n'est pas dit illisible ;
   - 409 `JALON_ILLISIBLE` pour un jalon toujours là : c'est la base qui a perdu l'image (ADR 127, point 7).
5. **Une réponse faite de plusieurs lectures est d'un seul instant** : l'espace d'un projet et ce qu'une requête lit à
   côté (`QueryRunner` et `ProjectQuery.ReadBesideAsync`), les copies `.pmap` et leurs commentaires (`PmapCopyExport`,
   `MapPmapExport`), et les lectures de `UserRunner` qui interrogent plusieurs ports (`UserRequest.ReadsInSnapshot` :
   commentaires d'une présentation, aperçus d'un import, source d'un état cible). Le classeur des traductions porte le
   code du projet lu avec ses textes (`WorkbookTexts.ProjectCode`).
6. **Les listes sont fermées.** Un essai nomme les cinq demandes qui préparent et les cinq lectures en instantané : une de
   plus y entre volontairement, et suit quatre règles :
   - **le gabarit** : une demande qui lit un projet non verrouillé avant d'écrire hérite de `UserRequest<TResult>`, jamais
     de `ProjectCommand<TResult>`, qui verrouille sa cible et n'a pas d'étape avant l'unité. Elle pose `InUnitOfWork` et
     `PreparesInSnapshot`, et `LocksTarget` seulement si sa cible est un projet qu'elle modifie
     (`RefreshBaselineCommand`) ;
   - **le nouvel essai** : `PrepareAsync` n'écrit rien et remplace à chaque passage ce qu'elle a préparé, car la lecture
     peut être rejouée en entier ; `RunAsync` ne modifie pas ce qui est préparé, car l'unité peut être rejouée sur la même
     préparation, trois essais au plus (`RetryPolicy.Default`) ;
   - **ce qui se relit** : un projet né d'un autre prend sa classification par `SourceBirth.ClassifyAsync` dans
     `RunAsync` ; quand `Target` désigne le projet écrit et non la source, `RunAsync` relit elle-même que la source est
     vivante et visible (`IProjectReader.LiveCodeAsync`) ;
   - **la liste** : elle entre dans `PreparedRequestTests.Five_requests_prepare_what_they_write`, ou dans
     `Five_requests_read_through_several_ports_in_one_state` pour une lecture (`ReadsInSnapshot`).

## Écarté

- **Verrouiller le projet source** (point 2) : une simple lecture refuserait en 409 le travail en cours d'une autre
  personne, ferait attendre les écritures et exposerait à l'interblocage.
- **Écrire dans la transaction de lecture** (point 1) : refusé par SQLite dès que la base a changé ; en SQL Server, erreur
  3960 dès qu'une ligne à écrire a été changée par une autre personne depuis le début de l'instantané.
- **Mener l'unité en `REPEATABLE READ` ou en `SERIALIZABLE`** : des verrous partagés resteraient sur les lignes lues du
  projet source jusqu'à la fin de l'écriture. Les personnes qui y travaillent attendraient (ADR 031), et les
  interblocages se multiplieraient.
- **Garder les octets des images entre la lecture et l'écriture** : jusqu'à 60 Mio par demande dans la mémoire du serveur,
  pour des octets que la base sait copier un par un.

## Conséquences

- Aucune autre demande ne change : même nombre de transactions, mêmes verrous, mêmes droits, mêmes refus.
- **Coût des cinq demandes qui préparent** : deux transactions au lieu d'une (la lecture, puis l'unité) et deux contrôles
  du droit. Si l'unité est rejouée, elle repart de ce qui a été lu, sans relire le contenu de la source ; le tableau du
  point 3 est, lui, relu à chaque essai.
- **Coût pour la base** : tant qu'un instantané est ouvert, SQL Server garde dans `tempdb` les versions précédentes des
  lignes modifiées, et SQLite garde dans son journal WAL les écritures faites depuis, comme pour un export. L'aperçu d'un
  import lit le paquet dans son instantané. Le guide du serveur dit comment suivre `tempdb` (§ 5.5).
- En mode Poste, la lecture d'un projet source ne retient plus l'écriture des autres fenêtres.
- Une référence dont la source a été remplacée, supprimée ou fermée à la personne entre-temps reçoit 409
  `CONFLIT_INTEGRITE` et reste comme elle était ; la demande suivante répond pour l'état où se trouve alors la source.

## Vérification

- `Topogenia.Host.Tests`, sur les deux bases : `SourceSnapshotConcurrencyTests` (une personne écrit dans la source entre
  deux lectures), `SourceChangedMeanwhileRoutesTests` (la source change, est supprimée, remplacée ou fermée entre la
  préparation et l'unité ; nouvel essai sur une base occupée), `AttachmentReadOneStateTests` et
  `ReadsOfOneStateRoutesTests` (lectures seules). L'attente est celle de l'écriture elle-même, jamais un délai.
- La course de SQL Server se joue aussi sur SQLite : une unité sans transaction, dont chaque instruction voit le dernier
  état validé (`StatementDialect`).
- `Topogenia.Application.Tests` : `PreparedRequestTests` (ordre des appels, instantané fermé avant l'unité, nouvel essai,
  double contrôle du droit, listes fermées).
