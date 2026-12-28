<!-- 158-ce-que-dit-une-diapositive.md -->
<!-- What a slide of the presentation says (3.6, lot 10): a title slide, one slide per stop of the tour from its start, revisited stops included, before and after where the presentation offers it, then the summary, none left out in silence; the sentences of a scene before they are cut into subtitles, one per paragraph, the size of the text by its width, the notes with the next step and its passage; the text of the video with its bound of 240 characters; the classification on every slide as a text and in an image, the text of replacement of each image; the language of each text and its written limit; the image of a stop, the frame of the video at rest without title nor mini-map, and what the video lends without changing; the readings that stop the export without a file; before and after as a native table, offered or omitted and why; the near-zero gap settledChangeOf(row, language) written in full (the true zero, at least one Nd digit, the zero of the formatter of the language, 0 given back); the menu entry, its hint when disabled, the dialog and the name of the file; the limits, what is set aside -->

# 158 - Ce que dit une diapositive de la présentation

Statut : acceptée le 20/12/2026 au lot 10 de la 3.6 (tâche 10.1), écrite avant le code du lot (la tâche 10.3, et les
étapes 10.5 à 10.7 de la tâche d'export, l'étape 10.4 étant sans objet, point 9) ; retirée avec le lot s'il se retire
(cadrage du lot, § 2.1), `settledChangeOf` restant alors si le lot 6 la lit, sous la décision 156. Écrit la règle du
plan de la 3.6, gardé hors du dépôt (III.I, lignes 2124-2250), sur le cadrage du lot 10 corrigé par ses contre-lectures.
Prolonge les décisions 097 (le mode présentateur), 099 (le commentaire de présentation), 117 (le menu Fichier en
cascade), 130 (l'écran de la comparaison) et 131 (l'export vidéo). Suit les décisions 147 (une seule règle de coupe des
lignes) et 148 (chaque texte garde sa langue dans les sorties). **Écrit en entier la règle de l'écart presque nul**
(point 9), celle de la décision 136 (point 5) et de la décision 156 (point 3), pour qu'elle vaille si le lot 6 se
retire : la décision 136 en est alors sans objet. La décision 157 dit le paquet ; celle-ci dit ce que porte chaque
diapositive.

## Contexte

- **La notion.** La présentation joue une carte comme un récit (décision 097) : une ouverture, une scène par arrêt du
  parcours (`tourOf`), un passage entre deux arrêts, une clôture. La vidéo la filme (décision 131). Les diapositives en
  font un support de réunion, que la personne présente depuis PowerPoint ou reprend dans son propre modèle.
- **Ce que la vidéo a déjà.** `scriptOf` (`web/src/features/map/presenter/model/script.ts:293`) dit les phrases d'une
  scène déjà coupées en sous-titres par `chunksOf` ; un arrêt revu (`again`) y dit la sortie qu'il prend, jamais son
  commentaire. `buildVideoTimeline` (`web/src/features/map/video/videoTimeline.ts:266`) bâtit le contexte du récit sur une
  carte bornée par `boundedMapForVideo` (`:164`) : la description d'un irritant, qui admet 2 000 caractères, y est coupée
  à 240 (`VIDEO_PAIN_CHAR_LIMIT`), là où la présentation à l'écran dit le texte entier. `drawVideoFrame`
  (`videoStageCanvas.ts:533`) dessine une image avec le cartouche du titre, la mini-carte et le badge de la classification
  (`drawHeaderOverlays`, `:428`). `loadMapComments` (`videoExporter.ts:134`) avale un échec de lecture des commentaires :
  la vidéo part sans eux.
- **« Avant et après » dans la présentation** est offert selon `listMilestones(...).before_after.offered`, avec sa raison
  quand il ne l'est pas (`not_a_target_state`, `target_without_origin`) ; son tableau est lu par `gapRowsOf`
  (`web/src/features/milestones/model/gap.ts:34-41`), qui écrit chaque ligne par `changeRowsOf`
  (`web/src/features/map/model/snapshots.ts:75`). Celui-ci n'écrit `'0'` que pour un écart exactement nul du cœur
  (`snapshots.ts:70`) : un reste infime s'imprime `−0 h` (décision 136, « Contexte »).
