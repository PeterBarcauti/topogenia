<!-- 155-irritants-de-chaque-cote-d-une-comparaison.md -->
<!-- The pain points of each side of a comparison, and the indicators of the photos read by the role (3.6, lot 6): a side is the action plan of its root map by the public rule of the core plus its detached pain points, the scope of the comparison and of the indicators; one line per pain point with its code and number, its description and own language, its status and whether it is open, its lost hours, action, owner, due day and step with the original label and its language, no identifier, in the order of the number; two init members of the view of the comparison filled from the two states already in memory, always, the same lines for every role; the route of the photos also read by the role alone (changes by role on each photo and on the reference, current by role), the panel of the photos and the taking of a photo unchanged; the contract regenerated, no route nor error code; the limits, what is set aside -->

# 155 - Les irritants de chaque côté d'une comparaison, et les indicateurs des photos lus par le rôle

Statut : acceptée le 18/12/2026 au lot 6 de la 3.6 (tâche 6.1), écrite avant le code de l'hôte (tâche 6.2) ;
**amendée le 18/12/2026 à l'étape 6.5** (« Amendements », 1) ; sans objet si le lot 6 se retire. Écrit la règle du
plan de la 3.6, gardé hors du dépôt (III.H, lignes 1861-1905 et 1969-2027), sur le cadrage du lot corrigé par ses
contre-lectures. Prolonge les décisions 121 (comparer deux états d'un projet), 127 (les jalons dans l'application, la
base et l'API : chaque côté lu par le rôle seul) et 112 (le plan d'actions à l'écran). Ce que la feuille de synthèse
fait de ces lectures est la décision 156 ; ses chiffres, la décision 136.

## Contexte

- **Un côté d'une comparaison** est l'état présent ou un jalon, jamais une photo
  (`src/Topogenia.Application/Milestones/StateComparison.cs:23`). La requête de la comparaison
  (`GET /api/projects/{id}/comparison`, `CompareStatesQuery`, `:174`) dégèle les deux états, les garde en mémoire le
  temps de la requête (`Read`, `:204-215`) et les lit par le rôle de la personne, jamais par la personne
  (`StateRequest.ViewerOf`, `:103` ; décision 127, point 6). Son résultat ne porte aucun identifiant (décision 121,
  point 8) : un état dégelé reçoit des identifiants neufs à chaque lecture.
- **Le plan d'actions ne parcourt que les étapes vivantes** (`src/Topogenia.Domain/Documents/ActionPlan.cs:22-32` (non publié)) :
  l'irritant d'une étape mise à la corbeille n'est dans aucun plan, et la comparaison n'en rend que le code et la
  description (`src/Topogenia.Domain/Differences/StateDifferences.Documents.cs:120-121` (non publié)), ni l'action, ni le
  responsable, ni l'échéance. C'est le cas même qu'une feuille de synthèse veut montrer : une étape éliminée. L'état
  d'avant, que la requête a en mémoire, porte ces champs, que le gel d'un jalon garde
  (`src/Topogenia.Interchange/Packages/ContentEntries.cs:196-198`).
- **Un irritant détaché** (sans étape : le document ou l'usage qui le portait retiré après le début de son suivi) est
  écarté du plan (`ActionPlan.cs:26`), mais compté par les indicateurs de la carte racine
  (`src/Topogenia.Domain/ValueStreams/ValueStream.cs:213-221` (non publié)) et par la comparaison
  (`src/Topogenia.Domain/Differences/StateContent.cs:84-85` (non publié)).
- **La ligne du plan d'actions de l'application** (`src/Topogenia.Application/Documents/ActionPlanQuery.cs:24-61`) porte
  sept identifiants et le droit de remplir de la personne (`CanFill`, `ActionPlanLines.cs:76`).
- **La route des photos** (`GET /api/projects/{id}/snapshots`, `ProjectIndicators.Read`,
  `src/Topogenia.Application/Snapshots/SnapshotCommands.cs:46-54`) lit l'état présent par la personne (`:37`) : un
  contributeur à qui une étape est confiée, ou qui tient son couloir, y voit le brouillon de sa fiche, un autre
  contributeur la dernière version validée (`src/Topogenia.Domain/Sheets/SheetRights.cs:32-34` (non publié)). Une photo est prise
  avec le regard de l'animateur, brouillons compris (`SnapshotCommands.cs:87`), et ne range que douze nombres
  (`src/Topogenia.Domain/Model/SnapshotRecords.cs:30-64` (non publié)). Le panneau des photos de la 3.5 montre ces lectures par la
  personne.
- **Les règles publiques du cœur suffisent**, appelées telles quelles : `ActionPlan.Of` (`ActionPlan.cs:22`),
  `MapMarkers.IsOpen` (`src/Topogenia.Domain/Maps/MapMarkers.cs:27` (non publié)), `ReadableCode.TryParse`
  (`src/Topogenia.Domain/Values/ReadableCode.cs:50` (non publié)), `StreamFacts.IndicatorsOf(workspace, role)`
  (`src/Topogenia.Domain/ValueStreams/StreamFacts.cs:41` (non publié)), `IndicatorComparison.Of`
  (`src/Topogenia.Domain/ValueStreams/StreamIndicators.cs:76` (non publié)). Le cœur est fermé en 3.6.
- **Ce que demande la feuille de synthèse** (décision 156) : pour chaque côté, la liste de ses irritants avec leur
  action, leur responsable et leur échéance, même quand leur étape a été supprimée depuis ; pour une photo, ses
  indicateurs comparés à l'état présent lu comme la comparaison le lit, par le rôle.

## Décision

1. **Les irritants d'un côté.** Un côté porte les irritants de son périmètre, en deux parts lues par les règles
   publiques du cœur :
   - **le plan d'actions de sa carte racine**, `ActionPlan.Of` sur `RootMap`
     (`src/Topogenia.Domain/Workspace/ProjectWorkspace.Queries.cs:43` (non publié)) : les irritants des étapes vivantes de la carte
     racine et de ses cartes détaillées ;
   - **ses irritants détachés** (`StepId` nul), que ce plan écarte et que la comparaison et les indicateurs comptent.
   C'est le périmètre de la comparaison et des indicateurs (décision 121, point 2). Un irritant d'une étape à la
   corbeille, ou du reliquat d'une remontée ouverte, n'est sur aucun côté où son étape n'est pas vivante : absent
   après, il se lit avant s'il y portait une étape vivante.
2. **Une ligne, des faits, aucun calcul.** Un fichier nouveau de la couche Application,
   `src/Topogenia.Application/Milestones/StatePainPoints.cs` :
   - la vue `StatePainPointLine` : `Code`, `Number`, `Description`, `Language`, `Status`, `Open`, `LostHoursPerMonth`,
     `Action`, `Owner`, `DueDate`, `Step` ;
   - la vue `StatePainPointStep` : `Code`, `Number`, `Label`, `Language` ; `Step` est nul pour un irritant détaché ;
   - une classe interne qui dresse la liste d'un côté.
   Les champs lus sont ceux de `ActionPlanLines.LineOf` (`src/Topogenia.Application/Documents/ActionPlanLines.cs:60-81`),
   sans ses identifiants ni son droit de remplir. Chaque valeur est un champ du cœur recopié ou le résultat d'une règle
   publique : la ligne ne calcule rien.
3. **Ouvert, numéro, ordre.**
   - **Ouvert** par `MapMarkers.IsOpen`, la règle du plan d'actions et des indicateurs : les lignes ouvertes d'un côté
     sont, une à une, les irritants ouverts que comptent ses indicateurs (`open_pain_points`).
   - **Le numéro** du code d'un irritant, et celui de son étape, par `ReadableCode.TryParse`, la règle de
     `StateScope.Number` (`src/Topogenia.Domain/Differences/StateScope.cs:72` (non publié)), interne au cœur et donc reprise par
     l'appel public qu'elle fait ; nul pour un code sans numéro. C'est la clé qui apparie les deux côtés (décision 136,
     point 5), comme les changements de la comparaison (décision 121, point 3).
   - **L'ordre** : le numéro, un code sans numéro en dernier, puis le code et la description, ces deux derniers dans
     l'ordre des irritants de la comparaison (`StateContent.cs:67-72`). Le même ordre des deux côtés, quelle que soit la
     carte qui porte l'étape.
4. **Chaque texte avec sa langue** (décision 148). La description, l'action et le responsable sont dans la langue
   propre de l'irritant (`src/Topogenia.Domain/Model/SheetRecords.cs:145` (non publié)), que porte `Language`. Le libellé de
   l'étape est son libellé d'origine, dans la langue de l'étape elle-même
   (`src/Topogenia.Domain/Model/StructureRecords.cs:77` (non publié)), que l'entrée du plan d'actions porte déjà
   (`ActionPlanLines.cs:69`), jamais la langue du projet. Aucune traduction n'est choisie ici : la ligne garde l'original.
5. **Aucun identifiant** (décision 121, point 8). Aucun membre dont le nom finit par `Id` (`_id` au contrat), aucune
   valeur qui soit un identifiant : l'étape se dit par son code et son numéro. Une ligne qui porterait l'identifiant
   d'un état dégelé ne désignerait rien à la lecture suivante.
6. **Deux membres de la comparaison, toujours remplis.** `StateComparisonView` reçoit deux membres `init`,
   `BeforePainPoints` et `AfterPainPoints`, comme `SnapshotsView.Source` (`SnapshotCommands.cs:31`), remplis dans
   `CompareStatesQuery.Read` par les deux états déjà en mémoire :
   - **toujours** : même avec `indicators=false`, et même quand les deux côtés sont l'état présent (`before=current`,
     `after=current`), que la route admet ; c'est ainsi que la feuille lit les irritants présents sans état d'avant, ou
     avec une photo (décision 156) ;
   - sans dégel ni lecture de plus que ceux que la requête fait déjà ;
   - **les mêmes lignes pour tout rôle** : un irritant, son action, son responsable et son échéance ne dépendent pas des
     droits sur les fiches, et le plan d'actions montre déjà toutes ses lignes à tout membre (décision 112). Le rôle
     de la comparaison reste celui de la personne (décision 127).
