<!-- 120-jalons-d-un-projet.md -->
<!-- The milestones of a project (3.5, lot 1, part D): a header in the closed core, versioned by its own version, carrying the mark of a frozen content kept beside the core and removed before it; two kinds, milestone and origin, the origin being the only test of before and after; 30 milestones and 100 MiB per project, two error codes; outside the operation log; loaded on demand; purge and import -->

# 120 - Les jalons d'un projet

Statut : acceptée le 28/11/2026 au cadrage du lot 1 de la 3.5 (partie D, choix D-01 à D-07, D-24 et D-27, repris sur
les décisions prises avec l'audit et sur les arbitrages du lot ; cadrage gardé hors du dépôt), écrite avant le code. Prolonge les ADR 095 (photos
des indicateurs et état cible), 011 et 051 (paquet `.topogenia`), 034 (purge par lots), 042 (gabarit de commande) et
100 (langue d'origine). La règle de comparaison de deux états est l'ADR 121.

## Contexte

- Un responsable qualité demande quelle version d'un processus est en vigueur, qui l'a posée, ce qui a changé depuis.
  La 3.4 garde beaucoup d'histoire (versions validées des fiches, journal des opérations, corbeille, sauvegardes, photos
  des indicateurs) mais aucune **version nommée du projet**.
- Le modèle le plus proche est la photo des indicateurs (`Model\SnapshotRecords.cs`, ADR 095) : un enregistrement
  versionné, audité à sa création, hors du journal. Mais c'est un mauvais patron pour un contenu lourd : aucune borne
  du nombre, aucun audit des suppressions, chargée à chaque commande.
- Le paquet `.topogenia` est le seul moyen complet d'écrire un projet ; son écriture est déterministe ; il ne porte ni
  identifiant, ni corbeille, ni journal. Le cœur ne peut ni lire du JSON hors d'un fichier, ni calculer une empreinte
  (`System.Security` lui est interdit) : un contenu figé lui est opaque.
- Un état cible est fait d'un export puis d'un import : identifiants neufs, codes de même numéro sous un autre préfixe,
  compteurs copiés. Après la copie, la source et l'état cible donnent les mêmes numéros à des objets différents ; la
  source continue de changer, peut être cachée, mise à la corbeille, purgée ou remplacée.
- Aucune clé étrangère de la base ne cascade, et le lanceur de commandes écrit les changements du cœur avant
  `WriteBesideAsync` (`Application\Commands\CommandRunner.cs`).

## Décision

1. **Un en-tête dans le cœur, le contenu à côté.** Le contenu figé d'un jalon est exactement ce qu'un export « sans les
   personnes » et sans les jalons écrit à cet instant. Interchange le fabrique et le relit ; l'application le range dans
   une table à côté du cœur, en texte lisible, **jamais** chargée avec l'espace de travail. Le cœur ne tient que
   l'en-tête et ses règles. Raison : le cœur ne sait pas lire ce contenu, et le charger à chaque commande coûterait sur
   chaque écriture du projet le poids de trente états passés.
2. **L'enregistrement `Milestone` (D-01)**, fichier `Model\MilestoneRecords.cs`, sur le patron de `SnapshotRecords.cs` :
   `Milestone(Id, ProjectId, Name, Note, Kind, ContentSha256, ContentBytes, CreatedAt, CreatedBy, UpdatedAt, UpdatedBy,
   Version)`, `IVersionedRecord` et `ICreationAudited`, clé bâtie dans le modèle, `RecordKey.Of("milestone", id)`.
   - **Versionné par sa propre version**, créé en version 1 : renommer et supprimer se contrôlent sur la version du
     jalon (`If-Match`, 409), sans heurter les autres écritures du projet. C'est le contrôle que l'ADR 006 donne à tout
     enregistrement, et l'essai du modèle l'exige de tout enregistrement qui n'est pas listé.
   - **Aucune collection dans l'enregistrement** (décision prise avec l'audit) : le modèle n'en porte aucune, et
     l'égalité d'un enregistrement qui en porterait une serait celle des références ; « mêmes valeurs, rien n'est
     écrit » ne tiendrait plus. Tous les champs sont simples.
   - `UpdatedAt` et `UpdatedBy` sont ceux du dernier renommage, écrits par la validation de l'espace de travail ; le
     format les porte, facultatifs, parce qu'un jalon jamais renommé n'en a pas.
   - Pas de version de format dans l'en-tête : elle va avec le contenu, dans sa table. Raison : seul Interchange lit
     le contenu, et l'en-tête du cœur n'a pas à connaître le format.
