<!-- format-pmap.md -->
<!-- Le format .pmap 1.7 : structure, règles de cohérence, fiches d'étape, flux de valeur, placement, commentaires de présentation, référentiel de règles et numéros cités, caractères refusés, notes, marques et traductions de la 3.6, ouverture, copie, duplication (ADR 054, ADR 085, ADR 105, ADR 118, ADR 122, ADR 128) -->

# Format de fichier `.pmap`, version 1.7

Un fichier `.pmap` décrit une carte de processus en couloirs : les acteurs (couloirs), les étapes, les flèches qui les
relient, les rôles RACI, le détail des étapes (sous-cartes), en version 1.1 les traductions des étapes et des flèches et
une fiche facultative par étape, en version 1.2 les saisies du flux de valeur (ADR 085) : volume entrant d'un début,
part des sorties d'un branchement, délai d'une fiche, effectif d'un couloir, temps de travail du projet ; en version 1.3
le tracé choisi d'une flèche (ADR 091) ; en version 1.4 le résumé d'une carte (ADR 094) et les propriétés du Makigami
(ADR 095) ; en version 1.5 ce que porte une copie entière (ADR 105) : les commentaires de présentation des étapes et des
flèches, le glossaire du projet, le code et l'état d'un irritant ; en version 1.6 (Topogenia 3.5, ADR 118 et 128) le
référentiel de règles du projet et les numéros des règles que cite une fiche (section 12). La 1.6 refuse aussi quelques
caractères invisibles qui font afficher autre chose que ce qui est écrit (section 13) ; en version 1.7 (Topogenia 3.6) les
notes d'une carte, d'une étape et d'une flèche, la marque « à vérifier », les traductions des textes que la 3.6 traduit et
les noms d'outils traduits (section 14). La version courante est la 1.7 ; les versions 1.1 à 1.7 sont lues. C'est le format léger de l'application, lisible et écrivable par une personne ou une
IA (D11) ; le paquet `.topogenia` (`docs/format-topogenia.md`) porte, lui, tout le projet. Ce qui change avec la 3.5,
pour qui produit ou lit ces fichiers, est résumé dans `docs/nouveautes-3.5-formats.md`.

- **Fichier > Télécharger une copie** produit le `.pmap` d'un projet (tout membre) ;
- **Fichier > Ouvrir un fichier .pmap** crée un projet à partir d'un fichier (administrateur) ;
- **Dupliquer le projet** passe par le même modèle, en mémoire, sans les fiches ni les pièces jointes, avec les
  commentaires de présentation, le glossaire, le référentiel de règles, les notes et les marques « à vérifier »
  (administrateur).

| Élément | Valeur |
|---|---|
| Extension | `.pmap` |
| Contenu | JSON (RFC 8259), UTF-8 |
| Schéma | `schemas/pmap-1.7.schema.json` (sous-ensemble de JSON Schema 2020-12, ADR 051) ; `schemas/pmap-1.6.schema.json`, `schemas/pmap-1.5.schema.json`, `schemas/pmap-1.4.schema.json`, `schemas/pmap-1.3.schema.json`, `schemas/pmap-1.2.schema.json` et `schemas/pmap-1.1.schema.json` restent publiés |
| Marqueur | `"format": "topogenia"` |
| Plusieurs processus | La collection de modèles `.pmaps` (`docs/format-collection.md`, ADR 114) : une enveloppe dont chaque élément est un `.pmap` complet, tel quel ; 3.4 et suivantes |
| Version | `"version": "1.7"`, écrite quand le fichier porte une note, une marque « à vérifier », une traduction d'un texte que la 3.6 traduit ou un nom d'outil traduit (section 14), `"1.6"` quand il porte un référentiel de règles ou qu'une fiche cite un numéro de règle (section 12), `"1.5"` quand il porte un commentaire de présentation, un glossaire, le code ou l'état d'un irritant (section 11), `"1.4"` quand une carte porte un résumé ou qu'un élément porte une propriété du Makigami (classe de valeur, support, bornes de la durée, plan d'actions), `"1.3"` quand une flèche porte un tracé choisi, `"1.2"` sinon ; `"1.6"`, `"1.5"`, `"1.4"`, `"1.3"`, `"1.2"` et `"1.1"` toujours lues, sans les propriétés des versions suivantes (AR-93 : aucun fichier 1.0 n'a été publié). L'application écrit ainsi la plus ancienne version qui porte le contenu : un projet sans règle part en 1.5 ou avant, qu'une version 3.4 ouvre encore ; un projet sans note, sans marque et sans traduction de la 3.6 part en 1.6 ou avant, qu'une version 3.5 ouvre encore |

Le schéma décrit la forme ; ce document ajoute les règles qu'un schéma ne sait pas dire (section 4, section 12.2). Un
exemple minimal et un exemple complet sont dans `samples/minimal.pmap` et `samples/cloture-mensuelle.pmap`, un exemple
1.6 avec son référentiel de règles dans `samples/demande-achat.pmap` ; les consignes pour une IA sont dans `docs/pmap/`.

## 1. Exemple minimal

```json
{
  "format": "topogenia",
  "version": "1.2",
  "project": { "name": "Demande d'achat" },
  "map": {
    "lanes": [{ "id": "c1", "name": "Demandeur" }, { "id": "c2", "name": "Acheteur", "type": "department" }],
    "steps": [
      { "id": "e1", "lane": "c1", "label": "Besoin identifié", "type": "start" },
      { "id": "e2", "lane": "c1", "label": "Saisir la demande" },
      { "id": "e3", "lane": "c2", "label": "Passer la commande" },
      { "id": "e4", "lane": "c2", "label": "Commande envoyée", "type": "end" }
    ],
    "flows": [{ "source": "e1", "target": "e2" }, { "source": "e2", "target": "e3" }, { "source": "e3", "target": "e4" }]
  }
}
```

Sans colonnes, l'application place les étapes elle-même en suivant les flèches (section 5).

## 2. Structure

Noms de propriétés et valeurs codées en anglais minuscule ; textes dans la langue du projet. Une propriété inconnue est
refusée avec la liste des propriétés possibles : une faute de frappe (`lable`) serait sinon perdue.

### 2.1 Document

| Propriété | Obligatoire | Règle |
|---|---|---|
| `format` | oui | `"topogenia"` |
| `version` | oui | `"1.7"`, `"1.6"`, `"1.5"`, `"1.4"`, `"1.3"`, `"1.2"` ou `"1.1"` : une propriété d'une version plus récente que celle du fichier y est inconnue (en 1.1, la fréquence `per_case` est refusée ; en 1.5, `rules` est refusé ; en 1.6, `notes` est refusé). La version est contrôlée avant toute autre propriété : un fichier d'une version que l'application ne lit pas est refusé pour sa version seule (`PMAP_VERSION`) |
| `generated_by`, `generated_at` | non | Informatifs ; la copie écrit le nom du produit et la date UTC |
| `project` | oui | Section 2.2 |
| `map` | oui | Carte racine, section 2.3 |
| `uncertainties` | non | Points à faire vérifier, 500 caractères chacun, les 50 premiers gardés et affichés à l'ouverture |
| `rules` | non (1.6) | Le référentiel de règles du projet, section 12 |
| `$schema` | non | Admis pour les éditeurs qui valident avec le schéma |

### 2.2 Projet

| Propriété | Obligatoire | Règle |
|---|---|---|
| `name` | oui | 200 caractères ; nom du projet et de la carte racine |
| `code` | non | 3 à 6 lettres majuscules ; absent ou mal formé, il est demandé à l'ouverture |
| `language` | non | Une langue configurée ; la langue par défaut de l'installation sinon |
| `description` | non | 4 000 caractères |
| `translations` | non | Nom du projet dans les autres langues configurées |
| `workday_hours` | non (1.2) | Journée de travail, de 1 à 24 heures ; 7 sans valeur |
| `fte_hours_per_month` | non (1.2) | Heures d'un équivalent temps plein par mois, de 1 à 744 ; 151,67 sans valeur |
| `glossary` | non (1.5) | Glossaire du projet, un terme par ligne, 4 000 caractères (section 11) |
| `description_translations` | non (1.7) | La description dans les autres langues configurées (section 14) |
| `tool_translations` | non (1.7) | Les noms d'outils du projet qui ont une traduction : `[{ "name", "translations" }]` (section 14) |

