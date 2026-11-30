<!-- 123-corrections-du-registre-coeur-3-5.md -->
<!-- The corrections of the register and of the audit in the closed core (3.5, lot 1, part F): one point per correction, each with its reason, what was set aside, the limits said plainly (fault (1) of F-79 not done, the loop sites not taken up), and what the lots 2 and 3 take over; revises the ADR 082, 085, 100, 113 and 116 and the arbitration AR-117 -->

# 123 - Les corrections du registre dans le cœur, 3.5

Statut : acceptée le 28/11/2026 (3.5, lot 1, partie F). Rassemble les points du registre (`docs\a-peaufiner.md` (non publié)) et les
constats de l'audit de la 3.5 que le lot 1 corrige dans le cœur fermé, où seul ce lot écrit. Révise les ADR 082 (les
niveaux d'une proposition), 085 (le flux de valeur), 100 (la langue d'origine), 113 (le projet en PDF), 116 (l'état
d'un irritant) et l'arbitrage AR-117 ; les révisions sont écrites dans ces fichiers à la clôture du lot. F-45 est
l'ADR 122, l'écriture canonique l'ADR 124.

## Contexte

Chaque point ci-dessous a été relevé par le registre ou par l'audit, et vérifié dans le code de la 3.4 ; chaque
correction commence par l'essai rouge qui prouve le défaut. Une règle dont l'essai n'est pas rouge au départ n'est pas
codée, et le compte rendu de sa tâche le dit. Aucune signature publique ne change : le cœur ne gagne que des membres.

## Décision

1. **F-74 : l'aperçu d'un détail nouveau dit ce que l'application fera.** Sur le scénario de l'essai existant, l'aperçu
   annonce cinq flèches ajoutées et une supprimée, l'application en ajoute deux et en supprime deux. Quatre règles, pour
   un détail nouveau `N` dont les étapes sont aujourd'hui sur la carte `H` : chaque couloir voulu de `N` est annoncé
   ajouté (R1) ; une flèche voulue de `N` entre deux étapes qui y arrivent, déjà reliées dans le même sens sur `H`, est
   comparée comme une flèche gardée, par le texte même de la comparaison des flèches (R2) ; une flèche de `H` entre deux
   étapes qui arrivent dans `N`, que `N` ne veut pas, est annoncée supprimée (R3) ; une flèche entre deux étapes qui
   descendent sous deux étapes nouvelles différentes, ou à deux profondeurs, est annoncée supprimée (R4). La comparaison
   reçoit une table « étape qui descend, rang de l'étape nouvelle qui la reçoit » ; l'application lui passe une table
   vide, comme aujourd'hui un ensemble vide : son comportement ne change pas. Raison : un aperçu qui ne dit pas ce que
   « Appliquer » fera ne sert pas à décider. Révise l'ADR 082.
2. **F-75 : une proposition stationne ses étapes comme le reste du cœur.** `PlaceKeptSteps` passe par
   `SelectionChecks.Park` au lieu de `MoveStep`, borné à la colonne 10 000 ; la seconde boucle reste. Une proposition qui
   ne fait que renommer n'est plus refusée sur une carte dont une étape est en dernière colonne. Deux refus restent,
   justes : une colonne voulue hors bornes, un bloc poussé au-delà de la colonne 10 000. Raison : une seule façon de
   stationner dans le cœur. Révise l'ADR 082.
3. **F-132 : la carte qui porte le texte suit la traduction saisie.** Une règle unique, `TranslationRules.Mirror`, sert
   l'import du classeur (à la place de sa méthode privée) et la traduction saisie d'un objet vivant. Cartes visées : la
   carte racine pour le projet, le détail vivant pour une étape, filtrées par « la carte porte le texte » ; rien n'est
   écrit si la carte ne peut pas recevoir de traduction dans cette langue ; le texte est écrit avec la source reçue (une
   saisie reporte une saisie) ; une suppression est reportée ; la règle dit si une carte a changé. Raison : une étape
   et la carte détaillée qui porte son libellé ne doivent pas montrer deux textes différents dans la même langue. Révise l'ADR 100
   (point 4, « ce qui suit un autre texte le suit encore »).
4. **F-143 et B-5 : l'import de traductions compte ce qui a changé.** `TranslationImportResult.Written` compte les
   traductions dont l'écriture, ou le report sur une carte, a changé quelque chose ; `Unchanged` s'ajoute ;
   `Written + Unchanged` est l'ancien nombre, `Written` nul veut dire « rien n'a changé ». Une ligne qui porte deux
   langues protégées n'est comptée qu'une fois. La clé des fautes d'un fichier non valide est une constante du cœur,
   `TranslationImport.ErrorsDetail`. Raison : rejouer le même fichier annonçait encore N traductions enregistrées.
5. **F-223 : les cartes d'un même niveau dans l'ordre de lecture (la voie large).** `Subtree` parcourt les étapes d'une
   carte par `ReadingOrder` au lieu de l'ordre où l'espace de travail les garde, qui est celui où la base rend les
   lignes. Une ligne change ; aucune signature ; `SubMapSubtrees` suit. Le plan d'actions, la recherche, les
   commentaires donnés au classeur et à l'assistant, les textes d'une traduction par l'assistant et la numérotation des
   relais suivent l'ordre de lecture. Raison : un seul ordre des cartes dans tout le produit, celui que la personne lit.
   Révise l'ADR 113 (point 5 : l'écart d'ordre entre les cartes et le plan disparaît).
6. **F-225 et B-6 : une seule définition de l'étape vivante sur une carte vivante.** `ProjectWorkspace.LiveStepOnLiveMap`
   est écrite à côté de `LiveStepOfMap` ; `PainPointRules.CarriedBy` et `SheetQueries.ReadableStep` s'y ramènent, la
   méthode privée `IsLive` disparaît ; les invariants de structure ne sont pas touchés. Un irritant signalé sur une étape
   vivante d'une carte supprimée n'est plus trouvé. Raison : une règle écrite trois fois finit par diverger, et l'avait
   fait. Révise l'ADR 116 (sa révision R10 lit la définition de l'application, qui sera retirée au lot 2).
