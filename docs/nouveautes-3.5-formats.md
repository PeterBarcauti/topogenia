<!-- nouveautes-3.5-formats.md -->
<!-- Ce qui change dans les fichiers de Topogenia avec la 3.5, pour qui produit ou lit un .pmap, un paquet .topogenia ou un document de règles : ce qui s'ajoute, ce qui est refusé, la compatibilité et sa limite acceptée -->

# Ce qui change dans les fichiers avec la 3.5

Cette page s'adresse à qui **produit** ou **lit** les fichiers de Topogenia sans passer par l'application : une
personne qui écrit un `.pmap` à la main, une IA à qui l'on fait traduire un processus, un outil qui lit un paquet ou qui
fournit des règles. Elle dit, en une page, ce que la 3.5 change, et renvoie au détail. Les descriptions complètes, qui
font foi, sont `format-pmap.md`, `format-topogenia.md` et `regles-1.0.md`, avec les schémas de `schemas/`.

**En bref.** La 3.5 ajoute deux choses aux fichiers : les **règles de gestion** du projet (leurs définitions, et les
numéros que citent les fiches) et les **jalons** (des états nommés du projet, figés). Elle publie exactement des règles
que la 3.4 appliquait déjà sans les avoir écrites (l'écriture canonique d'un paquet, la forme figée d'une version de
fiche), et cesse d'accepter quelques caractères invisibles qui font afficher autre chose que ce qui est écrit. Un fichier
qui n'emploie rien de tout cela s'écrit comme avant, et une 3.4 l'ouvre encore.

## 1. Les trois fichiers

| Fichier | Ce que c'est | 3.4 | 3.5 | Qui l'écrit | Description et schéma |
|---|---|---|---|---|---|
| `.pmap` | **Le fichier d'une carte**, léger : une carte, ses cartes détaillées, ses fiches, ses documents et ses irritants, en un document JSON | 1.5 | **1.6** | L'application (copie), une personne, une IA | `format-pmap.md`, `schemas/pmap-1.6.schema.json` |
| `.topogenia` | **Le projet entier**, sans perte : une archive ZIP d'entrées JSON avec un manifeste qui donne la taille et l'empreinte de chaque entrée | 2.4 | **2.5** | L'application seule | `format-topogenia.md`, `schemas/topogenia-package-2.5.schema.json` |
| Document de règles | **Ce qu'une source de règles produit**, et que Topogenia lit pour en tirer le référentiel d'un projet | (nouveau) | **`regles-1.0`**, contrat de lecture version 4 | La source (un service, un outil) | `regles-1.0.md`, `schemas/regles-1.0.schema.json` |

La collection de modèles `.pmaps` reste en 1.0, inchangée : elle porte des `.pmap` 1.1 et suivantes, donc aussi des 1.6
(`format-collection.md`). Les autres nouveautés de la 3.5 (déplacer l'extrémité d'une flèche, le projet en fichier
partagé, la présentation en vidéo, « avant et après », la visite guidée) **ne changent pas la forme des fichiers**.

## 2. Ce qui s'ajoute

### 2.1 Les règles de gestion

**La notion.** Une règle de gestion est une règle que l'entreprise applique : « au-delà d'un seuil, un achat demande trois
devis comparés ». Elle vit chez une source, qui la publie dans un **document de règles** (format `regles-1.0`). Un projet
charge ce document et en garde une copie, son **référentiel** : une définition par numéro (`ACH-001`). La fiche d'une
étape **cite** les numéros des règles que l'étape applique. Le référentiel reste celui de la source : un nouveau
chargement le remplace en entier, l'application ne le modifie jamais.

| Où | `.pmap` 1.6 | `.topogenia` 2.5 |
|---|---|---|
| Le référentiel | `rules`, à la racine du document | l'entrée `rules.json`, absente sans référentiel |
| Les numéros cités | `sheet.rules` de chaque fiche | `rules` de chaque fiche de `sheets.json`, absente quand la fiche n'en cite aucun ; et la clé `rules` de la forme figée d'une version validée |
| Les textes d'une règle | toujours par langue : `{ "fr": "...", "en": "..." }` | par langue, en liste `[{ "language", "text" }]`, dans l'ordre des codes sans tenir compte de la casse |

À savoir :

- **Un numéro n'a pas besoin d'exister dans le référentiel** : il s'affiche « Règle à définir ».
- **Les textes d'une règle sont ceux de la source, gardés tels quels** : jamais rognés, `<` et `>` permis, affichés en
  texte brut ; jamais de retour chariot.
- **L'adresse d'une règle** s'écrit en ASCII imprimable seulement, comme un URI de la RFC 3986 : `https://` en
  minuscules, un nom d'hôte ou une adresse IPv6 entre crochets, et **un hôte numérique sous sa forme de quatre nombres**
  (`https://192.0.2.7/r`), celle que le navigateur ouvrira. Le schéma ne sait pas dire cette dernière règle : le lecteur
  la vérifie, et refuse `https://1.2.3/r`, qu'un navigateur ouvre sur `1.2.0.3`. L'application n'ouvre jamais l'adresse
  d'elle-même.
