<!-- 156-feuille-de-synthese-d-une-amelioration.md -->
<!-- The summary sheet of an improvement (3.6, lot 6): one page, A3 or A4 landscape, six blocks in two columns as the A3 report of the market (theme, current situation, causes, countermeasures, effect, next steps), no block of objective, countermeasures and effect apart, an optional sign-off block titled by gesture; every rule for a family, never for a language (sums by the number formatter, a sign Inter lacks by the guard of the fonts, the near-zero gap read on the written text with the zero of its language, the order of the sign-off block a datum of the language); the near-zero gap settledChangeOf(row, language), the difference of the charge after decision 136, the pain points counted by lines; what the sheet reads for each before state (origin or milestone, photo or reference, none), everything read by a role, never the map of the editor, and the mentions of what a photo does not keep; the page, its band, its thumbnail, its fonts and the language of each line; the dialog, the command, the rate and the currency kept by the browser only; the milestone of the sample projects; the limits, what is set aside -->

# 156 - La feuille de synthèse d'une amélioration

Statut : acceptée le 18/12/2026 au lot 6 de la 3.6 (tâche 6.1), écrite avant le code du lot (tâches 6.3 à 6.8) ;
**amendée le 18/12/2026 à l'étape 6.5** (« Amendements », 1) ; sans objet si le lot 6 se retire. Écrit la règle du
plan de la 3.6, gardé hors du dépôt (III.H, lignes 1855-2122), sur le cadrage du lot corrigé par ses contre-lectures
et sur les mesures M21 (la pratique du marché) et M22 (le jalon de l'exemple) du lot 0 (`lots/lot-0/mesures/`, gardé
hors du dépôt). **Renvoie à la décision 136 pour les chiffres** (la différence des deux charges, son arrondi, ses quatre
cas, l'argent, les comptes), sans la redire. Lit ce que la décision 155 ajoute à l'hôte. Suit les décisions 134 (une
propriété d'une langue est une donnée), 147 (une seule règle de coupe des lignes), 148 (chaque texte garde sa langue
dans les sorties), 139 (la police japonaise des PDF) et 113 (le projet en PDF, dont elle réemploie les aides).

## Contexte

- **La notion.** Une feuille de synthèse résume une amélioration sur une seule page : ce qu'on a voulu améliorer, où
  l'on en était, pourquoi, ce qu'on a fait, ce que cela a donné, ce qui reste à faire. C'est la pratique du rapport A3
  de l'atelier et des cercles de qualité : une page qui se présente, se fait valider et se garde.
- **La pratique du marché**, lue au lot 0 (M21), puis aux contre-lectures du cadrage :
  - le rapport A3 publié par la fondation Toyota (p. 35, « まとめのフォーマット（Ａ３用紙１枚） ») : une page en paysage,
    un bandeau (thème, date, nom), deux colonnes ; à gauche le choix du thème, l'état des lieux et l'objectif ; à droite
    l'analyse des causes, un tableau des contre-mesures et de leur effet, puis la standardisation et la suite ;
  - le rapport d'amélioration de l'hôpital municipal d'Akashi (p. 1, « 是正・予防（改善）報告書 ») : constat, causes,
    mesures, vérification de l'effet, et des cases de visa du rédacteur au supérieur ;
  - la proposition d'amélioration, établie avant la vérification de l'effet, s'arrête aux mesures :
    « 業務改善（BPR）実践ハンドブック » (préfecture d'Ishikawa, p. 25 et 27), « 改善の手順 ～QCストーリーとその選択～ »
    (JUSE, n° 2, p. 2, et n° 3, p. 1) et la première note « ＊ » de « 是正・予防（改善）報告書 » (Akashi, p. 1). La
    fiche « 改善提案票 » (hôpital Mazda, p. 1) n'est citée que pour son intitulé : remplie après la réalisation, elle
    chiffre l'effet obtenu ;
  - le cartouche de la préfecture de Kyoto (`tejun.pdf`, p. 3, 11, 14, 20) : `作成者`, `確認者`, `承認者` (rédacteur,
    vérificateur, approbateur : l'acteur nommé par son geste, que la feuille abrège au geste, `作成`, `確認`, `承認`),
    de gauche à droite, chaque case avec la fonction, le sceau et la date. « 山口県警察業務改善提案処理要綱 » (police
    de la préfecture de Yamaguchi, p. 3) intitule ses cases par grade et les range dans l'autre sens, le
    contre-exemple ; deux modèles A3 anglophones, « A3 Problem-Solving Template » (University of South Carolina, p. 1)
    et « Training on A3 with 8 Step Problem Solving » (JTEKT North America, p. 6), n'ont pas de grille de visas,
    seulement l'auteur, la date et le commanditaire dans le bandeau.
- **Ce que Topogenia a déjà.** La comparaison de deux états, l'état présent ou un jalon (décisions 121 et 127), jamais
  une photo (`src/Topogenia.Application/Milestones/StateComparison.cs:23`) ; un état cible porte son état d'origine, qui
  est un jalon (décision 127) ; une photo ne range que les douze indicateurs
  (`src/Topogenia.Domain/Model/SnapshotRecords.cs:30-64` (non publié)) ; la charge n'en est pas, elle se lit par `comparison/map`
  (`value_stream.totals.charge_hours`, `charge_complete`). Le PDF du projet (décision 113) a les aides d'une page :
  `registerFonts`, `writingOf`, `imagePlacement` (`web/src/features/map/export/pdf.ts:75-80`), la carte redessinée par
  `svgText` et `mapRaster` (`web/src/features/map/state/actions/projectPdf.ts:91-104`). La carte de l'éditeur est lue
  par la personne (`src/Topogenia.Application/Maps/MapQueries.cs:27`) et peut être une carte de détail. Le stockage du
  navigateur n'est admis que dans deux fichiers (`web/src/features/map/state/preferences.test.ts:166-177`).
- **Le projet d'exemple** n'a qu'une photo, « Avant l'atelier », prise sur l'état présent, et aucun jalon
  (`samples/README.md`) : il ne montre aucune feuille complète, et un gel de l'exemple tel quel ne donnerait que des
  écarts nuls (M22).

## Décision

1. **Une page, six blocs, deux colonnes.** Fichier > Projet > « Feuille de synthèse… » produit un PDF d'**une page,
   toujours**, A3 (420 × 297 mm) ou A4 (297 × 210 mm) en paysage, marge `PDF_MARGIN`, sur le modèle du rapport A3 :
   - **l'ordre des blocs** : thème, état des lieux, causes, mesures, effet, suite (confirmé par M21). À gauche le thème
     (la description du projet), l'état des lieux (la vignette et les indicateurs d'avant), les causes ; à droite les
     mesures (un tableau : irritant, étape, action, responsable, échéance, état), l'effet, la suite ;
   - **le bandeau** : à gauche « CODE - nom du projet », puis les deux côtés (`comparison.side_title`), ou pour
     « Aucun », à leur place, « Aucun : proposition d'amélioration » (`improvement_sheet.none`), sans « avant » ni
     « après » (point 6) ; à droite la date et la classification, comme la page d'une carte (`writeMapPage`,
     `pdf.ts:218-229`) ; sous elles, le cartouche s'il est demandé (point 12). Au pied, `export.footer` ;
   - **pas de bloc « objectif »**, et **les mesures et l'effet séparés** (Écarté) ;
   - **le débordement** : une liste coupée finit par « et N autres » ; jamais de seconde page.
   Les règles des sorties existantes valent : la classification en haut à droite, aucun compte lu, le responsable d'une
   action tel que l'équipe l'a saisi, le nom du produit comme créateur (`PRODUCT_NAME`), aucun signet.
2. **Une règle pour une famille, jamais pour une langue.** Le japonais en est l'exemple mesuré, jamais la règle :
   - **les sommes** s'écrivent par `Intl.NumberFormat` dans la langue de l'interface, pour toute monnaie choisie. Le yen
     de pleine chasse d'une interface japonaise (`￥`, U+FFE5, par exemple `￥12,500`) est une sortie du formateur, pas
     un cas du code ;
   - **un signe qu'Inter ne porte pas** (U+FFE5 en est un, `pdf.ts:50`) suit la garde de la décision 148 : écrit dans la
     police réduite qui le porte (décision 139), sinon la ligne entière est dessinée. Aucun cas pour le yen ;
   - **l'écart presque nul** se lit sur le texte écrit, avec le zéro du formateur de sa langue (point 3) ;
   - **l'ordre des cases du cartouche** est une donnée de la langue, `locale.signoff_order` (point 12) ;
   - **la coupe des lignes** est celle de la décision 147, **la langue de chaque texte** celle de la décision 148, pour
     toute écriture (point 11).
   Aucun code de langue ni aucune branche propre à une langue dans le code (décision 134).
3. **L'écart presque nul : `settledChangeOf(row, language)`.** La règle d'affichage de la décision 136 (point 5) est une
   fonction pure, à côté de `changeRowsOf` (`web/src/features/map/model/snapshots.ts:75`), sous ce seul nom :
   - elle reçoit **une** ligne déjà écrite et la langue où elle l'est : une ligne de `changeRowsOf` pour la feuille, une
     ligne de `gapRowsOf` pour la diapositive « Avant et après » du lot 10 (une `GapRow` est une `ChangeRow`,
     `web/src/features/milestones/model/gap.ts:14-17`) ;
   - elle lit l'écart **écrit** (`gain`) : il est inchangé quand c'est le `'0'` que `changeRowsOf` écrit pour un vrai
     zéro (`UNMOVED`, `snapshots.ts:66`), ou quand il porte au moins un chiffre (un caractère de la catégorie Unicode
     `Nd`) et que chacun est le zéro que le formateur de cette langue écrit
     (`new Intl.NumberFormat(language).format(0)`) ; jamais pour un écart sans chiffre `Nd` autre que `'0'`. Elle rend
     alors la ligne avec l'écart `'0'`, celui de `changeRowsOf`, pour qu'un même fait s'écrive d'une seule façon : sans
     signe, `better` nul et `unchanged` vrai, et l'indicateur est dit inchangé (`comparison.gap.unchanged`) ; sinon, la
     même ligne, `unchanged` faux. Une ligne sans écart (`gain` nul) reste telle quelle. Ses autres membres sont gardés,
     l'état et la part d'une `GapRow` compris ;
   - aucune liste de chiffres, aucun système de numération supposé, aucun code de langue : une langue dont les chiffres
     ne sont pas latins donne son zéro par son formateur ;
   - `changeRowsOf` et le panneau des jalons de la 3.5 (`gap.ts:35`) gardent leur lecture ;
   - elle est créée par le premier des lots 6 et 10 dont la fusion porte aussi son premier appelant (au lot 6
     `sheetContent.ts`, au lot 10 `deckOf`) ; l'autre la lit sans la copier et ajoute à son essai les cas qui y manquent.
4. **La différence de la charge : `chargeDifference`.** La seule fonction de la décision 136 qui opère sur des chiffres
   du cœur se nomme `chargeDifference`, dans `web/src/features/map/export/improvement/chargeDifference.ts`. Elle reçoit
   la charge et sa complétude de chaque côté (`value_stream.totals.charge_hours` et `charge_complete` des deux
   `comparison/map`) et le taux ; elle rend le cas (gain, hausse, égal, non établi, et lequel des côtés est incomplet),
   la marque « au moins », les heures par mois et par an, l'argent ou rien. Ses règles sont celles de la décision 136,
   que deux essais tiennent de plus : l'arrondi écrit le même texte que `hoursText` (un balayage), et aucun nombre
   négatif ni zéro négatif n'en sort.
5. **Les irritants comptés, par lignes** (décision 136, point 5). Les lignes de `before_pain_points` et
   `after_pain_points` (décision 155) s'apparient par le numéro du code et se comptent fermées, rouvertes, encore
   ouvertes ou nouvelles, comme la décision 136 les définit. Les blocs en tirent :
   - **les causes** : les irritants ouverts d'avant, les plus lourds d'abord (heures perdues par mois décroissantes),
     ceux sans heures ensuite, à égalité par le numéro ;
   - **les mesures** : les lignes d'après, puis celles d'avant absentes après, marquées « retiré », avec leur action,
     leur responsable et leur échéance lus avant ;
   - **la suite** : les irritants ouverts d'après ;
   - **« détaché »**, dans les mesures et la suite, pour une ligne sans étape : un irritant détaché ne peut plus changer
     d'état sur la carte (`src/Topogenia.Domain/Documents/PainPointRules.cs:98-101` (non publié)), et la feuille évite qu'on l'y
     cherche.
   Un compte de lignes, jamais un calcul sur un chiffre du cœur (décision 136, point 1).
6. **Ce que la feuille lit, selon l'état d'avant.** Lectures communes : `GET /api/projects/{id}` (le nom et ses
   traductions, le code, la description, la classification) et `GET /api/projects/{id}/milestones` (l'origine, les
   jalons, le dernier jalon). Le rôle est celui que rend la comparaison.
   - **L'état d'origine ou un jalon** (l'état d'origine est un jalon) : `comparison` (`before=<jalon>`,
     `after=current`, `indicators=true`) et `comparison/map` sans `parent_step`, `state=<jalon>` puis `state=current`.
     Les six blocs : la vignette de la carte d'avant et ses indicateurs, les causes d'avant, les mesures des deux côtés,
     l'effet, la suite.
   - **Une photo, la référence d'un état cible comprise** : `snapshots` (`changes_by_role` de la photo ou de la
     référence, et son `updated_at`) et `comparison` (`before=current`, `after=current`, `indicators=false`) pour
     `after_pain_points`. Les six blocs, sans vignette, sans heures gagnées ni argent : les indicateurs d'avant de la
     photo en état des lieux ; le nombre de ses irritants ouverts et leurs heures perdues en causes, leur liste n'étant
     pas gardée ; les irritants présents en mesures et en suite ; le tableau des douze indicateurs en effet.
   - **Aucun**, la proposition d'amélioration d'avant la mise en place : `comparison` (`current` des deux côtés,
     `indicators=false`), `comparison/map` (`state=current`) et `snapshots` (`current_by_role`). Le thème, l'état des
     lieux, les causes et les mesures, rien après, sous le bandeau « Aucun : proposition d'amélioration » (point 1) :
     - **l'état des lieux** est l'état actuel : sa vignette et la seule colonne des douze indicateurs de
       `current_by_role`, `Indicateur | Valeur` (`snapshots.indicator`, `export.stream.value`), dans l'ordre du cœur,
       chacun dans son unité (`indicatorValuesOf`, à côté de `changeRowsOf`), sans en-tête d'avant ni d'après, sans
       écart, sans signe, sans marque de mieux ou de moins bien ; une ligne par indicateur, une part du délai marquée
       dans la cellule de son nom, jamais une ligne de plus ; une valeur inconnue écrite « inconnu »
       (`comparison.gap.unknown`), jamais un chiffre ;
     - **sans `current_by_role` complet** (absent, nul, ou privé d'un de ses douze membres ; un membre nul n'est pas
       absent, c'est une valeur inconnue) : ni tableau, ni titre, ni ligne vide ; le bandeau, la vignette, les causes et
       les mesures restent ;
     - **les irritants présents** se lisent dans `after_pain_points`, jamais dans `current_by_role`, qui n'en porte pas
       la liste : les causes sont ses irritants ouverts, les plus lourds d'abord ; les mesures, tous ses irritants,
       détachés compris ;
     - **la page s'arrête après « Mesures »** : ni « Effet », ni « Suite », ni colonne d'avant vide ;
     - **`indicators=false`** : `indicators=true` sur deux côtés égaux donnerait douze écarts nuls, un comparatif qui
       n'a rien mesuré.
     Raison : les formes publiques de cette feuille, le rapport A3 d'une proposition et l'état des lieux d'un cercle de
     qualité avant la mise en place, impriment la seule colonne de l'état actuel et jamais un tableau comparatif à
     colonne vide ; la feuille ne fait jamais croire à un gain qui n'est pas mesuré. Sources, par leur titre :
     « Training on A3 with 8 Step Problem Solving » (JTEKT North America, p. 75), « まとめのフォーマット（Ａ３用紙１枚） »
     (fondation Toyota, p. 35), « 改善の手順 ～QCストーリーとその選択～ » (JUSE, n° 2, p. 1-2) ; la fiche de Mazda
     n'en est pas.
   **Jamais lus** : la carte de l'éditeur, le `current` et les `changes` de la route des photos (lus par la personne),
   le projet source, un compte. `comparison/map` est toujours appelée sans `parent_step` : elle donne la carte racine,
   et sa charge avec celle de ses détails, quelle que soit la carte ouverte. Tout ce que la feuille lit l'est par un
   rôle, jamais par une personne : aucun brouillon personnel n'y paraît.
7. **Ce que la feuille ne peut pas lire, elle le dit**, jamais par une omission silencieuse (plan, lignes 1928-1958) :
   - avec une photo, la carte d'avant non disponible ; les mesures des irritants retirés, les heures gagnées, l'effet en
     argent, les irritants fermés et le décompte des étapes, non disponibles ;
   - le regard de l'animateur (une photo prise comme l'animateur voit le projet, brouillons compris), imprimé quand la
     feuille est demandée par un contributeur ou un lecteur et que l'avant est une photo, ou une référence jamais
     actualisée (`updated_at` nul), prise à la création de l'état cible avec ce regard ; jamais pour un animateur ;
   - pour une référence actualisée, la phrase de son actualisation et de sa date, pour tout rôle : relue sur le projet
     source par la personne qui l'a actualisée, selon son rôle sur la source, que la référence ne garde pas ; jamais la
     phrase du regard.
