<!-- 147-une-regle-de-coupe-des-lignes.md -->
<!-- One rule to break the lines of a text (3.6, lot 2): one module read by every place that cuts or abridges, for a family of writings and never for one language; the classes of characters as data in a JSON file read by the module and copied by the site; a symbol bound to its number and never a counter; graphemes counted; a Latin word cut only when it alone exceeds a line, a Latin code never cut after its hyphen; the measure given the language of the text and the legible rendering, a full-width closing bracket measured half wide at the end of a line; one table of wide characters; line-break strict on screen; the video and the BPMN view by the same rule (balanced subtitles, lane names by height, vertical titles by the writing mode, bounds); the limits measured, what is set aside -->

# 147 - Une seule règle de coupe des lignes

Statut : acceptée le 07/12/2026 au lot 2 de la 3.6 (tâche 2.1), écrite avant le code du lot. Écrit la règle du plan de
la 3.6, gardé hors du dépôt (III.B, B1 à B3, lignes 749-777), sur les mesures M7, M8 et M9 du lot 0
(`lots/lot-0/mesures/rendu-chromium/rapport.md`, gardé hors du dépôt, cité « M7 », « M8 », « M9 ») et après les deux
contre-lectures du cadrage du lot 2. Suit la décision 134 (aucun code de langue dans un script) et la décision 140 (une
règle d'une famille d'écritures, jamais d'une langue). La décision 148 dit la langue posée sur chaque texte ; celle-ci
dit où une ligne se coupe.

## Contexte

- **Cinq endroits coupent un texte écrit sans espaces, chacun par sa règle** (plan, lignes 645-656) :
  `web/src/features/map/model/textSize.ts:61` (5 signes interdits en tête), `features/map/export/project/pageFlow.ts:60`
  (15 signes), `features/map/presenter/model/subtitles.ts:11` (7 signes après lesquels couper, rien contre un signe en
  tête), `features/map/export/mermaid.ts:42-43` (un tiret posé à 23 caractères, même dans une écriture sans espaces),
  `features/map/video/videoStageCanvas.ts:183` (aux espaces seulement). Aucun ne porte les petits kana, le signe
  d'allongement ni le point médian.
- **Les abrègements comptent des unités** (`textSize.ts:119`, `export/project/tablePages.ts:82`), ou des points de code
  (`clamped`, `export/svgDraw.ts:50`) ; la vue BPMN ajoute `…` sans raccourcir la ligne (`Lines`,
  `bpmn/view/BpmnShapes.tsx:27`). La découpe en grappes existe déjà (`arialWidth.ts:29`).
- **Trois tables des caractères larges.** Celle de `textSize.ts:23` est juste : elle s'arrête à U+FF60 et reprend de
  U+FFE0 à U+FFE6. `subtitles.ts:8` fait de même. Celle de `export/arialWidth.ts:36` compte U+FF61 à U+FFEF pour un
  cadratin, le double de leur chasse.
- **À l'écran**, le navigateur coupe seul, et aucune feuille de style ne porte la règle stricte.
- **La vidéo** écrase en largeur une phrase sans espaces (`videoStageCanvas.ts:443`) ; les noms de couloirs (`:322`) et
  le cartouche du titre (`:350`) de même ; l'étiquette des documents n'a pas de largeur maximale (`:260`, `:270`) ;
  l'abrègement d'un irritant ne cherche qu'une fin de phrase latine (`videoTimeline.ts:119-121`).
- **La vue BPMN** tourne le titre d'un couloir d'un quart de tour en bloc (`bpmn/view/BpmnDrawing.tsx:109`), dans une
  bande de 30 px, sans mesure, sans coupe ni abrègement, en toute langue.
- **Les mesures du lot 0.**
  - M7 : `line-break: strict` laisse 1 ligne ouverte par un signe interdit, contre 312 sans lui. La coupe de l'écran
    et celle du prototype de la règle diffèrent dans 35 cas sur 2 849 (1,2 %). La mesure du canevas par défaut en
    donne 117 : sans `textRendering = 'optimizeLegibility'`, 4 % des coupes tombent un caractère trop tôt. Chromium
    coupe autrement selon la langue du document (33 cas sur 2 849).
  - M8 : un titre écrit par `writing-mode: vertical-rl` se rend juste dans le SVG et dans la capture ; un passage
    latin s'y lit de haut en bas (`text-orientation: mixed`).
  - M9 : un canevas sans langue dessine les idéogrammes avec les formes chinoises dans Chromium.
- **La pratique du marché.** Word et InDesign appliquent les règles de composition publiées (« kinsoku ») : des signes
  interdits en tête et en fin de ligne, en mode strict ou normal. CSS fait de même par `line-break: strict`. Excel
  replie le texte d'une cellule à la largeur de la colonne, sans règle de composition documentée (source citée par
  une contre-lecture, non relue).