### 2.3 Carte, couloir, étape, flèche

| Objet | Propriétés |
|---|---|
| Carte | `lanes` (1 à 200, de haut en bas, obligatoire), `steps`, `flows`, `summary` (1.4 : `{ "text", "translations" }`, une phrase de 200 caractères au plus sur une ligne, qui dit ce que montre la carte ; écrit seulement quand il la décrit telle qu'elle est, ADR 094), `notes` (1.7 : les notes d'en-tête de la carte, section 14) |
| Couloir | `id`, `name` (150), `type` (`person` par défaut, `department`, `system`), `color` (`#RRGGBB`, minuscules acceptées et mises en majuscules ; absente : teinte du rang), `translations`, `headcount` (1.2 : effectif, entier de 0 à 100 000, jamais sur `system`), `needs_review` (1.7 : la marque « à vérifier », section 14) |
| Étape | `id`, `lane` (un couloir de sa carte), `label` (150), `type` (`task` par défaut, `decision`, `parallel`, `inclusive`, `wait`, `start`, `end`), `column` (0 à 10 000), `row` (0 à 50), `automation` (`manual` par défaut, `in_progress`, `automated`), `raci`, `sub_map`, `translations` (1.1), `sheet` (1.1), `volume` (1.2 : `{ "quantity", "period" }`, quantité de 0 à 1 000 000 par `day`, `week`, `month` ou `year`, seulement sur `start`), `value_class` (1.4, Makigami : `value_added`, `necessary`, `waste`, seulement sur une étape avec contenu : `task`, `decision`, `wait`), `comment` (1.5 : commentaire de présentation, section 11) |
| Flèche | `source`, `target` (deux étapes de la même carte), `label` (60), `translations` (1.1), `share` (1.2 : part des dossiers en %, de 0 à 100, seulement sur une sortie de `decision` ou `inclusive`), `route` (1.3 : tracé choisi dans l'application, section 4, règle 9), `comment` (1.5 : commentaire de présentation, section 11), `needs_review` et `notes` (1.7, section 14) |

Une étape porte aussi, en 1.7, `needs_review` et `notes` (section 14).

## 3. Identifiants

- Un `id` est un texte de 1 à 64 caractères, sans espace au début ni à la fin, **unique dans tout le fichier** :
  couloirs, étapes et documents confondus, sous-cartes comprises.
- Il ne sert qu'à relier les éléments du fichier : à l'ouverture, l'application attribue ses codes (`VIS-C01`,
  `VIS-E001`), les étapes numérotées dans l'ordre de lecture (colonne, couloir, rangée).
- Une copie utilise les codes de l'application comme identifiants ; une sortie y est nommée par le code de son étape
  suivi de `-S` et de son rang (`VIS-E003-S1`).

## 4. Règles de cohérence

Le fichier est refusé, avec la liste des problèmes et leur emplacement (30 au plus), si l'une de ces règles n'est pas
tenue ; rien n'est créé tant que le fichier n'est pas entièrement correct.

1. Une étape appartient à un couloir de **sa** carte.
2. Une flèche relie deux étapes de la **même** carte (un message propre signale une étape d'une autre carte) ; pas de
   flèche d'une étape vers elle-même, pas deux fois la même flèche dans le même sens.
3. Une carte donne `column` **pour toutes ses étapes ou pour aucune** ; deux étapes ne partagent pas une case (couloir,
   colonne, rangée).
4. Un début, une fin, un losange ET ou OU inclusif n'a ni sous-carte, ni RACI, ni fiche (annexe A 2.7, spec 7.5).
5. RACI : section 6. Fiches : section 8.
6. Flux de valeur (1.2) : un `volume` seulement sur un début, une `share` seulement sur une flèche qui sort d'une décision
   ou d'un OU inclusif, un `headcount` jamais sur un couloir `system` ; les bornes sont celles de l'application.
7. Textes : les règles de toute saisie de l'application (un seul contrôle pour l'API et les formats, A-2.18-08) : espaces
   retirés, pas de balise HTML, pas de caractère de contrôle autre que la tabulation et les fins de ligne, longueur bornée.
   Les caractères refusés suivent la règle de la section 13 : retirés d'un fichier 1.5 ou antérieur, ils refusent un
   fichier 1.6 où qu'ils soient. Les textes d'une règle du référentiel ne sont pas des saisies : ils ont leurs propres
   règles (section 12), jamais rognés, `<` et `>` permis.
8. Limites : 5 000 étapes par fichier, 200 couloirs par carte, 12 niveaux de sous-cartes, JSON de 256 niveaux au plus,
   8 × 1 048 576 caractères ; en 1.6, 2 000 règles dans le référentiel et 50 numéros par fiche (section 12) ; le corps de
   la demande d'ouverture est limité à 10 Mo avant d'être lu. L'application n'écrit jamais un fichier que sa propre
   lecture refuserait pour sa taille : une copie qui dépasserait les 8 × 1 048 576 caractères est refusée
   (`FICHIER_TROP_GROS`, ADR 128). Une clé écrite deux fois
   dans un même objet est refusée (`PMAP_JSON`, avec la ligne et la colonne de la seconde) : le lecteur garderait la
   dernière, quand la relecture du texte voit la première (3.4).
9. Tracé choisi (1.3, ADR 091) : `route` porte au plus `from` et `to`, le côté de départ et le côté d'arrivée (`top`,
   `bottom`, `left`, `right`), et `via`, un passage, un seul parmi : une allée `{ "aisle": n }` (l'allée à droite de la
   colonne n, de -1, avant la colonne 0, à 10 000) ; le milieu d'une colonne `{ "column": n }` (de 0 à 10 000) ; une
   rangée `{ "lane", "row" }` (un couloir de la même carte, une rangée de 0 à 50), le long de sa bande avec `"edge"`
   (`top` ou `bottom`) ou par son milieu sans `edge`. Un passage n'est permis que sur une carte qui donne ses colonnes
   (`PMAP_PASSAGE_SANS_COLONNES`). Une IA n'écrit pas `route` ; une proposition l'ignore et garde le tracé des flèches
   qu'elle garde.

Ne bloquent pas : une étape sans flèche, une flèche qui entre dans un début ou sort d'une fin, plusieurs débuts ou fins.
Un code de projet mal formé est ignoré (l'ouverture le demande) ; une sous-carte sans étape est ignorée, sauf si elle
porte des notes d'en-tête (1.7, section 14.4).

Chaque problème est rendu par son chemin (`map.steps[3].lane`), son code (`PMAP_COULOIR_INCONNU`, ou le code de la règle
de saisie : `TEXTE_TROP_LONG`, `VALEUR_INVALIDE`...) et son message dans la langue de l'utilisateur, tiré des fichiers de
messages de l'application (A-3-72) ; la réponse `FICHIER_INVALIDE` porte `count` et `errors`.

## 5. Placement des étapes

- **Avec colonnes** : chaque étape est posée dans sa colonne ; c'est ce qu'écrit une copie.
- **Sans colonnes** : une étape se place une colonne après la plus avancée de ses étapes précédentes, la colonne 0 sans
  flèche entrante ; une case prise dans le couloir et la rangée la pousse d'une colonne ; à égalité, l'ordre du fichier
  décide ; une boucle est rompue à la première étape restante du fichier (`AutomaticColumns`).

## 6. RACI

- Le **R** est toujours le couloir de l'étape (`lane`). `raci` donne le rôle des **autres** couloirs de la même carte :
  `{ "dir": "A", "com": "C" }`.
- Les lettres sont A, S, C et I, quel que soit le paramètre `raci_letters` (A, C, I par défaut ; S en RASCI), qui dit
  seulement ce qu'une personne saisit : une copie d'un projet qui porte un S se rouvre donc telle quelle dans une
  installation en RACI, comme un paquet (décision du porteur du projet du 16/11/2026) ; un seul A par étape.
- `"R"` pour le couloir de l'étape est admis et sans effet ; `"R"` pour un autre couloir est refusé ; une autre lettre
  sur le couloir de l'étape aussi.
- Une copie n'écrit que le RACI visible : un rôle masqué (couloir de l'étape après un déplacement, couloir d'une autre
  carte) n'y figure pas.

