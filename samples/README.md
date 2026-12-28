<!-- README.md -->
<!-- Fictional sample projects shipped with the source: .topogenia packages and .pmap files -->

# Exemples

Projets **fictifs** d'exemple (spec 3.1) : paquets `.topogenia` et fichiers `.pmap`. Ils servent aux tests d'échange et
au projet d'exemple proposé au premier lancement en mode Poste. Aucune donnée réelle.

| Fichier | Contenu |
|---|---|
| `conges.topogenia` | Projet fictif « Demande de congés » (`CONGES`), exporté sans les personnes (option par défaut, AR-34) : carte racine à cinq couloirs, décision à deux sorties, macro-étape et son détail (losanges ET et OU inclusif, attente, automatisation en cours), sous-carte vide, remontée ouverte avec son reliquat, fiches (brouillon, validée deux fois, à préciser), documents et usages, irritants et leur historique, rôles RACI, traductions anglaises de tous les textes traduisibles (noms du projet, des cartes et des couloirs, étapes, flèches et, en 2.6, description, fiches, opérations, documents, irritants et leur action, noms d'outils, traductions déposées d'une version validée) ; en 2.3, résumés des cartes, classes de valeur, supports des documents, une fiche avec sa durée sur chaque tâche (délai, travail et part de valeur ajoutée connus) et une photo des indicateurs (« Avant l'atelier ») calculée par l'application sur le projet tel qu'il est (`SamplePackageTests` vérifie qu'elle le reste) ; en 3.6, un jalon « Avant l'atelier » qui fige le projet avant l'atelier : l'étape « Archiver le papier », aujourd'hui à la corbeille, y vit encore avec son couloir, sa flèche, sa fiche validée, son document et son irritant « Papier égaré » ouvert, clos depuis (`SampleMilestone`, ADR 156). Format : `docs/format-topogenia.md` |
| `leave.topogenia` | Le même projet écrit en anglais, « Leave request » (`LEAVE`), fiches, documents et irritants compris, avec ses traductions françaises, contenus des fiches compris : l'exemple proposé quand la langue de l'interface n'a pas d'exemple propre (ADR 088, ADR 145). Mêmes textes que les traductions de `conges` (`SampleProjectEnglish`) ; son jalon « Before the workshop » fige le même état d'avant, traductions françaises comprises |
| `kyuka.topogenia` | Le même projet écrit en japonais (`KYUKA`, code latin choisi avec l'exemple), fiches, documents et irritants compris, avec ses traductions anglaises, celles de `conges`, contenus des fiches compris : l'exemple proposé quand l'interface est en japonais (ADR 145). Textes japonais dans `SampleProjectJapanese`, de même forme que `SampleProjectEnglish` ; les adresses sont celles de `leave` ; son jalon fige le même état d'avant et porte le nom que son dictionnaire donne à « Avant l'atelier » |
| `minimal.pmap` | Demande d'achat : deux couloirs, quatre étapes, placement automatique (exemple de `docs/format-pmap.md`) |
| `cloture-mensuelle.pmap` | Clôture mensuelle des visites (`VIS`) : quatre couloirs, décision, sous-carte, RACI, traductions du projet, d'un couloir, d'une étape et des flèches, deux fiches (déroulé, sortie et son usage par l'étape suivante, irritant), incertitude. Format : `docs/format-pmap.md` (1.2) |
| `exemple.pmaps` | Collection de modèles fictive « Exemples fictifs » : les deux `.pmap` ci-dessus réunis, tels quels, dans une enveloppe `topogenia-collection` 1.0 ; elle suit le schéma `schemas/topogenia-collection-1.0.schema.json` et chaque élément celui de sa version. Format : `docs/format-collection.md` (ADR 114) |
| `demande-achat.pmap` | Demande d'achat fictive au format 1.6 : un référentiel de règles (numéros `ACH-001` et suivants) et des fiches qui les citent. Format : `docs/format-pmap.md`, schéma `schemas/pmap-1.6.schema.json` |
| `regles-achats.json` | Document de règles fictif du service des achats, au format `regles-1.0` : l'entrée du chargement d'un référentiel. Schéma : `schemas/regles-1.0.schema.json` |

`conges.topogenia`, `leave.topogenia` et `kyuka.topogenia`, en 2.6, sont les exports du projet de `tests/Topogenia.Interchange.Tests/Support/SampleProject.cs`,
écrit dans chaque langue de la table `SampleProjectLanguages` (la langue, le code du projet, la seconde langue, le
dictionnaire), ses contenus traduits par `SampleProject.Contents.cs` ; le test `SamplePackageTests` vérifie qu'ils sont à jour,
`SampleTranslationTests` qu'aucun texte n'y reste sans traduction dans la seconde langue. Après un changement du format, le réécrire en lançant ce test avec la
variable d'environnement `SAMPLES_WRITE=1`. Écrits au format 2.6, ces trois paquets s'ouvrent à partir de Topogenia 3.6 (une installation 3.5 embarque ses propres exemples en 2.5).

Les trois `.pmap` sont lus, ouverts et recopiés par `tests/Topogenia.Interchange.Tests/Pmap`. `minimal.pmap` et
`cloture-mensuelle.pmap`, en 1.2, suivent le schéma `schemas/pmap-1.2.schema.json` (`PmapDocumentationTests`) ;
`demande-achat.pmap`, en 1.6, est ouvert avec son référentiel (`PmapCollection16Tests`) et sert de document de départ aux
cas du `.pmap` 1.6 rejoués contre le lecteur (`tests/Topogenia.Interchange.Tests/Format/SchemaCasesTests.cs`). Les
paquets `.topogenia` du dépôt (ces trois exemples, et l'export de démonstration de `docs/recette/` (non publié), en 2.0) sont lus et
convertis au format courant par `Format25RoundTripTests`.