## Décision

1. **Un module, une règle, aucune langue.** `web/src/shared/text/lineBreak.ts` coupe et abrège pour tous :
   `textSize.ts:61` et ses abrègements (`:119`), `pageFlow.ts:60`, `subtitles.ts:11`, `mermaid.ts:42-43` et ses boîtes
   (`:191`, `:215-228`), `videoStageCanvas.ts:183`, `tablePages.ts:82`, `svgDraw.ts:50`, `BpmnShapes.tsx:27`, et la
   relecture d'un Mermaid (`project/files/mermaidImport.ts:137`). Aucun endroit ne coupe seul. Le module ne reçoit
   aucune langue pour couper : il lit des classes de caractères.
   - **Les écritures sans espace entre les mots** se coupent entre deux caractères, sauf où une classe l'interdit
     (point 2).
   - **Les écritures que coupe un dictionnaire** (thaï, lao, khmer, birman : la classe SA de l'annexe 14 d'Unicode) se
     coupent aux frontières de mots d'`Intl.Segmenter`, sans langue donnée. Essayé : un texte thaï se découpe en mots
     sous une locale française.
   - **Le coréen** se coupe entre ses syllabes, comme l'écran, jamais dans une syllabe écrite en jamo : une telle
     syllabe est une seule grappe.
2. **Les classes sont une donnée**, tenue dans `web/src/shared/text/lineBreak.classes.json`, que `lineBreak.ts` lit.
   Elle se lit sans TypeScript : le site du lot 9 en copie le contenu, et son essai le compare. Son contenu de départ
   est celui du prototype de M7 (`mesurer.mjs:31-35`), complété après la contre-lecture :
   - **ne commencent pas une ligne** : la ponctuation fermante, les petits kana, le signe d'allongement, le point
     médian, les signes d'itération ; `！`, `？`, `：`, `；`, `〜`, `～`, `…`, `‥`, `‼`, `⁇`, `⁈`, `⁉`, même seuls ; et
     en plus `‐` (U+2010), `゠` (U+30A0), la ponctuation et les petits kana de demi-chasse (U+FF61, U+FF63 à U+FF65,
     U+FF67 à U+FF70) ;
   - **ne terminent pas une ligne** : les parenthèses et crochets ouvrants, et en plus `｢` (U+FF62) ;
   - **ne se séparent pas** : les signes doublés (`―` U+2015 compris), et en plus `〳`, `〴`, `〵` (U+3033 à U+3035) ;
     un préfixe ou un suffixe et son nombre (point 3) ; un nombre ou un code écrit en lettres latines (point 5).
   Ce sont les classes de la famille des écritures Han et kana, d'après les règles de composition publiées (W3C,
   « Requirements for Japanese Text Layout » ; JIS X 4051). Une autre famille ajoute ses classes au fichier, sans code.
3. **Un symbole lié à son nombre, jamais un compteur. Tranché au cadrage du lot 2.** Le préfixe ou le suffixe qui ne
   se sépare pas de son nombre est un symbole : `¥`, `￥`, `$`, `£`, `€`, `#`, `№`, `%`, `％`, `‰`, `℃`, `°`, et ceux du
   prototype. Un compteur (des exemples : `円`, `件`, `日`) n'en est pas, et le prototype les perd. **Raison** : l'écran
   coupe entre un nombre et un compteur ; M7 n'a pas éprouvé ce lien (les 128 compteurs du fichier de langue japonais
   suivent une espace, aucun sans) ; aucune cause d'écart de M7 n'en vient. `〒` n'est pas ajouté : sa classe n'est pas
   vérifiable hors réseau.
4. **Les grappes.** La coupe et les abrègements comptent des grappes, par `Intl.Segmenter`, jamais des unités UTF-16
   ni des points de code, `…` compris. La vue BPMN et le SVG raccourcissent par grappe pour loger `…` dans la largeur.
   Un kana et sa marque, un émoji et son modificateur restent entiers. Un texte sans marque combinante garde la coupe
   du SVG d'aujourd'hui.