## 7. Sous-cartes

Une étape détaillée porte sa carte dans `sub_map`, avec ses propres couloirs, étapes et flèches ; la sous-carte prend le
libellé de l'étape pour nom. Pas de flèche entre une carte et sa sous-carte : l'étape détaillée fait le lien. Une copie
omet les sous-cartes vides (sans étape ni note) et ne va pas au-delà de 12 niveaux ; elle le signale alors (en-tête `X-Pmap-Warning:
PMAP_PROFONDEUR_COUPEE`), sans troncature silencieuse.

## 8. Fiche d'une étape (`sheet`, 1.1)

Décision du porteur du projet (AR-93) : un récit, une procédure ou un entretien donne souvent tout ou partie des fiches ;
le fichier les porte. Chaque partie est facultative ; à l'ouverture, la fiche devient le **brouillon** de l'étape, jamais
une version validée (le circuit de validation reste celui de l'application).

| Propriété | Règle (celle de la fiche de l'application) |
|---|---|
| `actor`, `purpose`, `tools` | Textes de 4 000 caractères |
| `frequency` | `daily`, `weekly`, `monthly`, `month_end_close`, `quarterly`, `yearly`, `occasional`, et en 1.2 `per_case` (à chaque dossier) |
| `duration_minutes` | Durée par exécution, en minutes |
| `duration_min_minutes`, `duration_max_minutes` | 1.4 (Makigami M5) : durée la plus courte et la plus longue, en minutes, chacune facultative ; dans l'ordre autour de la durée (la plus courte au plus la durée, la plus longue au moins la durée, la plus courte au plus la plus longue), sinon la fiche est refusée sur la borne hors d'ordre |
| `lead_time` | 1.2 : délai, de l'arrivée du dossier à son départ, attentes comprises : `{ "value", "unit" }`, valeur de 0 à 100 000 en `minute`, `hour` ou `day` (jour ouvré) |
| `procedure` | 50 lignes `{ "text", "tool", "nature" }` au plus : texte (1 000), outil (200), nature (`extract`, `copy_paste`, `re_enter`, `format`, `calculate`, `check`, `chase`, `file`, `send`, `wait`) ; une ligne sans texte est retirée, un outil ou une nature sans texte est refusé |
| `free_text` | 20 000 caractères |
| `outputs` | Documents que l'étape produit : `{ "id", "name", "location", "share_confirmed", "medium" }` ; `id` n'est demandé qu'à une sortie qu'une autre étape utilise ; `medium` (1.4, Makigami) : `paper`, `email`, `spreadsheet`, `file`, `software`, `other` |
| `inputs` | Documents reçus de l'extérieur de la carte : les mêmes propriétés, plus `wait_hours` (0 à 100 000) |
| `uses` | Sorties d'**autres** étapes de la **même** carte que l'étape utilise : `{ "document", "wait_hours", "percent_complete_accurate", "pain_point", "lost_hours_per_month" }` ; `document` est l'`id` de la sortie ; une sortie est utilisée une fois au plus par une étape ; l'irritant (`pain_point`, 2 000 caractères, temps perdu de 0 à 99 999,9 heures par mois) naît sur l'étape productrice ; en 1.4 (Makigami M7), son plan d'actions : `action` (500 caractères), `owner` (qui la porte, 150 caractères, texte libre), `due_date` (échéance, `aaaa-mm-jj`), seulement avec un `pain_point` ; en 1.5, son code `pain_point_code` et son état `pain_point_status` (section 11) |
| `rules` | 1.6 : les numéros des règles que l'étape applique, 0 à 50, dans l'ordre de la saisie, chacun une seule fois ; un numéro n'a pas besoin d'exister dans le référentiel (section 12) : il s'affiche alors « Règle à définir ». Les numéros cités ne comptent pas dans le remplissage de la fiche |

Les liens (`location`) sont des adresses web `http(s)://` ou des chemins de fichier (`\\serveur\dossier`, `X:\dossier`).
Une copie n'écrit les fiches que sur option (`with_sheets=true`, désactivée par défaut) et chaque fiche telle que le
demandeur la voit : le brouillon pour l'animateur et la personne qui remplit, la dernière version validée pour les autres.
Documents et usages, visibles de tous les membres, suivent. Les numéros cités (`rules`, 1.6) sont ceux de la fiche ainsi
vue, jamais ceux d'une autre version. La duplication ne copie jamais les fiches (AR-10).

## 9. Ouverture, copie, duplication

| Route | Droit | Effet |
|---|---|---|
| `GET /api/projects/{id}/pmap?with_sheets=` | Lecteur | La copie en texte, nommée `CODE_Nom-court_aaaa-mm-jj.pmap` (A-1.2-16) ; en 1.6, le référentiel de règles entier et, avec les fiches, les numéros qu'elles citent (section 12) ; événement d'audit `project.exported` |
| `GET /api/maps/{id}/pmap?purpose=` | Lecteur | La copie d'une carte et de ses cartes détaillées, avec les tracés et les fiches telles que l'utilisateur les voit : celle qu'une image SVG porte sur option (3.1, ADR 092) ; événement `project.exported` avec la portée `map`. `purpose` (ADR 106) : `copy` (par défaut) ou `bpmn`, la même copie, un fichier à garder, son événement disant son format ; `view`, ce que lit la vue BPMN 2.0, sans événement : la carte seule, sans ses niveaux, sans l'emplacement des documents ni ce qu'ajoute une copie entière, et sans nom de fichier (audit de la copie 64) ; `pdf`, ce que lit « Exporter le projet en PDF… » (ADR 113) : la carte et ses niveaux jusqu'à 12, les fiches telles que l'utilisateur les voit, le code et l'état de chaque irritant, sans l'emplacement des documents, ni commentaire, ni glossaire, sans nom de fichier, son événement disant le format `pdf`. En 1.6 (section 12) : les numéros des fiches écrites ; `copy`, `bpmn` et `pdf` portent les règles qu'elles citent, et pas de champ `rules` quand elles n'en citent aucune ; `view` ne porte jamais le référentiel |
| `POST /api/maps/{id}/insert-pmap/preview` | Animateur | Corps `{ "content" }`, lu après le droit : ce que le fichier tient, ses niveaux et la place que la carte laisse, le libellé proposé, les langues écartées, les outils qui porteraient le même nom (`shared_tools`, section 14.6) ; rien d'écrit (ADR 108) |
| `POST /api/maps/{id}/insert-pmap` | Animateur, If-Match | Corps `{ "content", "label", "lane_id", "column", "row", "anchor_step_id", "position", "flow_id", "with_sheets" }`, lu après le droit : le fichier copié sous une nouvelle étape détaillée, tout ou rien, un Ctrl+Z ; les numéros que citent ses fiches sont gardés, son référentiel de règles n'est pas repris (1.6, section 12) ; événement `map.file_inserted` (ADR 108) |
| `POST /api/steps/{id}/replace-pmap` | Animateur, If-Match | Corps `{ "content", "with_sheets" }`, lu après le droit : le détail de l'étape remplacé par le fichier, l'ancien à la corbeille ; comme l'insertion, les numéros des fiches gardés, le référentiel du fichier non repris ; événement `map.file_inserted` (ADR 108) |
| `POST /api/projects/import-collection/preview` | Administrateur | Corps `{ "content" }`, une collection `.pmaps`, lu après le droit : par processus, son nom, sa langue, le code proposé libre, ses nombres, ses points à vérifier, ses fautes et son texte, que l'interface envoie ensuite à `import-pmap` une fois par processus coché ; rien d'écrit (ADR 114, `format-collection.md`) |
| `POST /api/projects/import-pmap` | Administrateur | Corps `{ "content", "code", "name" }` : le code et le nom saisis l'emportent sur ceux du fichier, un nom changé perd les traductions du nom ; l'ouvreur est le seul animateur ; le référentiel de règles du fichier devient celui du projet créé (1.6, section 12) ; réponse 201 avec les nombres de cartes, couloirs, étapes, flèches et fiches et les incertitudes ; événement `project.imported` |
| `POST /api/projects/{id}/duplicate` | Administrateur (la source lue) | Corps `{ "code", "name" }` : le modèle `.pmap` de la source, sans les fiches, ouvert comme un fichier ; traductions des étapes et des flèches, commentaires de présentation et glossaire gardés (1.5), référentiel de règles copié avec sa date de chargement (1.6), notes avec leurs traductions, marques « à vérifier » et traductions de la description gardées (1.7), aucune fiche ni aucune pièce jointe ; événement `project.duplicated` |

Depuis la 3.7 (décision 168), le détail d'une étape peut aussi être rempli depuis la photo d'un tableau
(`POST /api/steps/{id}/photo-detail`) : la réponse lue est un `.pmap` 1.7 ordinaire, le format ne change pas. Le
rapprochement des couloirs lus avec ceux de la carte de l'étape est un choix de cette insertion par photo ; l'ouverture,
l'insertion et le remplacement par un fichier gardent les couloirs du fichier tels quels.

Pour faciliter le copier-coller depuis une conversation avec une IA, l'ouverture accepte aussi un contenu entouré d'un
bloc de code Markdown, la marque d'ordre des octets, les virgules en fin de liste et les commentaires `//`.

Depuis la 3.1 (ADR 092), le dialogue d'ouverture fait aussi un `.pmap` à partir d'un tableau `.xlsx` ou `.csv`
(`format-tableur.md`) et d'un logigramme Mermaid `.mmd` ou `.md` (`format-mermaid.md`), avec ce qu'il a deviné ou mis de
côté dans `uncertainties`. Il lit aussi la copie qu'une image SVG de Topogenia porte dans `<metadata id="topogenia">`,
en base64 du texte UTF-8 du `.pmap` : seule cette métadonnée est lue (par `DOMParser`, en `image/svg+xml`), jamais le
SVG inséré dans la page. Le texte obtenu suit la même route d'ouverture.

## 10. Versions

- `1.1` (25/10/2026) : traductions des étapes et des flèches, fiche d'étape, refus d'un RACI sur un début, une fin ou un
  losange ET ou OU inclusif, marqueur `topogenia`. Première version publiée.
- `1.2` (31/10/2026, ADR 085) : saisies du flux de valeur (`volume` d'un début, `share` d'une sortie de branchement,
  `headcount` d'un couloir, `lead_time` et fréquence `per_case` d'une fiche, `workday_hours` et `fte_hours_per_month` du
  projet). Un fichier 1.1 reste lu tel quel.
- `1.3` (03/11/2026, ADR 091) : le tracé choisi d'une flèche (`route` : côtés et passage). La copie écrit la 1.3 quand
  une flèche en porte un, la 1.2 sinon, pour qu'une version 3.0 de l'application l'ouvre encore.
- `1.4` (06/11/2026, ADR 094) : le résumé d'une carte (`summary` : sa phrase et ses traductions) ; puis, pour la
  démarche Makigami (ADR 095), la classe de valeur d'une étape (`value_class`), le support d'un document (`medium`), les
  bornes de la durée d'une fiche (`duration_min_minutes`, `duration_max_minutes`) et le plan d'actions d'un irritant
  (`action`, `owner`, `due_date`). La copie écrit la 1.4 quand une carte porte un résumé à jour ou qu'un élément porte
  l'une de ces propriétés, la 1.3 ou la 1.2 sinon. À l'ouverture d'un fichier, le résumé est gardé comme écrit à la
  main ; une proposition de l'IA n'en prend que les traductions.
- `1.5` (16/11/2026, ADR 105) : ce que porte une copie entière (section 11), les commentaires de présentation des
  étapes et des flèches, le glossaire du projet, le code et l'état d'un irritant. La copie écrit la 1.5 seulement quand
  le fichier porte l'un d'eux, pour qu'une version 3.2 ouvre encore les autres.
- `1.6` (28/11/2026, Topogenia 3.5, ADR 118 et 128) : le référentiel de règles du projet (`rules`) et les numéros des
  règles que cite une fiche (`sheet.rules`), section 12 ; les caractères refusés, section 13. La copie écrit la 1.6
  seulement quand le fichier porte un référentiel ou qu'une fiche cite un numéro, la 1.5 ou avant sinon, pour qu'une
  version 3.4 ouvre encore les autres. Rien d'autre ne change : un fichier 1.5 est lu tel quel, nettoyé des caractères
  refusés.
- `1.7` (Topogenia 3.6) : les notes d'une carte, d'une étape et d'une flèche (`notes`), la marque « à vérifier »
  (`needs_review`), les traductions des textes que la 3.6 traduit, les noms d'outils traduits (`tool_translations`) et
  l'identifiant facultatif d'une ligne du mode opératoire (`procedure[].id`), section 14. La copie écrit la 1.7 seulement
  quand le fichier porte une note, une marque ou l'une de ces traductions, la 1.6 ou avant sinon, pour qu'une version 3.5
  ouvre encore les autres. Rien d'autre ne change : un fichier 1.6 est lu tel quel.
- Une version plus récente que celles-ci est refusée (`PMAP_VERSION`, avec les versions lues) : l'application doit être
  mise à jour pour l'ouvrir. Une version 3.5 refuse ainsi un fichier 1.7 en entier, jamais lu à moitié. Depuis la 3.6, la
  version est contrôlée avant toute autre propriété : un fichier d'une version future rend ce seul défaut, jamais celui
  d'une propriété que l'application ne connaît pas encore.

## 11. Ce que porte une copie entière (1.5)

Le `.pmap` est la seule description d'une carte hors de la base : la copie d'un projet, la copie d'une carte, la
duplication, l'export BPMN 2.0 (ADR 106) et l'insertion d'un fichier comme étape détaillée (ADR 108) le lisent ou
l'écrivent. La
version 1.5 lui ajoute ce qui vivait à côté de la carte (ADR 105). Ces ajouts ne sont écrits que par une copie entière :
copie d'un projet (`GET /api/projects/{id}/pmap`), copie d'une carte (`GET /api/maps/{id}/pmap`), modèle d'une
duplication. Le `.pmap` donné à l'assistant (le projet pour un lecteur ou un contributeur, et la carte ouverte pour tous)
ne les porte pas. Pour un animateur, l'assistant reçoit le projet sous la forme des entrées du paquet
(`format-topogenia.md`) : le glossaire, le code et l'état des irritants y sont, les commentaires de présentation non.

| Ajout | Où | Règle |
|---|---|---|
| Glossaire | `project.glossary` | Un terme par ligne, 4 000 caractères ; à l'ouverture, posé par la règle du réglage du projet |
| Commentaire de présentation | `comment` d'une étape ou d'une flèche | `{ "text", "translations" }`, l'un des deux au moins. `text` est la ligne dans la langue d'origine de l'étape (de l'étape de départ pour une flèche), `translations` les autres lignes ; chaque ligne sous la règle de tout commentaire : 500 caractères, sans balise, fins de ligne en `\n` |
| Code d'un irritant | `pain_point_code` d'un usage | Avec `pain_point` seulement, 32 caractères ; informatif : l'ouverture numérote ses irritants |
| État d'un irritant | `pain_point_status` d'un usage | Avec `pain_point` seulement : `reported`, `scored`, `under_review`, `in_progress`, `implemented`, `adopted`, `dropped` |

À l'ouverture d'un fichier :

- les commentaires sont écrits à côté de la carte, dans la même opération que le projet ; toutes leurs lignes sont des
  saisies de la personne qui ouvre le fichier, comme les traductions qu'il apporte ; une ligne de `translations` dans la
  langue du fichier cède la place à `text` ; une langue que l'installation ne configure pas est refusée ;
- chaque irritant garde l'état du fichier, ouvert ou traité (ADR 116) : il naît « signalé », l'état d'un irritant à sa
  création, puis la règle de l'état lui donne celui du fichier ; un irritant traité (`implemented`, `adopted`, `dropped`)
  n'est donc pas rouvert et le projet ouvert compte les mêmes heures perdues que sa source ; son historique commence à
  l'ouverture (le paquet `.topogenia` garde l'historique entier) ; la duplication d'un projet ne copie aucune fiche
  (AR-10), donc aucun irritant ;