7. **Les indicateurs des photos, lus aussi par le rôle.** `SnapshotView` reçoit `ChangesByRole`, `SnapshotsView` reçoit
   `CurrentByRole`, deux membres `init`, remplis dans `ProjectIndicators.Read` :
   - `CurrentByRole` : les douze indicateurs de l'état présent lus par le rôle seul,
     `StreamFacts.IndicatorsOf(workspace, role)`, comme la comparaison les lit ;
   - `ChangesByRole`, sur chaque photo et sur la référence d'un état cible : leur comparaison avec `CurrentByRole` par
     `IndicatorComparison.Of`, la photo avant et le présent après, comme `Changes` ;
   - calculés à chaque lecture, pour tout rôle, jamais rangés. Pour un animateur (la personne en mode Poste) et pour un
     lecteur, les deux lectures sont égales ; pour un contributeur à qui une étape au brouillon est confiée, elles
     diffèrent.
   `Current`, `Changes` et `Comparison` ne changent pas : le panneau des photos de la 3.5 garde sa lecture par la
   personne. Prendre une photo ne change pas : toujours avec le regard de l'animateur.
8. **Le contrat de l'hôte**, des membres de plus : `before_pain_points` et `after_pain_points` dans
   `StateComparisonView` ; `changes_by_role` dans `SnapshotView` ; `current_by_role` dans `SnapshotsView` ; deux
   schémas nouveaux, `StatePainPointLine` et `StatePainPointStep`. Aucune route nouvelle, aucun code d'erreur nouveau,
   aucun nom de schéma changé. Le contrat est régénéré (`CONTRACT_WRITE=1` sur `ApiContractTests`, SQLite, puis
   `npm run api` : `openapi.json`, `schema.ts`, `exchanges.ts`), jamais écrit à la main.
