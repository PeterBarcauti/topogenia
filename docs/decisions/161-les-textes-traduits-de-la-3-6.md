<!-- 161-les-textes-traduits-de-la-3-6.md -->
<!-- What the single reopening of the closed core for the 3.6 changes (lot 13): a translation named by its object and its field, so that the sheets, their operations, the documents, the pain points, the notes, the names of tools and the description of the project are translated; what the reader of a validated version reads, kept by an append only deposit; the names of tools held once by the project; the notes and the attachments of a map; the change of the language of origin widened to all of it, and its refusal of two tools under one name -->

# 161 - Les textes traduits de la 3.6, le dépôt des versions validées, les outils, les notes et les pièces jointes

Statut : acceptée le 23/12/2026 au cadrage du lot 13 de la 3.6 (version 3 et son additif du même jour ; cadrage gardé
hors du dépôt). **Révise les ADR 100 (points 1, 3, 4 et 6), 120, 121 (points 3, 5 et 7), 127 (points 1, 4, 7 et 10),
128, 132 (point 1) et 148 (point 2)** ; prolonge les ADR 034 (purge par lots), 051 (paquet `.topogenia`), 054 et 105
(`.pmap`).

## Contexte

- Jusqu'à la 3.5, six types d'objets se traduisaient, chacun par un seul texte : le projet (son nom), la carte, le
  couloir, l'étape, la flèche et le résumé. Une fiche, ses opérations, un document, un irritant et la description du
  projet restaient dans leur langue. Dans une autre langue, on lisait donc la carte traduite et la fiche non traduite.
- Un lecteur lit la dernière version validée d'une fiche, un contenu figé. Traduire le seul brouillon ne lui aurait rien
  montré ; lui montrer la traduction du brouillon lui aurait montré un texte non validé.
- Le cœur fermé n'est rouvert qu'une fois avant la 3.6 : les notes et les pièces jointes d'une carte, demandées pour la
  même version, y entrent en même temps.

## Décision

1. **Une traduction est nommée par son objet et son champ.** La clé est (type, identifiant, champ, langue). S'ajoutent
   aux six types : la fiche (acteur, but, texte libre), l'opération (texte), le document (nom), l'irritant (description,
   action), la note (texte) et le nom d'outil ; le projet gagne sa description. `TranslationCatalog.Texts` reste la seule
   liste des textes à traduire : le classeur, la couverture, l'assistant et le changement de langue d'origine la lisent.
   - **Ne se traduisent pas** : l'emplacement d'un document, le responsable d'une action, la demande de clarification, le
     nom et la note d'un jalon, les codes, le glossaire. Les commentaires de présentation gardent leur modèle à eux
     (ADR 099).
   - **Bornes** : la traduction d'un champ nouveau peut dépasser de moitié la borne de son original
     (`TranslationRules.MaxLength`) ; les six types anciens gardent la leur.
   - **À revoir** : quand un original change, ses traductions automatiques tombent, ses traductions saisies restent et
     passent « à revoir » ; les réécrire, même à l'identique, lève la marque. La règle vaut pour tous les types.
   - **Une opération a un identifiant** : ses traductions la suivent quand le déroulé change d'ordre. Une ligne reçue sans
     identifiant est rapprochée d'une opération de même texte et de même outil (`OperationMatching`).
   - **Un acteur qui porte le nom du couloir de son étape** prend les traductions du couloir
     (`TranslationRules.FollowLane`) et n'est pas listé à part. Une saisie qui lui donne un autre texte que celui du
     couloir, ou qui supprime ce que le couloir lui donne, est refusée avant toute écriture (`VALEUR_INVALIDE`) : elle se
     fait sur le couloir. Un formulaire qui renvoie la valeur inchangée est admis.
   - **On ne traduit pas un texte vide** : une traduction saisie pour un champ dont l'original est vide est refusée
     (`VALEUR_INVALIDE`), car elle reviendrait confirmée avec le prochain texte écrit là. La supprimer reste permis.
