<!-- 127-jalons-base-et-api.md -->
<!-- The milestones in the application, the database and the API (3.5, lot 2, part D): two tables and one row per document of the frozen content, the port IFrozenContents of the formats and what the application keeps of it, setting in the template, the hook EraseBesideAsync without BesidePorts, two workspaces per comparison never kept, the view of a side seen by the role alone with the comments of its map, JALON_ILLISIBLE, the origin named by the label of the reference, with_milestones true by default, import, opening, purge; revises the point 10 and the consequences of ADR 120 -->

# 127 - Les jalons dans l'application, la base et l'API

Statut : acceptée le 28/11/2026 au cadrage du lot 2 de la 3.5 (partie D, tâche T0 ; le cadrage, l'arbitrage du port
des jalons entre les lots 2 et 3 et le contre-audit du cadrage sont gardés hors du dépôt), écrite avant le code.
Prolonge l'ADR 120 (les jalons dans le cœur), dont elle révise le point 10 et une phrase des conséquences (voir la
révision à la fin de l'ADR 120), l'ADR 121 (comparer deux états) et l'ADR 128 (les formats de la 3.5), **qui fait foi
pour le port du contenu figé et pour la forme de ce qui est rangé** (ses points 3 et 4) : cette décision ne les redit
pas, elle dit comment l'application, la base et l'API s'en servent. Le contrat de l'API pour les lots 6 et 8 est écrit
à part et fait foi pour les formes JSON ; les écrans sont à ces lots.

## Contexte

Faits du code dont la décision dépend, vérifiés sur la branche principale :

- **Le cœur** tient l'en-tête `Milestone` (`src\Topogenia.Domain\Model\MilestoneRecords.cs:17-29` (non publié)), sans version de
  format ; ses règles refusent dans cet ordre : marque mal formée (`ArgumentException`), nom, note, second `origin`
  (`VALEUR_INVALIDE` sur `kind`), `JALONS_LIMITE`, `JALONS_VOLUME` (`Domain\Milestones\MilestoneRules.cs:122-138`).
  `EnsureRoom` compte les en-têtes chargés (`:61-66`) ; `Delete` refuse l'origine et rend l'en-tête retiré
  (`:100-108`) ; `Rename` garde genre et marque (`:88-94`). L'import ne juge que la forme de la marque et le volume, « the
  frozen content is checked by the format, never here » (`Domain\Projects\ImportedRecords.cs:372-388`).
- **Le drapeau** `WorkspaceContent.Milestones = 32` est dans `All` et ne charge que les en-têtes
  (`src\Topogenia.Application\Ports\IWorkspaceStore.cs:33-36`) ; les deux purges, l'export et la création d'un état
  cible chargent `All` (`Application\Trash\TrashCommands.cs:93`, `Maintenance\ExpiredPurge.cs:70`,
  `Exchange\PackageExport.cs:26`, `Snapshots\TargetStateCommands.cs:42`).
- **Le gabarit des commandes** lit à côté du cœur avant le domaine (`Commands\CommandRunner.cs:115`), écrit l'ensemble de
  changements (`:126-128`), l'audit (`:129-130`), puis à côté du cœur (`:131`) ; un `MapOf` nul n'écrit aucun journal
  (`:134-137`). **Celui des lectures** charge l'espace, lit à côté, puis projette avec le rôle de la personne
  (`Queries\QueryRunner.cs:67`, `:70`, `:72`).
- **`BesidePorts`** n'a que les deux magasins de commentaires (`Presentation\PresentationComments.cs:89`) et se construit
  à la main dans six fichiers d'essais (par exemple `tests\Topogenia.Application.Tests\Support\TestProject.cs:49`,
  `tests\Topogenia.Persistence.Tests\Reading\ReadingFixture.cs:79`).
- **Le constructeur de vue** lit `viewer.UserId` deux fois, pour le flux et pour le résumé de la fiche
  (`Maps\MapViewBuilder.cs:46`, `:134`), et rend les droits de structure de l'animateur (`:53`) ; la lecture des fiches
  par le rôle seul prend `Guid.Empty` pour personne (`Domain\Sheets\SheetRights.cs:45`).
- **Aucune clé étrangère ne cascade**, et un essai le garde (`src\Topogenia.Persistence\Model\ConfigurationExtensions.cs:60-67`,
  `tests\Topogenia.Persistence.Tests\Guards\DatabaseShapeTests.cs:61`) ; la purge efface ce qui est à côté dans la tranche
  de l'objet qu'il désigne, avant d'écrire la tranche (`Persistence\Purge\TrashPurge.cs:90-93`).
- **L'empreinte** porte sur les octets de l'écriture canonique de chaque document, à la marge, fin de ligne finale
  comprise ; un contenu figé n'est jamais récrit ; les 100 Mo sont ces octets mêmes (format arrêté de la 3.5,
  `LISEZMOI.md`, 2.3, l. 223-229, 237-241, 243-249 ; 3.6, l. 584).
