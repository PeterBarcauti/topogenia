<!-- README.md -->
<!-- Fictional sample projects shipped with the source: .topogenia packages and .pmap files -->

# Exemples

Projets **fictifs** d'exemple (spec 3.1) : paquets `.topogenia` et fichiers `.pmap`. Ils servent aux tests d'échange et
au projet d'exemple proposé au premier lancement en mode Poste. Aucune donnée réelle.

| Fichier | Contenu |
|---|---|
| `conges.topogenia` | Projet fictif « Demande de congés » (`CONGES`), exporté sans les personnes (option par défaut, AR-34) : carte racine à cinq couloirs, décision à deux sorties, macro-étape et son détail (losanges ET et OU inclusif, attente, automatisation en cours), sous-carte vide, remontée ouverte avec son reliquat, fiches (brouillon, validée deux fois, à préciser), documents et usages, irritants et leur historique, rôles RACI, traductions anglaises de tous les textes traduisibles (noms du projet, des cartes et des couloirs, étapes, flèches) ; en 2.3, résumés des cartes, classes de valeur, supports des documents, une fiche avec sa durée sur chaque tâche (délai, travail et part de valeur ajoutée connus) et une photo des indicateurs (« Avant l'atelier ») calculée par l'application sur le projet tel qu'il est (`SamplePackageTests` vérifie qu'elle le reste). Format : `docs/format-topogenia.md` |
| `leave.topogenia` | Le même projet écrit en anglais, « Leave request » (`LEAVE`), fiches, documents et irritants compris, avec ses traductions françaises : l'exemple proposé quand l'interface n'est pas en français (ADR 088). Mêmes textes que les traductions de `conges` (`SampleProjectEnglish`) |
| `minimal.pmap` | Demande d'achat : deux couloirs, quatre étapes, placement automatique (exemple de `docs/format-pmap.md`) |
| `cloture-mensuelle.pmap` | Clôture mensuelle des visites (`VIS`) : quatre couloirs, décision, sous-carte, RACI, traductions du projet, d'un couloir, d'une étape et des flèches, deux fiches (déroulé, sortie et son usage par l'étape suivante, irritant), incertitude. Format : `docs/format-pmap.md` (1.2) |
| `exemple.pmaps` | Collection de modèles fictive « Exemples fictifs » : les deux `.pmap` ci-dessus réunis, tels quels, dans une enveloppe `topogenia-collection` 1.0 ; elle suit le schéma `schemas/topogenia-collection-1.0.schema.json` et chaque élément celui de sa version. Format : `docs/format-collection.md` (ADR 114) |
| `demande-achat.pmap` | Demande d'achat fictive au format 1.6 : un référentiel de règles (numéros `ACH-001` et suivants) et des fiches qui les citent. Format : `docs/format-pmap.md`, schéma `schemas/pmap-1.6.schema.json` |
| `regles-achats.json` | Document de règles fictif du service des achats, au format `regles-1.0` : l'entrée du chargement d'un référentiel. Schéma : `schemas/regles-1.0.schema.json` |

`conges.topogenia` et `leave.topogenia` sont les exports du projet de `tests/Topogenia.Interchange.Tests/Support/SampleProject.cs`
(écrit en français, ou en anglais) ; le test `SamplePackageTests` vérifie qu'ils sont à jour. Après un changement du format, le réécrire en lançant ce test avec la
variable d'environnement `SAMPLES_WRITE=1`.

Les trois `.pmap` sont lus, ouverts et recopiés par `tests/Topogenia.Interchange.Tests/Pmap`. `minimal.pmap` et
`cloture-mensuelle.pmap`, en 1.2, suivent le schéma `schemas/pmap-1.2.schema.json` (`PmapDocumentationTests`) ;
`demande-achat.pmap`, en 1.6, est ouvert avec son référentiel (`PmapCollection16Tests`) et sert de document de départ aux
cas du `.pmap` 1.6 rejoués contre le lecteur (`tests/Topogenia.Interchange.Tests/Format/SchemaCasesTests.cs`). Les
paquets `.topogenia` du dépôt (ces deux exemples, et l'export de démonstration de `docs/recette/` (non publié), en 2.0) sont lus et
convertis en 2.5 par `Format25RoundTripTests`.