2. **La version validée reste figée ; ce que lit son lecteur est déposé à côté** (`SheetDeposit`,
   `StepSheetVersionTranslation`).
   - Une version porte sa langue (`StepSheetVersion.SourceLanguage`), écrite à la validation et jamais changée.
   - Le lecteur lit, texte par texte : le figé s'il est dans la langue montrée ; sinon la traduction déposée ; sinon la
     traduction vivante, tant que le texte vivant est encore le figé, dans la même langue ; sinon le figé, annoncé dans la
     langue de la version.
   - Le dépôt est écrit avant ce qui ferait perdre une traduction : l'enregistrement d'une fiche, le départ d'un outil,
     le changement de langue d'origine. Il est en ajout seul, pour la dernière version validée, et part avec elle. Tant
     que rien n'est déposé, une traduction corrigée atteint le lecteur.
   - **La langue annoncée d'une fiche est celle du contenu lu**, jamais celle de la fiche vivante quand on lit une
     version : fiche d'une étape, fiche d'un reliquat, recherche, comparaison de deux états.
3. **Un nom d'outil appartient au projet** (`ProjectTool`), une fois quel que soit le nombre de fiches qui le citent.
   - Un seul découpage (`ToolSeparators` : virgule, point-virgule, retour à la ligne et leurs formes japonaises) et une
     seule comparaison (`ProjectTools.Comparer`, sans la casse) servent la fiche, le classeur, les deux formats et la
     langue d'origine.
   - `ProjectTools.Sync` crée les noms cités et retire ceux que plus rien ne cite, à l'enregistrement d'une fiche et à
     l'ouverture d'un fichier qui n'en porte pas.
   - Sa traduction vaut pour tout le projet : l'animateur seul la corrige ; un contributeur corrige celles des fiches
     qu'il remplit.
   - Un nom d'outil ou sa traduction qui contient un séparateur est refusé partout : à la saisie, à l'import d'un classeur
     ou d'un paquet, à la lecture d'un `.pmap` et au changement de langue d'origine.
4. **La langue d'origine change avec tous ces textes** (`OriginLanguage`).
   - Tous sont exigés (`TRADUCTION_INCOMPLETE`), puis échangés, après le dépôt. Une fiche sans texte à elle prend aussi la
     nouvelle langue.
   - **Deux outils de même traduction refusent le changement entier** : `OUTILS_TRADUCTION_DOUBLON` (409), avec les deux
     noms et la traduction. Les réunir empêcherait le retour vers l'ancienne langue. Une traduction plus longue que la
     borne de l'original le refuse aussi (`TEXTE_TROP_LONG`), comme une traduction d'outil qui contient un séparateur
     (`VALEUR_INVALIDE`).
   - Gardent leur langue : les versions validées, les objets à la corbeille (un nom d'outil, qui est au projet, change
     toujours), une carte racine au nom propre, le glossaire et ce qui ne se traduit pas.