8. **L'effet, un seul bloc comparatif** : le tableau des douze indicateurs (avant, après, écart, chaque ligne passée par
   `settledChangeOf`) ; les deux charges avec leur marque (`stream.minimum`) ; les heures gagnées ou la hausse de charge,
   puis l'argent (point 4) ; les irritants fermés, rouverts, nouveaux et encore ouverts (point 5) ; les étapes retirées,
   ajoutées et modifiées (`Counts` de la comparaison, décision 121, point 9) ; l'effet qualitatif saisi au dialogue.
   Deux sous-titres : « Effet quantitatif » (`improvement_sheet.quantitative`) en tête du bloc, toujours ; « Effet
   qualitatif » (`improvement_sheet.qualitative`) avant le texte saisi, quand il y en a un. Avec une photo, le bloc
   garde le tableau des douze indicateurs de `changes_by_role`, la mention de ce qui manque (point 7) et l'effet
   qualitatif. ECRS (éliminer, combiner, réorganiser, simplifier) : la feuille nomme ce que la comparaison établit, les
   étapes retirées, ajoutées et modifiées et l'écart des relais, rien de plus ; elle ne classe pas les actions.
9. **La vignette** : la carte racine du côté, dessinée comme les cartes du PDF du projet (`documentMaps`,
   `projectPdf.ts:91-104`, par `svgText` et `mapRaster`), ajustée à sa case par le calcul de `imagePlacement` repris
   dans le placement de la feuille ; `pdf.ts` n'est pas modifié. Une photo n'a pas de vignette.