- une proposition de l'assistant connaît ces propriétés et n'en garde aucune.

## 12. Le référentiel de règles et les numéros cités (1.6)

**Ce que c'est.** Une règle de gestion est une règle que l'entreprise applique à son travail : « au-delà d'un seuil, un
achat demande trois devis comparés ». Elle vit hors de l'application, chez une source (un service, un outil qui tient les
règles), qui la publie dans un **document de règles** (format `regles-1.0`, `docs/regles-1.0.md`). Un projet charge ce
document et en garde une copie, son **référentiel** : une définition par numéro de règle (`ACH-001`). La fiche d'une étape
**cite** les numéros des règles que l'étape applique. Un `.pmap` 1.6 porte les deux : le référentiel dans `rules`, à la
racine du document, et les numéros dans `sheet.rules`, sur la fiche de l'étape (section 8).

**Pourquoi dans le fichier.** Un numéro seul ne dit rien hors de l'application : le référentiel donne au fichier les
définitions, pour qu'une copie rouverte, dupliquée ou lue par un outil montre les mêmes règles. Il reste celui de la
source : l'application ne le modifie jamais, un nouveau chargement le remplace en entier (ADR 118).

Exemple abrégé ; le fichier complet et valide est `samples/demande-achat.pmap`, et le document de règles d'où vient son
référentiel est `samples/regles-achats.json` :