- **L'export** exige `without_people` (`src\Topogenia.Host\Api\Exchange\ExchangeApi.cs:10-13`, `:36`) et lit commentaires
  et voix après l'espace (`Application\Exchange\PackageExport.cs:56-59`). **L'état cible** écrit le paquet de sa source
  avec les personnes, n'en écarte que les photos et écrit tout dans une unité (`Snapshots\TargetStateCommands.cs:51`,
  `:66`, `:71-74`).
- **Un code d'erreur peut vivre hors du cœur** : l'essai des messages en énumère les classes
  (`tests\Topogenia.Host.Tests\Errors\ErrorMessagesTests.cs:35-38`, par exemple
  `Application\Assistant\AssistantExchange.cs:230`).

## Décision

1. **Deux tables, une ligne par document du contenu.**
   - **`milestone`** : l'en-tête tel que le cœur le tient, une ligne par jalon. Clés étrangères vers `project`,
     `app_user` (`created_by`, `updated_by`) sans cascade ; index `IX_milestone_project_id` ; **un seul `origin` par
     projet** par l'index unique `UX_milestone_project_id_origin` filtré sur `kind = 'origin'` (garde d'index partiel
     `EqualsCode`, comme l'approbateur unique d'une étape, `Persistence\Model\ModelGuards.cs:28`) ; contrôles du genre
     (liste fermée `milestone`, `origin`), de la taille (entre 1 et `MilestoneRules.ContentBytesMax`,
     `MilestoneRules.cs:40`), de la version, gardes de texte du modèle ; `content_sha256` ASCII de 64 caractères
     exactement. **Aucun contrôle « hexadécimal » en base** : aucune garde ne sait le dire
     (`Persistence\Model\GuardConditions.cs:11-50`) ; la forme est tenue par `ContentMark.IsValid` avant toute écriture
     (`MilestoneRules.cs:21-22`, `:126-127`) et à l'import (`ImportedRecords.cs:384`).
   - **`milestone_content`** : une ligne par document (`milestone_id`, `entry` = le chemin de l'entrée, `format_version`,
     `content` = le texte exact de l'écriture canonique de l'entrée, fin de ligne finale comprise), clé
     `(milestone_id, entry)`, clé étrangère vers `milestone` sans cascade, aucun autre index. Type de l'application
     `MilestoneDocument(Guid MilestoneId, string Entry, string FormatVersion, string Content)`, à côté du cœur, sur le
     patron de `PresentationVoice` (`Persistence\Model\JournalConfigurations.cs:135-147`). La garde « pas d'espace
     finale » ne retire que l'espace et laisse passer la fin de ligne (`Persistence.Sqlite\SqliteGuards.cs:60`,
     `Persistence.SqlServer\SqlServerGuards.cs:59`).
   - **Le magasin ne connaît ni la liste ni l'ordre des documents** : il rend les lignes d'un jalon dans l'ordre qu'il
     veut, `Mark` les range et refuse une liste fausse (ADR 128, point 3). Il écrit et efface, **il ne met jamais une
     ligne à jour** ; deux versions de format parmi les lignes d'un même jalon sont une faute
     (`InvalidOperationException`), puisqu'il n'en écrit jamais. En mode Serveur, le compte de l'application reçoit
     `DENY UPDATE` sur `milestone_content`, comme sur les histoires figées
     (`Persistence.SqlServer\Migrations\20261023083307_RolesAndReportViews.cs:145-147`).
   - **La table du contenu n'est jamais chargée avec l'espace de travail** : seul son magasin la lit, pour un jalon
     nommé ou pour l'export.
   - Raisons : les octets rangés **sont** ceux dont l'empreinte est faite ; empreinte et taille se recalculent sans
     rien récrire ni lire de JSON, et la somme des longueurs UTF-8 des lignes d'un jalon est exactement
     `ContentBytes`, ce que l'ADR 120 (points 3 et 7) demande à la lettre. Le refus de mise à jour en base tient « un
     contenu figé n'est jamais récrit » même contre une faute du code.
   - Fichiers : `Persistence\Model\MilestoneConfigurations.cs` (nouveau), `ModelGuards.cs`, `TableNames.cs`,
     `IndexNames.cs`, `ModelConfigurations.cs`, `Persistence\Milestones\MilestoneContentStore.cs` (nouveau) ; la
     migration `ProjectMilestones`, une par moteur, écrite par le chef d'orchestre après `ProjectRules`, avec le refus de
     mise à jour à la main en SQL Server et la ligne de `schema_history` retirée à la main au `Down`.