5. **Le mot latin et le code latin.**
   - Un mot latin n'est coupé que s'il dépasse seul une ligne vide : les sorties françaises et anglaises de référence
     restent identiques à l'octet.
   - **Un code latin n'est jamais coupé après son trait d'union, contre l'écran. Tranché au cadrage du lot 2** (M7,
     question de son rapport). **Raison** : la règle de B1 ne sépare pas un code écrit en lettres latines (plan,
     lignes 751-752), et un code coupé ne se relit plus. L'écart avec l'écran (8 cas de M7) est écrit dans les limites.
6. **La mesure.**
   - Elle est injectée : le module reçoit la fonction qui mesure. Le contexte de mesure de `textSize.ts` (`:42`) reçoit
     la langue du texte et `textRendering = 'optimizeLegibility'` (M7). La langue sert à la mesure, jamais à la règle.
   - **Une parenthèse ou un crochet fermant de pleine chasse, en fin de ligne, se mesure en demi-chasse, comme l'écran
     (`text-spacing-trim` de Chromium). Tranché au cadrage du lot 2** (M7, question de son rapport). **Raison** : l'écart
     avec l'écran tombe de 35 à 22 cas sur 2 849. La tolérance vaut pour `）」』】〕〉》］｝` seuls, jamais pour `、`
     ni `。`.
7. **Une seule table des caractères larges**, dans `lineBreak.ts` : la pleine chasse et les caractères larges, jamais
   la demi-chasse. C'est celle de `textSize.ts:23`, étendue aux plans idéographiques (U+20000 à U+3FFFD). Les katakana
   de demi-chasse n'y sont pas (un exemple : `ﾌﾟﾛｾｽ`). `textSize.ts:23` et `subtitles.ts:8` la lisent, `arialWidth.ts:36`
   aussi (décision 148, point 3), et la vue BPMN (point 11). `mermaid.ts:191` cesse de lire `WIDE_CHARACTER` pour couper.
8. **À l'écran, la même règle** par `line-break: strict`, dans `web/src/styles/base.css`. La règle n'agit que sur les
   kana et la ponctuation : le français et l'anglais ne changent pas à l'écran.
9. **L'export Mermaid** ne pose plus de tiret dans une écriture sans espaces ; il le garde dans un mot latin
   (`mermaid.test.ts:26-31`). La relecture d'un Mermaid suit. L'estimation des boîtes du diagramme « journey » lit la
   même règle.
   Une ligne que l'export Mermaid coupe sans espace finit par U+200B, l'espace sans chasse qu'Unicode donne pour une occasion de coupe sans espace, invisible au dessin ; la relecture recolle cette ligne à la suivante sans espace et ôte la marque, et un fichier de la 3.5, qui n'en a pas, se relit comme avant.
10. **La vidéo (B2).**
    - Les sous-titres tiennent sur deux lignes équilibrées.
    - Un nom de couloir prend jusqu'à trois lignes selon sa hauteur, par `laneLines`, comme la présentation à l'écran.
    - Le cartouche du titre prend la hauteur de son texte ; l'étiquette des documents est bornée.
    - L'abrègement d'un irritant reconnaît une fin de phrase de pleine chasse (`。`, `！`, `？`) : une règle de la
      famille de ponctuation, comme `.`, `!` et `?` pour l'écriture latine.
    - Le canevas reçoit `ctx.lang`, la langue de son texte (M9 ; décision 148, point 2). Plus aucun texte écrasé.
11. **La vue BPMN (B3).**
    - Le titre d'un couloir, celui du bassin et le nom de la carte passent par la même fonction
      (`BpmnDrawing.tsx:101-112`, `:140-143`).
    - Un titre où les caractères larges dominent, c'est-à-dire sont plus de la moitié de ses grappes hors espaces,
      s'écrit à la verticale par `writing-mode: vertical-rl` (M8), jamais en empilant les lettres : le signe
      d'allongement et les parenthèses prennent leur forme verticale. Les caractères larges sont ceux de la table du
      point 7.
    - La règle est par titre et par caractères. Un titre resté en français reste tourné ; un titre en katakana de
      demi-chasse aussi, puisqu'ils ne sont pas larges.
    - Le titre est borné par la hauteur du couloir ou du bassin, en toute langue : la borne manque aujourd'hui.
    - Le nom d'un document tient sur deux lignes, déjà réservées dans le tracé (`bpmn/model/bpmnLayout.ts:37`).
    - Le passage latin d'un titre vertical garde le sens par défaut (`text-orientation: mixed`), lu de haut en bas
      (M8).
    - La langue de chaque texte de la vue est celle de la décision 148, point 2.

## Limites