- **Au 20/12/2026, `settledChangeOf` est sur la branche principale** (`snapshots.ts:126`), créée par le lot 6 avec son
  appelant (`web/src/features/map/export/improvement/sheetContent.ts`).
- **La pratique du marché** (décision 157, « Contexte ») : aucun des outils qui exportent en PowerPoint ne porte de notes
  ni de classification.

## Décision

1. **Les diapositives, dans l'ordre.**
   - **Le titre** : « CODE - nom de la carte », comme le titre de la vidéo (`videoExporter.ts:403`), le nom dans sa
     langue (`localizedName`, `isWrittenIn`) ; la classification. Ses notes : les phrases de l'ouverture, qui n'a pas de
     diapositive à elle.
   - **Une diapositive par arrêt** de `tourOf(carte, null)`, depuis le début du parcours, arrêts revus compris : un arrêt
     revu (`again`) dit la sortie qu'il prend, jamais son commentaire, comme `scriptOf` (point 2).
   - **« Avant et après »**, si la présentation l'offre (point 8).
   - **Le bilan** : titre `presenter.bar.summary` (« Bilan »), les phrases de la clôture en zone de texte et en notes.
   Une diapositive n'est jamais omise en silence (plan, l. 2192-2194) : une lecture qui manque arrête l'export (point 7),
   et « Avant et après » non offert est dit par le dialogue, avec sa raison (point 8).
2. **La diapositive d'un arrêt.**
   - **L'image de l'arrêt** (point 6) à gauche.
   - **En titre**, le nom de l'étape dans la langue où il est montré, précédé de son code si la carte montre les codes.
   - **À droite, en zone de texte**, les phrases de la scène de l'étape **avant leur coupe en sous-titres**
     (`sceneSentences`, point 6) : son commentaire dans la langue montrée s'il en a un, sinon les phrases écrites
     d'office ; une phrase par paragraphe ; pas de zone sans phrase.
   - **La taille du texte suit sa largeur** (`widthOf`, `web/src/features/map/presenter/model/subtitles.ts:18`, qui
     compte double un signe large) : 16 points jusqu'à 350, 14 jusqu'à 600, 12 au-delà. Aucun ajustement automatique de
     PowerPoint ; un texte trop long déborde vers le bas, aucun mot ne se perd.
   - **Les notes** : le même texte, puis un paragraphe `presenter.bar.next` (« Étape suivante ») suivi des phrases du
     passage (`sceneSentences` de la scène `passage`) ; rien après le dernier arrêt, qui n'a pas de passage.
3. **Le texte est celui de la vidéo**, borne des irritants comprise : la carte passe par `boundedMapForVideo` (240
   caractères pour une description qui en admet 2 000), là où la présentation à l'écran dit le texte entier, pour qu'une
   description longue ne déborde pas de la diapositive (plan, l. 2161-2165).
4. **La classification sur chaque diapositive, deux fois** (décision 157, point 9) :
   - **en texte natif**, en bas à droite, posée sur la diapositive elle-même (ni dans un masque ni dans un espace
     réservé), dans la langue de l'interface ;
   - **dans une image** : celle de l'arrêt, qui garde le badge de la vidéo ; sur les autres diapositives (le titre,
     « Avant et après », le bilan), la pastille seule ;
   - **le texte de remplacement de chaque image nomme la classification** : celui de l'image d'un arrêt par
     `pptx.image_alt` (l'étape, puis la classification) ; celui de la pastille seule, sur le titre, « Avant et après » et
     le bilan, qui ne sont pas des étapes, par la classification elle-même (`classificationText`,
     `web/src/features/map/state/actions/exports.ts:291`, clé `export.classification`), sans clé nouvelle.
5. **La langue de chaque texte** (la règle de la décision 148 ; plan, l. 2172-2181), déclarée sur chaque portion selon
   la décision 157 (point 6) :
   - le nom d'une étape dans la langue où il est montré : sa traduction, sinon sa langue propre (la figure de `mapLayout`
     porte `untranslated`) ; le titre de la carte de même ;
   - le texte de l'arrêt, ses notes et le bilan dans la langue montrée, phrases écrites d'office comprises ;
   - les titres fixes, les en-têtes, les mots du tableau et la classification dans la langue de l'interface.
   **Limite écrite** (plan, l. 2177-2180) : une phrase écrite d'office qui cite un texte d'une autre langue (la
   description d'un irritant, le nom d'un couloir non traduit) est déclarée entière dans la langue montrée, comme le
   sous-titre à l'écran. Exemple : sur une carte montrée en chinois sous une interface japonaise, le nom d'une étape
   traduite et le texte d'un arrêt portent `zh-CN`, les titres fixes et la classification `ja-JP`.