2. **Le port est celui des formats, `IFrozenContents` ; l'application tient le reste.** Le port, `FrozenContent`,
   `FreezeRequest`, `ThawedContent` et `MilestoneContents` (dans `PackageRequest`, nul = sans jalons, et dans
   `RebuiltPackage`, vide par défaut) sont du lot 3 (ADR 128, point 4) ; la partie D n'écrit ni `IFrozenContents.cs`,
   ni `IPackageExporter.cs`, ni `IPackageImporter.cs`. Elle écrit, dans `Application\Milestones\MilestoneContents.cs` :
   `MilestoneDocument` ; `IMilestoneContentStore` (`ReadAsync` d'un jalon, `OfMilestonesAsync` de plusieurs, qui ne
   rend que les identifiants qui ont des lignes, deux `AddAsync`, un pour un jalon et un pour les contenus d'un import,
   `EraseAsync` de plusieurs) ; `MilestonePorts(IFrozenContents Format, IMilestoneContentStore Contents,
   IPresentationVoiceStore Voices, IClock Clock, AppSettings Settings)` ; `MilestoneView`.
   - Les commandes et les lectures d'un projet reçoivent `MilestonePorts` par leur constructeur, comme
     `TargetStatePorts` (`Host\Api\Snapshots\SnapshotApi.cs:44`) ; les requêtes d'une personne (état cible, ouverture,
     import) atteignent le magasin par `UserPorts`, qui le reçoit en dernier membre
     (`Application\Commands\UserRequest.cs:49-60`).
   - **L'inscription est de la partie D** : le magasin dans `AddPersistence`, `IFrozenContents` vers `FrozenContentFormat`
     dans `AddApplication`, à côté de `IPackageImporter` (`Host\Composition\HostServices.cs:122`). Raison : les classes
     `…Api` sont inscrites seules et résolues par leur constructeur (`:100-104`, `:128-129`) ; un service absent fait
     tomber la requête, celles des photos comprises dès que `SnapshotApi` reçoit le format.
   - Disparaissent du premier cadrage : `IMilestoneFormat`, `MilestoneFreeze`, `RebuiltState`, `FrozenMilestone`,
     `MilestoneCarried`.
3. **Poser : une écriture du gabarit, tout ou rien.** `SetMilestoneCommand`, animateur, `Content = All`, `MapOf` nul
   (hors du journal, ADR 120, point 11) :
   1. `ReadBesideAsync`, sous le verrou, après le chargement : le nom et la note contrôlés **par les appels mêmes de la
      règle** (`TextRules.Required(name, MilestoneRules.NameField, MilestoneRules.NameMax)`, `TextRules.Optional(note,
      MilestoneRules.NoteField, MilestoneRules.NoteMax)`, `MilestoneRules.cs:141-142`), puis `MilestoneRules.EnsureRoom`,
      **avant de fabriquer des mégaoctets** ; puis les commentaires des étapes et des flèches vivantes et les voix,
      lus comme l'export les lit (`PackageExport.cs:56-59`) ; puis `Format.Freeze(new FreezeRequest(...))` et
      `mark = Format.Mark(content)`.
   2. `Execute` : `MilestoneRules.Set(workspace, context, name, note, mark)`, qui refait les contrôles dans l'ordre du
      cœur et tient le volume ; la commande garde l'identifiant.
   3. `WriteBesideAsync` : les lignes du contenu, **après** l'en-tête (clé étrangère, `CommandRunner.cs:126-131`), dans
      la même unité ; un échec défait tout.
   - Le contenu est ce qu'un export sans les personnes et sans les jalons écrit à cet instant ; il ne dépend pas de qui
     pose le jalon. Raisons : l'ordre des refus reste celui du cœur (textes, limite, volume) ; un contenu n'est jamais
     fabriqué pour un jalon refusé par ses textes ou par le nombre (`EnsureRoom` ne compte que les en-têtes,
     `MilestoneRules.cs:61-66`) ; le volume, lui, ne se juge que sur la marque, donc après `Freeze` et `Mark`
     (`MilestoneRules.Set`, `:132-133`) : un contenu peut être fabriqué puis refusé par `JALONS_VOLUME`, et rien n'en est
     gardé, l'unité revenant en arrière ; la marque posée est celle de ce qui sera rangé.
   - **Renommer** (`RenameMilestoneCommand`, animateur, `Content = Milestones`) se contrôle sur la version du jalon
     (`If-Match`, `VersionCheck.Of<Milestone>`), pas sur celle du projet (ADR 120, point 2) ; mêmes valeurs, aucun
     changement, donc aucun audit (`Application\Audit\AuditTrail.cs:152-157`). **Lister** (`MilestonesQuery`, lecteur,
     `Content = Milestones`). Le poids d'un jalon et celui de tous (`content_bytes`, dans la liste comme dans les côtés
     d'une comparaison et la carte d'un côté) ne sont rendus qu'au rôle qui lit les brouillons (`SheetRights.ByRole`,
     par `MilestoneView.WeighedFor`), nuls pour un lecteur et un contributeur : le contenu figé porte les brouillons, et
     deux jalons qui ne diffèrent que par un brouillon ne doivent rien leur apprendre (relecture croisée des routes,
     29/11 ; contrat D, section 8). Le nombre de jalons et les bornes restent rendus à tous.
   - Fichier : `Application\Milestones\MilestoneCommands.cs` (nouveau).