9. **Le cœur, la base et le format ne changent pas.** Les règles publiques sont appelées telles quelles, aucun type du
   cœur ne change, rien n'est rangé : les lignes et les indicateurs par le rôle se calculent à chaque lecture.

## Limites

- **Un irritant détaché resté ouvert ne peut plus changer d'état** : la règle du cœur demande une étape vivante qui le
  porte (`src/Topogenia.Domain/Documents/PainPointRules.cs:98-101` (non publié)). Sa ligne le dit (`Step` nul) et la feuille le
  marque détaché (décision 156) ; le corriger est une règle du cœur, inscrite au registre au lot 5.
- **Une photo ne garde ni la liste de ses irritants ni la charge** (`SnapshotRecords.cs:30-64`) : `changes_by_role` n'a
  que les douze nombres, et aucune ligne d'irritant ne se lit pour une photo. Les garder demanderait le format ; la
  feuille dit ce qui manque (décision 156). Au registre, s'il n'y est pas.
- **La route de la comparaison ne choisit aucune traduction** : `StatePainPointStep.Label` garde le libellé d'origine de
  l'étape, dans sa langue (point 4), et un irritant n'a pas de traduction (`TranslationObject` n'en a pas,
  `src/Topogenia.Domain/Values/ClosedLists.cs:49` (non publié)). Une feuille montrée dans une traduction nomme donc l'étape d'un
  irritant autrement que sa vignette, qui suit la traduction montrée (décision 156, « Limites »).