10. **jsPDF à la demande** (`await import('jspdf')`), depuis un fichier nouveau,
    `web/src/features/map/export/improvement/sheetPdf.ts`, qui entre dans la liste des chargements à la demande
    (`web/src/features/map/export/sources.test.ts:33`), complétée, jamais assouplie.
11. **Les polices, les langues et la coupe.** `registerFonts` et `writingOf` avec la garde d'Inter (décision 148) ;
    chaque ligne écrite avec sa langue (décision 148 ; plan, lignes 2077-2083) :
    - la langue de l'interface pour les intitulés, la date, la classification, les nombres et les sommes, le cartouche
      et l'effet qualitatif ;
    - pour le nom du projet, la langue de la traduction montrée, sinon sa langue d'origine ; pour sa description et le
      nom d'un jalon, la langue d'origine du projet (limite écrite de la décision 148) ;
    - pour un irritant, sa langue propre, sur sa description, son action et son responsable ; pour le libellé d'une
      étape dans une ligne d'irritant, la langue de l'étape (décision 155, point 4) ; ailleurs, la langue d'origine de
      son côté, comme une ligne de la comparaison.
    La coupe est celle de la décision 147, par `wrapText` (`web/src/features/map/export/project/pageFlow.ts`) tel que le
    lot 2 le laisse ; le titre du document par le module des titres des PDF du lot 2 (`pdfStrings.ts`). `pdf.ts`,
    `pdfFonts.ts`, `projectPdf.ts` et `pageFlow.ts` ne changent pas.
