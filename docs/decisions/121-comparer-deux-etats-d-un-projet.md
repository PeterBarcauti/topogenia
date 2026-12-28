<!-- 121-comparer-deux-etats-d-un-projet.md -->
<!-- Comparing two states of a project (3.5, lot 1, part D): one pure rule of the closed core between two workspaces, the same scope on both sides with the single live step, pairing by number without prefix as a multiset, the actor of a step, what counts as changed, the role alone for the sheets, the language per object, no identifier in a bounded result, the sheets in one pass, the indicators computed again on both sides -->

# 121 - Comparer deux états d'un projet

Statut : acceptée le 28/11/2026 au cadrage du lot 1 de la 3.5 (partie D, choix D-08 à D-23, D-25 à D-27, repris sur
les décisions prises avec l'audit et sur les arbitrages du lot ; cadrage gardé hors du dépôt), écrite avant le code.
Prolonge les ADR 120 (les jalons d'un projet), 095 (photos des indicateurs et état cible), 100 (langue d'origine), 110
(coût d'une passe sur les fiches), 119 (l'extrémité d'une flèche) et 122 (caractères retirés des textes).

## Contexte

- Un jalon (ADR 120) garde un état passé du projet ; « avant et après » d'un état cible compare son jalon d'origine à
  son état actuel. Rien n'existe pour comparer deux états : l'aperçu d'une proposition de l'assistant est asymétrique et
  sans documents ni irritants ; l'empreinte d'une carte repose sur les identifiants.
- Un contenu figé reconstruit par Interchange est un espace de travail ordinaire, mais **ses identifiants sont neufs à
  chaque reconstruction** (`Interchange\Packages\PackageBuild.cs`), son code de projet est autonome et il est sans les
  personnes (ni responsable d'étape, ni membre, ni auteur).
- Les codes tiennent : étape, couloir et irritant ont un code de numéro stable, jamais réutilisé ; seul le préfixe change
  avec le code du projet. Une flèche n'a pas de code (le couple de ses extrémités, une seule flèche vivante par couple).
  **Un document n'a ni code ni clé**, et deux documents homonymes sont permis. Les couloirs homonymes aussi ; un
  changement de niveau copie le couloir sous un code neuf, avec un lien vers l'original (`SourceLaneId`) que le paquet
  ne porte que si l'original est exporté.
- Ce qu'on lit d'une fiche dépend du rôle et, pour un contributeur, de l'étape qu'il remplit ; un changement de langue
  d'origine échange chaque texte traduit avec sa traduction (ADR 100) ; des détecteurs d'architecture imposent de lire
  l'étape parente, l'ordre des couloirs, la langue d'origine, le nom d'une carte et la suite des fiches par des membres
  nommés.
- La partie F du même lot retire des textes saisis une liste de caractères (`TextRules.Clean`, ADR 122) ; un projet
  d'avant la 3.5 peut encore en porter dans sa base, alors que tout fichier écrit par la 3.5 en est nettoyé.

## Décision

1. **Une règle pure du cœur, entre deux espaces de travail (D-08).** `StateDifferences.Of(before, after, role)`, dossier
   nouveau `Differences\` (un espace de noms `Comparison` masquerait `System.Comparison`), classe statique partielle en
   six fichiers au plus. Elle ne lit que les deux espaces reçus, n'écrit rien, ne lit ni heure ni identifiant du
   contexte ; rien dans le cœur ne la lit. Raisons : une seule règle sert un jalon contre l'état actuel, deux jalons
   entre eux et « avant et après » ; l'application reconstruit le contenu figé comme elle reconstruit un import, puis lui
   applique les lectures uniques du cœur, sans en écrire une seconde. Les types publics, leurs champs et leurs bornes
   sont ceux du contrat de la comparaison (annexe A de cette décision), figés avec le paquet du cœur.
2. **Le même périmètre des deux côtés, l'étape vivante d'une seule définition (D-09, D-19, D-21).** Une classe interne
   `StateScope` le lit une fois par côté :
   - les cartes de `Subtree(RootMap.Id)` ; une carte détaillée ne compte que si son étape est détaillée (`IsMacro`) :
     **une carte détaillée vide ne compte pas** (D-21), parce qu'à l'écran l'étape n'est pas détaillée et qu'il n'y a
     rien à montrer ;
   - les étapes que rend `LiveStepOnLiveMap`, la définition unique de « l'étape vivante » (partie F) : la corbeille est
     dehors, et **l'étape dissoute d'une remontée ouverte, avec son reliquat, est hors du périmètre** (D-19), avec sa
     fiche, ses documents, ses usages et ses irritants ;
   - les couloirs vivants de ces cartes, les flèches vivantes entre deux étapes du périmètre, le RACI visible ; les
     fiches, documents et usages de ces étapes (un usage compte si le document **et** l'étape qui consomme y sont) ; les
     irritants de ces étapes et **ceux du projet sans étape**.
   Raisons : le périmètre est celui que le paquet exporte (`ExportScope`) ; une seconde définition de l'étape vivante
   ferait apparaître des différences fantômes entre un projet et son propre contenu figé ; une remontée ouverte est un
   état de travail, pas un état du processus.
3. **L'appariement par le numéro, préfixe ignoré, en multi-ensemble (D-10, D-11, D-25).**

   | Objet | Clé |
   |---|---|
   | Étape, couloir, irritant | genre et numéro du code (`ReadableCode`) |
   | Flèche | le couple des numéros de ses deux étapes, dans son sens |
   | Carte | le numéro de son étape parente ; rien pour la carte racine |
   | Fiche | le numéro de son étape |
   | Document | le numéro de son étape, son sens, son nom après le retrait de `TextRules.Clean` (ordinal) |
   | Usage | le document apparié, et le numéro de l'étape qui consomme |
   | Projet | lui-même |

   - **Jamais par l'identifiant** : il change à chaque reconstruction. **Jamais par le préfixe** : un état cible et un
     contenu figé portent un autre code de projet, et le numéro seul désigne le même objet dans une même lignée.
   - **Une clé en double ne fait jamais échouer** : les surnuméraires s'apparient par rang. Raison : rien n'interdit
     deux documents homonymes, et une base ancienne peut porter ce qu'une règle d'aujourd'hui refuserait ; une
     comparaison qui échoue ne montre rien.
   - **Documents homonymes** (même étape, même sens, même nom), triés d'abord dans l'ordre de saisie
     (`DocumentRules.InEntryOrder`), s'apparient en trois passages : d'abord ceux dont les champs comparés **et les
     usages** sont égaux, puis ceux dont les seuls champs comparés sont égaux, puis les restants par leur rang. Raison :
     un appariement par rang seul croiserait deux homonymes posés au même instant et montrerait deux changements là où
     rien n'a changé ; avec les champs seuls, deux homonymes égaux dans leurs champs mais pas dans leurs usages se
     croiseraient encore et montreraient des usages changés (précisé le 28/11/2026, au code de la comparaison des
     documents).
   - **Le 28/11/2026, la règle « les identiques d'abord » est étendue à toute clé en double** (étapes, couloirs,
     flèches, cartes) : parmi les objets d'une même clé, ceux dont aucun champ comparé ne diffère s'apparient d'abord,
     les autres par leur rang, et une clé rencontrée une fois de chaque côté s'apparie comme avant ; deux étapes de même
     numéro dont une seule reste se lisaient sinon « l'une modifiée en l'autre, l'autre retirée ». Elle vaut pour toute
     clé rencontrée deux fois, **usages, irritants et fiches compris** : la règle est écrite une fois, dans
     l'appariement commun (`Paired`), et « identique » y veut dire « aucun champ comparé ne diffère ». Une clé en double
     n'existe que dans un état abîmé : le compteur du projet ne redescend jamais, la base refuse deux codes égaux, un
     import récrit tous les codes, un document n'a qu'un usage par étape, une étape qu'une fiche.
   - **L'usage d'un document est un objet de la comparaison** (`use`, D-25), apparié par son document et l'étape qui
     consomme ; les usages d'un document ajouté ou retiré partent avec lui, sans ligne à eux. Raison : un usage ajouté à
     un document gardé est un changement de l'usage, pas un document entier modifié.
4. **L'acteur d'une étape (D-10)**, pour son champ `lane` et pour chaque couloir de son RACI, dans cet ordre :
   1. l'étape est sur la même carte des deux côtés (même numéro d'étape parente) : même acteur si même numéro de
      couloir ;
   2. sinon, même acteur si les deux couloirs ont un numéro commun dans leur lignée (le couloir et ceux dont il est
      copié, en remontant `SourceLaneId`, 50 pas au plus) ;
   3. sinon, même acteur si même nom exact ; si les langues d'origine des deux couloirs diffèrent, le nom n'est pas
      comparable : rien n'est signalé, et c'est compté (point 7).
   Raisons : sur une même carte, le numéro distingue deux couloirs homonymes, et un couloir renommé reste un seul
   changement, sur le couloir, sans toucher ses étapes ; un changement de niveau copie le couloir sous un code neuf, que
   la lignée relie ; le nom rattrape la lignée perdue d'un contenu figé dont l'original n'était plus exporté.
5. **Ce qui compte comme « modifié » (D-18, D-20, D-23).** Les champs portent des noms stables, ceux du cœur quand ils
   existent, et sont les valeurs de l'API :

   | Objet | Champs |
   |---|---|
   | `project` | `work_time` (journée et équivalent temps plein) |
   | `map` | `name`, `summary` ; sinon ajoutée ou retirée |
   | `lane` | `name`, `type`, `headcount` |
   | `step` | `label`, `type`, `lane`, `map`, `automation_status`, `value_class`, `volume`, `raci` |
   | `flow` | `label`, `share` |
   | `sheet` | les rubriques de `SheetContentReader` et `rules` (partie A) |
   | `document` | `location`, `medium`, `wait_hours` |
   | `use` | `wait_hours`, `percent_complete_accurate`, `pain_point` |
   | `pain_point` | `description`, `status`, `lost_hours_per_month`, `action`, `owner`, `due_date`, `step` |

   - **Le projet : le temps de travail seul** (D-20). Son nom et sa description ne sont pas comparés : ils désignent le
     dossier, pas le processus, et un état cible prend son propre nom à sa création, que « avant et après » montrerait
     toujours.
   - **Une carte : son nom et son résumé** (D-23, arbitrage du lot), deux champs de l'objet `map`, par la règle des
     langues. Le nom passe par `TranslationRules.BearsCleanedText(carte d'après, nom d'avant)`, écrite dans le fichier
     du détecteur du nom d'une carte et seule comparaison de ce nom hors de lui : les deux noms y sont comparés après
     `TextRules.Clean` (arbitrage du lot). Raison : ce sont deux des cinq textes traduits, et un résumé récrit est un
     changement que l'on doit pouvoir lire.
   - **Une fiche** est ajoutée ou retirée quand un contenu visible apparaît ou disparaît ; modifiée, elle nomme chaque
     rubrique qui diffère, par `SheetContent.Differences`, écrite à côté de son égalité (D-15). Raison : l'égalité seule
     dirait « modifiée » sans dire quoi, et une seconde lecture des rubriques ailleurs serait une règle écrite deux fois.
     Un contenu vide n'est pas une fiche. La fiche d'une étape ajoutée ou retirée a sa propre ligne (`sheet`, ajoutée ou
     retirée) à côté de celle de l'étape : elle ne part pas avec l'étape comme un usage avec son document.
   - **Un irritant** : `step` dit un changement d'étape ou une étape perdue.
   - **Deux textes sont comparés après `TextRules.Clean`, des deux côtés** (arbitrage du lot) ; le texte rendu dans le
     résultat est celui de chaque côté, tel quel. Raison : un projet d'avant la 3.5 comparé à son propre contenu figé,
     qui en est nettoyé, montrerait sinon un texte « modifié » alors que rien n'a changé à l'écran.
   - **Ne comptent pas** (D-18) : la case d'une étape ; les côtés et le passage d'une flèche (ADR 119) ; l'ordre et la
     couleur des couloirs ; les traductions ; les photos ; **les comptes des membres** (le responsable désigné d'une
     étape, les membres, les auteurs des écritures) **ni les dates de création et de modification** ; l'état et
     l'historique d'une fiche hors de son contenu visible ; l'historique des états d'un irritant ; les compteurs ; le
     glossaire ; `ShareConfirmed` ; le lien vers la source d'un état cible. **Le responsable et l'échéance d'un
     irritant, qui sont saisis, comptent.** Raisons : la place et le tracé sont du dessin, pas du processus ; un contenu
     figé est sans les personnes, et ses dates sont celles de sa reconstruction, donc un compte ou une date différerait
     toujours ; le responsable d'un irritant est un texte saisi, pas un compte. Les commentaires de présentation et les
     voix ne sont pas dans le cœur.
6. **Le rôle seul décide des fiches, des deux côtés (D-12).** De chaque côté, le contenu visible que rend le lecteur de
   `SheetRights.ByRole(role)` : le brouillon pour l'animateur, la dernière version validée pour les autres. La personne,
   son étape et son statut de responsable ne jouent pas. Raison : le contenu figé est sans les personnes ; lire la fiche
   « par la personne » donnerait à un contributeur responsable d'une étape son brouillon d'un côté et la version validée
   de l'autre, donc des différences fantômes.
7. **La langue d'origine, objet par objet (D-13).** Pour chacun des cinq textes traduits (libellé d'étape, nom de
   couloir, libellé de flèche dans la langue de son étape source, nom de carte, résumé de carte), si
   `LocalizedText.TakesTranslationIn(langue de l'objet avant, langue de l'objet après)` est vrai, le texte n'est pas
   comparé et `TextsNotCompared` avance de un ; les autres champs de l'objet restent comparés. Fiches, documents et
   irritants gardent leur langue : toujours comparés. `BeforeLanguage` et `AfterLanguage` (langues d'origine des deux
   projets) laissent l'écran le dire en tête. Raisons : après un changement de langue d'origine, chaque texte traduit
   serait sinon « modifié » ; la règle est par objet parce que la langue d'origine se porte objet par objet ; la
   comparaison des langues passe par la seule lecture que permet son détecteur.
8. **Aucun identifiant dans le résultat (D-26).** Une clé commune aux deux côtés, sans préfixe (`ChangeKey` : numéro,
   cible, sens, nom) ; pour chaque côté, le code tel que ce côté l'écrit, pour l'affichage, les numéros de l'étape et de
   la carte qui le montrent, et le texte d'origine (`ChangeSide`) ; une carte se désigne par `MapRef`, le numéro de son
   étape parente (rien pour la carte racine). `MapOf(état, MapRef)` rend la carte de ce côté, `RefOf(état, mapId)` sa
   désignation. Un appelant qui résout plus d'une carte d'un état prend une fois l'index `StateMaps.Of(état)` (précisé le
   28/11/2026) : `MapOf` et `RefOf` relisent le périmètre à chaque appel. Échanger les deux états échange les ajouts et
   les retraits, l'avant et l'après. Raisons : un identifiant
   du côté figé change à chaque reconstruction, une route appelée avec lui ne trouverait rien ; `MapOf` et `RefOf` lisent
   l'étape parente par les lectures uniques, que l'appelant n'a pas à refaire.
9. **Un résultat borné (D-16).** `MaxChanges = 2000` changements listés, dans un ordre fixe (genre d'objet, numéros de
   la clé, sens, nom, rang ; puis une paire avant un objet seul, puis les textes et le reste des deux côtés, lus des
   deux côtés de la même façon, pour que l'échange des côtés garde l'ordre ; la nature n'y entre pas autrement) ; au-delà, la liste est coupée et `Truncated` le dit ; les comptes par genre et par nature
   (`Counts`) restent toujours entiers. Raisons : un volet et une réponse de l'API restent lisibles ; l'ordre fixe rend
   le résultat déterministe pour les essais, l'écran et le PDF ; les comptes disent l'ampleur même quand la liste est
   coupée.
10. **Les fiches en une passe, la règle de visibilité écrite une fois (D-14, D-22).** `SheetQueries.ByStep` et
    `SheetQueries.LatestVersions` lisent les fiches et leurs versions en une passe chacune ; `VisibleSheets.Of(workspace,
    viewer)` donne ensuite `ContentOf` et `FactsOf` à la demande. La règle « brouillon ou dernière version validée » est
    extraite de `SheetVisibility` dans une fonction interne que les deux lectures appellent. `SheetQueries.ByStep` est
    inscrit au détecteur « suite de fiches » (D-22), qui est par membre ; ailleurs, `TryGetValue`. Raisons : les
    lectures actuelles reparcourent tout, de l'ordre de 275 millions de tests par côté pour 5 000 étapes (une passe de ce
    genre a été mesurée à 5,1 s, ADR 110) ; une seule règle des droits des fiches, jamais une copie.
11. **Les indicateurs d'un écart, recalculés des deux côtés (D-17).** `StateDifferences.Indicators(before, after, role)`
    rend `IndicatorComparison.Of` des deux recalculs par `StreamFacts.IndicatorsOf(workspace, role)`, qui lit les fiches
    par `VisibleSheets`. Raisons : mêmes règles et même rôle des deux côtés, comme pour la liste ; les photos restent ce
    qu'elles sont (ADR 095) et ne jouent aucun rôle. Les formes rendues et ce que l'écran en lit sont dans l'annexe A ;
    la part du gain est relative à la valeur d'avant, elle n'est donc pas symétrique.
12. **« Avant et après »** est cette même fonction, entre le contenu du jalon que rend `MilestoneRules.OriginOf` et
    l'état actuel de l'état cible ; sans jalon d'origine, rien n'est proposé (ADR 120).
13. **Les lectures uniques du cœur** : la règle n'en contourne aucune. Étape parente par `ParentSteps` et `Subtree`, sans
    descente à la main ; ordre des couloirs jamais lu ; langue par `LocalizedText.TakesTranslationIn` ; nom d'une carte
    par `TranslationRules.BearsCleanedText` ; extrémités d'une flèche ensemble, par le dictionnaire du périmètre ; ordre des
    documents par `DocumentRules.InEntryOrder` ; fiches par `SheetQueries.ByStep`. Les neuf détecteurs que la
    comparaison rencontre restent verts.
14. **Aucun tiret cadratin (D-27)** dans le code, les essais, les textes et les documents de la comparaison : règle du
    porteur du projet, dans tout le produit.

## Écarté

- **Apparier par l'identifiant** : neuf à chaque reconstruction. **Par le code entier** : le préfixe change avec le
  projet, et un état cible n'aurait jamais rien en commun avec son origine.
- **Comparer un état cible à sa source** : la source change, se cache, part, et ses numéros désignent d'autres objets
  (ADR 120).
- **Échouer sur une clé en double, ou exiger des noms de documents uniques** : rien ne l'impose, et une base ancienne
  le contredirait. **Apparier les homonymes par le seul rang** : deux homonymes posés au même instant se croiseraient.
- **L'acteur par le seul nom** (couloirs homonymes permis, un couloir renommé changerait toutes ses étapes) ou par le
  seul code (un changement de niveau copie le couloir sous un code neuf).
- **L'usage comme champ du document** (première version du cadrage) : un usage ajouté marquerait le document entier.
- **La fiche lue par la personne** (plan, IV.D) : différences fantômes pour un contributeur responsable d'une étape.
- **Comparer les textes bruts, sans `TextRules.Clean`** : un projet ancien différerait de son propre contenu figé.
- **Comparer un texte traduit à travers deux langues d'origine**, ou ses traductions : chaque texte paraîtrait modifié.
- **Comparer le nom et la description du projet** (première version) ; **ne pas comparer le nom et le résumé d'une
  carte** (première version) : retourné par les décisions prises avec l'audit.
- **Compter les comptes des membres et les dates** : ils diffèrent toujours d'un contenu sans les personnes.
- **Des identifiants dans le résultat** (les trois de `ChangeSide` en première version) : faux du côté figé.
- **Une liste sans borne** ; **des indicateurs tirés des photos** ; **un second périmètre écrit à part** pour la
  comparaison.
- **Reconnaître une flèche déplacée** comme modifiée : elle n'a pas de code, son identité est le couple de ses
  extrémités.

## Limites, dites à l'utilisateur

- **Une flèche inversée, ou dont une extrémité a été déplacée, paraît retirée puis ajoutée.** De même un document
  renommé, et une étape supprimée puis redessinée (numéro neuf).
- **Un homonyme** : deux documents de même nom sur une même étape et dans un même sens s'apparient d'abord à
  l'identique, puis par ordre de saisie ; si les deux ont changé, un changement peut être montré sur l'un plutôt que sur
  l'autre. Deux couloirs homonymes dont la lignée s'est perdue se confondent de même.
- **Un couloir disparu** : il est retiré, et chaque étape passée dans un autre couloir montre son acteur changé. Quand
  l'original d'un couloir copié n'était plus dans le projet au moment du jalon, la lignée est perdue et le nom décide.
- **Le jalon d'origine n'est jamais relu** après sa pose, alors que la référence du volet Analyse l'est : l'écart
  montré par « avant et après » peut différer de celui du volet. C'est une limite écrite, pas un défaut.
- La comparaison n'a de sens que dans la lignée d'un projet. Un contributeur n'y voit pas son brouillon, et l'écart
  d'indicateurs n'est pas celui de son volet Analyse. Après un changement de langue d'origine, les textes traduits ne
  sont pas comparés, et leur nombre est dit. Au-delà de 2 000 changements, la liste est coupée et le dit.

## Conséquences

- **Cœur (lot 1).** Dossier `Differences\` (types du contrat, `StateScope` interne) ; `Sheets\VisibleSheets.cs` ;
  `SheetRights.ByRole`, `SheetQueries.ByStep` et `LatestVersions`, `SheetContent.Differences`, une surcharge de
  `StreamFacts.IndicatorsOf` ; un lecteur de plus au détecteur « suite de fiches ». Rien ne lit `Differences`. Objectif
  de coût : la règle seule sous une seconde pour deux états de 5 000 étapes. **Non tenu à la mesure de la tâche des
  indicateurs** (la liste de 4,1 à 5,7 s, la comparaison entière de 38 à 56 s, sur un poste chargé) : le flux de valeur
  recalculé des deux côtés en prenait l'essentiel, et `IsMacro` était aussi plus que linéaire, pas `Subtree` seul.
  Les lectures de l'arbre et des fiches sont depuis linéaires ; mesuré à la clôture : voir le compte rendu FT21.
- **Lot 2 (application, API).** Comparer : tout membre ; le contenu figé reconstruit une fois par requête, sans rien
  écrire, les jalons chargés sur demande ; la vue de chaque côté bâtie par le constructeur de vue existant sur l'espace
  de ce côté ; l'API donne le numéro à côté du code de chaque élément ; aucune route ne reçoit l'identifiant d'une carte
  du côté figé : elle reçoit le jalon et un `MapRef`.
- **Lot 3 (formats), la preuve.** Tout texte vivant écrit dans un fichier passe par `TextRules.Clean`. Pour le projet
  d'exemple enrichi (corbeille, remontée ouverte, brouillons, irritant sans étape, deux documents homonymes) et pour les
  trois rôles, `StateDifferences.Of(reconstruit(figé(P)), P, rôle)` est vide. Tant qu'elle n'est pas verte, la
  comparaison n'est pas livrable ; un genre d'objet qui ne passe pas sort de la comparaison plutôt que de mentir.
- **Lot 6 (interface).** « Comparer » ouvre deux côtés, « Avant » et « Après », chacun une carte ordinaire en lecture
  seule ; « Avant » marque les changements dont `Before.Map` est la carte (retirés et modifiés), « Après » ceux dont
  `After.Map` l'est (ajoutés et modifiés) ; aucun élément fantôme dessiné ; la liste dans le volet latéral, un clic
  montre l'élément du bon côté. En tête : les deux langues d'origine, les textes non comparés, la liste coupée ; pour un
  contributeur, qu'il n'y voit pas son brouillon. Les limites ci-dessus dans le manuel français et anglais.
- **Lot 8 (présentation).** « Avant et après » raconte la carte d'avant puis celle d'après, les différences marquées
  comme à l'écran, l'écart des indicateurs recalculé des deux côtés, sous « Avant : état d'origine du … ».
- Aucune dépendance, aucun appel sortant, `connect-src 'self'` inchangé ; les types publics entrent dans le paquet du
  cœur 3.5 ; toute retouche du contrat après le début du code se dit aux lots 6 et 8.

## Vérification

- Domaine, `Sheets\VisibleSheetsTests.cs` : la passe unique rend ce que rend la règle, pour cent projets d'une graine
  fixe et trois rôles ; un lecteur n'a jamais de brouillon ; le lecteur par rôle ignore le responsable ; témoin de
  mutation sur la règle de visibilité. `Sheets\SheetContentDifferencesTests.cs` : chaque rubrique qui diffère est
  nommée une fois ; deux contenus sont égaux exactement quand aucune ne diffère ; les règles citées sont une rubrique.
- Domaine, `Differences\StateStructureTests.cs` : un état et sa copie sous d'autres identifiants et un autre préfixe ne
  diffèrent pas ; chaque champ nommé ; couloir renommé, étape déplacée entre deux couloirs homonymes, changement de
  niveau, lignée perdue ; flèche inversée ou rebranchée retirée puis ajoutée ; corbeille, étape dissoute et carte vide
  hors du périmètre ; carte renommée ou résumée ; temps de travail ; texte d'une autre langue compté, non comparé ;
  place, tracé et traductions sans effet ; clé en double sans échec ; liste coupée, comptes entiers ; symétrie ; aucun
  identifiant ; une carte retrouvée par sa désignation des deux côtés.
- Domaine, `Differences\StateDocumentsTests.cs` (documents homonymes, usages, irritants, avec et sans étape, témoin de
  mutation sur le périmètre), `StateSheetsTests.cs` (le rôle des deux côtés, témoin de mutation : aucun brouillon pour un
  lecteur), `StateIndicatorsTests.cs` (recalcul des deux côtés, aucune photo) et `StateCostTests.cs` (5 000 étapes,
  temps écrits).
- Architecture : les neuf détecteurs verts, le lecteur de fiches inscrit. Format (lot 3) : la preuve ci-dessus.

## Annexe A. Le contrat de la comparaison (lots 2, 6 et 8)

Écrite à la clôture du lot 1 (28/11/2026) d'après le code du cœur ; elle remplace la page du cadrage, gardée hors du
dépôt. Les types sont dans `Differences\` (`StateChange.cs`, `StateDifferences.cs`, `StateScope.cs`) et
`ValueStreams\StreamIndicators.cs`.

**Ce que le cœur rend.** Deux espaces de travail entrent, portant fiches, documents et irritants ; rien n'est écrit.

```
StateDifferences.Of(ProjectWorkspace before, ProjectWorkspace after, MemberRole? role) : StateDifference
StateDifferences.Indicators(ProjectWorkspace before, ProjectWorkspace after, MemberRole? role)
                                                                     : IReadOnlyList<IndicatorChange>
StateDifferences.MapOf(ProjectWorkspace state, MapRef map) : ProcessMap?     la carte désignée, de ce côté, ou rien
StateDifferences.RefOf(ProjectWorkspace state, Guid mapId) : MapRef?         la désignation d'une carte du périmètre
StateDifferences.MaxChanges = 2000
StateMaps.Of(ProjectWorkspace state) : StateMaps            l'index des cartes du périmètre d'un état, bâti une fois
StateMaps.MapOf(MapRef map) : ProcessMap?                   la carte désignée, de ce côté, ou rien
StateMaps.RefOf(Guid mapId) : MapRef?                       la désignation d'une carte du périmètre, ou rien

StateDifference(IReadOnlyList<StateChange> Changes, IReadOnlyList<ChangeCount> Counts, bool Truncated,
                int TextsNotCompared, string BeforeLanguage, string AfterLanguage)       IsEmpty
StateChange(StateObject Object, ChangeNature Nature, ChangeKey Key,
            ChangeSide? Before, ChangeSide? After, IReadOnlyList<string> Fields)
ChangeKey(int? Number, int? Target, DocumentDirection? Direction, string? Name)
ChangeSide(string? Code, string? TargetCode, int? Step, MapRef? Map, int? Rank, string Text)
MapRef(int? ParentStep)                                   rien : la carte racine
ChangeCount(StateObject Object, ChangeNature Nature, int Count)
StateObject  { Project, Map, Lane, Step, Flow, Sheet, Document, Use, PainPoint }
ChangeNature { Added, Changed, Removed }
IndicatorChange(string Indicator, double? Before, double? After, double? Gain, double? GainShare, bool? Better)
```

Les codes de l'API (`project`, `map`, `lane`, `step`, `flow`, `sheet`, `document`, `use`, `pain_point` ; `added`,
`changed`, `removed`) sont écrits par l'application (lot 2) : le cœur rend les énumérations. Les douze codes d'un écart
d'indicateurs sont ceux de `IndicatorComparison.Indicators`, inchangés.

**La clé, commune aux deux côtés, sans préfixe.**

| Objet | `Number` | `Target` | `Direction`, `Name` |
|---|---|---|---|
| `project` | rien | rien | rien |
| `map` | numéro de son étape parente ; rien pour la carte racine | rien | rien |
| `lane`, `step`, `pain_point` | numéro de son code | rien | rien |
| `flow` | numéro de son étape source | numéro de son étape cible | rien |
| `sheet` | numéro de son étape | rien | rien |
| `document` | numéro de son étape | rien | son sens ; son nom après `TextRules.Clean` |
| `use` | numéro de l'étape qui produit le document | numéro de l'étape qui consomme | le sens du document (une sortie en pratique) ; le nom du document, nettoyé |

**Un côté** (`Before` vide pour un ajout, `After` vide pour un retrait) : `Code`, le code tel que ce côté l'écrit, avec
son préfixe, pour l'affichage ; `TargetCode`, de même pour l'étape cible d'une flèche et l'étape qui consomme d'un
usage ; `Step`, le numéro de l'étape qui porte l'objet de ce côté (pour un usage, l'étape qui consomme ; rien pour un
irritant du projet) ; `Map`, la carte qui montre l'objet de ce côté (`MapRef(null)` pour la carte racine ; rien pour le
projet et pour un irritant sans étape) ; `Rank`, pour un document ou un usage, le rang du document parmi ses homonymes
de ce côté, à partir de 1 ; `Text`, le texte d'origine de ce côté, tel quel (libellé, nom, description ; pour une
fiche, le libellé de son étape, jamais un texte de la fiche ; `""` pour une flèche sans libellé).
Selon l'objet (`Differences\StateDifferences.Structure.cs`, `Differences\StateScope.cs`) : **le projet** n'a ni `Code`,
ni `Step`, ni `Map`, son nom seul est dans `Text` ; **une carte détaillée** a pour `Code` et `Step` le code et le numéro
de son étape parente, et pour `Map` la carte où cette étape est dessinée ; **la carte racine** n'a ni `Code` ni `Step`,
et `Map` vaut `MapRef(null)` ; **un couloir et une flèche** n'ont pas de `Step` (une flèche a `Code` et `TargetCode`,
les codes de ses deux étapes). Essais `StateStructureResultTests.The_work_time_of_the_project_is_a_change` et
`A_map_renamed_or_summarised_again_is_changed`, `StateStructureTests.A_renamed_lane_is_one_change_and_no_step_changes`
et `A_flow_reversed_or_reconnected_is_removed_and_added`.

**Champs de `Fields`** (seulement pour `Changed`) : la table du point 5, dans cet ordre ; pour une fiche, les noms que
rend `SheetContent.Differences`, dans l'ordre de la fiche, `rules` en dernier.

**Bornes et garanties.**

- `Changes` : 2 000 au plus, dans l'ordre fixe du point 9 ; `Counts` toujours entier (seulement les couples non nuls,
  dans l'ordre genre puis nature) ; `Truncated` le dit ; `IsEmpty` vaut « aucun compte ».
- `TextsNotCompared` : le nombre de textes traduits laissés de côté parce que la langue d'origine de l'objet diffère ;
  une fiche n'y entre jamais. `BeforeLanguage`, `AfterLanguage` : les langues d'origine des deux projets.
- **Aucun identifiant** dans le résultat. Une carte de l'un ou l'autre côté s'obtient par sa désignation ; l'application
  bâtit sa vue par le constructeur de vue existant, sur l'espace de ce côté. Un élément d'une vue se reconnaît par le
  numéro de son code, que l'API donne à côté du code (lot 2), jamais par son identifiant, qui change à chaque
  reconstruction d'un contenu figé. `MapOf` et `RefOf` relisent le périmètre de l'état à chaque appel, de l'ordre d'une
  comparaison entière sur un grand projet : un appelant qui résout plus d'une carte d'un état prend `StateMaps.Of(état)`
  une fois par état et par requête, et l'interroge ; il rend exactement ce que rendent `MapOf` et `RefOf`. L'index suit
  l'état tel qu'il était quand il a été bâti. Deux cartes d'une même désignation (un numéro d'étape en double) : la
  première par le code de son étape parente, puis par son nom.
- Le rôle seul décide de la fiche lue, des deux côtés, pour la liste comme pour les indicateurs : le brouillon pour un
  animateur, la dernière version validée pour les autres ; d'un brouillon, un lecteur ou un contributeur ne voit rien
  (ni changement, ni texte, ni compte). Un contenu vide n'est pas une fiche ; la fiche d'une étape ajoutée ou retirée a
  sa propre ligne.
- **Écart d'indicateurs.** `Indicators(avant, après, rôle)` rend les douze `IndicatorChange` dans l'ordre de
  `IndicatorComparison.Indicators`, recalculés des deux côtés par `StreamFacts.IndicatorsOf(état, rôle)` : les mêmes
  règles et le même rôle des deux côtés, celui de la personne qui regarde ; les fiches lues comme la liste les lit.
  Aucune photo ni aucune valeur gardée par un jalon n'y entre : un écart ne laisse jamais deviner un brouillon à qui ne
  le voit pas. `Gain` vaut après moins avant ; `GainShare` vaut le gain divisé par la valeur absolue d'avant (rien si
  elle est nulle) : **la part est relative à l'avant, et n'est donc pas symétrique** quand on échange les côtés.
  Trois formes de « rien » : un indicateur connu qui ne bouge pas a `Before = After`, `Gain = 0`, `GainShare = 0`
  (rien si `Before = 0`) et `Better` rien ; inconnu des deux côtés, `Before`, `After`, `Gain`, `GainShare` et `Better`
  sont tous rien ; inconnu d'un seul côté, la valeur connue est rendue de son côté et `Gain`, `GainShare`, `Better`
  sont rien. `Better` rien ne dit donc pas seul « inchangé » : **l'écran lit `Gain`, pas le sens** (0 : inchangé ;
  rien avec une valeur d'un côté : non comparable ; rien des deux côtés : inconnu). L'écart n'est pas celui du volet
  Analyse d'un contributeur, qui voit son brouillon. L'appel recalcule le flux de valeur des deux côtés : à garder hors
  de toute boucle, et à ne pas refaire pour un simple changement de carte affichée. Une requête qui montre la liste et
  l'écart appelle `Of` puis `Indicators`.
- Symétrie : échanger les deux états échange `Added` et `Removed`, `Before` et `After`, et garde l'ordre de la liste.
- Marquer une carte : « Avant » marque les changements dont `Before.Map` est cette carte (retirés et modifiés) ;
  « Après » ceux dont `After.Map` l'est (ajoutés et modifiés). Une étape est touchée par un changement dont `Step` est
  son numéro. Le changement d'une carte détaillée (nom, résumé) se marque donc sur la carte du dessus et touche son
  étape parente ; sur la carte détaillée elle-même, l'écran le retrouve par sa clé (`Number` égale le `ParentStep` de
  sa `MapRef`). Une flèche ne touche ni son départ ni son arrivée, faute de `Step` (`StateDifferences.Structure.cs`).
- « Avant et après » d'un état cible : la même fonction, entre le contenu du jalon que rend `MilestoneRules.OriginOf` et
  l'état actuel, avec le rôle de la personne qui présente ; sans jalon d'origine, rien n'est proposé.

## Révision (3.6, lot 13, ADR 161)

- **Points 3, 5 et 7.** Une fiche, un document ou un irritant écrit dans deux langues d'origine : ses textes ne sont plus
  comparés, comme ceux des autres objets traduits ; ses autres champs le restent. Un document s'apparie d'une langue à
  l'autre.
- Les notes, les pièces jointes et les marques « à vérifier » ne sont pas comparées.