- **Le coût de la route des photos** : les indicateurs de l'état présent y sont calculés deux fois, par la personne et
  par le rôle, à chaque ouverture du panneau. Accepté : une lecture, pas une écriture, sans raccourci par rôle ; le
  contrôle court du lot le mesure, et une durée qui doublerait de façon visible sur un grand projet irait au registre.

## Écarté

- **La ligne du plan d'actions reprise telle quelle** (`ActionPlanQuery.cs:24-61`) : sept identifiants, neufs à chaque
  dégel d'un jalon, et un droit de remplir lu pour la personne ; elle ne voit pas les irritants détachés.
- **Les irritants dans la différence du cœur** (`StateDifferences`) : le cœur est fermé, et la différence dit ce qui
  change, pas ce qu'un côté porte ; d'un irritant retiré, elle ne rend que le code et la description.
- **Une route nouvelle** (les irritants d'un jalon, lus à part) : deux dégels pour une feuille au lieu d'un, un contrat
  plus large et une règle des droits de plus, quand la comparaison a déjà les deux états en mémoire.
- **L'appariement par identifiant** : les identifiants d'un état dégelé sont neufs à chaque lecture (décision 121).
- **La lecture par la personne** : un brouillon qu'un contributeur remplit paraîtrait sur une page imprimée et
  partagée, et la feuille ne dirait pas les mêmes chiffres que la comparaison, qui lit par le rôle (décision 127).
- **Le panneau des photos changé** (`Current` et `Changes` lus par le rôle) : le panneau de la 3.5 montre à chacun ce
  qu'il voit, ses brouillons compris, et ses essais le tiennent ; deux lectures côte à côte gardent les deux usages.
- **Les lignes remplies seulement avec les indicateurs, ou seulement entre deux côtés différents** : sans état d'avant,
  ou avec une photo, la feuille lit les irritants présents par une comparaison de l'état présent avec lui-même,
  `indicators=false`.
- **Des lignes qui dépendent du rôle** : un irritant n'a ni brouillon ni version validée ; le lire selon les droits sur
  les fiches ferait deux règles de lecture du même plan d'actions.

## Conséquences

- **Rien de nouveau n'est rangé** : ni champ, ni table, ni migration, ni version de format. Une 3.5 ouvre tout ce que
  la 3.6 écrit.
- Le contrat gagne quatre membres et deux schémas, tous ajoutés : un client qui ne les lit pas ne voit aucune
  différence. Côté interface, le contrat régénéré est hors du détecteur des exports morts
  (`web/src/test/deadCode.test.ts:17`) ; ses membres attendent leur lecteur, la feuille (décision 156).
- `RightsMatrixTests` ne change pas : aucune route ni aucun droit nouveau. Le panneau des photos
  (`web/src/features/map/panels/SnapshotsSection.tsx`) et ses essais ne changent pas.
- Ce que la tâche 6.2 code : `StatePainPoints.cs`, les deux membres et leur remplissage dans `StateComparison.cs`, les
  deux membres et `ProjectIndicators.Read` dans `SnapshotCommands.cs`, le contrat régénéré, leurs essais.
- Retirable : sans le lot 6, les deux réponses reviennent à celles de la 3.5.

## Vérification

- Application : `StatePainPointsTests` (le plan de la carte racine et les détachés, aucun identifiant, l'ordre par le
  numéro, l'ouvert de la carte, le libellé d'une étape dans sa propre langue) et `SnapshotCommandsTests` (un animateur
  et un lecteur lisent par le rôle ce qu'ils lisent par la personne).
- Hôte, sur les deux moteurs, pour l'animateur, le contributeur et le lecteur : `ComparisonPainPointsRoutesTests`
  (l'irritant d'une étape à la corbeille lu avant avec son action, son responsable et son échéance, absent après ;
  l'irritant effacé sans suivi ; celui du reliquat d'une remontée ouverte ; celui détaché au jalon, listé des deux
  côtés sans étape ; celui changé puis détaché, lu après avec son état ; celui traité au jalon puis rouvert ; les lignes
  ouvertes égales à `open_pain_points` de chaque côté ; l'état présent comparé à lui-même, détachés compris ; les mêmes
  lignes pour les trois rôles ; aucun nom ni aucune valeur qui soit un identifiant) et `SnapshotRoleRoutesTests` (un
  contributeur qui a un brouillon lit par le rôle les chiffres d'un autre contributeur, et le panneau garde les siens ;
  chaque photo et la référence portent `changes_by_role` ; une photo prise garde les chiffres de l'animateur).
- Témoins de mutation : les détachés retirés, l'essai des détachés tombe ; `current_by_role` lu avec la personne,
  l'essai du contributeur tombe ; la langue du libellé lue sur le projet, l'essai de la langue tombe ; les lignes prises
  au plan d'actions de l'application, l'essai sans identifiant tombe.
- `ApiContractTests` vert sur le contrat régénéré ; `RightsMatrixTests` inchangé et vert ; le contrôle court du lot sur
  les deux moteurs.

## Amendements

1. **18/12/2026, étape 6.5 du lot 6** : « Limites » reçoit une puce, la route de la comparaison ne choisit aucune
   traduction. Ce qui était : la ligne gardait déjà le libellé d'origine de l'étape (point 4), sans que la décision en
   dise la suite. Ce qui change : la limite est écrite, avec sa raison dans le cœur (un irritant n'a pas de traduction)
   et sa conséquence sur la feuille. Pourquoi : la feuille de synthèse (décision 156) dessine la vignette dans la
   traduction montrée et écrit l'étape d'un irritant dans sa langue d'origine ; le lecteur doit savoir que l'écart est
   voulu. Aucune règle de l'hôte ne change.
2. **25/12/2026, lot 13** : la raison donnée dans « Limites » et dans l'amendement 1 (« un irritant n'a pas de
   traduction ») ne vaut plus, le lot 13 ayant donné des traductions aux irritants (ADR 161). La règle, elle, reste : la
   route de la comparaison n'en choisit aucune et la ligne garde l'original. La feuille de synthèse prend les
   traductions au plan d'actions (`sheetTranslations.ts`). Un irritant détaché de toute étape n'y est pas, et un
   irritant du jalon dont la langue d'origine n'est plus celle d'aujourd'hui n'est pas rapproché : tous deux restent
   dans leur langue d'origine (registre, F-344).