5. **Une note** (`MapNote`) tient à une carte, une étape ou une flèche, une seule des trois ; sa place est un écart à cet
   objet, qu'elle suit donc. 2 000 caractères, 500 notes par carte (contrôlées à l'ajout), 2 000 par projet. L'animateur
   tient toutes les notes ; un contributeur en crée, et modifie ou supprime les siennes, sans les déplacer, les ordonner
   ni les rattacher ailleurs. Ses gestes n'entrent pas dans la pile d'annulation de la carte (`NoteRights`). **Une note
   qu'il supprime n'est donc pas reprise depuis l'application** : ni « Annuler », ni la corbeille de l'accueil, qui ne rend
   que des projets. L'écran des notes doit donc demander confirmation et dire que la suppression est définitive.
   - **La marque « à vérifier »** (`NeedsReview`) d'un couloir, d'une étape, d'une flèche ou d'une note est posée par une
     proposition (une photo de tableau, l'assistant) sur ce qu'elle écrit. Une personne l'enlève, par un geste ou en
     récrivant le texte (`ReviewMarks`). Elle n'entre ni dans l'empreinte d'une carte, ni dans la comparaison.
   - **Une annulation ne perd pas la note d'une autre personne** : quand annuler ou rétablir un geste retire l'objet que
     cette note tenait, elle passe dans l'en-tête de sa carte (ou de la première carte vivante au-dessus), marquée « à
     vérifier » (`UndoReplay`).
   - **Trois gestes recousent la carte derrière une étape** (`Stitcher.Apply`) : la couper puis la recoller sur la même
     carte, la supprimer, la couper vers une autre carte. Dans les trois, le raccord, c'est-à-dire la flèche qui relie ce
     que l'étape séparait, prend le libellé, ses traductions et la part des cas. **Les notes et la marque « à vérifier » ne
     suivent que dans le premier** (`Stitcher.Carry` et `Stitcher.Redraw`, appelés par lui seul). Dans les deux autres,
     elles partent à la corbeille avec leur flèche et en reviennent avec elle, comme les notes d'une flèche que rien ne
     remplace : supprimer une étape emporte ses notes et celles de ses flèches.
   - **Couper puis recoller sur la même carte : le raccord** prend les notes des flèches coupées, d'abord celles des
     flèches qui entraient dans le bloc, puis celles des flèches qui en sortaient, dans leur ordre. Une flèche remplacée
     par plusieurs raccords donne ses notes au premier. Il est « à vérifier » si l'une au moins des flèches qu'il remplace
     l'était.
   - **Recollée entre les deux mêmes étapes, la flèche retracée reprend ce que portait la flèche coupée** : son libellé
     avec ses traductions, dans la même langue, sa part des cas, sa marque « à vérifier », et ses notes si aucun raccord ne
     les a prises. En 3.5, au milieu d'une chaîne, le libellé de la flèche sortante se perdait, et au bout d'une chaîne
     celui de la seule flèche. Au milieu d'une chaîne, les notes de la flèche sortante restent avec celles de la flèche
     entrante.
   - **Deux flèches à libellé, une seule pour les remplacer** : rien n'est écrasé. Un raccord garde le libellé de la flèche
     qui entrait dans le bloc, ou, si le bloc avait plusieurs sorties, celui de chaque sortie. Une flèche retracée qui a
     déjà le libellé de la flèche que le collage vient de couper le garde. L'autre libellé reste à la corbeille, avec ses
     traductions, sur sa flèche ; l'annulation le ramène. La part des cas suit la même règle : une part déjà reprise n'est
     pas remplacée. La marque, elle, suit si l'une des deux flèches la portait.
   - **Limite : le tracé choisi à la main** (les côtés et le passage, ADR 091) n'est pas repris par une flèche retracée,
     parce qu'il n'a plus de sens après le nouveau tracé. Seuls suivent, par le raccord, les côtés posés sur les étapes qui
     n'ont pas bougé, comme en 3.5.
6. **Une pièce jointe** (`MapAttachment`) est un en-tête dans le cœur ; son contenu est rangé à côté, une fois par
   empreinte et par projet. 10 Mio par pièce, 20 pièces et 60 Mio par projet. Une image a 32 768 pixels de côté au plus :
   plus grande, elle est refusée. Un jalon cite le contenu par son empreinte (`MilestoneAttachment`) : l'image n'entre pas
   dans son contenu figé ni dans les 100 Mio des jalons.
7. **Les formats 2.6 et 1.7** ne sont écrits que si le contenu l'exige ; sinon le fichier reste lisible par la 3.5. Un
   nom d'outil ne l'exige que traduit : l'enregistrement d'une fiche le crée, et l'import le retrouve dans les fiches. Le
   `.topogenia` 2.6 porte tout, dépôts, marques « à revoir » et images compris. Le `.pmap` 1.7 ne porte ni image, ni
   source d'une traduction, ni marque « à revoir ».
   - **Un `.pmap` n'a qu'une langue, celle du projet** : un texte vu dans une autre langue y laisse sa place à sa
     traduction, une version validée tout entière, outils compris. La règle vaut pour ce que lit l'assistant, sans
     traduction à côté ; seule la fiche dont on range les notes garde ses mots (ADR 143). Une traduction plus longue que
     la borne de l'original n'en prend pas la place : le fichier serait refusé à l'ouverture.
   - Le détail des deux formats est dans les ADR 162 (`.topogenia` 2.6) et 163 (`.pmap` 1.7). La traduction d'un acteur
     qui copie celle de son couloir n'est pas écrite dans le premier, et l'est dans le second.

## Ce que cela révise

| ADR | Ce qui change |
|---|---|
| 100, points 1, 3, 4 et 6 | La liste des textes exigés et échangés (point 4 ci-dessus) ; voir sa section « Révision » |
| 120 | Un jalon cite aussi les images du projet (point 6) ; son contenu figé est de la version 2.5 ou 2.6 du format, selon ce qu'il porte |
| 121, points 3, 5 et 7 | Fiches, documents et irritants écrits dans deux langues d'origine : leurs textes ne sont plus comparés, comme les autres ; leurs autres champs le restent ; un document s'apparie d'une langue à l'autre. Les notes, les pièces jointes et les marques « à vérifier » ne sont pas comparées |
| 127, points 1, 4, 7 et 10 | Deux tables de plus : les images que cite un jalon (`milestone_attachment`) et leur contenu (`attachment_content`), effacé quand plus rien ne le cite ; l'export, l'import et l'ouverture les portent. Un jalon dont une image manque en base, ou n'y est plus celle de son empreinte, se compare encore, et son ouverture est refusée (`JALON_ILLISIBLE`) |
| 128 | Le format courant du paquet est la 2.6, avec son schéma et son maillon de conversion depuis la 2.5 |
| 132, point 1 | Les textes d'une fiche sont annoncés dans la langue du contenu lu, celle de la version pour qui lit une version |
| 148, point 2 | Une fiche, un document et un irritant se traduisent ; la vue d'une fiche annonce la langue du contenu lu |

## Conséquences

- **Changer la langue d'origine demande plus de traductions qu'en 3.5** : un projet dont les seuls libellés étaient
  traduits est refusé tant que ses fiches, ses documents et ses irritants ne le sont pas.
- **Une commande qui change un texte traduit doit charger les traductions** (`Command.Content`) : sans elles, le cœur ne
  voit rien à marquer « à revoir ». `TranslatedContentTests` le tient.
- Le contrat des erreurs gagne un code, et `messages.<langue>.json` sa phrase en dix-huit langues.
- Deux langues coexistent encore dans un projet : celle d'une version figée, et celle d'un objet qui sort de la corbeille
  après le changement.

## Alternatives écartées

- **Laisser la version validée dans sa seule langue** : le lecteur n'aurait jamais lu une fiche traduite.
- **Déposer les traductions dans l'enregistrement de la version** : le compte de l'application n'a pas le droit de mettre
  à jour cette table en mode Serveur, et une version ne change pas.
- **Traduire les outils fiche par fiche** : deux noms pour un même outil, et des regroupements faux.
- **Réunir deux outils de même traduction** au changement de langue d'origine : le retour ne saurait plus lequel était
  cité.
- **Attacher une traduction au rang d'une opération** : elle passerait à une autre opération à la première insertion.
- **Les images dans le `.pmap`** : ce fichier part aussi vers l'assistant, et son texte est borné à huit millions de
  caractères.

## Essais

- Domaine : `OriginLanguage*Tests`, `SheetDeposit*Tests`, `ProjectTools*Tests`, `ImportedToolNamesTests`.
- Échanges : `Format26RoundTripTests`, `LiveText26Tests`, `PmapToolNamesTests`, `PmapFileLanguageTests`,
  `PmapOneLanguageTests`.
- Application : `TranslatedContentTests`.
- Hôte : `OriginLanguageSheetRoutesTests`, `OriginLanguageKeptRoutesTests` (la version figée lue par un lecteur, dans
  chaque fichier qu'il reçoit et dans ce que reçoit l'assistant ; l'objet qui sort de la corbeille),
  `AssistantSheetNotesTests`, `DocumentTranslationRoutesTests`, `ActorFollowsLaneRoutesTests`, `ReopeningRoundTripTests`.

## Révision (24/12/2026, relecture indépendante des droits et des données)

**Une seule traduction par lots à la fois dans un projet.** La garde portait sur le couple (projet, langue) : dix-sept
langues lancées ensemble chargeaient dix-sept fois le même projet, et rien ne bornait la durée ni le nombre d'appels.

1. **Le projet entier est la garde.** Une seconde exécution, dans la même langue ou dans une autre, est refusée par le
   code existant `IA_TRADUCTION_EN_COURS`, avant tout chargement et tout appel au modèle. La phrase du code dit désormais
   « une seule à la fois par projet, quelle que soit la langue ». Les langues se traduisent l'une après l'autre : le
   cadrage ne demandait pas qu'elles le soient ensemble. `GET /api/maps/{id}/assistant/translations/run?language=` rend
   `{"under_way": true}` tant qu'une exécution du projet est en cours, quelle que soit la langue nommée dans la demande ;
   la réponse attend la fin de l'exécution quinze secondes au plus.
2. **Un budget par requête** (`TranslationRunBudget`) : 24 appels au plus pour un lot, ses moitiés et ses reprises
   comprises ; 500 appels et deux heures au plus pour une exécution. Un lot qui a dépensé ses appels rend ses textes non
   traduits au compte rendu, chacun avec sa raison, et l'exécution continue. Une exécution qui a dépensé les siens
   s'arrête en ordre, entre deux appels, avec l'échec `limited` et le détail `run_calls` ou `run_time` : tout lot écrit
   reste écrit, et relancer la même traduction demande les textes restants. Un appel parti n'est jamais coupé par le
   budget : sa réponse est écrite. La page dit chacune des deux raisons par sa propre phrase
   (`translations.run.limit_calls`, `translations.run.limit_time`) et propose « Reprendre » ; sans elles, `limited` se
   lisait comme un crédit épuisé chez le fournisseur.
3. **La coupure du client** arrête l'exécution : aucun nouvel appel ne part, le lot reçu finit de s'écrire, la garde se
   rend. Un droit retiré ou un projet mis à la corbeille entre deux lots est une fin nommée par son code de refus, et non
   une erreur interne au journal.
4. **La garde et le budget sont tenus en mémoire** par le processus : le mode Serveur n'a qu'un processus de travail
   (`docs/exploitation-serveur.md`, § 6.1).

**Les autres suites de la relecture.**

- **Les corps des routes** : le droit est demandé avant qu'un octet du corps soit lu (`GrantedBody`). Le classeur des
  traductions accepte 32 Mio, un lot collé 16 Mio, une reprise 4 Mio, sous la borne de `web.config`. Les routes du volet
  de l'assistant suivent la même règle : un échange et une consigne à copier, 40 Mio (64 auparavant, ADR 080) ; une
  réponse collée, 20 Mio ; l'aperçu et l'application d'une proposition, 16 Mio ; les photos d'un tableau, 32 Mio. Sur une
  carte, tout membre peut demander un échange : ce que l'animateur seul peut demander se sait à la pratique, écrite dans
  le corps, et se refuse donc après sa lecture.
- **Un export `.topogenia` lit un seul état** du projet : toutes ses lectures passent dans une transaction de lecture
  (`IReadSnapshot`), l'écriture du paquet et celle de l'audit restent dehors. Un contenu de pièce perdu ou abîmé dans la
  base est un conflit de cette base (`PIECE_JOINTE_ILLISIBLE`, `JALON_ILLISIBLE`, ADR 162), jamais « paquet invalide ».
- **Les noms d'outils d'un projet de la 3.5** sont donnés par la migration (`docs/modele-donnees.md`, § 6.39) : sans
  eux, aucune traduction d'outil n'était possible, et un changement de langue d'origine passait en laissant les outils
  derrière lui.
- Essais : `TranslationRunBudgetTests`, `BatchTranslationLimitsRoutesTests`, `BatchTranslationGuardRoutesTests`,
  `TranslationWorkbookBodyRoutesTests`, `AssistantPanelBodyRoutesTests`, `ExportOneStateRoutesTests`, `TargetStateMemoryTests`,
  `ProjectToolsMigrationTests`, `ToolNamesOfMigratedProjectsTests`.