- **Ce que chaque copie porte** : la copie d'un projet, le référentiel entier ; la copie d'une carte (image, BPMN, PDF),
  les règles qu'elle cite seulement, et pas de champ `rules` quand elle n'en cite aucune ; la vue BPMN, jamais le
  référentiel (`format-pmap.md`, section 12.3).
- **L'assistant de l'application ne reçoit ni le référentiel ni les numéros** : aucun numéro de règle ne part chez un
  fournisseur d'IA, et ses consignes restent sur le `.pmap` 1.5 et le paquet 2.4.
- **Le document de règles** fait 5 242 880 octets (5 Mio) au plus ; il est lu en entier, tout ou rien, et le moindre
  défaut le refuse en nommant la règle et le champ (`regles-1.0.md`).

### 2.2 Les jalons

**La notion.** Un jalon est une version nommée du projet : un nom, une note, une date, et tout le contenu du projet
**figé** à cet instant. On le pose pour comparer ensuite « avant et après », ou pour garder un état qu'on rouvrira en
nouveau projet. Un jalon est **un paquet dans le paquet** : son contenu est ce qu'un export sans les personnes écrit,
document par document.

- **Où** : seulement dans le paquet, l'entrée `milestones.json`, 30 jalons au plus. Un `.pmap` ne porte pas de jalon.
- **Son empreinte**, `contentSha256`, se calcule sur les octets de l'écriture canonique de chaque document du contenu ;
  **le lecteur la recalcule toujours**, et une empreinte fausse refuse le paquet entier.
- **Aucun login** dans un contenu figé, même dans un paquet avec les personnes : le schéma ne sait pas le dire, le lecteur
  le refuse. Le code du projet du contenu est le sien, jamais comparé au manifeste.
- **Un contenu figé n'est jamais récrit** : il garde sa version (`formatVersion`, `2.5`) et son empreinte pour toujours ;
  une version future le convertira en mémoire.
- **Un contenu de jalon passe les vérifications d'un paquet importé** (ses champs, puis sa structure) : un contenu que ces
  vérifications refusent refuse le paquet entier à l'import.
- 100 Mo (104 857 600 octets) de contenu figé au plus par projet, comptés en octets de l'écriture canonique.

### 2.3 Des règles publiées, que la 3.4 appliquait déjà

Ces règles ne changent la lecture d'aucun fichier ; elles permettent à un autre outil de refaire ce que fait
l'application.

- **L'écriture canonique** d'un paquet (`format-topogenia.md`, section 7) : la mise en forme, **une table d'échappement
  fixe** (13 plages nommées, publiée pour une machine dans `schemas/canonique/table-echappement.json`), les trois sortes de
  nombres et l'écriture d'un réel, les dates. Un vecteur d'essai est publié dans `schemas/canonique/` : l'écriture de
  `vecteur.json` fait 1 766 octets, de SHA-256 `b3335a0d3b261da571cb78020a5a936847b1a206257f2fd6fa2851118cb7c0f9`.
  La phrase publiée jusqu'ici (« seuls le guillemet, la barre oblique inverse et les caractères de contrôle étant
  échappés ») était fausse.
- **La forme figée d'une version validée de fiche** (`format-topogenia.md`, section 4.4.1) : un JSON compact, ses clés
  dans un ordre fixe, comparé par le lecteur sans tenir compte de la façon dont un caractère est échappé.