4. **Supprimer : le crochet `EraseBesideAsync`, sans `BesidePorts`.** `ProjectCommand` gagne
   `EraseBesideAsync(ChangeSet changes, CancellationToken cancellationToken)`, vide par défaut, que `CommandRunner` appelle
   entre `workspace.Commit` et `store.SaveAsync` (`CommandRunner.cs:126-128`). `DeleteMilestoneCommand` (animateur,
   `Content = Milestones`, `If-Match` sur la version du jalon) le redéfinit : il efface les lignes de chaque
   `changes.Removed<Milestone>()` (`Domain\Workspace\ChangeSet.cs:61`) par `IMilestoneContentStore.EraseAsync`, puis
   l'en-tête part avec l'ensemble de changements. La commande tient son magasin par `MilestonePorts`.
   - **Écart à l'ADR 120, point 10**, qui écrivait `EraseBesideAsync(changes, beside)` avec `BesidePorts` : ajouter un
     magasin à `BesidePorts` casserait les six fichiers d'essais qui le construisent à la main. Ce que l'on perd : la
     fonction donnée par construction à toute commande future. Ce qui le remplace : la clé étrangère sans cascade fait
     échouer bruyamment toute commande qui retirerait un jalon sans le crochet, et un essai de persistance le montre
     avec un témoin de mutation (crochet retiré, la suppression échoue).
   - Un jalon déjà supprimé rend `INTROUVABLE` (la règle du cœur, `MilestoneRules.cs:144-145`), jamais un succès.
   - Fichiers : `Application\Commands\ProjectCommand.cs`, `Commands\CommandRunner.cs`,
     `Application\Milestones\MilestoneDeletion.cs` (nouveau).