12. **Le cartouche, facultatif.** Cinq cellules dans l'ordre de `locale.signoff_order`
    (`drafted|checked|approved|date|milestone`), une donnée de la langue (décision 134), la même clé dans les dix-huit
    fichiers :
    - **trois cases à signer, intitulées par geste** (rédigé, vérifié, approuvé), vides : la place du nom, du sceau et
      d'une date écrite à la main, comme à Kyoto. Chacune garde au moins 18 mm de côté utile, en A4 paysage comme en
      A3, pour qu'un sceau de 15 à 18 mm y tienne ;
    - la cellule de la date porte le jour d'émission de la feuille ;
    - la cellule du jalon, « Dernier jalon : nom », est omise quand le projet n'en a aucun ;
    - rien n'est rangé : ni nom, ni signature, ni date de visa.
    La valeur est l'ordre de base (rédigé, vérifié, approuvé, puis la date et le dernier jalon) dans les dix-huit
    fichiers : l'ordre japonais est attesté (Kyoto, p. 3 ; Akashi, p. 1), l'ordre français et anglais par l'usage du
    contrôle des documents, et les quinze autres langues reçoivent le repli écrit de la décision 134 (point 5), faute
    d'ordre propre attesté.
13. **La commande et le dialogue.** La commande `file.improvement-sheet`, au groupe Projet du menu Fichier, juste après
    `file.project-pdf`, pour tout membre ; le dialogue `improvement-sheet` (`floating.ts`, `MapFloating.tsx`). Le nom de
    code `improvement` évite `summary`, qui nomme déjà le résumé des cartes (`summary.menu`). Les champs :
    - **l'état d'avant**, une liste groupée : l'état d'origine d'abord, choisi par défaut s'il existe ; sous « Jalons »,
      les jalons, le plus récent d'abord ; sous « Photos », les photos, la référence d'abord ; « Aucun ». Chaque entrée
      porte sa date, puisque deux entrées peuvent porter le même nom (la photo et le jalon « Avant l'atelier » de
      l'exemple) ;
    - **le papier** : A3 par défaut, ou A4 ;
    - **la monnaie** : « Aucune » d'abord, puis les codes de `Intl.supportedValuesOf('currency')`, nommés par
      `Intl.DisplayNames` dans la langue de l'interface ; aucune monnaie par défaut ;
    - **le taux horaire**, actif quand une monnaie est choisie ;
    - **le cartouche**, décoché ;
    - **l'effet qualitatif**, 400 caractères au plus, grisé pour « Aucun ».
    L'avancement, Annuler et Échap comme le PDF du projet.
14. **Le taux et la monnaie, gardés par le navigateur seul.** Deux textes de `preferences.ts`, `app.improvementRate` et
    `app.improvementCurrency`, sur le modèle du nom de la voix (`VOICE_NAME_KEY`,
    `web/src/features/map/state/preferences.ts:89-102`), relus à l'ouverture du dialogue ; jamais dans une requête ni
    dans un fichier. La liste des clés écrites (`preferences.test.ts:155-164`) les reçoit, et le stockage reste aux deux
    fichiers admis. Un taux vide, nul ou négatif n'est pas retenu (décision 136, point 4) : le dialogue le dit sous le
    champ, et la feuille reste en heures. Le papier, le cartouche et l'effet qualitatif ne sont pas gardés.
15. **Le jalon des exemples.** Pour montrer une feuille complète, les trois exemples (`conges`, `leave`, `kyuka`)
    reçoivent un jalon « Avant l'atelier » :
    - **l'état d'avant** est l'exemple dans lequel l'étape « Archiver le papier » (E015, à la corbeille aujourd'hui) est
      vivante, avec son couloir, sa flèche, sa fiche validée avec une durée (tout rôle voit ainsi la même charge
      d'avant), son document et son irritant « Papier égaré », ouvert, avec des heures perdues ; rien d'autre. Sa
      feuille montre une étape retirée, un irritant fermé et « retiré », une charge plus basse et un relais de moins ;
    - **son nom** est le texte du dictionnaire déjà employé par la photo de l'exemple (`T(PhotoLabel)`,
      `tests/Topogenia.Interchange.Tests/Support/SampleProject.cs:508-511`) : « Avant l'atelier », « Before the
      workshop » et, dans l'exemple japonais, `ワークショップ前` ; aucun texte nouveau dans l'exemple ;
    - **un fichier d'essai nouveau**, `tests/Topogenia.Interchange.Tests/Support/SampleMilestone.cs`, écrit l'état
      d'avant, son gel par `FrozenContentFormat.Freeze` et son en-tête (genre jalon, daté avant la suppression de la
      corbeille, `SampleProject.cs:520-523`), passés dans `PackageOptions.MilestoneContents` par `SamplePackageTests`.
      Opt-in : `SampleProject` ne change pas, ni les autres essais qui l'emploient ;
    - **le format d'aujourd'hui** : le paquet 2.5 porte le jalon par `milestones.json` et son manifeste seuls (M22) ;
    - **deux retouches d'essais** (M22) : `Expected` passe le contenu du jalon ; `milestones.json` entre dans les entrées
      permises de l'essai « aucun texte français » de l'exemple anglais, avec sa raison (un contenu figé, traductions
      comprises), comme `translations.json`. Le script des captures 52 et 54
      (`web/scripts/manuel/scenes-milestones.ts`) réemploie le jalon de l'exemple au lieu d'en poser un second, homonyme.
    La photo de l'exemple reste celle de la 3.5 ; le dialogue range les deux « Avant l'atelier » sous « Jalons » et
    « Photos », chacun avec sa date, et le manuel dit la différence.

## Limites

- **Un irritant détaché resté ouvert** ne peut plus être fermé sur la carte (`PainPointRules.cs:98-101`) : règle du
  cœur, inscrite au registre au lot 5 ; la feuille le marque détaché.
- **Une nature ECRS rangée sur une action** demanderait le format et le cœur : la feuille nomme ce que la comparaison
  établit, sans classer les actions.
- **Une photo ne garde ni la charge ni la liste de ses irritants** (`SnapshotRecords.cs:30-64`) : les garder demanderait
  le format ; la feuille dit ce qui manque (point 7). Au registre, s'il n'y est pas.
- **Le nom d'un jalon, les textes d'un irritant et le libellé de son étape ne se traduisent pas** (`TranslationObject`
  n'a ni jalon ni irritant, `src/Topogenia.Domain/Values/ClosedLists.cs:49` (non publié)) : le nom d'un jalon s'écrit dans la langue
  d'origine du projet, limite écrite de la décision 148 ; la description, l'action et le responsable d'un irritant, et
  le libellé de son étape dans « Mesures », gardent leur langue d'origine (la ligne garde le libellé d'origine,
  décision 155, point 4), quand la vignette suit la traduction montrée (`documentMaps`, `svgText`).
- **Un irritant ne range pas de cause distincte de son constat** (`src/Topogenia.Domain/Model/SheetRecords.cs:139-152` (non publié),
  format fermé) : le bloc « Causes » imprime les irritants ouverts d'avant, par heures perdues décroissantes. Un
  animateur de cercle de qualité attend sous ce titre l'analyse des causes, distincte des problèmes relevés à l'état
  des lieux (JUSE, n° 2, p. 2, et n° 3, p. 1). Le titre japonais du bloc, `主な問題点` (les principaux problèmes),
  validé par le porteur du projet le 18/12/2026, le dit franchement ; le français et l'anglais gardent « Causes ».
- **L'effet qualitatif et les signatures ne sont pas gardés** (la base et le format sont fermés) : ils restent sur la
  page imprimée.
- **Les états cibles d'une source, deux projets comparés** : aucune route ne les donne. La feuille se demande depuis le
  projet qui porte l'état d'après ; le projet source n'est jamais lu, et aucun droit sur lui n'est demandé.
- **Sans la police japonaise réduite** (décision 139), le texte japonais de la feuille est dessiné en image, comme toute
  ligne qu'Inter ne porte pas : la feuille marche, ces lignes ne se copient pas.
- **L'ordre du cartouche des quinze autres langues** est le repli, faute de source : une source trouvée le change par
  une valeur de leur fichier de langue, sans code.
- **Les termes japonais des blocs** (thème, état des lieux, causes, effet, suite, et le nom de la feuille) suivent
  l'amendement du glossaire japonais du lot (décision 138, point 9), arrêté avant la fusion de leurs textes ; le bloc
  « Mesures » a déjà le sien (glossaire, ligne 45).

## Écarté

- **Un bloc « objectif »** : sur un état cible, il imprimerait les mêmes chiffres que la colonne « après » ; hors d'un
  état cible, le format fermé ne range aucun chiffre d'objectif.
- **Pour « Aucun », l'état des lieux réduit à la vignette** (la règle d'avant l'amendement) : une proposition visée
  sans son constat chiffré.
- **Pour « Aucun », un tableau avant, après, écart à colonne d'avant vide** : il ferait croire à une comparaison qui n'a
  pas eu lieu.
- **Pour « Aucun », la comparaison de l'état présent avec lui-même** (`indicators=true`, `changeRowsOf`) : douze écarts
  nuls, un comparatif qui n'a rien mesuré.
- **Mesures et effet fusionnés**, comme le tableau de la feuille A3 : Topogenia a un vrai comparatif global, les douze
  indicateurs, la charge et les comptes, qu'un tableau par contre-mesure ne dirait pas.
- **Une seconde page** : la notion même est une page ; une liste trop longue finit par « et N autres ».
- **Un écart recalculé dans l'interface**, pour corriger `−0 h` ou pour une photo : deux règles du même écart ; la
  feuille lit les écarts de la route et n'en corrige que l'écriture (point 3 ; décision 136).
- **La règle de l'écart presque nul dans `changeRowsOf`** : le panneau des photos changerait de lecture. **Sur la liste
  des changements** : elle récrirait chaque ligne que `changeRowsOf` écrit déjà. **Rendant l'état de `gap.ts`** : elle
  ferait lire `gap.ts` par `snapshots.ts`, que `gap.ts` lit (`gap.ts:6`).
- **Une liste des chiffres, ou le zéro latin écrit dans le code** : un système de numération supposé ; le formateur de
  la langue donne son zéro. L'interdit vise le test des chiffres, jamais la valeur `'0'` rendue, celle que
  `changeRowsOf` écrit pour un vrai zéro (point 3).
- **Le taux, l'effet qualitatif ou des signatures rangés dans le projet** : la base et le format sont fermés, et le
  taux, donnée de la personne, ne va jamais vers l'hôte (décision 136).
- **La carte de l'éditeur** : lue par la personne, ses brouillons compris, et peut-être une carte de détail ; la feuille
  porte sur la carte racine, lue par le rôle.
- **Une photo comme côté d'une comparaison** : elle ne range que douze nombres ; en faire un côté demanderait une carte
  et des irritants que le format ne garde pas.
- **Des cases intitulées par grade** : un grade change d'une organisation à l'autre et range les cases dans l'autre
  sens ; un geste (rédigé, vérifié, approuvé) vaut partout.
- **Un ordre ou un signe propre à une langue dans le code** : une propriété d'une langue est une donnée (décision 134) ;
  le signe d'une monnaie vient du formateur.
- **Une monnaie choisie d'office selon la langue** : une table de la langue vers la monnaie, que la décision 134 refuse ;
  la liste commence par « Aucune ».
- **Le nom de code `summary`** : il nomme déjà le résumé des cartes.
- **Un jalon livré dès le lot 0, ou `SampleProject` changé pour tous ses essais** : sans le lot 6, l'exemple, ses
  paquets et ses captures doivent rester ceux de la 3.5 ; le jalon passe par une option des seuls essais des exemples.
- **L'exemple gelé tel quel** : ses deux côtés seraient égaux, et la feuille ne montrerait que des écarts nuls (M22).

## Conséquences

- **Rien du cœur, de la base ni du format** : la feuille est un PDF nouveau ; le jalon des exemples s'écrit dans le
  format 2.5 d'aujourd'hui ; le taux et la monnaie restent dans le navigateur ; aucune dépendance livrée, aucun appel
  hors de l'hôte. Une 3.5 ouvre tout ce que la 3.6 écrit, les trois exemples compris.
- **Les textes nouveaux** s'écrivent en fragments, en français, en anglais et en japonais ; la valeur de
  `locale.signoff_order` est la même dans les quinze autres fichiers de langue.
- **Une seule fusion pour la chaîne de l'interface** : `chargeDifference`, `settledChangeOf` et `indicatorValuesOf` pris
  par `sheetContent.ts`, celui-ci et `sheetPdf.ts` par `improvementSheet.ts`, celui-ci par le dialogue, le dialogue par
  `MapFloating.tsx`, son genre de fenêtre par `file.improvement-sheet`, l'entrée par `fileMenu.ts`. Fusionnée par
  morceaux, la chaîne laisserait un export mort à sa tête (`web/src/test/deadCode.test.ts`).
- **Les fichiers de l'interface** : nouveaux, `web/src/features/map/export/improvement/` (`chargeDifference.ts`,
  `sheetPainPoints.ts`, `sheetContent.ts`, `sheetLayout.ts`, `sheetPdf.ts`),
  `web/src/features/map/state/actions/improvementSheet.ts`, `web/src/features/map/panels/ImprovementSheetDialog.tsx` ;
  modifiés, `snapshots.ts` (`settledChangeOf`, et `indicatorValuesOf` pour l'état des lieux de « Aucun »),
  `floating.ts`, `MapFloating.tsx`, `fileCommands.ts`, `fileMenu.ts`, `mapCommands.ts`, `preferences.ts`, `map.css`.
- **Le manuel** français et anglais gagne la section de la feuille ; le manuel japonais et la capture de la feuille
  viennent au lot 8.
- **Retirable** : chaque tâche du lot est une fusion qui se défait seule, dans l'ordre inverse ; sans le jalon, l'exemple
  et ses captures restent ceux de la 3.5.

## Vérification

- Depuis `web/`, par `npx vitest run` :
  - `chargeDifference.test.ts` : les essais de la décision 136, le balayage contre `hoursText` ;
  - `snapshots.test.ts` : un écart dont la grandeur écrite n'a d'autre chiffre que le zéro de son formateur s'écrit `0`
    et inchangé (le reste de trois irritants de 0,1, 0,2 et 0,3 h passés dans une carte de détail, 0,04 h, 0,04 %,
    0,04 min) ; un écart écrit en zéros seuls, `0`, sans signe et inchangé quoi qu'en dise le cœur ; un indicateur
    inchangé n'est ni meilleur ni pire, même quand l'hôte le dit ; un écart d'un autre chiffre que zéro garde son signe
    et son état ; le zéro d'une numération qui n'est pas latine, lu par `Intl` ; un vrai zéro inchangé dans une langue
    dont les chiffres ne sont pas latins ; un écart écrit sans aucun chiffre `Nd` qui garde son signe et son état ; une
    ligne sans écart laissée telle quelle ; une ligne de `gapRowsOf` qui garde ses autres membres ; `changeRowsOf` qui
    garde sa lecture ; `indicatorValuesOf`, les douze indicateurs dans l'ordre du cœur, chacun dans son unité, sans
    écart ni sens, une valeur inconnue nulle, aucune ligne quand un membre manque ;
  - `sheetPainPoints.test.ts` et `sheetContent.test.ts` : les comptes, les quatre états d'avant, les mentions, les
    quatre cas de la charge et du taux, la langue de chaque texte, aucun membre lu par la personne ; pour « Aucun », la
    seule colonne des douze indicateurs de `current_by_role` sans écart ni signe, le bandeau de la proposition, ni
    « Effet » ni « Suite », les irritants lus dans `after_pain_points`, le champ absent, nul ou privé d'un membre sans
    tableau ni titre ni ligne vide, une valeur inconnue écrite « inconnu » ;
  - `sheetLayout.test.ts`, `sheetPdf.test.ts` et `signoffOrder.test.ts` : une page avec deux cents irritants, la
    classification, le cartouche dans l'ordre du fichier de langue et ses cases de 18 mm, le texte relu en français, en
    anglais et en japonais, `￥` et `¥` relus en texte, une ligne qu'Inter ne porte pas dessinée entière ;
  - `improvementSheet.test.ts`, `improvementSheetDialog.test.tsx`, `menus.test.ts` et `preferences.test.ts` : la
    commande, l'ordre des états d'avant et leur date, la carte racine lue sans `parent_step`, le taux qui ne part dans
    aucune requête.
- Interchange et hôte, sur les deux moteurs : `SamplePackageTests` (un jalon par exemple, nommé par son dictionnaire ;
  un état plus ancien, une étape retirée et un irritant fermé depuis ; la photo inchangée ; l'exemple anglais sans texte
  français hors de ses traductions, de son glossaire et de son jalon figé) et `SampleProjectRoutesTests`.
- Témoins de mutation : `Math.round` sur l'écart signé, l'essai de la moitié tombe ; le zéro négatif laissé, le
  balayage tombe ; la règle portée dans `changeRowsOf`, son essai tombe ; le zéro du test des chiffres écrit en dur,
  l'essai de la numération tombe ; la clause du vrai zéro retirée, l'essai du vrai zéro tombe ; la garde d'au moins un
  chiffre `Nd` retirée, l'essai de l'écart sans chiffre tombe ; le rouvert compté nouveau, son essai tombe ; le regard
  imprimé pour un animateur, son essai tombe ; `changes` lu au lieu de `changes_by_role`, l'essai de la photo tombe ;
  l'état des lieux de « Aucun » tiré de la comparaison de l'état présent avec lui-même, l'essai sans écart tombe ; le
  bloc « Effet » gardé pour « Aucun », son essai tombe ; le titre du tableau imprimé sans ses lignes quand
  `current_by_role` manque, l'essai du champ absent tombe ; une valeur nulle écrite `0`, l'essai de la valeur inconnue
  tombe ; l'ordre du cartouche écrit dans le code, son
  essai tombe ; la carte de l'éditeur lue, l'essai de la carte de détail tombe ; le taux mis dans une requête, l'essai
  des requêtes tombe ; l'exemple gelé tel quel, l'essai du jalon tombe.
- Le parcours de bout en bout (`web/e2e/improvement-sheet.spec.ts`), dans les deux modes : la feuille de l'exemple sur
  son jalon, relue en texte ; un état cible comparé à son état d'origine ; un état cible importé sans ses jalons ; une
  photo ; aucun état d'avant ; une carte de détail ouverte ; l'interface en japonais.

## Amendements

1. **18/12/2026, étape 6.5 du lot 6, sur la décision du chef d'orchestre du 18/12 (retour au plan, lignes 1955-1958)
   et la suite des contre-lectures du cadrage** :
   - **« Aucun » (points 1 et 6)** : l'état des lieux était la seule vignette de l'état actuel, sans tableau
     d'indicateurs. Il prend la seule colonne des douze indicateurs de `current_by_role`, lus par le rôle, sans écart ni
     signe, sous le bandeau « Aucun : proposition d'amélioration », et la page s'arrête après « Mesures ». Pourquoi :
     les formes publiques de la feuille impriment le constat chiffré de l'état actuel, jamais une colonne vide, et la
     route des photos donne déjà ces douze chiffres par le rôle (décision 155) ;
   - **l'écart presque nul (point 3)** : la règle lisait chaque chiffre de l'écart écrit. Elle nomme désormais le vrai
     zéro `'0'` de `changeRowsOf` et la garde d'au moins un chiffre `Nd`, et rend l'écart annulé `'0'`. Pourquoi : un
     écart sans chiffre ne se lit pas comme nul, et un même fait s'écrit d'une seule façon ; la fonction de l'étape 6.4
     le fait déjà. La ligne de `changeRowsOf` passe de `snapshots.ts:72` à `:75` ;
   - **la pratique du marché (« Contexte »)** : « sans source nouvelle » devient « puis aux contre-lectures du
     cadrage » ; la proposition d'amélioration est sourcée par Ishikawa, JUSE et Akashi, sans « l'effet attendu » ; la
     fiche de Mazda n'est citée que pour son intitulé (remplie après la réalisation, elle chiffre l'effet obtenu) ; la
     ville de Ritto est retirée (son adresse ne répond plus) ; le cartouche est glosé par l'acteur et ses pièces sont
     nommées par leur titre et leur page. Pourquoi : chaque affirmation sur le marché tient à une pièce nommée ;
   - **le point 8** : deux sous-titres dans « Effet », « Effet quantitatif » toujours et « Effet qualitatif » avant le
     texte saisi, intitulés en japonais `定量効果` et `定性効果` (titres validés le 18/12/2026). Pourquoi : le bloc
     sépare ce que la comparaison mesure de ce que l'équipe écrit ;
   - **« Limites »** : la puce du jalon s'étend aux textes d'un irritant et au libellé de son étape ; une puce neuve dit
     qu'un irritant ne range pas de cause. Pourquoi : une feuille montrée dans une traduction écrit ces textes dans leur
     langue d'origine, et le bloc « Causes » imprime des constats, ce que son titre japonais dit ;
   - **« Écarté »** : les trois formes écartées de « Aucun » ; la raison du bloc « objectif » complétée ; l'interdit du
     zéro latin précisé (le test des chiffres, jamais la valeur rendue) ;
   - **« Conséquences »** : `snapshots.ts` gagne `indicatorValuesOf`, pris par `sheetContent.ts` ;
   - **« Vérification »** : les essais de « Aucun », le champ absent et la valeur inconnue compris ; les deux essais et
     les trois témoins de l'écart presque nul de l'étape 6.4 ; les quatre témoins de « Aucun ». « 0,4 min » devient
     « 0,04 min » : une durée de moins d'une heure s'écrit avec une décimale, 0,4 min s'écrit `+0,4 min`, qui porte un 4
     et n'est pas un écart presque nul ; 0,04 min s'écrit `+0 min`.

## Révision (24/12/2026, 3.6, lot 13, ADR 145 révisée)

- Les trois exemples ont leurs contenus traduits dans leur seconde langue, dans l'état présent comme dans celui du jalon :
  les paquets et le contenu figé du jalon sont en 2.6, et non plus en 2.5 (point 15). Une 3.5 n'ouvre donc plus les
  trois exemples de la 3.6 (conséquences). Ce que le jalon montre ne change pas.