3. **L'empreinte et la taille du contenu (D-02).** `ContentSha256` (64 chiffres hexadécimaux minuscules) et
   `ContentBytes` (la somme des octets de la forme écrite du contenu, strictement positive) viennent d'Interchange, par
   un type `ContentMark(Sha256, Bytes)` et son `IsValid`. **Le cœur vérifie la forme de la marque, jamais le contenu.**
   Raisons : sans la taille dans l'en-tête, le cœur ne pourrait pas tenir la borne du volume ; sans l'empreinte, un
   import ne pourrait pas prouver que le contenu reçu est celui que l'en-tête nomme. Une marque mal formée est une faute
   de l'appelant (`ArgumentException`), pas une faute de saisie : elle vient du code, jamais d'une personne.
   **Ce que porte l'empreinte** (arbitrage du lot) : toujours les octets écrits et rangés, jamais un texte récrit à la
   lecture. Le contenu garde la version du format dans laquelle il a été écrit ; une conversion future le convertira à
   la lecture et son empreinte restera celle de ce qui est rangé. Le format (lot 3) dit sur quels octets elle porte.
4. **Deux genres (D-03)**, `MilestoneKind { Milestone, Origin }` dans `Values\ClosedLists.cs`, codes `milestone` et
   `origin`, ceux du format. Un `origin` au plus par projet, **jamais remplacé ni supprimé**, renommable.
   - Raison : le jalon d'origine est l'« avant » d'un état cible. S'il pouvait être supprimé ou remplacé, « avant et
     après » perdrait son sens ou montrerait un autre avant que celui de la création. Le renommer ne touche pas au
     contenu : c'est un libellé.
   - À la différence de la photo de référence d'un état cible, qu'« Actualiser la référence » remplace sur place
     (ADR 095), le jalon d'origine n'est jamais relu après sa pose : la référence garde son sens actuel, pour les seuls
     indicateurs du volet Analyse. Cet écart entre les deux « avant » est une limite écrite (voir plus bas), pas un
     défaut : relire le jalon d'origine lui ferait perdre ce qu'il garde, l'état de la création.
5. **L'origine, seul test de « avant et après ».** `MilestoneRules.OriginOf(workspace)` rend le jalon d'origine, ou
   rien. « Avant et après » se propose si et seulement s'il rend un jalon, que le projet nomme une source ou non ;
   jamais sur le lien vers la source (`project.baseline_project_id`). Raisons : la source peut avoir disparu, être
   cachée ou remplacée (identifiant neuf) ; ses compteurs ont été copiés, donc une comparaison avec elle apparierait
   des objets différents de même numéro ; le jalon d'origine vit dans la seule lignée de codes de l'état cible, et
   aucun droit sur la source n'est demandé. `SetOrigin` ne lit pas ce lien.