6. **L'image d'un arrêt, et ce que la vidéo prête sans changer** (plan, l. 2153-2155 et 2184-2185) :
   - **`sceneSentences(scene, context)`** (`script.ts`, nouvelle) rend les phrases d'une scène avant leur coupe ;
     `scriptOf` devient ces phrases coupées par `chunksOf`, comme aujourd'hui, et ses essais restent verts sans retouche ;
   - **`scriptContextOf(...)`**, extraite de `buildVideoTimeline` (dans `videoTimeline.ts`, ou dans
     `videoScriptContext.ts` si le premier passait 600 lignes) : le contexte du récit (carte bornée, parcours, noms de la
     mise en page, textes, langue, commentaires), lu par `buildVideoTimeline` et par les diapositives ; un seul contexte,
     un seul texte ;
   - **`stillStateOf(timeline, sceneIndex)`** (`web/src/features/map/pptx/pptxImages.ts`, nouvelle, pure, à côté de son
     seul appelant ; elle ne lit que des membres exportés de la chronologie) : l'état d'une image au repos sur une scène,
     la caméra posée sur `toView` (la vue où la caméra s'arrête), à la fin de son trajet ; `subtitle` vide, `counters`
     nul, `flights` vide ;
   - **le titre et la mini-carte facultatifs** : `drawVideoFrame` reçoit un dernier paramètre d'options
     `{ titleBox?, miniMap? }`, vrais par défaut ; la vidéo ne passe rien et ne change pas ; les diapositives passent faux
     pour les deux ; le badge de la classification et les noms des couloirs restent dessinés ;
   - **la pastille seule** : le dessin du badge sort de `drawHeaderOverlays` en une fonction exportée,
     `drawClassificationBadge`, que `drawHeaderOverlays` appelle ; la pastille des autres diapositives est ce dessin sur
     un petit canevas ;
   - **les entrées de la scène** (mise en page, palette, mesure, icônes, codes, pictogrammes, RACI, analyse, polices,
     titre) sortent de l'export de la vidéo en une fonction exportée, `stageInputsOf` (dans `videoExporter.ts`, ou dans
     `videoStageInputs.ts` si le premier passait 600 lignes), que la vidéo appelle : les diapositives dessinent avec les
     mêmes ;
   - **le réglage** : `prepareVideoTimeline` (`videoExporter.ts:150`) avec `1080p`, la vitesse 1, les messages des étapes
     et des relais, sans étape de départ ; la borne de durée de la vidéo (`withinLimit`) ne s'applique pas, une
     diapositive n'a pas de durée.
   L'image : 1920 × 1080, `drawVideoFrame` sur l'image de la scène (`buildSceneBitmap`), puis `toBlob('image/png')`, une
   image après l'autre, l'annulation lue entre deux. La coupe des noms dans l'image est celle du dessin de la vidéo
   (décision 157, point 8).