7. **F-79 : le flux de valeur, quatre corrections et une mesure.** (2) le délai parcourt une composante de la fin vers
   le début, puisqu'il dépend des étapes suivantes ; (3) les parts du délai ne sont pas calculées quand le délai à
   l'entrée est inconnu ; (5) une décision ou une passerelle inclusive lit sa part dès une sortie, et non dès deux ; (4)
   si le partage des relais change encore à la dernière passe, la part des étapes qui changent devient inconnue, sans
   chercher à faire converger. Les essais de mesure sont écrits d'abord, sur le code de la 3.4 (45 étapes à 99 %
   convergent, 52 sont dites à tort sans sortie), puis mis à jour après (2). Effet visible de (5) : sur une décision à une
   seule sortie dont la part saisie n'est pas 100 %, le délai devient « inconnu » au lieu d'un nombre compté à 100 %,
   comme le débit l'est déjà. Raison : un nombre faux est pire qu'un inconnu, que le produit montre déjà comme tel.
   Ajout du 28/11/2026 : ce qui était laissé, des parts qui ne font pas le délai sur une boucle de passerelles
   inclusives (1 h de parts pour 2 h de délai, la sortie qui reboucle suivie à reste égal), est fermé : à reste égal la
   sortie qui avance passe avant celle qui reboucle, et des parts qui ne font pas le délai à 1e-6 près (relatif) sont
   rendues inconnues, quelle qu'en soit la cause, dont deux sorties qui rebouclent toutes deux.
   **La tolérance, et son calcul.** L'écart est mesuré relativement au délai (au moins une heure), comme le critère des
   passes (`StreamAnalysis`, constante `AddsUp`). Chaque part et le délai sont résolus à part, une boucle jusqu'à ce
   qu'une passe ne les change plus que de 1e-12 en relatif : il reste au plus environ 1e-12 / (1 - r) d'écart pour une
   boucle qui garde la part r. Une boucle ne converge dans la borne de 100 000 passes que pour 1 / (1 - r) sous environ
   4 000 ; les cinq valeurs manquent donc de 2e-8 au plus, et 1e-6 garde une marge de cinquante. Une part perdue en
   route manque de sa valeur entière (le défaut corrigé : 50 %). Mesuré sur des boucles longues à 99 % et 99,9 % : de
   2,3e-13 à 3,6e-12, donc une tolérance de 1e-12 aurait rendu inconnues des parts justes.
   **À égalité exacte de reste entre deux sorties qui rebouclent toutes deux** (ou dont aucune ne reboucle), les parts
   suivent la première dans l'ordre de lecture (`StreamPaths`) : un choix stable entre deux chemins également longs ;
   si elles ne font pas le délai, la tolérance les rend inconnues. Le délai lui-même ne change pas d'un bit : deux
   branches de même valeur exacte donnent le même nombre.
   Révise l'ADR 085.