- **L'écart mesuré avec l'écran** reste de 22 cas sur 2 849 (0,8 %, M7) : 8 où l'écran coupe un code latin après son
  trait d'union, que la règle ne coupe pas ; 8 lignes à 2,5 px ou moins de la limite, un écart de mesure ; un `…` que
  `line-break: strict` laisse en tête de ligne à l'écran, que la règle interdit ; et des frontières entre un mot latin
  et une espace.
- **Un nombre et son compteur** se séparent en fin de ligne, comme à l'écran (un exemple : `3 件`).
- **Le passage latin d'un titre vertical** se lit de haut en bas, le haut des lettres vers la droite, quand un titre
  couché se lit de bas en haut : un titre qui mêle les deux écritures a deux sens de lecture, comme toute composition
  verticale.
- **Chromium coupe à l'écran selon la langue du document** (33 cas de M7, aucun dans Edge) : la règle, qui reçoit la
  langue pour mesurer, suit le texte et non la page.

## Écarté

- **Une règle de coupe propre au japonais**, ou une liste de signes écrite dans le code : une règle sur une langue,
  que le plan exclut ; le chinois en demanderait une copie, et le site du lot 9 ne lirait pas les classes.
- **Les compteurs parmi les suffixes liés à leur nombre** (le prototype de M7) : l'écran les sépare, aucune mesure ne
  les fonde (point 3).
- **`〒` parmi les préfixes** : sa classe n'est pas vérifiable hors réseau.
- **Couper un code latin après son trait d'union, comme l'écran** : un code coupé ne se relit plus, et la règle du
  plan ne sépare pas un code.
- **La tolérance de demi-chasse étendue à `、` et `。`** : M7 donne alors 2 672 cas identiques au lieu de 2 827.
- **Laisser un signe fermant de pleine chasse compter pleine largeur en fin de ligne** : 35 écarts avec l'écran au
  lieu de 22.
- **Couper une écriture coupée par dictionnaire caractère par caractère** : un mot thaï serait coupé en son milieu.
- **Une table des caractères larges par endroit** : `arialWidth.ts:36` compte la demi-chasse double ; une seule table
  tient l'interface, le SVG pour Office et la vue BPMN d'accord.
- **Empiler les lettres d'un titre vertical** : le signe d'allongement et les parenthèses gardent leur forme
  horizontale (M8, la façon que le plan refuse).
- **Changer le sens du passage latin d'un titre vertical** : le plan ne le change que sur mesure, et M8 ne le demande
  pas.
- **Mesurer sans la langue ni `optimizeLegibility`** : 4 % des coupes tomberaient un caractère trop tôt.

## Conséquences

- Les sorties françaises et anglaises ne changent pas, à l'octet près : le SVG de référence
  (`features/map/export/references/sample-map.svg`), les attentes écrites de `textSize.test.ts`, `mermaid.test.ts`,
  `subtitles.test.ts`, `pageFlow.test.ts` et `tablePages.test.ts`, gardées telles quelles, les empreintes des six PDF
  d'essai figées avant le lot.
- Changent à l'écran, en toute langue : un abrègement de la vue BPMN qui débordait, et un titre de couloir ou de
  bassin trop long, désormais borné par sa hauteur.
- Le module sert ensuite au lot 3 (la mesure des lignes du PDF), au lot 6 (la feuille de synthèse) et au lot 10
  (`.pptx`). Le site du lot 9 copie les classes et compare sa copie.
- Aucun texte nouveau, aucune donnée de langue sous `locale` : la règle ne connaît que des classes de caractères.
- Ni le cœur, ni la base, ni le format ne changent.

## Vérification

- Depuis `web/` : `npx vitest run src/shared/text/lineBreak.test.ts`, puis les essais des endroits qui coupent
  (`textSize`, `pageFlow`, `subtitles`, `mermaid`, `mermaidImport`, `tablePages`, `videoStageCanvas`, `BpmnView`).
- Chaque classe est prouvée sur des exemples japonais et chinois ; un texte thaï coupé entre ses mots ; un texte coréen
  entre ses syllabes, jamais dans une syllabe en jamo ; les katakana de demi-chasse comptés étroits, un caractère d'un
  plan idéographique compté large.
- Une scène française de la vidéo dessinée sur un canevas espion, écrite avant tout changement, verte avant et après.
- Témoins de mutation : « pas en tête de ligne » retiré, le cas `ッ` tombe ; « un mot latin coupé seulement s'il dépasse
  seul » retiré, une sortie de référence française change ; le thaï coupé caractère par caractère, son essai tombe ;
  `ctx.lang` retiré du canevas de la vidéo ; la règle des caractères larges dominants retirée de la vue BPMN.
- `web/src/test/languages.test.ts` reste vert : aucun code de langue dans le module.