7. **Les lectures qui interrompent l'export.** Avant toute image, et sans fichier en cas d'échec, le message dit ce qui
   ne se lit pas (`messageOf`, sinon `export.failed`) :
   - **le projet**, pour la classification (`classificationText`) ;
   - **les commentaires**, par `loadMapComments(source, mapId, signal, strict)` : en lecture stricte, un échec remonte ;
     la vidéo garde son défaut, qui avale l'échec, et ne change pas (plan, l. 2166-2168) ;
   - **les jalons** (`listMilestones`), puis **la comparaison** (`compareStates`, comme `useComparison`) si « Avant et
     après » est offert ; sur le même projet que la présentation (`rootProjectId`).
8. **« Avant et après », offert ou omis.**
   - **Offert** seulement si `listMilestones(...).before_after.offered` (plan, l. 2190-2194) ; sinon aucune comparaison
     n'est lue, et le dialogue dit pourquoi : `target_without_origin` par le texte existant `target.without_origin` ; une
     carte qui n'est pas un état cible par `pptx.before_after_out`.
   - **Le tableau natif** : quatre colonnes, les en-têtes de l'écran (`snapshots.indicator`, `comparison.before`,
     `comparison.after`, `snapshots.gain`) dans la langue de l'interface ; douze lignes dans l'ordre de l'hôte, lues par
     `gapRowsOf`, écrites avec la journée de travail de la carte, comme l'écran
     (`web/src/features/map/presenter/PresenterBeforeAfter.tsx:152-156`) : les noms, les valeurs et les unités dans la
     langue montrée, et aussi « inchangé », « non comparable », « inconnu », la part et « mieux » ou « moins bien » :
     une diapositive se lit par le public de la carte, aucune ligne du tableau ne mêle deux langues (révision du
     20/12/2026, sur le premier fichier réel montré en japonais sous une interface française, où une même case
     portait `−55.6 分` puis « par rapport à l'avant », « mieux ») ; chaque mot dans sa portion, dans l'ordre de
     `gapText` puis de `GapCell`
     (`web/src/features/milestones/compare/IndicatorGap.tsx:12`, `:24`) ; chaque ligne passe par `settledChangeOf`
     (point 9).
   - **Pour un contributeur**, la phrase de l'écran (`comparison.contributor`, `PresenterBeforeAfter.tsx:126`) sous le
     tableau.
9. **L'écart presque nul : `settledChangeOf(row, language)`.** La règle d'affichage de la décision 136 (point 5), écrite
   ici en entier :
   - **où elle vit** : une fonction pure, à côté de `changeRowsOf` (`web/src/features/map/model/snapshots.ts`), sous ce
     seul nom dans les lots 6 et 10 ; un seul fichier partagé, hors des dossiers des deux lots ;
   - **ce qu'elle reçoit** : **une** ligne déjà écrite, de `changeRowsOf` pour la feuille de synthèse du lot 6 ou de
     `gapRowsOf` pour les diapositives (une `GapRow` est une `ChangeRow`, `gap.ts:14`), et la langue où cette ligne est
     écrite ;
   - **quand l'écart est nul** : elle lit l'écart **écrit** (`gain`), jamais un chiffre du cœur. Il est nul quand il est
     exactement le `'0'` que `changeRowsOf` écrit pour un vrai zéro (`snapshots.ts:66` et `:70`), ou quand il porte au
     moins un chiffre (un caractère de la propriété Unicode `Nd`, de tout système de numération) et que chacun de ses
     chiffres est le zéro du système de numération de sa langue, celui qu'écrit
     `new Intl.NumberFormat(language).format(0)`. Un écart sans aucun chiffre `Nd` et autre que `'0'` n'est jamais nul :
     la règle ne conclut rien d'un texte où elle ne lit aucun chiffre. Aucune liste de chiffres ;
   - **ce qu'elle rend** : pour un écart nul, la ligne avec l'écart `'0'`, exactement ce que `changeRowsOf` écrit pour un
     vrai zéro, pour qu'un même fait s'écrive d'une seule façon : sans signe, `better` nul et `unchanged` vrai ; sinon, la
     même ligne, `unchanged` faux. Une ligne sans écart (`gain` nul, l'écart inconnu) reste telle quelle, `unchanged` faux.
     Les autres membres sont gardés, l'état et la part d'une `GapRow` compris. L'interdit du zéro latin écrit en dur vise
     le test des chiffres, jamais cette valeur rendue ;
   - **ce que disent les diapositives** : une ligne `unchanged` est dite « inchangé », sans part ni « mieux » ;
   - **qui la crée** : le premier des lots 6 et 10 dont la fusion porte aussi son premier appelant (au lot 6
     `sheetContent.ts`, au lot 10 `deckOf`) ; l'autre la lit sans la copier, et ajoute à `snapshots.test.ts` ceux de ses
     essais qui y manquent ; si les deux branches la portent, la seconde garde la fonction de la branche principale.
     La fonction étant sur la branche principale (« Contexte »), l'étape 10.4 est sans objet pour son écriture ;
     l'étape 10.5 la lit et n'ajoute que les essais propres au lot 10 qui manqueraient (la ligne de `gapRowsOf`, le vrai
     zéro dans une langue dont les chiffres ne sont pas latins, l'écart sans chiffre `Nd`) ;
   - **ce qui ne change pas** : `changeRowsOf`, et le panneau des jalons de la 3.5, qui garde sa lecture (`gap.ts:35`
     appelle `changeRowsOf`, jamais `settledChangeOf`).
   Exemples, rejoués dans Node, aucun n'étant une règle : en français, `−0 h`, le reste infime que la 3.5 imprimait,
   devient `0` et inchangé, et `+5 h` garde son signe et son état ; dans une langue dont le formateur écrit le zéro U+0660
   (`ar-EG`), un écart fait du signe moins, de U+0660 et de l'unité est nul, le `'0'` d'un vrai zéro aussi, mais pas
   `−0 h` écrit avec le zéro latin ; dans une numération dont le formateur n'écrit aucun chiffre `Nd`
   (`zh-u-nu-hanidec`, qui écrit le zéro U+3007, un nombre-lettre), seul le `'0'` d'un vrai zéro est nul.
10. **L'entrée du menu et le dialogue.**
    - **L'entrée** `file.pptx`, dans le groupe « Exporter la carte » après `file.video` et avant `file.wall`
      (`web/src/features/map/state/commands/fileMenu.ts:13`), icône `Presentation` de lucide-react, pour tout rôle comme
      la vidéo. Inactive sur une carte sans étape (`context.map.steps.length > 0`, comme `file.video` ; une carte qui a
      une étape a un arrêt, `tourOf`). Elle ouvre la fenêtre flottante `{ kind: 'export-pptx' }` (`floating.ts`,
      `MapFloating.tsx`).
    - **L'entrée inactive dit pourquoi** (plan, l. 2189) : un champ général `disabledHint` (une clé de texte) de
      `Command`, à côté du champ `title` qu'elle porte déjà (la bulle d'aide de la décision 135, `commands.ts:29-30`).
      `itemOf` (`web/src/shared/commands/commands.ts:97`) met dans le `title` de l'entrée, par ordre de priorité :
      `disabledHint` quand la commande est inactive et le porte ; sinon, active, ou inactive sans `disabledHint`, son
      `title` s'il existe, comme aujourd'hui ; sinon rien. En une ligne :
      `disabled && disabledHint !== undefined ? disabledHint : title`. `MenuParts.tsx:71` montre déjà ce titre en
      bulle. Toute commande peut se servir de `disabledHint` ; ce lot ne l'emploie que pour `file.pptx`
      (`pptx.menu_empty`, « Aucune étape à présenter. »).
    - **Le dialogue** `PptxExportDialog`, sur le modèle de `VideoExportDialog.tsx` : l'aide ; le nombre de diapositives
      (titre, arrêts, « Avant et après » si offert, bilan), une fois les jalons lus ; « Avant et après » inclus, ou omis
      avec sa raison ; le bouton « Exporter en PowerPoint » ; pendant l'export, « Diapositive x sur y » et Annuler, qui
      arrête sur le champ ; l'erreur dite ; à la fin, `export.done`, et le dialogue se ferme. **Aucun réglage** : les
      diapositives suivent ce que la carte montre (langue, codes, pictogrammes, analyse).
    - **Le fichier** : `exportFileName(map.project_code, titre de la carte, '.pptx')`
      (`web/src/shared/download.ts:110`), puis `download`.

## Limites

- **L'export depuis une étape choisie**, que la vidéo permet, n'est pas fait (au registre, proposé).
- **L'image de la carte entière sur la diapositive du bilan** n'est pas faite : la pastille y suffit pour la
  classification (au registre, proposé).

## Écarté

- **Un plafond du nombre de diapositives** (question E du cadrage) : quarante arrêts pèsent environ 10 Mo (la borne haute
  du lot 0), et le dialogue dit le nombre avant l'export.
- **Une diapositive par passage** : le passage est dit dans les notes de l'arrêt qui le précède, après « Étape
  suivante ».
- **L'export depuis l'étape où la présentation a commencé** : le plan dit « depuis son début » ; le parcours est
  `tourOf(carte, null)`.
- **L'ajustement automatique du texte par PowerPoint** : non mesuré ; la taille suit la largeur, en trois paliers.
- **Le texte entier de la présentation à l'écran** : une description longue déborderait de la diapositive.
- **La lecture des commentaires de la vidéo, qui avale l'échec, et toute diapositive omise en silence** : une lecture
  qui manque arrête l'export avec son message.
- **Un réglage dans le dialogue** : les diapositives suivent ce que la carte montre.
- **La règle de l'écart presque nul sur la liste des changements** : elle récrirait chaque ligne que `changeRowsOf`
  écrit déjà. **Une fonction qui rendrait l'état de `gap.ts`** : elle ferait lire `gap.ts` par `snapshots.ts`, que
  `gap.ts` lit (`gap.ts:6`).
- **Une liste de chiffres, ou le zéro latin écrit en dur dans le test des chiffres** : un système de numération supposé ;
  le formateur de la langue donne son zéro.

## Conséquences

- **Rien du cœur, de la base, du format ni de l'hôte** : les lectures sont celles de la vidéo et de la présentation
  (projet, commentaires, jalons, comparaison) ; aucune route, aucun contrat, aucune table.
- **La vidéo ne change pas** : ses essais existants (`script.test.ts`, `videoTimeline.test.ts`,
  `videoStageCanvas.test.ts`, `VideoExport.test.tsx`, ceux des voix) passent sans retouche, et sa vidéo de référence
  française reste la même.
- **Les fichiers** : la tâche 10.3 touche `script.ts`, `videoTimeline.ts`, `videoStageCanvas.ts`, `videoExporter.ts` et
  leurs essais (ou les modules de délestage nommés au point 6) ; la tâche d'export ajoute, dans
  `web/src/features/map/pptx/`, `pptxDeck.ts` (`deckOf`), `pptxImages.ts`, `pptxExporter.ts` (`readPptxOffer`,
  `exportPresentationPptx`) et `PptxExportDialog.tsx`, et touche `commands.ts`, `fileCommands.ts`, `fileMenu.ts`,
  `floating.ts` et `MapFloating.tsx` ; `snapshots.ts` ne change pas, et `snapshots.test.ts` ne reçoit que les essais
  propres au lot 10 qui y manqueraient (point 9).
- **Aucun export mort à aucune fusion** : la chaîne `fileMenu.ts` > `file.pptx` > `MapFloating.tsx` >
  `PptxExportDialog` > `pptxExporter.ts` > `deckOf`, `pptxImages.ts`, `writePptx` > `pptxParts.ts`, `pptxXml.ts` entre
  en une seule fusion, celle de la tâche d'export ; la tâche 10.3 fusionne seule, chaque export appelé dans son module ou
  dans celui qui le reçoit.
- **Les textes nouveaux** : `pptx.image_alt` (étape 10.5) et neuf clés `pptx.*` du menu et du dialogue (étape 10.7), en
  fragments français, anglais et japonais ; les titres fixes réemploient des clés existantes ; aucune clé au pluriel.
- **Les noms XML du fichier ne sont pas des adresses appelées.** Un fichier `.pptx` nomme ses parties par les
  espaces de noms d'Open XML (ECMA-376, noms de 2006) et ses propriétés par ceux du Dublin Core : des noms qui ont la
  forme d'une adresse `http://` et que ni le produit ni PowerPoint n'appellent jamais. La règle d'architecture qui
  interdit toute adresse externe (`ExternalUrl`, `SourceDetectors.cs`) les admet donc, en `http://` seul et sous leurs
  chemins exacts (`schemas.openxmlformats.org/{package, officeDocument, drawingml, presentationml}/2006/`,
  `purl.org/dc/{elements/1.1, terms, dcmitype}/`) ; la même adresse en `https://`, ou un fichier sous ces domaines,
  reste refusé (`DetectorSamplesTests.cs`). L'export n'ouvre aucune connexion.
- **Le manuel** français et anglais gagne la section « Exporter la présentation en PowerPoint » ; le manuel japonais
  vient au lot 8 ; ces paragraphes partent avec le lot s'il se retire.

## Vérification

- Depuis `web/`, par `npx vitest run` :
  - tâche 10.3 : `script.test.ts` (les phrases d'une scène avant leur coupe, une phrase plus longue qu'un sous-titre
    gardée entière ; `scriptOf` coupe les phrases de `sceneSentences` comme avant), `videoTimeline.test.ts` (le contexte
    du récit est celui dont les scènes ont été dites), `videoStageCanvas.test.ts` (le cartouche du titre et la mini-carte
    dessinés par défaut, laissés sur demande, le badge et les noms des couloirs gardés ; le badge seul),
    `VideoExport.test.tsx` (la vidéo part sans les commentaires illisibles ; la lecture stricte s'arrête sur l'erreur de
    l'hôte ; les entrées de la scène sont celles de la vidéo) ;
  - `snapshots.test.ts`, les mêmes essais de `settledChangeOf` quel que soit le lot qui la crée : un écart écrit en zéros
    seuls, `0` sans signe et inchangé quoi qu'en dise le cœur, pour une heure, une part et un compte ; un écart d'un autre
    chiffre que zéro qui garde son signe et son état ; le zéro de la numération de la langue, jamais une liste de
    chiffres ; une ligne sans écart laissée telle quelle ; une ligne de `gapRowsOf` réglée comme une ligne de
    `changeRowsOf`, ses autres membres gardés ; un vrai zéro inchangé dans une langue dont les chiffres ne sont pas
    latins ; un écart écrit sans aucun chiffre `Nd` qui garde son signe et son état ; et ceux du lot 6 ;
  - `pptxDeck.test.ts` (étape 10.5) : le titre, une diapositive par arrêt dans l'ordre de `tourOf`, arrêts revus
    compris, puis le bilan ; le commentaire dans la langue montrée ou les phrases écrites d'office, chacune entière ; la
    sortie d'une décision revue, jamais son commentaire ; pas de zone sans phrase ; les notes, « Étape suivante » et le
    passage, rien après le dernier arrêt ; l'ouverture dans les notes du titre ; la borne de 240 caractères ; la taille
    en trois paliers ; la langue de chaque portion ; « Avant et après » seulement là où il est offert ; l'écart presque
    nul écrit `0` et inchangé, sans part ni « mieux » ; la phrase du contributeur ; la classification sur chaque
    diapositive et les textes de remplacement ; joué en français, en japonais, et sur un processus montré en chinois
    sous une interface japonaise ;
  - `pptxImages.test.ts` et `pptxExporter.test.ts` (étape 10.6) : l'état au repos, sans sous-titre, compteurs ni rien en
    vol ; l'image d'un arrêt sans titre ni mini-carte ; la pastille seule dessinée une fois ; l'arrêt entre deux images à
    l'annulation ; l'arrêt sans fichier quand le projet, les commentaires, les jalons ou la comparaison ne se lisent pas ;
    aucune comparaison lue sans offre, et la raison dite ; le nom du fichier ; un fichier entier relu sans erreur par le
    lecteur strict des essais ;
  - `commands.test.ts`, `menus.test.ts` et `PptxExportDialog.test.tsx` (étape 10.7) : le titre d'une commande inactive
    par son `disabledHint` ; une commande active, ou inactive sans `disabledHint`, qui garde son `title` s'il existe et
    n'en a aucun sinon ; **l'essai de combinaison** d'une commande qui porte `title` et `disabledHint` : inactive, elle
    montre `disabledHint`, active, son `title` ; l'entrée après la vidéo et avant le mur, pour tout rôle, grisée sur une
    carte sans étape, sa bulle disant pourquoi ; le nombre de diapositives et « Avant et après » inclus ou non ; la
    progression et l'annulation ; l'échec sans téléchargement ; la fin notifiée.
- Témoins de mutation : les options vraies ignorées, l'essai du titre omis tombe ; la lecture stricte qui avale, son
  essai tombe ; le test réduit à la clause du vrai zéro, l'essai des zéros seuls tombe ; le zéro du test des chiffres
  écrit en dur, l'essai de la numération tombe ; la clause du vrai zéro retirée, l'essai du vrai zéro tombe ; la garde
  d'au moins un chiffre `Nd` retirée, l'essai de l'écart sans chiffre tombe ; la langue montrée posée sur un titre fixe,
  l'essai des langues tombe ; « Avant et après » sans la garde `offered`, son essai tombe ; la phrase coupée par
  `chunksOf`, l'essai de la phrase entière tombe ; `pptx.image_alt` posé sur la pastille seule, l'essai de la
  classification tombe ; `stillStateOf` qui garde le sous-titre, son essai tombe ; la lecture des commentaires de la
  vidéo à la place de la lecture stricte, l'essai des commentaires tombe ; la comparaison lue sans la garde `offered`,
  son essai tombe ; `disabledHint` montré sur une entrée active, l'essai de `commands` tombe ; l'entrée active sur une
  carte vide, l'essai du menu tombe.
- Le parcours `web/e2e/pptx-export-36.spec.ts`, joué par le chef d'orchestre dans les deux modes : les diapositives de
  la carte d'exemple, une par arrêt, la classification sur chacune, les images de 1920 × 1080 ; un état cible qui porte
  « Avant et après » ; le fichier relu par le lecteur des essais.
- L'ouverture dans PowerPoint par le porteur du projet (tâche 10.10) : aucune réparation proposée, chaque diapositive
  modifiable, la classification sur chaque diapositive et après la copie dans une autre présentation.


## Amendement du 20/12/2026 : un titre par diapositive

Une présentation qui repasse par une décision (un arrêt `again`) donnait deux diapositives de même titre, ce que le
vérificateur d'accessibilité de PowerPoint relève (règle « Slide titles in a deck are unique », niveau conseil) :
au Mode Plan et au lecteur d'écran, deux diapositives ne se distinguent plus. Règle : le premier passage sur une étape
garde son titre intact ; à partir du deuxième, le titre porte un numéro, par le texte `pptx.title_again`
(`Conforme ? (2)`, puis `(3)` pour une décision à trois sorties ; en japonais, parenthèses de pleine chasse collées).
Plus généralement, dans un même fichier, tout titre déjà pris par une diapositive précédente (deux étapes de même nom
aux codes masqués, une étape nommée « Conforme ? (2) », une étape nommée comme un titre fixe) reçoit le premier numéro
libre, celui qu'aucune diapositive du fichier ne porte, le premier gardant son titre : le résultat est toujours
unique. Le numéro suit la langue montrée (celle de l'interface pour un titre fixe), reste dans la
portion de texte du nom (une seule langue, aucune portion coupée) et laisse le code de l'étape à part. Le lecteur
strict des essais contrôle que deux diapositives non vides d'un même fichier n'ont jamais le même titre.