- **Le `$` d'un motif `^...$`** dans un schéma désigne la fin du texte, jamais la place avant un saut de ligne final
  (le sens d'ECMA-262) ; le validateur de l'application le lit ainsi pour toutes les versions.

### 2.4 L'empreinte de contenu d'un paquet

Une empreinte qui dit si le contenu d'un paquet a changé, sans dépendre de l'heure de l'export : le SHA-256 des lignes
`chemin sha256` du manifeste, lu tel qu'il est dans le fichier, avant toute conversion. Deux exports d'un projet inchangé
ont la même empreinte de contenu. Le projet en fichier partagé s'en sert (`format-topogenia.md`, section 2.1).

## 3. Ce qui est désormais refusé

**Les caractères refusés.** Trois sortes de caractères, invisibles à l'écran, changent ce qui s'affiche ou ne sont pas du
texte : les neuf caractères de sens d'écriture à état (`U+202A` à `U+202E`, `U+2066` à `U+2069`), les non-caractères
`U+FFFE` et `U+FFFF`, et les demi-substituts isolés. Ils arrivent par copier-coller (un chemin copié depuis les
propriétés d'un fichier commence par `U+202A`). Les marques `U+200E`, `U+200F` et les liants `U+200C`, `U+200D` restent
permis.

| Où | Règle |
|---|---|
| Une saisie dans l'application | retirés, jamais un refus |
| Un `.pmap` 1.5 ou antérieur, un paquet 2.4 ou antérieur | **toujours lus**, et nettoyés à la lecture ou à la conversion |
| Un `.pmap` 1.6 | **refusé** s'il en porte un dans une chaîne, quelle qu'elle soit |
| Un paquet 2.5 | **refusé** s'il en porte un dans un texte vivant ; la forme figée d'une version validée est gardée telle quelle |
| Un document de règles | **refusé** : les textes d'une règle ne sont jamais nettoyés |

L'application, elle, n'écrit jamais l'un de ces caractères, dans aucune version de fichier : quand le retrait vide un
texte obligatoire ou dévoile une balise ou une adresse invalide, elle n'écrit pas le fichier et nomme le champ.

**Les autres refus nouveaux** :

- un paquet 2.4 ou antérieur qui porte `rules.json` ou `milestones.json` : chaque version a sa liste d'entrées ;
- une archive de plus de 10 entrées, manifeste compris ;
- dans un paquet 2.5, une liste `rules` vide sur une fiche (elle s'omet), un numéro en double, un jalon `origin` de trop,
  un login ou une empreinte fausse dans un jalon ;
- une valeur qui finit par un saut de ligne là où un motif `^...$` la décrit (un numéro, une date) ;
- dans un `.pmap` 1.6, un nom de fichier de règles qui n'est pas un nom simple, un titre de règle écrit comme une chaîne
  seule, un texte de règle sans langue.

## 4. La compatibilité

1. **La 3.5 lit tout ce qu'écrivaient les versions d'avant** : `.pmap` 1.1 à 1.6, paquets 2.0 à 2.5, convertis de version
   en version. Un fichier d'avant qui porte un caractère de sens d'écriture à état ou un non-caractère est nettoyé, pas
   refusé ; il ne l'est que dans deux cas : quand le retrait vide un texte obligatoire, dévoile une balise ou réduit une
   adresse à ses deux barres obliques (le champ est nommé, section 3), et pour un demi-substitut isolé, refusé dans un
   fichier de toute version parce que ce n'est pas du texte.
2. **La 3.5 écrit la plus ancienne version qui porte le contenu.** Un projet sans règle ni jalon s'écrit en paquet 2.4 ou
   avant, et en `.pmap` 1.5 ou avant : **une 3.4 l'ouvre encore**. Une seule version validée qui cite une règle suffit
   à écrire 2.5.
3. **Une 3.4 refuse un fichier 1.6 ou 2.5 en entier**, avec un message qui dit de mettre à jour : jamais lu à moitié.
4. **Un fichier écrit par la 3.5 est toujours relu par la 3.5** : l'application refuse d'écrire ce que sa lecture
   refuserait (une borne dépassée, dont celle de 100 Mo de l'archive qu'un import reçoit ; un caractère refusé ; un jalon
   dont l'empreinte ne correspond plus).
5. **Une limite acceptée.** Les points de code qu'Unicode n'attribue pas sont désormais écrits tels quels, quand la 3.4
   les échappait. Une 3.4 refuse donc un paquet 2.4 écrit par la 3.5 dont une version de fiche **validée sous la 3.5**
   porte un tel point. C'est la seule exception au point 2 ; le cas est rare (un tel point ne devrait pas se trouver
   dans un texte) et sans remède dans le format. Dans l'autre sens, rien ne change : une version figée par une 3.4 reste
   acceptée.
6. **Un octet peut changer une fois** : une entrée qui porte un tel point non attribué change de taille et d'empreinte
   la première fois que la 3.5 la récrit, puis reste stable.

## 5. Pour qui écrit un fichier

- **Une personne ou une IA écrit un `.pmap`.** Écrire `"1.6"` dès que le fichier porte `rules` ou un `sheet.rules` ; une
  3.5 lit aussi un 1.6 sans règle, mais `"1.5"` garde un fichier sans règle lisible par une 3.4. Ne citer que les numéros que la source donne ; ne définir une règle que si
  la source en donne le texte, recopié tel quel. Le guide pour une IA : `pmap/PMAP_GUIDE_IA.md` ; un exemple complet :
  `samples/demande-achat.pmap`.
- **Le paquet `.topogenia` reste écrit par l'application.** Il n'en existe pas de seconde forme en texte. Un outil le
  lit sans difficulté : ce sont des documents JSON décrits par le schéma ; pour recalculer une empreinte de jalon, il
  garde les caractères des nombres et récrit chaque document selon l'écriture canonique.
- **Une source de règles produit un document `regles-1.0`** : `regles-1.0.md` dit champ par champ ce qui est lu, accepté
  et refusé ; un exemple : `samples/regles-achats.json`.

## 6. Où lire le détail

| Sujet | Où |
|---|---|
| Le `.pmap` 1.6, ses règles et ses caractères refusés | `format-pmap.md`, sections 12 et 13 |
| Le paquet 2.5 : entrées, jalons, forme figée, écriture canonique, validation | `format-topogenia.md`, sections 1, 2.1, 4.4.1, 4.8, 4.9, 7 et 8 |
| Le document de règles | `regles-1.0.md` |
| La collection | `format-collection.md` |
| Les décisions | ADR 118 (référentiel des règles), 120 (jalons), 122 (caractères retirés), 124 (écriture canonique), 128 (les formats de la 3.5 dans le code) |