```json
{
  "format": "topogenia",
  "version": "1.6",
  "project": { "name": "Demande d'achat", "language": "fr" },
  "rules": {
    "default_language": "fr",
    "generated_at": "2026-11-24T08:00:00Z",
    "source_name": "regles-achats.json",
    "loaded_at": "2026-11-25T09:12:00Z",
    "items": [
      { "id": "ACH-001",
        "title": { "en": "Three quotes above a threshold", "fr": "Trois devis au-delà d'un seuil" },
        "text": { "fr": "Tout achat au-delà du seuil fixé par la direction demande trois devis comparés." },
        "status": "approved", "version": 2, "approved_by": "Direction des achats",
        "approved_on": "2026-11-25", "url": "https://example.com/rules?rule=ACH-001" }
    ]
  },
  "map": { "lanes": [], "steps": [ { "id": "e3", "lane": "c2", "label": "Comparer les devis",
            "sheet": { "rules": ["ACH-001", "ACH-007", "ACH-012"] } } ], "flows": [] }
}
```

Ici `ACH-007` et `ACH-012` ne sont pas dans le référentiel abrégé : la fiche les cite quand même, et l'application les
affiche « Règle à définir ».

### 12.1 Les propriétés

| Propriété | Règle |
|---|---|
| `rules` | Facultatif. Écrit par une copie entière du projet ; par la copie d'une carte, **les règles que cette carte cite seulement**, et **pas de champ `rules`** quand elle n'en cite aucune (section 12.3). À l'ouverture du fichier, il devient le référentiel du projet créé |
| `rules.items` | Obligatoire dans `rules` : 1 à 2 000 règles, dans l'ordre ordinal de leurs numéros, chaque numéro une seule fois |
| `rules.default_language` | Facultatif : la langue par défaut du document de règles chargé, un code de langue (ci-dessous) |
| `rules.generated_at` | Facultatif : la date du document de règles, **gardée telle que la source l'a écrite, avec son décalage** (jamais convertie en UTC) : `2026-11-24T10:00:00.125+02:00` ; `T` et `Z` en majuscules, 40 caractères au plus |
| `rules.loaded_at` | Facultatif : l'instant UTC du chargement du document de règles dans le projet (`2026-11-25T09:12:00Z`), 40 caractères au plus. **Il est gardé à l'ouverture d'un fichier**, qui n'est pas un chargement ; quand un fichier écrit à la main ne le porte pas, l'application range l'instant de l'ouverture |
| `rules.source_name` | Facultatif : le nom du fichier de règles chargé, sans son chemin. **C'est un nom affiché, jamais un chemin** : un lecteur ne s'en sert pas pour ouvrir un fichier. 1 à 255 caractères, sans blanc de tête ni de fin, sans `/`, `\` ni `:`, sans caractère de contrôle, sans `U+2028`, `U+2029`, `U+FEFF` ni caractère refusé (section 13). Au chargement d'un document de règles, l'application nettoie ce nom ; **à la lecture d'un `.pmap` 1.6, un nom qui ne suit pas cette règle refuse le fichier** |
| Une règle | `id`, `title`, `text`, `status` obligatoires ; `example`, `version`, `approved_by`, `approved_on`, `updated_on`, `url` facultatifs ; aucune autre propriété |
| `id` | Le numéro : 1 à 40 caractères parmi `A-Z a-z 0-9 . _ -`, **comparé à l'identique** (`ACH-001` et `ach-001` sont deux règles) |
| `title` | Le titre, par langue (ci-dessous) : 1 à 200 caractères sur une ligne, ni tabulation ni saut de ligne |
| `text`, `example` | Le texte et l'exemple, par langue : 1 à 5 000 caractères, sauts de ligne (`\n`) et tabulations gardés, **jamais de retour chariot** (`U+000D`), même suivi d'un saut de ligne |
| `status` | `proposed` (proposée), `approved` (approuvée), `retired` (retirée) |
| `version` | Un entier de 1 à 2 147 483 647 |
| `approved_by` | Qui a approuvé la règle, **un texte de la source** (« Direction des achats »), pas un compte : 1 à 200 caractères sur une ligne |
| `approved_on`, `updated_on` | Un vrai jour, `AAAA-MM-JJ` (`2026-02-30` est refusé) |
| `url` | L'adresse de la règle chez la source, **en ASCII imprimable seulement** (`U+0021` à `U+007E`), comme un URI de la RFC 3986, 2 000 caractères au plus : **`https://` en minuscules** ; un nom d'hôte (`A` à `Z`, `a` à `z`, `0` à `9`, `-`, `_`, en parties séparées par un seul point ; un nom international sous sa forme `xn--…`) ou une adresse IPv6 entre crochets ; un port facultatif (`https://intranet:8443/regle`) ; pas d'identifiants (`nom@`) ; après l'hôte, aucun des neuf signes que la RFC ne permet pas en clair (`"`, `<`, `>`, la barre oblique inverse, `^`, `` ` ``, `{`, `\|`, `}`), et un `%` toujours suivi de deux chiffres hexadécimaux ; un caractère hors de l'ASCII s'écrit en pourcentage (`R%C3%A8gle`). **Un hôte numérique s'écrit sous sa forme de quatre nombres** (section 12.2). L'adresse est gardée et affichée telle qu'elle est écrite, jamais décodée, et l'application ne l'ouvre jamais d'elle-même : seulement par un clic de la personne, dans son navigateur |

**Les textes d'une règle** (`title`, `text`, `example`, `approved_by`) sont **ceux de la source, gardés tels quels** :
jamais rognés, `<`, `>` et `&` permis, affichés en texte brut et jamais interprétés. Ils ne passent donc pas par la règle
des textes saisis (section 4, règle 7). Aucun caractère de contrôle autre que le saut de ligne et la tabulation de `text`
et `example`, aucun caractère refusé ; les longueurs se comptent en points de code (un caractère hors du plan de base
compte pour un).