8. **P0-C5 : la purge ne prend plus le reliquat d'une remontée ouverte.** Un lot échu dont la portée, complétée par
   cascade, atteint une remontée encore ouverte n'est pas purgé tant qu'elle est ouverte, quel que soit le chemin (un
   couloir aujourd'hui). `PurgeScope.ReachesOpenFrame` le dit ; `PurgePlanner.Expired` calcule la portée de tous les lots
   candidats une fois et, seulement si elle atteint un cadre ouvert, contrôle chaque lot à part (la portée de plusieurs
   lots est l'union des portées de chacun : le contrôle lot par lot est exact). `DissolutionGuards.IsBatchProtected`
   n'est pas touché : une seconde règle pour la même chose serait de trop. **Un essai existant est récrit exprès**
   (`PurgeCascadeTests`, l'étape purgée par son couloir qui emportait son cadre) avec ses lignes de couverture :
   il affirmait un choix documenté que l'on inverse, parce qu'il fait perdre des données sans message. Ce n'est pas un
   essai affaibli : la preuve de la cascade est gardée, cadre fermé.
   Complété le 28/11/2026, après relecture : tant qu'une remontée est ouverte, rien de ce qu'elle a posé ou déplacé ne
   quitte la corbeille. Un lot attend si son plan supprimerait ou modifierait la remontée ou son étape remontée, une
   étape du cadre (par son lot, son couloir, sa carte ou une étape parente, à un ou plusieurs niveaux), une flèche ou un
   couloir créés par la remontée (`DissolutionObject`), ou un usage du reliquat (supprimé avec son document, ou privé
   de son irritant). Chaque lot est jugé seul ; une fois le cadre fermé, le même lot part ; seul le projet entier
   emporte un cadre ouvert. Aucune règle du cadre ne lit une étape du cadre supprimée : la retenir sert à ce que la
   personne puisse encore la restaurer, et à ce que la règle tienne en une phrase. **Un second essai est inversé
   exprès** (`PurgeMutantGuardTests`, l'étape du cadre purgée avec son propre lot, cadre ouvert) : sa preuve, la ligne
   du cadre qui part avant l'étape, est gardée cadre fermé.

   **La garde telle qu'elle est** (`PurgeScope.ReachesOpenFrame`) : pour chaque cadre ouvert, le lot attend si sa
   portée, complétée par la cascade, contient le cadre, une étape du cadre (`DissolutionStep`), une flèche ou un
   couloir créés par le cadre (`DissolutionObject`), ou si son plan supprime ou détache un usage porté par l'étape
   remontée (son document ou son irritant est pris : `SweptDocuments` et `SweptPainPoints`, les mêmes méthodes que le
   plan). Le projet entier reste le seul cas qui emporte un cadre ouvert.

   **Chaque lot peut être jugé seul : la preuve.** Chaque règle de la cascade (`PurgeScope.Complete`) n'a qu'un
   antécédent : une étape entre par sa carte ou par son couloir, une carte par son étape parente, un couloir par sa
   carte, une flèche par sa carte ou l'une de ses étapes, une remontée par sa carte ou son étape. La fermeture de la
   réunion de plusieurs lots est donc la réunion de leurs fermetures. Et chaque condition de la garde teste
   l'appartenance d'un seul élément (une étape, une flèche, un couloir, un document, un irritant) à la portée : elle est
   vraie pour plusieurs lots si et seulement si elle l'est pour l'un d'eux. Le tri lot par lot de
   `PurgePlanner.Expired` est exact, et un lot retenu ne retient pas les autres.

   **Deux cadres.** Deux cadres ouverts qui se retiennent ne s'interbloquent pas : terminer un cadre ne dépend d'aucun
   autre, et chaque lot retenu part une fois son cadre fermé. Un cadre fermé, retenu puis rouvert reste sûr : rouvert,
   il retient de nouveau ce qu'il a posé. Aucun lot n'attend pour toujours tant que la carte du cadre est vivante, ce
   que `DeleteMaps` garantit.

   **La branche des lignes de cadre d'`AddDissolutions`** (la ligne d'une étape purgée dans un cadre laissé hors du
   plan, `Steps.Contains(item.StepId)`) est vivante : le lot d'un cadre fermé peut attendre à cause d'un autre cadre
   alors que le lot d'une de ses étapes part, et la ligne doit partir avant l'étape (clé étrangère
   `FK_dissolution_step_step`). Premier chemin, que les opérations produisent : une flèche créée par un cadre rouvert
   depuis est passée dans le lot du cadre fermé (`The_frame_step_of_a_closed_frame_whose_batch_waits_goes_before_its_step`).
   Second chemin : un document de l'étape remontée d'un cadre fermé dont un usage est dans le reliquat d'un autre cadre,
   ouvert (`The_frame_step_of_a_closed_frame_that_waits_for_a_usage_of_an_open_remainder_goes_before_its_step`). Les
   opérations du cœur ne laissent jamais un document sur l'étape remontée d'un cadre fermé (« Terminer » le range,
   le ramener rouvre le cadre) : l'essai ferme le cadre à la main, et ce chemin ne vaut que pour un état que le cœur
   n'écrit pas. Les deux essais tombent sans la branche.
9. **P1-C6 : au remplacement, la plus stricte des deux classifications.** `Values\ClassificationOrder` écrit l'ordre
   (interne, confidentiel, strictement confidentiel), jamais celui de l'énumération ; un essai exige qu'il nomme chaque
   membre. `ImportedProjects.ClassificationAfter` rend la classification remplacée, celle du paquet, celle qui est
   gardée et si elle a changé ; `KeepClassification` garde sa signature et prend la règle. Au remplacement d'un projet
   par un paquet, la classification ne peut que monter (`ReplacementClassificationRoutesTests`) ; elle se change
   ensuite, dans les deux sens, par la route de la classification (`PUT /api/projects/{id}/classification`,
   `ChangeClassificationCommand`), ouverte à l'animateur et à l'administrateur (`RightsMatrixTests`, droit animateur,
   que l'administrateur passe aussi), et chaque geste, à la baisse comme à la hausse, est tracé à l'audit avec son
   genre et les deux niveaux, sans autre texte du projet (`ProjectRoutesTests`,
   `A_classification_lowered_then_raised_by_the_route_is_audited_each_time_with_its_kind_and_both_levels_only`).
   Raison : remplacer un projet ne doit jamais l'abaisser (la raison de AR-117 tient), ni garder « interne » un contenu
   que son paquet dit plus strict. **Révise AR-117** : le choix (c),
   « la plus haute des deux », écarté parce qu'il changeait un projet sans qu'on le demande, est retenu, avec ce qui
   manquait : l'aperçu d'un remplacement rend les trois classifications, et un changement écrit un événement d'audit
   (lot 2). La classification n'est ainsi jamais relevée en silence.
10. **P1-C10 : les lectures en une passe, mesurées d'abord.** Trois sites simples sont repris : la couverture des
    traductions (un index des traductions par objet, bâti une fois), les marqueurs de documents des étapes et des
    flèches (deux index par appel, l'ordre d'entrée toujours donné par sa règle unique), les opérations d'une fiche à
    l'import (un regroupement avant la boucle). Les quatre autres (la visibilité des fiches, `Subtree`, l'import de
    traductions, la langue d'origine) sont d'abord mesurés, sur un projet fabriqué de 2 000 puis 5 000 étapes en trois
    langues ; un site n'est repris que s'il coûte plus de 50 ms par affichage d'une carte à 5 000 étapes (seuil
    proposé). Le site des fiches est repris par la partie des jalons, qui extrait la règle de visibilité. Raison : ne
    changer une lecture que là où la mesure dit qu'elle coûte. Aucune signature publique ne change.
11. **F-18 : la borne du compteur des codes.** `ReadableCode.MaxNumber` (999 999 999, la borne que son motif porte
    déjà) ; `ProjectWorkspace.NextCode` refuse quand le compteur l'a atteinte (`VALEUR_INVALIDE` sur `code`, aucun code
    d'erreur nouveau) ; le contrôle d'un paquet importé exige des compteurs entre 0 et la borne. Raison : un compteur à
    la borne faisait écrire un code à dix chiffres, puis un paquet que l'import refusait ; la vraie garde est l'import,
    la borne ne s'atteignant que par un paquet fabriqué.
12. **F-111 : les bornes de durée sur le résumé d'une fiche.** `SheetSummary` gagne `DurationMinMinutes` et
    `DurationMaxMinutes`, remplies dans le résumé de la vue d'une carte (`SheetVisibility.SummaryOf`) du brouillon pour
    qui le voit, de la dernière version pour les autres, sans second dégel (essais
    `SheetVisibilityTests.The_summary_carries_the_bounds_of_the_draft_for_who_sees_it` et
    `The_summary_carries_the_bounds_of_the_latest_version_for_the_others`). Les faits que lit le flux de valeur
    (`SheetVisibility.FactsOf`, par `FactsFor`) ne les portent pas : le flux ne s'en sert pas (`ValueStreams\StreamFacts.cs`).
    Raison : l'export d'un tableau doit pouvoir les lire dans la vue d'une carte, comme le délai.
13. **Les nombres finis d'une photo importée.** Les six valeurs d'une photo des indicateurs qui ne sont pas des parts
    doivent être finies, dans le champ existant `snapshot.counts`. Raison : défense en profondeur ; le lecteur du paquet
    refuse déjà un nombre non fini, le cœur laissait passer l'infini positif.
14. **F-191 : l'en-tête de `DocumentLocation`.** Il disait l'emplacement « never followed by the server », sans
    l'exception du mode Poste ; il dit désormais que le domaine ne le suit jamais et que seul l'hôte de bureau montre le
    dossier d'un chemin (annexe A 2.11, ADR 104).

## Écarté

- **F-223 par la voie étroite** (une lecture nouvelle dans l'ordre de lecture, à côté de `Subtree`, version 1 du
  cadrage) : deux ordres du même sous-arbre, et les appelants qui gardaient l'ancien restaient faux.
- **F-132 : réparer les cartes déjà désaccordées** : la règle vaut pour ce qui s'écrit désormais ; enregistrer de
  nouveau la même traduction ramène une carte restée en arrière. Les deux reports d'une proposition gardent leur règle.
- **F-79 (4) : faire converger le partage des relais** : un nombre faux devient inconnu, rien de plus ; une convergence
  forcée serait une estimation, que le flux de valeur s'interdit.
- **P0-C5 : une seconde garde dans `IsBatchProtected`** : la garde de la purge suffit seule.
- **P1-C6 : l'ordre de l'énumération** : un membre ajouté ou rangé autrement changerait la règle sans qu'on le voie.
- **P1-C10 : reprendre les sept sites sans mesure** : changer une lecture qui ne coûte rien, c'est risquer un écart pour
  rien.

## Limites

- **Le défaut (1) de F-79 n'est pas fait** : une fausse convergence à la première passe demande une règle de structure
  commune aux débits et au délai, qui n'est pas une correction de deux lignes. Il reste au registre. La borne d'une
  boucle reste aussi : à 99,99 %, le délai ne converge pas en 100 000 passes ; elle est écrite au registre et dans la
  révision de l'ADR 085.
- **Les sites de boucles non repris** : chacun des quatre sites mesurés qui reste sous le seuil est écrit « non fait »
  au registre, avec sa mesure. Le seuil de 50 ms est une proposition, à confirmer.
- Un lot peut rester à la corbeille aussi longtemps que la remontée qu'il atteint reste ouverte ; c'est déjà vrai du lot
  du cadre lui-même.
- Un remplacement qui relève la classification peut fermer l'assistant sur ce projet ; l'aperçu le dira (lot 2).
- F-74 : une règle dont l'essai n'est pas rouge au départ n'est pas codée ; une règle qui demanderait de retoucher un
  essai existant des propositions est laissée au registre.
- Les essais de l'application et de l'hôte dont l'ordre attendu change avec F-223, et l'essai du contrat de l'API que
  F-111 fait tomber, restent rouges jusqu'à leur reprise à l'intégration du lot 1 ou en tête du lot 2.

## Conséquences

- **Lot 2 (application, base, API).** F-143 : `written` compte ce qui a changé, `unchanged` s'ajoute à la réponse, le
  classeur des commentaires additionne les écritures réelles. P1-C6 : l'import lit `ClassificationAfter` ; quand la
  classification change, la commande de remplacement écrit un événement d'audit, comme un changement volontaire ;
  l'aperçu rend les trois classifications. P0-C5 : un essai de persistance, et la corbeille peut dire pourquoi un lot
  attend. F-111 et F-223 : le contrat généré de l'API est refait, les essais listés sont corrigés dans leur attendu.
  B-5 et B-6 : la clé des fautes du classeur des commentaires et la définition de l'étape vivante de l'application sont
  retirées au profit des membres du cœur.
- **Lot 3 (formats).** F-132 : le constructeur d'un `.pmap` crée la carte détaillée sans copier les traductions de son
  étape ; la ligne manquante et son essai sont à reprendre.
- **Lot 10 (interface, manuel).** Le message de l'import de traductions dans les dix-huit langues, et une phrase pour
  « rien n'a changé » ; la phrase du manuel qui dit l'écart d'ordre des cartes est retirée ; l'export d'un tableau lit
  les deux bornes de durée ; les notes de version disent l'ordre des cartes, le compte de l'import, la classification
  au remplacement et le reliquat d'une remontée gardé.
- Le paquet du cœur est refait une fois, après la relecture du lot, par le chef d'orchestre. Aucune dépendance, aucun
  appel sortant, aucun code d'erreur nouveau.

## Vérification

Essais du domaine, écrits d'abord et vus rouges, nommés par les tâches du lot : l'aperçu d'un détail nouveau
(`ProposalPreviewLevelsTests`, une règle par essai, puis une théorie qui compte les flèches ajoutées et supprimées) ; le
stationnement (`ProposalPlanTests`) ; le report d'une traduction saisie (`ManualMirrorTests`) ; le compte de l'import
(`TranslationImportTests`, l'essai du fichier rejoué récrit exprès) ; l'ordre du sous-arbre (`SubtreeOrderTests`) ;
l'étape vivante (`LiveStepTests`) ; le flux de valeur (`LoopConvergenceTests`, `RelayLoopTests`, `InclusiveLoopPartsTests`) ; la purge
(`PurgeCascadeTests`, essai inversé exprès, témoin de mutation) ; la classification (`ReplacedClassificationTests`) ; les
lectures en une passe (`TranslationCatalogTests`, `MapMarkersTests`, `LargeProjectReadTests`) ; la borne du compteur et
les nombres finis (`ImportedBoundsTests`) ; les bornes de durée (`SheetVisibilityTests`). Chaque point du registre est
écrit « fait en 3.5 » avec son essai, ou « non fait » avec sa raison et sa mesure, à la clôture du lot.