6. **Les règles `MilestoneRules`** (`Milestones\MilestoneRules.cs`, sur le patron de `Snapshots\SnapshotRules.cs`) :
   `Of` (les jalons dans l'ordre où ils ont été posés : date de création, puis identifiant), `OriginOf`, `EnsureRoom`,
   `Set`, `SetOrigin`, `Rename`, `Delete`. Nom de 100 caractères au plus, note de 1 000, par les règles de texte
   existantes (`CHAMP_OBLIGATOIRE`, `TEXTE_TROP_LONG`, `TEXTE_HTML_INTERDIT`, `VALEUR_INVALIDE`), comme le libellé
   d'une photo, sans règle de plus.
   - **Les textes sont vérifiés avant les bornes** : la personne corrige d'abord ce qu'elle a saisi, puis apprend
     qu'il faut supprimer un jalon. `SetOrigin` refuse un second `origin` (`VALEUR_INVALIDE` sur `kind`) avant les
     bornes.
   - `EnsureRoom` s'appelle **avant** de fabriquer le contenu : un contenu de plusieurs mégaoctets n'est pas écrit
     pour rien quand le projet a déjà trente jalons.
   - `Rename` change nom et note des deux genres, garde genre, empreinte, taille, date et auteur de création ; avec les
     mêmes valeurs, rien n'est écrit. `Delete` refuse le genre `origin` et **rend l'en-tête retiré** (point 10).
   - Un projet à la corbeille garde ses jalons : la corbeille se vide par la purge, qui les emporte (point 9).
7. **Les bornes (D-04)** : 30 jalons par projet, `origin` compris ; 104 857 600 octets (100 Mio) de forme écrite par
   projet, `origin` compris. Raisons : ce sont les bornes du plan de la 3.5, tenues telles quelles ; la mesure se fait
   en octets écrits, ceux que la base range, et pas en une estimation compressée ou resserrée (l'indentation seule
   multiplie la taille par près de deux) ; les sauvegardes automatiques multiplient ce poids sur le disque, et sans
   borne une base grandirait sans fin.
8. **Deux codes d'erreur (D-05)** : `ErrorCodes.MilestoneLimit = "JALONS_LIMITE"` (409, joker `max` = 30) et
   `ErrorCodes.MilestoneVolume = "JALONS_VOLUME"` (409), genre conflit. Leurs messages disent de supprimer un jalon pour
   en poser un autre. **Les deux clés entrent dans les dix-huit fichiers de messages de l'hôte dans la même fusion que
   les codes**, construite une fois. Raison : l'essai des messages exige l'égalité exacte dans les deux sens (tout code
   a un message, aucun message n'est sans code), et l'hôte se construit sur les sources du cœur : ni les codes d'abord,
   ni les messages d'abord ne seraient verts. Exception écrite à « le lot 1 ne touche que le cœur » : dix-huit fichiers
   de textes de l'hôte, aucun code.
9. **Chargement, purge, import (D-06, D-07).**
   - Les en-têtes se chargent **sur demande**, par un drapeau `WorkspaceContent.Milestones` (lot 2) compris dans `All`.
     Raisons : la plupart des commandes n'en ont pas besoin ; les deux purges chargent `All`, et un drapeau hors de
     `All` leur ferait oublier les jalons ; un groupe non chargé ne se distingue pas d'un groupe vide, donc toute règle
     qui lit `All<Milestone>()` écrit « the milestones must be loaded » et chaque consommateur a son essai.
   - **Purge** (`Trash\PurgeScope.cs`) : les en-têtes partent avec le projet entier, avant le projet, qui reste le
     dernier ; une purge de cartes les garde. Raison : la purge de l'en-tête n'était écrite nulle part, et un jalon
     appartient au projet, pas à une carte.
   - **Import** (`Projects\ImportedRecords.cs`) : un membre `Milestones` qui nomme le champ en faute
     (`milestone.name`, `milestone.project` pour un en-tête d'un autre projet, `milestone.note`, `milestone.kind` pour
     un genre hors de la liste ou pour un second `origin` (un seul nom pour les deux fautes de genre),
     `milestone.count` au-delà de 30, `milestone.content` pour une marque mal formée, `milestone.volume` ;
     `ImportedRecords.Milestones`, chaque nom une fois par `Faults.Check`). Raison : un paquet importé est vérifié en
     entier avant toute écriture. Le contenu figé est contrôlé par Interchange comme un paquet, reconstruit avec un
     résolveur qui refuse tout login ; le cœur ne contrôle que l'en-tête.
   - **Le lecteur d'un paquet contrôle l'empreinte du contenu de chaque jalon** : une empreinte fausse refuse le
     paquet, comme aujourd'hui une entrée dont l'empreinte du manifeste est fausse. Raison : l'en-tête importé nomme un
     contenu ; s'il en rangeait un autre, chaque comparaison avec ce jalon mentirait sans que rien ne le montre.
   - **La langue d'origine d'un contenu figé n'est jamais contrôlée** contre les langues de l'installation. Raison : un
     jalon garde un état passé, posé peut-être quand l'installation offrait d'autres langues ; un jalon ancien ne doit
     pas bloquer l'import d'un projet. La comparaison tient déjà une langue d'origine qui diffère (ADR 121).
10. **Le contenu part avant son en-tête (D-24).** Le contenu a une clé étrangère vers son jalon ; il est donc supprimé
    avant l'en-tête, à la purge comme à la suppression d'un jalon, sur le patron des commentaires de présentation (ils
    partent dans la tranche de l'objet qu'ils désignent), jamais sur celui des voix (la seule tranche du projet) : un
    en-tête peut partir dans n'importe quelle tranche. Le cœur expose pour cela, sans aucun type nouveau : (a) les
    en-têtes dans le plan de purge, donc dans chaque tranche qui les supprime ; (b) `ChangeSet.Removed<Milestone>()`,
    déjà public, pour toute commande.
    **Recommandation pour le lot 2, qui tranche** : le gabarit de commande, avec un crochet `EraseBesideAsync(changes,
    beside)`, vide par défaut, entre la validation de l'espace de travail et l'écriture, qui supprime le contenu de
    chaque `changes.Removed<Milestone>()`. Raisons : droit, verrou, contrôle de version, audit et version de structure
    restent dans le gabarit unique ; une commande écrite hors gabarit a déjà oublié un verrou (la création d'un état
    cible n'a que son unité de travail) ; l'ordre tient par construction pour toute commande, présente ou future, qui
    retire un jalon ; la même fonction de suppression sert à la purge. Coût : un appel de plus dans le chemin de toute
    commande.
11. **Hors du journal des opérations.** Ctrl+Z n'annule ni la pose, ni le renommage, ni la suppression d'un jalon,
    comme une photo ou le résumé d'une carte. C'est la commande qui l'écarte du journal, pas le cœur. Raison : défaire
    une pose ou une suppression reviendrait à effacer ou rendre un contenu lourd rangé hors du cœur, que le journal ne
    connaît pas. Chaque acte a son événement d'audit, sans le nom ni la note : l'audit dit l'acte, le texte saisi reste
    dans l'en-tête.
12. **L'état cible et ses jalons.** Créer un état cible ou dupliquer un projet n'emporte aucun jalon de la source. Le
    contenu du jalon d'origine vient d'un **second export, sans les personnes, de l'état cible lui-même**, juste après
    sa création, jamais des octets de la copie, qui porte les personnes. Un état cible créé avant la 3.5 n'a pas de
    jalon d'origine : « avant et après » n'y est pas proposé, et l'écran dit pourquoi et comment faire (créer de nouveau
    l'état cible depuis sa source). Raison : aucun repère sûr ne permettrait d'en reconstituer l'appariement.
13. **Aucun tiret cadratin (D-27)** dans le code, les essais, les textes et les documents de ces jalons : règle du
    porteur du projet, dans tout le produit.

## Écarté

- **Le patron de la photo pour le contenu** : ni borne, ni audit des suppressions, chargée à chaque commande.
- **Le contenu dans le cœur, ou une empreinte calculée par le cœur** : le JSON hors d'un fichier et `System.Security`
  lui sont interdits ; le contenu lui reste opaque, seule la forme de la marque se vérifie.
- **Une liste des jalons dans un enregistrement du projet** : une collection dans un enregistrement casse son égalité,
  et deux écritures sur deux jalons différents se heurteraient sur une seule version.
- **Une clé étrangère en cascade** : aucune ne cascade dans la base ; l'ordre de suppression reste une règle écrite et
  essayée, pas un effet de la base.
- **La purge sur le patron des voix** (contenu supprimé dans la seule tranche du projet) : l'en-tête peut partir dans
  une tranche plus tôt, et son écriture échouerait sur la clé étrangère.
- **Une commande hors gabarit pour supprimer un jalon** (recommandation, tranchée au lot 2) : droit, verrou et version
  à récrire à côté du gabarit, au risque d'en oublier un.
- **« Avant et après » sur le lien vers la source** : la source change, se cache, part, ou est remplacée ; ses numéros
  désignent d'autres objets que ceux de l'état cible.
- **Le contenu d'origine fait des octets de la copie** : elle porte les personnes.
- **Les jalons de la source copiés dans un état cible ou une duplication** : ils décrivent un autre projet.
- **La version du format dans l'en-tête** : le cœur n'a pas à connaître le format.
- **Les jalons dans Ctrl+Z** : le journal ne connaît pas le contenu rangé hors du cœur.
- **Un « avant et après » reconstitué pour un état cible d'avant la 3.5** : aucun repère sûr.

## Limites, dites à l'utilisateur

- Un contenu retiré du projet reste dans les jalons posés avant ; il en sort quand le jalon est supprimé.
- Supprimer un jalon ne réduit pas tout de suite le fichier de données.
- Un jalon rouvert en nouveau projet a pour seul auteur la personne qui l'ouvre (le contenu est sans les personnes).
- L'« avant » d'un état cible est l'état d'origine, daté, et non la source d'aujourd'hui. Le jalon d'origine n'est
  jamais relu après sa pose, alors que la référence du volet Analyse l'est (« Actualiser la référence ») : les deux
  peuvent donc s'écarter, et c'est voulu.

## Conséquences

- **Cœur (lot 1).** Types publics `Milestone`, `MilestoneKind`, `MilestoneRules`, `ContentMark` ; deux codes ; une ligne
  dans `PurgeScope.cs` (après celles des règles de la partie A), un membre dans `ImportedRecords.cs` (après celui des
  règles). Les dossiers de règles `Milestones` et `Differences` sont décrits dans `docs\architecture.md` ; `Projects`
  lit `Milestones`, jamais l'inverse.
- **Lot 2 (application, base, API).** Les 36 messages dans la fusion des codes. Table de l'en-tête : les colonnes de
  l'enregistrement, clé étrangère vers le projet sans cascade, index, jeton de version, contrôles (genre, longueurs,
  forme de l'empreinte, taille positive), un seul `origin` par projet. Table du contenu : identifiant du jalon (clé
  étrangère vers le jalon), version du format, texte ; jamais chargée avec l'espace de travail ; supprimée avant
  l'en-tête. Le drapeau `Milestones` dans `All`, un essai par consommateur (poser, renommer, supprimer, lister,
  comparer, exporter, les deux purges, créer un état cible). Poser, renommer, supprimer : animateur, dans le gabarit,
  hors du journal, audit sans nom ni note, le crochet si la recommandation est retenue ; lister : lecteur. État cible :
  aucun jalon de la source, puis le second export sans les personnes et `SetOrigin`.
- **Lot 3 (formats).** Le paquet 2.5 porte l'entrée `milestones.json`. `ContentBytes` est la somme des octets de la
  forme écrite ; le contenu s'écrit dans la version courante du format et n'est jamais récrit ; son code de projet est
  autonome et `baselineProject` en est omis ; il est reconstruit avec un résolveur qui refuse tout login. À l'import,
  l'empreinte est recalculée et comparée (une empreinte fausse refuse le paquet), puis l'en-tête passe par
  `ImportedRecords` ; la langue d'origine du contenu n'est pas contrôlée. Le format dit sur quels octets porte
  l'empreinte.
- **Lot 6 (interface).** Poser, renommer, supprimer et lister les jalons ; le jalon d'origine ne s'offre pas à la
  suppression ; « avant et après » seulement quand `OriginOf` rend un jalon, sinon l'écran dit pourquoi et comment
  faire ; les deux refus disent de supprimer un jalon.
- **Lot 8 (présentation).** « Avant et après » raconte le contenu du jalon d'origine puis l'état actuel, sous
  « Avant : état d'origine du … ».
- Aucune dépendance, aucun appel sortant, `connect-src 'self'` inchangé ; un paquet du cœur neuf pour la 3.5.

## Vérification

- Domaine, `Milestones\MilestoneRulesTests.cs` : le nom, la note, le genre et la marque gardés ; nom vide, trop long ou
  balisé refusé ; le trente et unième jalon refusé, `origin` compté ; le volume au-delà refusé ; les textes avant les
  bornes ; une marque mal formée est une faute de l'appelant ; un second `origin` refusé, aucun lien vers la source
  demandé ; renommer les deux genres en gardant le contenu, sans écriture avec les mêmes valeurs ; supprimer rend
  l'en-tête et refuse l'origine ; l'ensemble de changements nomme le jalon retiré ; un jalon inconnu est introuvable ;
  l'ordre de pose ; les codes des genres sont ceux du format.
- Domaine, `Trash\PurgeMilestonesTests.cs` (le projet entier part avec ses jalons, avant le projet ; une purge de
  cartes les garde, avec un témoin de mutation sur la ligne de purge) et `Projects\ImportedMilestonesTests.cs` (un cas
  par champ en faute ; trente jalons dont une origine gardés).
- Format (lot 3) : un paquet dont un jalon porte une empreinte fausse est refusé ; un jalon dont la langue d'origine
  n'est pas une langue de l'installation n'empêche pas l'import.
- Hôte : l'essai des messages vert après la fusion commune ; au lot 2, la suppression avec la clé étrangère active et
  un témoin de mutation (crochet retiré, la suppression échoue).

## Révision (28/11/2026, lot 2) : le contenu rangé document par document, le crochet sans `BesidePorts`

L'ADR 127 tranche pour le lot 2 : la table du contenu range **une ligne par document** (identifiant du jalon, nom de l'entrée, version du format, texte exact de l'écriture canonique du document), et non un texte par jalon (conséquences, lot 2 ; ADR 128, point 3) ; la recommandation du point 10 est retenue avec le crochet `EraseBesideAsync(changes, cancellationToken)`, sans `BesidePorts`, la commande qui retire un jalon tenant elle-même le magasin du contenu (ADR 127, point 4).

## Révision (3.6, lot 13, ADR 161)

- Un jalon cite aussi les images du projet, par leur empreinte : l'image n'entre ni dans son contenu figé, ni dans les
  100 Mio des jalons.
- Son contenu figé est de la version 2.5 ou 2.6 du format, selon ce qu'il porte.