**Toujours par langue.** `title`, `text` et `example` sont toujours un objet dont chaque clé est un code de langue :
`{ "fr": "...", "en": "..." }`, une langue au moins, 200 au plus ; un titre écrit comme une chaîne seule est refusé (un
document de règles l'admet, pas un `.pmap`). Un texte que la source donnait sans langue est rangé sous la langue par
défaut du document, ou sous **`und`** (« indéterminée », le code prévu par BCP 47). Un code de langue a la forme
`^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$`, 35 caractères au plus (`fr`, `pt-BR`, `zh-Hant` ; `FR` est refusé). Les codes se
comparent et se trient **sans tenir compte de la casse** : deux clés qui ne diffèrent que par la casse refusent le
fichier ; la casse d'origine est gardée à l'écriture. La langue affichée d'une règle se choisit en six étapes
(`docs/regles-1.0.md`, section 5).

**`sheet.rules`** : 0 à 50 numéros, dans l'ordre de la saisie, chacun une seule fois. **Un numéro n'a pas besoin d'exister
dans le référentiel** : il s'affiche alors « Règle à définir ».

### 12.2 Ce que le lecteur vérifie

L'application ne valide pas un `.pmap` par son schéma : son lecteur tient chacune des règles ci-dessus, et en plus celles
qu'un schéma ne sait pas dire. Le schéma `schemas/pmap-1.6.schema.json` accepte, et le lecteur refuse :

- un texte de règle sans langue (`"title": {}`), ou en plus de 200 langues ;
- une clé de langue mal formée (`"FR"`), ou deux clés égales à la casse près (`pt-BR` et `pt-br`) ;
- un numéro deux fois, dans le référentiel ou dans une même fiche ;
- un jour ou une heure qui n'existe pas (`2026-02-30`) ;
- dans une adresse : un port hors de 1 à 65 535 (`https://intranet:0/r`), une adresse IPv6 mal formée entre crochets, et
  **un hôte numérique écrit autrement que sous sa forme de quatre nombres**. Un hôte est numérique quand sa dernière
  partie est un nombre pour un navigateur (des chiffres, ou `0x` et des chiffres hexadécimaux) ; il doit alors être fait
  de quatre nombres de 0 à 255, avec ou sans point final (`https://192.0.2.7/r`), la forme que le navigateur ouvrira. Le
  lecteur relit l'adresse avec un vrai lecteur d'adresses : `https://1.2.3/r`, qu'un navigateur ouvre sur `1.2.0.3`,
  `https://3232235777/r`, `https://0x7f.1/r` et `https://1.2.3./r` passent le schéma et sont refusés. Ce que l'œil lit
  avant le clic est ainsi ce qui s'ouvre ;
- un demi-substitut isolé (`\uD800` sans sa paire), dans toute version (section 13).

Un défaut d'une règle est rendu comme tout défaut du fichier (section 4) : par son chemin, qui nomme la règle, le champ
et la langue (`rules.items[3].approved_by.fr`), et par son code (`CHAMP_OBLIGATOIRE`, `VALEUR_INVALIDE`,
`LANGUE_INVALIDE`, `TEXTE_TROP_LONG`, `ADRESSE_INVALIDE`, avec sa borne ; `PMAP_TYPE_OBJET` pour un titre, un texte ou
un exemple écrit comme une chaîne seule ; `VALEUR_INVALIDE` pour un retour chariot) ; rien n'est créé tant que le
fichier n'est pas entièrement correct.

### 12.3 Ce que chaque copie porte

« Citées » veut dire : les numéros des fiches telles que la personne qui fait la copie les voit (section 8). Un numéro cité
qui n'est pas dans le référentiel n'ajoute rien à `rules`.

| Ce qui écrit le fichier | `sheet.rules` | `rules` |
|---|---|---|
| Copie du projet (`GET /api/projects/{id}/pmap`) | avec les fiches (`with_sheets=true`) | le référentiel entier |
| Copie d'une carte, image SVG, export BPMN 2.0 (`GET /api/maps/{id}/pmap`, `copy` et `bpmn`) | oui | les règles que citent les fiches écrites ; pas de champ quand elles n'en citent aucune |
| Projet en PDF (`purpose=pdf`) | oui | les règles citées, pour l'annexe du document ; pas de champ quand aucune |
| Vue BPMN 2.0 (`purpose=view`) | oui | jamais |
| Modèle d'une duplication | sans objet : la duplication ne copie pas les fiches (AR-10) | le référentiel entier |
| Proposition de l'assistant ouverte en nouveau projet | les numéros des fiches reprises du projet d'origine | le référentiel entier du projet d'origine |
| Ce que reçoit l'assistant (le projet, la carte ouverte) | jamais | jamais |

L'assistant ne reçoit ni le référentiel ni les numéros cités, et ses consignes restent sur le format 1.5 : aucun numéro de
règle ne part chez un fournisseur d'IA (ADR 118 et 128). Une proposition qu'il écrit connaît `rules` et `sheet.rules` et
n'en garde aucun.

### 12.4 À l'ouverture, à la duplication, à l'insertion

- **Ouvrir un fichier** (`import-pmap`) : son référentiel devient celui du projet créé, avec la date de chargement du
  fichier (`loaded_at`), ou l'instant de l'ouverture quand il n'en porte pas ; les numéros cités entrent dans le brouillon
  de chaque fiche.
- **Dupliquer un projet** : le référentiel de la source est copié, avec sa date de chargement.
- **Insérer un fichier comme étape détaillée, ou remplacer le détail d'une étape** : le référentiel du fichier **n'est
  pas repris** (le projet garde le sien, que seul un chargement remplace) ; les numéros que citent ses fiches sont gardés,
  et ceux que le référentiel du projet ne connaît pas s'affichent « Règle à définir ».
- **Écrire une copie** : les textes d'une règle sont écrits tels quels, jamais rognés.

## 13. Les caractères refusés (1.6)

**Ce que c'est.** Trois sortes de caractères n'ont pas leur place dans un texte. Ils sont invisibles à l'écran, et
pourtant ils changent ce qui s'affiche, ou ne sont pas du texte : un texte qui en porte n'affiche plus ce qui est écrit.
Ils arrivent par copier-coller (un chemin copié depuis les propriétés d'un fichier commence par `U+202A`). Depuis la 3.5,
l'application cesse de les accepter (ADR 122).

| Sorte | Points de code | Pourquoi |
|---|---|---|
| Les **neuf caractères de sens d'écriture à état** | `U+202A`, `U+202B`, `U+202C`, `U+202D`, `U+202E`, `U+2066`, `U+2067`, `U+2068`, `U+2069` | Chacun change l'ordre d'affichage de tout ce qui le suit, jusqu'à sa fermeture |
| Deux **non-caractères** | `U+FFFE`, `U+FFFF` | Unicode ne les attribuera jamais ; ils ne servent qu'à tromper un outil |
| Les **demi-substituts isolés** | une unité `U+D800` à `U+DFFF` sans sa paire | Ce n'est pas du texte Unicode : il ne s'écrit pas en UTF-8 |

**Sont gardés**, parce qu'ils sont légitimes et sans état : les marques de sens `U+200E` et `U+200F`, les liants `U+200C`
et `U+200D`.

**La règle, par situation :**

| Situation | Règle |
|---|---|
| Une saisie dans l'application | Ces caractères sont **retirés**, comme les blancs de tête et de fin. Jamais un refus : la personne ne les voit pas |
| Un fichier 1.5 ou antérieur | **Toujours lu.** Les caractères à état et les non-caractères sont retirés de chaque texte, à la lecture |
| Un fichier 1.6 | **Refusé** s'il porte l'un d'eux dans une chaîne, quelle qu'elle soit : texte, identifiant, nom de propriété, texte d'une règle. Le défaut est rendu à sa place (`VALEUR_INVALIDE`, sous le nom de la propriété) |
| Un demi-substitut isolé | Refusé dans un fichier de toute version, comme un texte qui ne se lit pas (`PMAP_JSON`) |
| Les textes d'une règle | **Jamais nettoyés** : ils sont ceux de la source, qui fait foi ; un tel caractère y refuse le document de règles au chargement (`docs/regles-1.0.md`, section 4), et un `.pmap` 1.6 qui en porte un est refusé |

**L'obligation de qui écrit.** Toute copie qu'écrit l'application, **de 1.2 à 1.6**, passe chaque texte saisi par la
règle de retrait : un fichier qu'elle écrit ne porte jamais l'un de ces caractères, même depuis une base de la 3.4 mise à
jour sur place, que rien ne nettoie (le retrait se fait à l'écriture du fichier). Le retrait peut dévoiler un texte que
les règles refusent : un texte obligatoire qui devient vide (`U+202E` seul), une balise que le caractère coupait (`<`,
`U+202E`, `b>` devient `<b>`), une adresse réduite à ses deux barres obliques inverses. L'application n'écrit alors pas
le fichier et nomme le champ (`CHAMP_OBLIGATOIRE`, `TEXTE_HTML_INTERDIT`, `ADRESSE_INVALIDE`) : la personne corrige le
texte, puis refait la copie. Tout autre écrivain a la même obligation : un fichier 1.6 où il laisse l'un de ces caractères
est refusé.

**L'écriture des chaînes.** L'application écrit les chaînes d'un `.pmap` avec la table d'échappement du paquet
(`docs/format-topogenia.md`, section 7) : `U+00A0` s'écrit `\u00A0`, un caractère hors du plan de base par ses deux
substituts, et ses octets ne dépendent pas du moteur qui l'écrit (ADR 124 et 128). Un lecteur n'en exige rien : un `.pmap`
n'est pas soumis à l'écriture canonique, tout JSON valide qui suit ces règles est lu.

## 14. Notes, marques et traductions de la 3.6 (1.7)

**Ce que c'est.** Une **note** est un texte libre accroché à une carte (son en-tête), à une étape ou à une flèche : une
légende, une remarque relevée sur un tableau, un mot illisible à faire relire. La **marque « à vérifier »** dit qu'une
personne doit relire un couloir, une étape, une flèche ou une note : une capture de tableau ou une proposition de l'IA la
pose sur ce dont elle n'est pas sûre, et une personne la retire. La 3.6 traduit aussi des textes que les versions
d'avant ne traduisaient pas : la description du projet, les textes d'une fiche, les lignes de son mode opératoire, les
noms de ses documents, ses irritants, et les noms d'outils du projet. Un `.pmap` 1.7 porte tout cela.

```json
{
  "format": "topogenia",
  "version": "1.7",
  "project": { "name": "Clôture", "description": "La clôture du mois.", "description_translations": { "en": "The month end." },
    "tool_translations": [ { "name": "Tableur", "translations": { "en": "Spreadsheet" } } ] },
  "map": {
    "notes": [ { "text": "Légende : rouge = urgent", "ink_color": "red" } ],
    "lanes": [ { "id": "c1", "name": "Comptable", "needs_review": true } ],
    "steps": [
      { "id": "e1", "lane": "c1", "label": "Extraire",
        "notes": [ { "text": "Mot illisible", "needs_review": true, "offset": { "x": -30, "y": 45 }, "translations": { "en": "Unreadable word" } } ],
        "sheet": { "purpose": "Sortir les chiffres.", "purpose_translations": { "en": "Get the figures." }, "tools": "Tableur",
          "procedure": [ { "id": "op-1", "text": "Contrôler", "tool": "Tableur", "translations": { "en": "Check" } } ] } },
      { "id": "e2", "lane": "c1", "label": "Valider" }
    ],
    "flows": [ { "source": "e1", "target": "e2", "needs_review": true, "notes": [ { "text": "Par courriel" } ] } ]
  }
}
```

### 14.1 Les propriétés

| Propriété | Règle |
|---|---|
| `map.notes`, `step.notes`, `flow.notes` | Les notes de l'en-tête d'une carte, d'une étape, d'une flèche, dans leur ordre, qui est leur rang. Deux notes au même texte restent deux notes |
| `note.text` | Obligatoire, un texte saisi de 2 000 caractères au plus |
| `note.ink_color` | Facultatif, la couleur du feutre : `black`, `blue`, `red`, `green`, `orange`, `purple`, `yellow`, `pink` ou `other`, sans tenir compte de la casse. Un autre code n'est jamais refusé, quelle que soit sa longueur : il est lu comme `other` (le paquet `.topogenia`, lui, borne ce code à 60 caractères) ; un code vide, comme aucune couleur ; seuls les caractères refusés de la section 13 le font refuser, comme dans tout texte du fichier |
| `note.needs_review` | Facultatif, la marque « à vérifier » de la note |
| `note.offset` | Facultatif, `{ "x", "y" }` : le décalage de la note par rapport au centre de son étape ou au milieu de sa flèche, deux entiers de -600 à 600, les deux axes ensemble. **Interdit sur une note d'en-tête** (`map.notes`) |
| `note.translations` | Facultatif, le texte de la note dans les autres langues configurées |
| `lane.needs_review`, `step.needs_review`, `flow.needs_review` | Facultatif, la marque « à vérifier ». La copie ne l'écrit que posée, jamais `false` |
| `project.description_translations` | La description du projet par langue ; sans description, elles ne sont pas gardées |
| `project.tool_translations` | `[{ "name", "translations" }]` : un nom d'outil du projet (200 caractères) et ses traductions ; un nom une seule fois, sans tenir compte de la casse ; aucun séparateur d'outils, ni dans le nom ni dans ses traductions |
| `sheet.actor_translations`, `sheet.purpose_translations`, `sheet.free_text_translations` | L'acteur, le but et le texte libre de la fiche par langue ; sans le texte d'origine, elles ne sont pas gardées |
| `procedure[].id` | Facultatif, l'identifiant de la ligne, unique dans tout le fichier comme tout identifiant (section 3). Il sert à désigner une ligne quand deux lignes portent le même texte |
| `procedure[].translations` | Le texte de la ligne par langue |
| `outputs[].translations`, `inputs[].translations` | Le nom du document par langue |
| `uses[].pain_point_translations`, `uses[].action_translations` | L'irritant et son action par langue |

**Aucun séparateur dans un nom d'outil.** Un nom d'outil de `project.tool_translations`, ou sa traduction, ne contient
aucun séparateur d'outils : la liste des outils d'une fiche, relue, le couperait en deux. Les séparateurs sont la
virgule `,`, le point-virgule `;`, le retour à la ligne (U+000A, U+000D), `、` (U+3001), `，` (U+FF0C), `；` (U+FF1B)
et `､` (U+FF64). Le point médian (U+30FB, U+FF65) et la barre oblique n'en sont pas : ils tiennent les parties d'un
même nom. Le schéma et le lecteur refusent les mêmes ; un retour à la ligne au début ou à la fin d'un nom est retiré
avant ce contrôle, comme tout blanc.

**La longueur d'une traduction** suit son texte d'origine : la même borne pour les textes que la 3.5 traduisait, une fois
et demie cette borne pour ceux que la 3.6 ajoute. Elle suit les règles de toute traduction d'un fichier : une langue
configurée, jamais la langue d'origine.

| Texte traduit | Longueur de la traduction, en caractères |
|---|---|
| Nom du projet, nom et résumé d'une carte | 200 |
| Nom d'un couloir, libellé d'une étape | 150 |
| Libellé d'une flèche | 60 |
| Description du projet, acteur et but d'une fiche | 6 000 |
| Texte libre d'une fiche | 30 000 |
| Ligne du déroulé | 1 500 |
| Nom d'un document, nom d'un outil | 300 |
| Irritant, note | 3 000 |
| Action d'un irritant | 750 |

### 14.2 Ce que le fichier ne porte pas

- **Aucune image, aucune pièce jointe.** Les images jointes à une carte restent dans le projet ; la copie compte celles
  qu'elle laisse, pour que la personne le sache. Le paquet `.topogenia` (`docs/format-topogenia.md`) les emporte.
- **D'une traduction, le texte seul** : ni sa provenance (saisie ou automatique) ni son témoin « à revoir ». Toute
  traduction lue dans un fichier entre comme saisie par la personne qui l'ouvre.
- **D'un acteur qui porte le nom du couloir de son étape, une traduction à lui.** La copie écrit la sienne, qui est celle
  du couloir : qui lit le fichier sans l'application la trouve ainsi sur la fiche. À l'ouverture, `actor_translations` est
  ignoré pour cet acteur : il prend les traductions que le fichier donne au couloir.
- **Aucun identifiant du projet.** L'identifiant d'une ligne (`procedure[].id`) vaut dans le fichier seulement : à
  l'ouverture, chaque note, chaque ligne et chaque nom d'outil reçoit un identifiant neuf.

Le fichier porte le texte d'une traduction, pas son témoin « à revoir » : à l'ouverture, chaque traduction est
tenue pour confirmée, sauf celles d'une flèche sans libellé, que l'application garde « à revoir » pour le libellé que la
flèche prendra peut-être. La copie compte les traductions qu'elle écrit et qui portaient ce témoin, pour que l'écran
le dise ; une copie « compatible 3.5 » ne compte que celles qu'elle garde.

### 14.3 Ce que le lecteur vérifie

Le schéma `schemas/pmap-1.7.schema.json` accepte, et le lecteur refuse :

- plus de 2 000 notes dans le fichier, toutes cartes confondues (`NOTES_PROJET_LIMITE`, à `map`). C'est la seule borne
  contrôlée : une carte peut en porter plus de 500, la borne qu'une personne rencontre en ajoutant une note à la main.
  Dissoudre un détail peut amener une carte au-delà : la copie qu'on en fait doit se rouvrir ;
- un décalage sur une note d'en-tête (vide ou sur un seul axe, le schéma le refuse déjà) ;
- un nom d'outil écrit deux fois, sans tenir compte de la casse ;
- une propriété de la 1.7 dans un fichier qui déclare une version plus ancienne : elle y est inconnue.

Dans une **proposition** de l'assistant ou d'une capture de tableau, un texte de note de plus de 2 000 caractères n'est
ni refusé ni tronqué : il est découpé en notes qui se suivent, ses traductions restant sur la première.

### 14.4 Ce que chaque copie porte

| Copie | Notes, marques, traductions de la 3.6 |
|---|---|
| **Télécharger une copie** (le projet), la copie d'une carte | Tout : notes de chaque carte, marques, traductions ; avec les fiches, leurs traductions et les noms d'outils qu'elles citent |
| **Dupliquer le projet** | Les notes avec leurs traductions, les marques, les traductions de la description ; sans les fiches, donc sans leurs traductions ni les noms d'outils ; sans pièce jointe |
| Une proposition appliquée à la carte ouverte | Ses notes s'ajoutent après celles de la carte, sans en retirer ni en réunir aucune, et ses marques se posent ; au-delà de 500 notes sur une carte ou de 2 000 dans le projet, elle est refusée entière, dès son aperçu. Les traductions s'écrivent sur les textes qu'elle n'a pas changés, jamais sur une traduction confirmée par une personne. Coller une copie entière comme proposition ajoute donc ses notes une seconde fois ; l'aperçu les liste |
| Une proposition ouverte en nouveau projet | Les notes de la carte d'origine suivent : celles d'une étape ou d'une flèche gardée restent sur elle, avant celles de la proposition ; celles dont l'étape, la flèche ou la carte n'est pas reprise vont à l'en-tête, marquées « à vérifier », sans décalage. Aucune note n'est perdue. Les traductions de l'origine suivent aussi, pour chaque texte que la proposition n'a pas réécrit, et ce texte est dans la langue du nouveau projet (14.7). Une étape gardée garde aussi ce que la proposition omet de sa fiche, et son détail si la proposition ne change pas les niveaux |
| La vue BPMN (la carte seule), le PDF de projet (la carte et ses détails) | Les notes, les marques et les traductions de ce que la copie montre, pour que la sortie les dessine et montre les fiches traduites |
| Ce que lit l'assistant | Rien de tout cela ; ses textes sont dans la langue du fichier (14.7), sans traduction à côté |

Les notes à la corbeille ne sont jamais copiées.

Un détail sans étape qui porte des notes d'en-tête est écrit et relu avec ses notes ; sans note, il n'est pas écrit.
Une copie « compatible 3.5 » ne l'écrit pas : ses notes sont comptées dans ce qu'elle laisse.

### 14.5 Compatible 3.5

Une version 3.5 de l'application refuse un fichier 1.7 en entier. Pour lui remettre un fichier, la copie peut être faite
**« Compatible 3.5 »** : les notes, les marques et les traductions de la 3.6 sont laissées de côté, le fichier part en
1.6 ou avant, et la copie rend le compte exact de ce qu'elle a laissé (notes, marques, traductions). Rien n'est retiré du
projet. Un projet qui ne porte aucune de ces nouveautés part de lui-même en 1.6 ou avant, sans rien perdre.

### 14.6 À l'ouverture et à l'insertion

À l'ouverture, les notes sont créées dans la langue du fichier, dans l'ordre du fichier, avec leur couleur, leur marque
et leur décalage ; les marques des couloirs, des étapes et des flèches sont posées. À l'insertion d'un fichier sous une
étape, les notes prennent la langue du fichier (celle de la carte de l'étape quand le fichier n'en déclare pas), et une
traduction vers une langue que l'application n'a pas est écartée, comme pour les autres textes ; à l'ouverture, elle
est un défaut du fichier, rendu à sa place.

Un nom d'outil appartient au projet et n'a que sa langue. À l'insertion d'un fichier d'une autre langue, un outil que le
fichier traduit dans la langue du projet y prend ce nom, dans la fiche comme sur la ligne, et son nom d'origine devient
sa traduction : aucun des deux n'est perdu. Un outil que le projet a déjà sous ce nom est repris, avec la traduction
qu'il a, et la fiche le cite comme le projet l'écrit. Un outil que le fichier ne traduit pas dans cette langue garde
son nom. Un outil qu'aucune fiche du fichier ne cite n'est pas repris et ne gêne aucun autre.

**Deux outils ne deviennent jamais un seul.** Quand plusieurs outils cités par les fiches porteraient le même nom dans la
langue du projet (`Scale` et `Weighbridge` traduits tous deux par « Balance », ou un outil traduit par le nom d'un autre),
chacun garde son nom d'origine. L'insertion n'est pas refusée : l'aperçu nomme ces outils et le nom qu'ils auraient eu
(`shared_tools` : `[{ "name", "tools" }]`), l'insertion et le remplacement aussi quand les fiches sont reprises. La
personne les renomme ensuite dans leurs fiches si elle le souhaite.

### 14.7 Une seule langue par fichier

Un fichier a une langue, celle de son projet (`project.language`), et une ouverture lit tous ses textes dans cette
langue. Un projet peut pourtant tenir des textes d'une autre langue : un couloir, une étape, une flèche, un résumé, un
commentaire de présentation, une note, un document ou un point de douleur d'un détail inséré depuis un fichier d'une
autre langue, ou la version validée d'une fiche écrite avant un changement de la langue d'origine. Pour un tel texte,
quand sa traduction vers la langue du fichier existe, le fichier porte cette traduction comme texte, et le texte
d'origine comme traduction dans sa propre langue : aucun des deux n'est perdu, chacun garde sa langue. Sans traduction
vers la langue du fichier, le texte reste tel quel. Un fichier ne porte jamais de traduction vers sa propre langue ; un
lecteur qui en reçoit une l'ignore, y compris pour un nom d'outil.

- **Les outils d'une fiche** (`tools` et `tool`) suivent la même règle. Leurs noms dans l'autre langue sont dans
  `tool_translations`, une fois pour tout le projet.
- **Une traduction plus longue que la borne d'un texte** (une traduction peut la dépasser de moitié) n'en prend pas la
  place : l'ouverture refuserait le fichier. Le texte reste dans sa langue, et cette traduction n'est pas écrite. La
  copie et la duplication le comptent parmi les traductions non reprises. Le PDF, le `.bpmn` et la vue BPMN, que rien ne
  rouvre, n'ont pas cette borne : chaque texte y est dans la langue du fichier.
- **Ce que lit l'assistant** suit la même règle, sans traduction à côté du texte. La fiche dont il range les notes garde
  les mots dans lesquels elles ont été saisies ; les noms et les libellés de la carte gardent aussi les leurs, avec leurs
  traductions, une proposition se comparant à la carte dans ces mots.
- **Une proposition ouverte en nouveau projet** suit la même règle, vers la langue qu'elle déclare. Un couloir, une étape,
  une flèche, un résumé ou la description que la proposition n'a pas réécrits prennent leur texte dans cette langue, et
  leurs mots d'origine restent comme traduction : l'étape « Set the block » d'un détail anglais s'appelle « Poser la
  cale » dans le nouveau projet français, « Set the block » restant sa traduction anglaise. Une traduction que donne la
  proposition l'emporte. Sans traduction vers cette langue, le texte reste tel quel ; un texte réécrit ne reprend aucune
  traduction. Un couloir dont l'identifiant a changé se retrouve par son nom.