5. **Comparer : deux espaces de travail pour une requête, jamais gardés.** `CompareStatesQuery` (lecteur,
   `Content = All`) : l'état actuel est l'espace chargé par le gabarit ; un côté qui est un jalon est lu dans
   `ReadBesideAsync` : son en-tête doit être dans l'espace chargé (sinon `INTROUVABLE`), ses lignes sont lues par le
   magasin, puis `Format.Thaw(content, new ContentMark(header.ContentSha256, header.ContentBytes), context)` rend un
   espace de travail en mémoire. `Read` appelle **une fois** `StateDifferences.Of(avant, après, rôle)` puis, si la
   requête le demande, `StateDifferences.Indicators` sur le même couple (`Domain\Differences\StateDifferences.cs:27-43`,
   `:54-59`).
   - **Le rôle est celui de la personne** (`QueryContext.Role`, l'administrateur en animateur), jamais un paramètre :
     l'API ne prend aucun rôle.
   - **Aucun espace n'est gardé** au-delà de la requête (ni champ statique, ni cache, ni dictionnaire partagé), et aucun
     n'est lu par deux fils à la fois (`Task.WhenAll`, `Parallel`) : ses index sont tenus par l'espace et vidés à chaque
     écriture. Le calcul en parallèle des deux côtés des indicateurs serait dans `Differences\`, cœur fermé : il n'est
     pas fait ; la comparaison reste vers 2 s sur 5 000 étapes, plus la reconstruction, à mesurer.
   - « Avant et après » n'est pas une route de plus : c'est la comparaison avec `before` = l'origine,
     `after` = `current`.
   - Fichier : `Application\Milestones\StateComparison.cs` (nouveau).
6. **La vue d'un côté : le regard du rôle seul, et les commentaires de sa carte.** `StateMapQuery` (lecteur,
   `Content = All`, `ReadsMapView`) rend la vue d'une carte d'un côté, désignée par `MapRef` (le numéro de son étape
   parente, jamais un identifiant, ADR 121, point 8) : `StateMaps.Of(état)` une fois par état et par requête
   (`Domain\Differences\StateScope.cs:178-182`), puis le constructeur de vue existant. Elle ne calcule aucune différence.
   - **Le regard est `new MapViewer(Guid.Empty, rôle)`**, comme `SheetRights.ByRole`, et la vue rendue porte
     `Rights = new MapRightsView(false, rôle)`. Raison : avec l'identifiant de la personne, un contributeur verrait sur
     l'état actuel le résumé de son brouillon que la liste des différences ne lui montre pas (`MapViewBuilder.cs:134`) ;
     `Guid.Empty` n'égale aucun `Step.AssigneeUserId`, et le constructeur ne lit l'identifiant nulle part ailleurs que
     `:46` et `:134` (vérifié au contre-audit). Les deux côtés sont en lecture seule.
   - **Les commentaires de présentation de la carte, des deux côtés** (le contrat promet `presentation_comments` et
     `flow_presentation_comments` « des étapes et des flèches de cette carte, de ce côté ») : pour `current`,
     `ReadBesideAsync` résout la carte (`StateMaps.Of`, gardé pour `Read`) puis lit par `BesidePorts` les lignes de ses
     étapes et de ses flèches (`IPresentationCommentStore.OfStepsAsync`, `IFlowPresentationCommentStore.OfFlowsAsync`),
     comme la lecture des commentaires d'une carte (`Presentation\PresentationComments.cs:104-109`) ; pour un jalon,
     `ThawedContent.Comments` et `.FlowComments` portent toutes les cartes du contenu et sont **filtrés** aux étapes et
     aux flèches de la carte résolue. Raison : sans cela, le côté actuel reviendrait sans commentaire et le côté figé
     avec ceux de toutes ses cartes (constat du contre-audit, confirmé : le premier cadrage ne le disait pas).
   - Les identifiants d'une vue d'un côté figé changent à chaque reconstruction : ils ne relient que les éléments d'une
     même réponse.
   - Fichier : `Application\Milestones\StateComparison.cs`.
7. **`JALON_ILLISIBLE` : un contenu rangé qui ne se relit plus.** Code nouveau, 409 (`Conflict`), défini hors du cœur
   dans `Application\Milestones\MilestoneErrors.cs` (`Unreadable = "JALON_ILLISIBLE"`), ajouté aux classes que l'essai des
   messages énumère (`ErrorMessagesTests.cs:35-38`) avec ses messages.
   - L'application traduit en lui tout `PAQUET_INVALIDE` ou `PAQUET_TROP_RECENT` levé par `Mark`, `Read` ou `Thaw` sur un
     contenu **rangé** : à la comparaison, à la vue d'un côté, à l'ouverture en nouveau projet (y compris le refus
     `PAQUET_INVALIDE` de la préparation de l'import, valeurs ou structure, `Exchange\ImportPreparation.cs:75-88`) et à
     l'export, quand `Mark` d'un contenu diffère de son en-tête (rien n'est écrit). Raison : le message de
     `PAQUET_INVALIDE` parle d'un fichier reçu ; ici le fautif est un jalon de la base, et les autres restent utilisables.
     `LANGUE_INVALIDE` à l'ouverture reste ce qu'il est (point 10).
   - **Une structure que le cœur refuse n'est jamais comparée.** Les marches de l'arbre des cartes sont bornées
     (`Domain\Workspace\ProjectWorkspace.Queries.cs:87`, `:95-105`, `:128-133`) et la comparaison ne lit que le sous-arbre
     de la carte racine (`StateScope.cs:81-83`) : une boucle de cartes détaillées dans un contenu forgé ne fait pas
     tomber le processus, comme le contre-audit le craignait, mais ces cartes sortiraient de la comparaison sans rien
     dire. La partie D attend donc de `Thaw` (lot 3, T09) les vérifications mêmes d'un paquet importé, sur l'espace
     rebâti : `ImportedRecords.Violations` (les champs, dont les versions de fiches figées), puis
     `ImportedProjects.Violations` (la structure, `Domain\Projects\ImportedProjects.cs:99-123`, qui ne lit aucune
     langue) ; tout refus et toute exception de lecture du JSON deviennent un refus typé, comme à l'import
     (`ImportPreparation.cs:75-88`). L'application en fait `JALON_ILLISIBLE`, jamais une erreur interne : un contenu à la
     marque juste dont une version de fiche n'est pas du JSON de fiche ne fait pas tomber la comparaison
     (`MilestoneErrors.Readable`, qui traduit aussi une exception de lecture du JSON qui lui parviendrait).
   - Le refus porte `details.milestone`, l'identifiant du jalon fautif (contrat D, section 7), pour que l'écran dise
     lequel des deux côtés d'une comparaison est abîmé.
8. **Les droits et l'audit.**

   | Geste | Route | Lecteur | Contributeur | Animateur | Administrateur |
   |---|---|---|---|---|---|
   | Lister, savoir si « avant et après » est offert | `GET …/milestones` | oui | oui | oui | oui |
   | Comparer, voir une carte d'un état | `GET …/comparison`, `GET …/comparison/map` | oui | oui | oui | oui |
   | Poser, renommer, supprimer (sauf l'origine) | `POST`, `PUT`, `DELETE …/milestones…` | non | non | oui | oui |
   | Ouvrir un jalon en nouveau projet | `POST …/milestones/{m}/open` | non | non | non | oui |
   | Exporter avec les jalons | `POST …/export` | non | non | oui | oui |
   | Créer un état cible (pose l'origine) | `POST …/target` | non | non | non | oui |

   Un non-membre reçoit `INTROUVABLE`, une personne non authentifiée 401. Ouvrir en nouveau projet reste à
   l'administrateur, comme toute création de projet. Audit : `project.milestone_set` (pose, et pose de l'origine ;
   `milestone`, `kind`, `content_bytes`), `project.milestone_renamed` (seulement si quelque chose change ; `milestone`),
   `project.milestone_deleted` (`milestone`), `project.imported` de mode `milestone` à l'ouverture (`source`,
   `milestone`), `project.exported` gagne `with_milestones`. Jamais le nom, la note ni un texte du contenu
   (`AuditTrail.cs:79-81`) ; la comparaison est une lecture affichée, sans événement. Raison : l'audit dure un an et
   dit l'acte ; l'en-tête garde lui-même ce qui dure (dates et auteurs). Fichiers : `Application\Audit\AuditTrail.cs`,
   `Host\Api\Milestones\MilestoneApi.cs` et `Host\Endpoints\MilestoneEndpoints.cs` (nouveaux), la matrice des droits et la
   table des routes de l'hôte ; `If-Match` sur `PUT` et `DELETE`, création exemptée sur les deux `POST`.
9. **Le jalon d'origine d'un état cible.** Dans `CreateTargetStateCommand`, dans la même unité, après l'écriture de la
   copie, de ses commentaires et de ses voix (`TargetStateCommands.cs:71-74`) : l'état cible relu (`All`), son propre
   contenu figé (`Freeze`, sans les personnes, ADR 120, point 12), `Mark`, `MilestoneRules.SetOrigin`, l'en-tête écrit,
   puis les lignes. Le jalon d'origine fige l'état cible au moment de la copie, sous son propre code, photo de
   référence comprise.
   - **Son nom est le libellé de la référence** que la personne saisit déjà (`TargetStateBody.Label`,
     `Host\Api\Snapshots\SnapshotApi.cs:16` ; 100 caractères comme `NameMax`, `Domain\Snapshots\SnapshotRules.cs:20`,
     `MilestoneRules.cs:35`) ; aucune note. Raison : aucun texte du serveur à traduire, les mots de la personne ; le
     dialogue du lot 6 peut proposer « État d'origine », le nom que le plan donnait.
   - **Au-delà d'une borne, l'état cible n'est pas créé du tout** (`JALONS_VOLUME`, tout ou rien) : un état cible neuf n'a
     aucun autre jalon, donc seul le volume peut refuser. L'écran de création dit son propre texte pour ce code sur
     cette route (le message de l'hôte parle de supprimer un jalon, sans objet ici).
   - **Aucun jalon de la source** : la demande du paquet de l'état cible reste sans `MilestoneContents` (nul), et ce que
     l'import rebâtit est filtré (`change.After is not Milestone`, à côté du filtre des photos, `:66`), en défense.
   - **« Avant et après » est offert si et seulement si `MilestoneRules.OriginOf` rend un jalon** (ADR 120, point 5). La
     liste le dit (`before_after` : `offered`, `origin_id`, et la raison quand il ne l'est pas : `not_a_target_state`,
     ou `target_without_origin` pour un état cible créé avant la 3.5). Un projet est un état cible quand il nomme une
     source (`Project.BaselineProjectId`) ou garde une photo de référence (`SnapshotRules.BaselineOf`,
     `SnapshotRules.cs:32`), qui survit à un import sur un autre poste.
   - Fichiers : `Application\Snapshots\TargetStateCommands.cs` (`TargetStatePorts` gagne `IFrozenContents Format`),
     `Host\Api\Snapshots\SnapshotApi.cs`.
10. **Export, import, ouverture, purge, corbeille.**
    - **Export** : `ExportPackageBody` gagne `with_milestones`, **facultatif, vrai quand il est absent**. Faux : la
      demande a `MilestoneContents` nul. Vrai : `OfMilestonesAsync` sur les identifiants des en-têtes chargés, chaque
      contenu passé par `Mark` contre son en-tête (différent : `JALON_ILLISIBLE`, rien n'est écrit), puis
      `MilestoneContents` ; seule une paire complète part (un en-tête dont les lignes ont disparu entre les deux lectures
      est laissé, ADR 128). Raisons : le défaut est celui du porteur du projet ; la règle « un champ absent est une
      erreur » vise les personnes ; l'exiger ferait tomber neuf fichiers d'essais de l'hôte et l'export de l'interface
      actuelle jusqu'au lot 6. `PackageExport.RunAsync` a une surcharge qui prend le drapeau (l'analyseur refuse un
      paramètre après le jeton d'annulation) ; la route lui passe `with_milestones`, vrai quand il est absent.
    - **Import, nouveau ou remplacement** : les en-têtes rebâtis passent par `ImportedRecords` comme tout
      enregistrement ; seules sont rangées les entrées de `RebuiltPackage.MilestoneContents` dont la clé est un
      `Milestone` de l'import préparé (ne jamais s'en remettre au paquet pour nommer ce qui s'écrit), une ligne par
      document, **après** les enregistrements, dans la même unité (`Exchange\PackageImport.cs:237-251`). Les jalons du
      projet remplacé partent avec lui à la corbeille, sans rien écrire. La borne du corps d'un import
      (`ExchangeApi.PackageLimit`) est lue de celle de la lecture des paquets (`PackageLimits.DefaultArchive`, 100 Mo
      compressés) : une seule source, que le lecteur applique aussi, si bien qu'un paquet qu'il accepte n'est jamais coupé
      avant lui ; elle n'est pas montée en 3.5. L'import, le remplacement, l'ouverture d'un jalon et la création d'un
      état cible sont, comme la pose, hors du journal des opérations : des requêtes d'utilisateur, sans entrée ni
      annulation ; Ctrl+Z sur une carte du projet importé trouve une pile vide et rend `INTROUVABLE` sans rien retirer
      (essai `Topogenia.Application.Tests.Milestones.MilestoneExchangeTests.An_import_with_milestones_leaves_nothing_to_undo`).
    - **Ouvrir un jalon en nouveau projet** (`OpenMilestoneCommand`, administrateur, unité de travail) : `Format.Read`
      du contenu rangé contre la marque de son en-tête, puis l'import existant (`ImportPreparation.PrepareAsync`, sans
      les membres) sous un code libre. La langue d'origine du contenu y est contrôlée (`ImportPreparation.cs:66`) : un
      contenu dans une langue que l'installation n'offre plus est refusé `LANGUE_INVALIDE` à l'ouverture, alors qu'il
      reste comparable. Le projet rouvert a l'administrateur pour seul auteur.
    - **Purge du projet entier** : dans la boucle des tranches de `TrashPurge`, avant d'écrire la tranche, les lignes
      des jalons de `chunk.OfType<Milestone>()` sont effacées par la même fonction `EraseAsync` que la suppression d'un
      jalon, sur le patron des commentaires (`TrashPurge.cs:90-93`), jamais sur celui des voix (ADR 120, point 10). Une
      purge de cartes ne touche pas aux jalons.
    - **Corbeille** : un projet à la corbeille garde ses jalons ; aucune route de jalon ne l'atteint (`INTROUVABLE`).
    - Fichiers : `Application\Exchange\PackageExport.cs`, `ImportPreparation.cs`, `PackageImport.cs`,
      `Application\Milestones\OpenMilestoneCommand.cs` (nouveau), `Host\Api\Exchange\ExchangeApi.cs`,
      `Persistence\Purge\TrashPurge.cs`.
11. **Ce qu'un jalon laisse sortir.** Aucun login (le contenu est sans les personnes ; le lecteur refuse le premier
    login) ; les auteurs de l'en-tête sont des identifiants, que l'écran résout par les membres. Aucun brouillon vers qui
    ne le lit pas : liste, indicateurs et vue d'un côté passent par le rôle seul (points 5 et 6). Rien vers
    l'assistant : `IPackageExporter.Describe` n'écrit jamais de jalon (ADR 128). L'export les porte par défaut, et la
    case du lot 6 dit leur nombre et qu'ils gardent des états passés, donc ce qui en a été retiré depuis. La note est lue
    par tout membre, comme le libellé d'une photo.

## Écarté

- **Un seul texte rangé par jalon** (l'objet `content` de `milestones.json`) : ses documents y sont décalés, ses octets ne
  sont pas ceux de l'empreinte, chaque contrôle demanderait de récrire chaque document (ADR 128, écarté).
- **Un magasin de plus dans `BesidePorts`** : six fichiers d'essais d'autres parties à récrire ; la clé étrangère et le
  témoin de mutation tiennent l'ordre.
- **Une commande hors gabarit pour supprimer** : droit, verrou et version à récrire à côté du gabarit.
- **La vue d'un côté avec l'identifiant de la personne**, ou **un rôle choisi par la requête** : un brouillon sortirait
  vers qui ne le lit pas.
- **Un espace reconstruit gardé** entre deux requêtes, ou **lu en parallèle** : ses index ne sont pas faits pour deux
  fils, et un cache garderait un état que les droits ou la purge ont changé.
- **`PAQUET_INVALIDE` rendu tel quel** sur un contenu rangé : son message dit « rien n'a été importé ».
- **Un état cible créé sans origine** quand la borne serait dépassée : « avant et après » serait perdu sans retour ; tout
  ou rien.
- **Le nom « État d'origine » écrit par le serveur** : un texte de plus à traduire, alors que la personne saisit déjà
  un libellé.
- **`with_milestones` obligatoire** : neuf fichiers d'essais et l'export actuel tomberaient pour un défaut déjà décidé.
- **Un contrôle hexadécimal de l'empreinte en base** : une condition de garde nouvelle pour deux moteurs, pour une forme
  que le cœur tient déjà.
- **« Avant et après » par une route à lui** : c'est la comparaison, avec l'origine pour `before`.

## Limites

- Supprimer un jalon ne réduit pas le fichier SQLite (aucun `VACUUM`) ; le manuel le dit (lot 10).
- En SQL Server, un contenu pèse environ le double de `ContentBytes` (texte Unicode sur deux octets ; savoir général,
  non mesuré ici) ; les sauvegardes du mode Poste multiplient le poids d'un projet à la borne.
- Un jalon dans une langue que l'installation n'offre plus se compare mais ne s'ouvre pas en nouveau projet.
- À l'import d'un paquet, le contenu d'un jalon n'est contrôlé que par sa marque (ADR 128, point 3) : un contenu forgé
  dont la marque est juste entre en base, et il est refusé `JALON_ILLISIBLE` à la comparaison et à l'ouverture, les
  autres jalons restant utilisables. Le contrôler à l'import demanderait une reconstruction par jalon ; question
  laissée au lot 3.
- La lecture et la reconstruction d'un contenu figé s'ajoutent aux 2 s de la comparaison sur 5 000 étapes : non
  mesurées au cadrage.

## Conséquences

| Tâche (lot 2, partie D) | Ce que cette décision lui donne |
|---|---|
| T1 | `MilestoneDocument`, `IMilestoneContentStore`, `MilestonePorts`, `MilestoneView`, les genres d'audit, `milestone` dans le journal des ensembles de changements, les doubles (`FrozenContentsDouble`, magasin en mémoire qui rend les lignes dans un autre ordre) ; après la T01 du lot 3 |
| T2 | les deux tables (point 1), le chargement, le magasin, la ligne de la purge, `UserPorts.Milestones`, les deux inscriptions de `HostServices.cs` |
| T3 | les essais du modèle de la base au vert, le témoin du crochet |
| T4 | le crochet et la suppression (point 4) |
| T5 | poser, renommer, lister (point 3) |
| T6 | comparer, la vue d'un côté et ses commentaires, `JALON_ILLISIBLE` (points 5 à 7) |
| T7 | le jalon d'origine (point 9) |
| T8 | export, import, ouverture (point 10) |
| T9 | les routes, `with_milestones`, les messages de `JALON_ILLISIBLE` en français et en anglais ; les paramètres de la comparaison reçus en texte, refusés par l'application ; la borne du corps de l'import inchangée (lue de la lecture des paquets) |
| T11, T12 | les essais de bout en bout, dont `Describe` sans jalon |
| T13 | le modèle de données et la couverture |
| Lot 3, T09 | `ImportedProjects.Violations` dans `Thaw` (point 7) |

Aucune dépendance, aucun appel sortant, `connect-src 'self'` inchangé ; le cœur n'est pas touché ; une migration par
moteur, écrite par le chef d'orchestre.

## Vérification

- Persistance : les documents d'un jalon reviennent octet pour octet (un point hors du plan de base, la fin de ligne
  finale) ; un second `origin` refusé par l'index ; la suppression d'un en-tête avant ses lignes échoue (clé étrangère),
  avec le témoin de mutation du crochet ; la purge du projet entier efface les lignes avant les en-têtes ; en SQL
  Server, le compte de l'application ne met pas à jour une ligne du contenu.
- Application : les textes puis la limite sont refusés avant tout gel ; le contenu est écrit après l'en-tête, et un
  échec du contenu n'écrit aucun en-tête ; un lecteur ne reçoit aucun brouillon, ni dans la liste, ni dans les
  indicateurs, ni dans la vue (témoin : rôle remplacé par animateur, l'essai tombe) ; la vue d'un côté porte les
  commentaires de sa carte seule, des deux côtés ; rien n'est gardé après la requête ; un contenu que le format refuse
  est `JALON_ILLISIBLE` ; un export sans les jalons ne donne aucun contenu au format, un contenu abîmé refuse l'export
  sans rien écrire ; l'état cible garde son origine nommée par sa référence, sans aucun jalon de sa source, et n'est pas
  créé au-delà du volume.
- Hôte : les sept routes, leurs droits et `If-Match` ; l'essai des messages avec `MilestoneErrors` ; les deux bornes
  tenues même par deux poses lancées ensemble ; un contenu effacé, à la marque fausse, ou à la marque juste mais qui ne
  passe pas les contrôles d'un paquet importé, `JALON_ILLISIBLE` à la comparaison, à la carte d'un côté et à l'ouverture ;
  `Describe` sans jalon pour les trois rôles.
- Un essai par consommateur du drapeau (ADR 120, point 9) : poser, renommer, supprimer, lister, comparer, exporter,
  les deux purges, créer un état cible.

## Révision (3.6, lot 13, ADR 161)

- **Point 1.** Deux tables de plus : les images que cite un jalon (`milestone_attachment`) et leur contenu
  (`attachment_content`).
- **Point 4.** Un contenu est effacé quand plus rien ne le cite, ni pièce jointe ni jalon.
- **Point 7.** Un jalon dont une image manque en base, ou n'y est plus celle de son empreinte, se compare encore. Son
  ouverture en nouveau projet est refusée (409 `JALON_ILLISIBLE`), et rien n'est écrit.
- **Point 10.** L'export, l'import et l'ouverture portent les images citées.
- **Contexte et point 9, l'état cible (ADR 164).** Le projet source se lit en un seul instantané, avant l'unité de
  travail. L'écriture de la copie, celle des octets de ses images et le jalon d'origine restent dans l'unité.
- **Point 10, ouvrir un jalon (ADR 164).** L'en-tête du jalon et son contenu figé se lisent en un seul instantané, avant
  l'unité ; l'import et la copie des octets des images citées se font dans l'unité. Le jalon a pu être supprimé
  entre-temps : si une image manque alors, tout est défait (409 `CONFLIT_INTEGRITE`) ; sinon il s'ouvre tel que lu.
  `JALON_ILLISIBLE` (point 7) reste le refus d'un jalon toujours là dont une image manque ou est abîmée.
