<!-- 154-ecriture-des-pdf-par-troncons.md -->
<!-- Writing a text of a PDF in runs of fonts, the language before the coverage (3.6, lot 3): one rule for a family of writings over a list of reduced fonts, the code knowing Inter alone, a font more being an entry of the build and a value of each language file, its repertoire a datum of its entry; the property locale.pdf_fonts, its meaning, values, fallback and test of meaning, read text by text; the runs of a line chosen by the script of each character, a letter keeping one drawing in a PDF, and their pure module; the scan of the texts by the producers of the writing, the source of the fonts, the faces read and registered at the head of the export weight by weight, the line drawn when a face is missing, the failed read; measure, cut and alignment by runs, a line of one run unchanged; the names fixed for the build; the limits, what is set aside -->

# 154 - Écrire un texte de PDF par tronçons de polices, la langue avant la couverture

Statut : acceptée le 20/12/2026 au lot 3 de la 3.6 (tâche 3.1), écrite avant le code du lot (tâches 3.2 à 3.6). Écrit
le point B5 du plan de la 3.6, gardé hors du dépôt (III.B, lignes 786-853), sur le cadrage du lot 3 corrigé par ses
relectures, gardé hors du dépôt (dont la contre-lecture M-1 : le choix de la police par écriture). Suit la décision 139
(la police japonaise des PDF et sa chaîne) sans rouvrir sa chaîne (points 1 à 4) : elle en précise et ajuste le point 5,
et fixe les noms que son point 2 laissait au lot 3. Suit aussi la décision 134 (une propriété d'une langue est une
donnée), la 148 (la langue de chaque texte, la table des caractères portés, la garde d'une ligne dessinée, la
recomposition à l'entrée du PDF) et la 147 (une seule règle de coupe des lignes). **Si le lot 3 se retire**, la fusion
qui la porte est défaite : elle n'entre pas au dépôt, ni la clé `locale.pdf_fonts`.

## Contexte

- Les trois PDF (la carte, l'affiche, le projet) écrivent en Inter une ligne qu'Inter porte entière (ADR 066, AR-52) ;
  toute autre ligne est dessinée en une seule image, mesurée et abrégée comme elle s'écrit (décision 148, point 4).
  `Write`, `LineDrawer`, `WideMeasure` et la mesure d'une ligne reçoivent la langue de chaque texte (décision 148,
  point 2).
- La décision 139 fixe la police réduite et sa chaîne : Noto Sans JP 2.004, Regular et Bold, réduite à la construction
  de l'interface à un répertoire calculé, un dessin par caractère, des octets stables ; son paquet classé `livré` ; sa
  table des caractères portés, de la règle de la décision 148. Elle laisse au lot 3 les noms des modules de l'outil, le
  nom et les valeurs de la propriété de langue, et l'écriture d'une ligne par la police réduite (son point 5).
- jsPDF mesure et écrit de façon synchrone ; la lecture d'un fichier de police est asynchrone (plan, lignes 797-800).
  jsPDF porte dans le fichier toute police enregistrée, employée ou non, et ne lit que la sous-table `cmap` de format 4
  (décision 139, « Contexte »).
- La pratique du marché, publique, non rejouée sur le poste :
  - Word, Excel, PowerPoint et Visio, à l'enregistrement en PDF, incorporent chaque police employée, réduite aux
    caractères employés, avec sa table vers Unicode : le texte se cherche et se copie. Office tient pour chaque passage
    une police latine et une police d'Asie orientale : une ligne mêlée y fait plusieurs tronçons, un tronçon étant un
    morceau d'une ligne écrit dans une seule police. Word propose aussi de mettre en image le texte dont la police ne
    peut pas être incorporée.
  - Un navigateur (« Enregistrer au format PDF ») choisit, caractère par caractère, une police de secours quand la
    police demandée n'a pas un caractère ; pour un idéogramme, la langue déclarée du texte oriente ce choix. Chaque
    police est incorporée réduite, avec sa table vers Unicode.
  - Ce que la décision reprend : une police réduite aux caractères qu'elle sert ; une ligne en tronçons, chacun dans la
    police qui le porte ; la langue du texte avant la couverture des caractères ; l'image pour ce qu'aucune police
    livrée ne porte. Ce qu'elle ne reprend pas : les polices du poste, qui changeraient le PDF d'un poste à l'autre
    (décision 139, « Écarté » ; plan, ligne 3275).

## Décision

1. **Une règle pour une famille d'écritures, jamais un cas japonais.** Elle vaut pour toute écriture qu'une police
   livrée porte, et ne lit que deux données : l'écriture de chaque caractère (`\p{Script}`) et la couverture de chaque
   police, sa table des caractères portés (décision 148, point 4).
   - Le code ne connaît qu'Inter, la police de base de tout PDF (AR-52).
   - Une police de plus est une entrée de la liste des polices réduites de la configuration de construction (point 6)
     et une valeur de `locale.pdf_fonts` dans les dix-huit fichiers de langue (point 2) ; aucune ligne de code.
   - Le répertoire d'une police est une donnée de son entrée, en quatre parties, comme à la décision 139 (point 2) :
     l'ASCII imprimable ; le Latin-1 (U+00A0 à U+00FF) ; les caractères que décode, à un et à deux octets, le codage que
     l'entrée nomme, zone utilisateur et caractères de commande exclus ; les caractères que l'entrée ajoute. L'entrée
     nomme aussi les caractères qui doivent y être portés. L'outil ne nomme aucun codage ni aucune écriture.
   - Aucun identifiant de police réduite ni code de langue n'est écrit dans `web/src` : les identifiants viennent de la
     liste de la construction, par les modules virtuels (point 6), et des valeurs de `locale.pdf_fonts`.
   - **Exemples.** La police réduite de la 3.6, Noto Sans JP, est le seul cas : son codage est Windows-31J, dont les
     katakana de demi-chasse sont à un octet, et son répertoire compte 7 575 points de code. Le chinois en texte serait
     demain une police de plus, une entrée de la liste et une valeur de `zh.json`, sans code (plan, ligne 2904).
2. **La langue avant la couverture : la propriété `locale.pdf_fonts`.** Sa forme est celle de la décision 134
   (point 4) ; la décision 139 (point 5) en laissait le nom et les valeurs au lot 3.

   | Clé | Valeur | Repli d'une langue sans fichier | Essai de sens |
   |---|---|---|---|
   | `locale.pdf_fonts` | `noto-sans-jp` dans dix-sept fichiers (`fr`, `en`, `ja` et les quatorze autres) ; `none` dans `zh.json` | `none` | chaque élément nomme une police réduite de la construction, autre qu'Inter (une clé de `virtual:font-coverage`) ; `none` est seul |

   - **Le sens** : les polices livrées, autres qu'Inter, avec lesquelles un texte de cette langue peut s'écrire, dans
     leur ordre. `none` : Inter seule ; ce qu'elle ne porte pas est dessiné, comme en 3.5.
   - **Pourquoi ces valeurs** :
     - une langue latine, grecque ou cyrillique admet la police réduite : un nom japonais dans ses textes s'écrit en
       texte (plan, lignes 791-796) ;
     - le japonais l'admet ;
     - le chinois ne l'admet pas : les dessins japonais d'un idéogramme ne sont pas ses formes chinoises (plan, lignes
       822-824 ; mesure M9 du lot 0). Sans cette valeur, 489 textes chinois de l'interface sur 2 212 (22 %) seraient
       écrits avec eux (plan, ligne 825).
   - **Le repli d'une langue sans fichier : `none`**, soit la lecture de la décision 134 (point 5 : « le texte reste
     dessiné en image, comme le chinois en 3.6 ; aucune police ni aucun répertoire de caractères n'est supposé »). Une
     langue sans fichier écrit donc en Inter ce qu'Inter porte entier, comme la 3.5, et dessine le reste. **Raison** :
     dessiner un texte latin que la 3.5 écrit serait un recul.
   - **La lecture** : par l'extrait des langues (`virtual:language-data`, lu par `web/src/shared/i18n/languageData.ts`,
     décision 149), immédiate, texte par texte, sur la clé `language.toLowerCase().split('-')[0]` (décision 134,
     point 5). Jamais une fois pour le document. Exemple : un PDF japonais écrit son japonais en texte et dessine une
     carte chinoise.
   - Les valeurs du français, de l'anglais et du japonais entrent par les fragments de la tâche 3.5, celles des quinze
     autres langues par une pièce hors du dépôt, recopiée sans traduction à la fusion (comme la décision 149, point 2).
3. **Le choix de la police, ligne par ligne : des tronçons, par écriture.** Le texte arrive recomposé (`NFC`) et sans
   U+00AD (décision 148, point 4). Les polices candidates d'un texte sont Inter, puis celles que sa langue permet
   (point 2), dans leur ordre. Pour chaque ligne :
   1. **Inter porte la ligne entière** : elle est écrite par l'appel d'aujourd'hui (`doc.text`, alignement compris),
      identique à la 3.5 à l'octet près.
   2. **Sinon, des tronçons, par écriture** : chaque caractère prend une police qui le porte.
      - Un caractère qu'Inter porte et dont l'écriture (`\p{Script}`) n'est ni `Common` ni `Inherited` prend Inter
        (une lettre latine, grecque, cyrillique).
      - Un caractère qu'Inter ne porte pas prend la première candidate, dans l'ordre, qui le porte.
      - Un caractère `Common` ou `Inherited` porté par Inter (chiffres, espaces, ponctuation, signes) prend la police
        du premier caractère d'une autre écriture qui le suit, si cette police le porte ; en fin de ligne, celle du
        tronçon en cours, si elle le porte ; sinon, la première candidate, dans l'ordre, qui le porte.

      La règle se lit caractère par caractère, et sa garde (« si cette police le porte », « si elle le porte ») vaut
      pour les deux branches. `Common` est l'écriture des caractères que partagent les écritures (les chiffres, les
      espaces, la ponctuation, les signes) ; `Inherited`, celle d'un caractère qui prend l'écriture de celui qu'il
      suit, une marque combinante restée seule par exemple, qu'aucune table ne porte (décision 148, point 4) et qui fait
      donc dessiner sa ligne (étape 3).
   3. **Sinon, la ligne est dessinée entière**, par la garde de la décision 148 (point 4) : un caractère qu'aucune
      candidate ne porte, une marque combinante restée après la recomposition, une tabulation, un caractère de
      commande, un caractère hors du plan de base.

   - **Une candidate qui porte la ligne entière ne l'écrit pas seule pour autant** : la ligne suit l'étape 2, et une
     lettre qu'Inter porte y garde Inter. **Raison : une lettre a le même dessin partout dans un PDF.** Une police
     réduite porte l'ASCII et le Latin-1 (point 1) : écrite seule dès qu'elle porte la ligne, elle donnerait son dessin
     à toute lettre latine d'une ligne mêlée. Office tient de même une police latine et une police d'Asie orientale
     (« Contexte »).
   - **Écart au plan, tranché après la contre-lecture M-1.** Le plan fait écrire seule une police qui porte la ligne
     entière (lignes 792-793) et donne une suite commune à la police du premier caractère suivant qu'une seule police
     porte (lignes 805-808). La règle par écriture le corrige. Elle ne lit que l'écriture de chaque caractère et la
     couverture des polices : aucune règle propre au japonais.
   - **Exemples**, sur Inter et la police réduite de la 3.6 : une ligne toute japonaise fait un seul tronçon ;
     « Clôture 東京 » en fait deux, « Clôture » dans Inter et « 東京 » précédé de son espace dans la police réduite ;
     `ERP登録` en fait deux ; `≥ 3 日` en fait deux, `≥` dans Inter et ` 3 日` dans la police réduite, U+2265 n'étant
     pas au répertoire ; `東京 ≥`, en fin de ligne, en fait deux, « 東京 » suivi de son espace dans la police réduite et
     `≥` dans Inter. Les autres exemples (une date japonaise derrière un signe) se recalculent sur la couverture réelle
     des deux polices : l'essai le dit, pas la décision.
   - **Une grappe ne se coupe jamais entre deux polices** : aucune table ne porte de marque combinante (décision 139,
     point 4 ; décision 148, point 4), si bien qu'une frontière de tronçon tombe entre deux points de code qui sont
     chacun une grappe entière.
   - **Où vit la règle** : un module pur, `web/src/features/map/export/pdfRuns.ts`, sans document ni jsPDF. Il donne :
     - les tronçons d'une ligne, ou « dessinée », selon les tables, les polices candidates et l'écriture de chaque
       caractère ;
     - la largeur d'une ligne par une mesure injectée, tronçon par tronçon ;
     - les faces (police et graisse) qu'un ensemble de textes demande.

     La carte, l'affiche, le projet et la mesure l'emploient, et demain la feuille de synthèse du lot 6.
4. **Le balayage, la source des polices, la lecture et l'enregistrement des faces, en tête de l'export.** La mesure
   précède l'écriture et les deux sont synchrones ; la lecture d'une face est asynchrone. Les faces se lisent donc en
   tête de l'export, après un balayage, jamais au premier appel (plan, lignes 797-800 ; décision 139, point 5).
   - **Le balayage.** Chaque document dresse, avant d'écrire, la liste de ses textes, chacun avec sa langue et sa
     graisse :
     - la carte (`buildPdf`) : l'en-tête et les pages du flux de valeur ;
     - l'affiche (`buildWallPdf`) : la ligne du titre et de la classification, les noms des pages ;
     - le projet : un module nouveau, `web/src/features/map/export/project/projectPdfScan.ts`, qui appelle **les mêmes
       producteurs que l'écriture** : les faits de la page de titre, les lignes du sommaire, les titres et chemins des
       cartes, `streamPdfOf`, `raciTable`, les fiches (`sheetBlocks`), `planTable`, `rulesAnnexBlocks`, les textes de
       l'interface. La pagination y entre avec des chiffres quelconques, que les deux polices livrées portent.
   - **Pourquoi des producteurs, et non toutes les chaînes du contenu** : une vue de carte porte ses traductions. Un
     balayage de toutes ses chaînes ferait porter la police réduite à un PDF dont aucun texte ne l'écrit. Exemple : un
     PDF français dont une carte a une traduction japonaise.
   - **Graisse par graisse.** Chaque graisse d'une police réduite est lue et enregistrée seulement si un texte écrit
     dans cette graisse la demande : le balayage porte donc la graisse de chaque texte. Exemple : un PDF dont le
     japonais n'est que dans une graisse, comme un nom japonais dans le corps d'une fiche française, ne lit et ne porte
     qu'une face réduite, soit environ 96 000 octets de moins (décision 139, « Limites »).
   - **La lecture.** `pdfRuns.ts` dit quelles faces (police et graisse) les textes balayés demandent. Seules celles-là
     sont lues, par `web/src/features/map/export/pdfFonts.ts` (`fetch` à l'adresse de l'application, comme Inter ;
     décision 139, point 2), puis enregistrées dans le document, avant toute mesure. Un PDF qui n'en demande aucune ne
     lit rien : son poids et ses octets restent ceux du lot 2.
   - **La source des polices.** Les trois documents reçoivent, au lieu des seules faces d'Inter, une source,
     `PdfFontSource` : les faces d'Inter et la lecture d'une face réduite par son identifiant. Les appelants la
     passent : les deux appels de `web/src/features/map/state/actions/exports.ts` (`buildPdf`, `buildWallPdf`) et celui
     de `web/src/features/map/state/actions/projectPdf.ts` (`buildProjectPdf`).
   - **Les noms dans le document** : ceux de la liste de la construction, à côté d'`Inter-Regular` et d'`Inter-Bold`.
     Exemple : `NotoSansJP-Regular` et `NotoSansJP-Bold` pour la police réduite de la 3.6.
   - **Une face manquante fait dessiner la ligne.** Un texte rencontré à l'écriture dont un tronçon demande une face non
     enregistrée (un oubli du balayage) est dessiné entier : jamais une case vide, jamais une ligne coupée. Un essai
     prouve qu'aucune ligne des documents de référence n'y tombe : leurs images sont leurs seules cartes.
   - **Un échec de lecture** d'une face réduite fait échouer l'export, comme celui d'une face d'Inter aujourd'hui
     (« L'export a échoué ») : aucun fichier à moitié juste, aucun texte nouveau.
5. **La mesure, la coupe et l'alignement, par tronçons.**
   - **La largeur d'une ligne** est la somme des largeurs de ses tronçons, chacun mesuré par jsPDF dans sa face et sa
     taille. Une seule fonction sert `fitted`, `cutTo` et `ellipsized` (`web/src/features/map/export/pdf.ts`), la
     mesure du PDF du projet et la largeur du nom d'une page d'affiche.
   - **Une ligne d'un seul tronçon** s'écrit par l'appel d'aujourd'hui, `align: 'right'` compris.
   - **Une ligne de plusieurs tronçons** s'écrit tronçon après tronçon, chacun à la largeur de ceux d'avant. Alignée à
     droite, elle part de la droite moins sa largeur totale (plan, lignes 803-805). Alignée au centre (les lettres du
     RACI), son premier tronçon part du centre moins la moitié de sa largeur totale.
   - **La coupe.** `ellipsized` compte des grappes (décision 147). Le signe `…`, que les deux polices livrées portent,
     reste dans le tronçon en cours. Une cellule de tableau se coupe par grappes, ce que la règle de coupe des lignes
     fait déjà (`web/src/features/map/export/project/tablePages.ts`, décision 147).
   - **Une ligne dessinée** garde sa mesure du canevas (`drawnWidth`), abrégée comme la décision 148 (point 4) le dit.
   - **La règle de coupe des lignes** (décision 147) ne change pas : elle appelle la mesure, désormais par tronçons.
6. **Les noms fixés pour la construction**, que la décision 139 (point 2) laissait au lot 3.
   - `web/scripts/fontSubset.ts` : le répertoire, la réduction, les tables et les noms gardés.
   - `web/scripts/fontGlyphSplit.ts` : un dessin par caractère, une seule sous-table `cmap`, de format 4.
   - **La liste des polices réduites** : la constante exportée `REDUCED_FONTS` de `web/vite.config.ts`. Une entrée porte
     l'identifiant de la police, le chemin de son paquet, les deux fichiers lus, le nom de chaque face dans le
     document, le codage du répertoire, les caractères ajoutés, les caractères exigés et sa raison. Le répertoire est
     ainsi une donnée de l'entrée de sa police (point 1). Exemple, l'entrée de la 3.6 : `noto-sans-jp`, le paquet
     `@expo-google-fonts/noto-sans-jp`, `NotoSansJP-Regular` et `NotoSansJP-Bold`, le codage `shift_jis`, U+301C,
     U+2016 et U+2212 ajoutés, U+00A5 et U+FFE5 exigés.
   - **Le module virtuel des faces**, `virtual:pdf-fonts` : pour chaque police réduite, son identifiant, ses deux
     faces, leur adresse et leur nom dans le document. Il est déclaré dans `web/src/globals.d.ts`.
   - **La table de chaque police réduite** rejoint `virtual:font-coverage`, sous son identifiant, à côté de celle
     d'Inter.
   - Le reste de la chaîne est celui de la décision 139, sans changement : la police et son paquet figé, l'outil de
     réduction, le répertoire calculé de 7 575 points de code, les tables et les noms gardés, un dessin par caractère,
     des octets stables ; le classement `livré` (l'entrée de `web/served-packages.json` avec `"bundled": []`, les
     notices, la licence dans les paquets) ; la table des caractères portés, de la règle de la décision 148.

## Limites

- **Un nom chinois saisi dans un texte déclaré français ou japonais** s'écrit avec les dessins japonais (plan, lignes
  826-827 ; décision 139, « Limites »).
- **Le chinois reste dessiné en image en 3.6.** L'écrire en texte serait une police de plus, une entrée et une valeur,
  sans code, décidée après les mesures du japonais (plan, ligne 2904) ; c'est au registre.
- **Une ligne qui porte un caractère qu'aucune candidate ne porte est dessinée entière**, lisible mais ni cherchable ni
  copiable : un caractère courant hors du répertoire, le coréen, un caractère hors du plan de base (décision 139,
  « Limites »).
- **Le surpoids d'un PDF** suit le nombre de caractères distincts que la police réduite écrit, graisses additionnées :
  au-delà d'environ 2 870, il passe 1 Mo (décision 139, « Limites »).
- **L'écriture verticale et le dessin de la carte** restent hors du texte : jsPDF n'écrit pas à la verticale, et la
  carte reste une image (décision 139, « Limites »).

## Écarté

- **L'enregistrement d'une face au premier emploi** : la mesure, synchrone, ne peut pas attendre une lecture ; et un
  texte mesuré puis abrégé avant les caractères qui demandaient la police réduite ferait porter au PDF cette police
  sans un seul de ses caractères.
- **Le balayage de toutes les chaînes du contenu** : une vue de carte porte ses traductions ; la police réduite
  partirait dans un PDF qui ne l'écrit pas (point 4).
- **La police choisie par la langue de la sortie** (décision 139, « Écarté ») : un nom japonais dans un PDF français
  resterait une image (plan, lignes 791-792) ; la propriété se lit texte par texte (point 2).
- **Un identifiant de police réduite écrit dans `web/src`** : une police de plus demanderait une ligne de code ; les
  identifiants viennent de la liste de la construction et des valeurs de `locale.pdf_fonts` (point 1).
- **Inter nommée dans la valeur de `locale.pdf_fonts`** : elle est la base de tout PDF (AR-52) et la première
  candidate de tout texte (point 3) ; la valeur ne nomme que les polices de plus.
- **Un repli « tout dessiné » pour une langue sans fichier** : il dessinerait un texte latin que la 3.5 écrit, un
  recul ; le repli `none` garde Inter (point 2).
- **Une candidate qui porte la ligne entière l'écrit seule** (plan, lignes 792-793) : une lettre latine y prendrait le
  dessin de la police réduite, qui porte l'ASCII et le Latin-1 (point 3).
- **Le réglage `putOnlyUsedFonts` de jsPDF** : il fait lire la police quand même et change les PDF français et anglais
  (décision 139, « Écarté »).

## Conséquences

- Dans un PDF (carte, affiche, projet), le japonais n'est plus une image : il se cherche et se copie. Un nom japonais
  dans un PDF d'une langue latine, grecque ou cyrillique aussi ; une ligne mêlée (`≥ 3 日`, un intitulé français suivi
  d'un nom japonais) et une somme en `￥` ou `¥` sont du texte.
- Une lettre latine garde le dessin d'Inter dans tout PDF, sur une ligne mêlée comme ailleurs.
- Restent dessinés en image, lisibles mais non cherchables : le chinois, une ligne qui porte un caractère que les
  polices livrées n'ont pas, le dessin de la carte.
- Un PDF sans caractère qu'une face réduite porte et qu'Inter ne porte pas ne lit aucune face réduite et garde ses
  octets du lot 2 ; les PDF de référence français et anglais restent identiques à l'octet. Un PDF japonais porte la
  police réduite à ses seuls caractères (de 0,2 à 1,3 Mo).
- Une police de plus, comme le chinois demain, est une entrée de `REDUCED_FONTS` et une valeur de `locale.pdf_fonts` :
  aucune ligne de code.
- La feuille de synthèse du lot 6 emploie `pdfRuns.ts` et la source des polices, et dresse la liste de ses textes comme
  les trois autres documents : `￥` et `¥` s'y lisent en texte.
- Aucun texte d'interface nouveau : un échec de lecture dit le message d'aujourd'hui. La seule clé nouvelle est une
  donnée, `locale.pdf_fonts`.
- Ni le cœur, ni la base, ni le format ne changent. Aucun appel sortant : les faces et les tables sont des fichiers de
  l'application, lus à son adresse ; `connect-src 'self'` ne change pas, et le `fetch` des PDF reste dans
  `pdfFonts.ts`.

## Vérification

- Les essais des tâches 3.2 à 3.6, écrits avant leur code, et leurs témoins de mutation : l'outil
  (`web/scripts/fontSubset.test.ts`, `web/scripts/fontGlyphSplit.test.ts`) ; le greffon et la lecture des faces
  (`web/scripts/vite-config.test.ts`, `web/scripts/reducedFontPackages.test.ts`,
  `web/src/features/map/export/pdfFonts.test.ts`) ; la règle des tronçons, la langue, les faces demandées et l'essai de
  sens de `locale.pdf_fonts` (`web/src/features/map/export/pdfRuns.test.ts`) ; les trois documents (`pdf.test.ts`,
  `wallPdf.test.ts`, `project/projectPdf.test.ts`, `project/projectPdfScan.test.ts`, `project/tablePages.test.ts`).
- Les PDF de référence français et anglais identiques à l'octet, par l'essai des empreintes du lot 2
  (`web/src/test/pdfFingerprints.test.ts`).
- Aucun code de langue dans un script (`web/src/test/languages.test.ts`) ; aucun identifiant de police réduite dans
  `web/src` (`web/scripts/reducedFontPackages.test.ts`).
- L'essai réel : la recherche et la copie du japonais dans Edge et dans Chrome, les mots chinois d'essai jamais
  trouvés (tâche 3.8).

## Amendement du 20/12/2026 (reprise 3.5 r1, après l'audit de la tâche 3.5)

**Ce qui change** : à l'étape 2 du point 3, la police d'un caractère `Common` ou `Inherited`. Les étapes 1 et 3, le reste
du point 3 et les autres points tiennent. Une *unité* est un morceau de la ligne sans espace blanc (`\p{White_Space}`) ;
une *lettre*, un caractère dont l'écriture n'est ni `Common` ni `Inherited`.

**La règle**, lue caractère par caractère, sur les classes Unicode et la couverture des polices, sans aucune langue :
1. **Une unité de signes seuls** (que des caractères `Common` ou `Inherited`, dont un au moins qu'Inter ne porte pas)
   s'écrit d'un seul tenant dans la première candidate, dans l'ordre, qui la porte entière. Si aucune ne la porte
   entière, ses caractères suivent les règles 2 à 4.
2. Une lettre qu'Inter porte prend Inter ; un caractère qu'Inter ne porte pas prend la première candidate qui le porte
   (sans changement). Les parenthèses, guillemets et ponctuations de pleine chasse restent donc dans la police réduite.
3. **Collé à une lettre** : un caractère `Common` ou `Inherited` qu'Inter porte, qui n'est ni un espace blanc, ni une
   ponctuation ouvrante (`\p{Ps}`, `\p{Pi}`), ni un guillemet droit (`\p{Quotation_Mark}` de classe `\p{Po}`), et dont
   le caractère d'avant est une lettre ou un caractère qui a pris sa police par cette règle 3, prend la police du
   caractère d'avant, si elle le porte.
4. **Sinon** (un espace blanc, le premier caractère de la ligne, ce qui suit un espace, une ponctuation ouvrante, un
   guillemet droit, un signe derrière un signe qui n'a pas pris la police d'une lettre, une police d'avant qui ne le
   porte pas) : la règle d'avant, vers l'avant : la police du premier caractère d'une autre écriture qui le suit, si
   elle le porte ; en fin de ligne, celle du tronçon en cours, si elle le porte ; sinon la première candidate qui le
   porte.

**Raison.** La règle d'avant ne regardait que vers l'avant : un chiffre ou un trait d'union collé à des lettres latines
suivait le japonais d'après, et un code changeait de police en son milieu ; une plage sans lettre se coupait à `～`. Un
code et une plage se lisent d'un seul tenant, et un signe collé à un mot appartient à ce mot. Une ponctuation ouvrante
appartient à ce qui la suit (la décision 147 lui interdit déjà de finir une ligne) ; un guillemet droit n'est ni
ouvrant ni fermant et garde la règle d'avant. La chaîne part d'une lettre : derrière un signe resté seul (`≥3日`), un
nombre reste avec son compteur. Un caractère `Inherited` prend l'écriture de la lettre d'avant : il en prend aussi la
police.

**Exemples**, sur Inter et la police réduite de la 3.6 :

| Texte | Avant | Après |
|---|---|---|
| `VIS-E001 受注確認` | Inter `VIS-E` + réduite `001 受注確認` | Inter `VIS-E001` + réduite ` 受注確認` |
| `UTF-8 で保存` | Inter `UTF` + réduite `-8 で保存` | Inter `UTF-8` + réduite ` で保存` |
| `a1b2 東京` | Inter `a1b` + réduite `2 東京` | Inter `a1b2` + réduite ` 東京` |
| `ステップ（A1）の承認` | réduite `ステップ（` + Inter `A` + réduite `1）の承認` | réduite `ステップ（` + Inter `A1` + réduite `）の承認` |
| `3～6`, `9:00～17:00`, `−￥45,000` | Inter `3`, `9:00`, `−` + réduite le reste | réduite, un seul tronçon |
| `ERP(受注)`, `ERP"受注"`, `≥3日`, `≥ 3 日`, `東京 ≥`, « Clôture 東京 » | | inchangés |

**Ce qui tient** : une ligne qu'Inter porte entière s'écrit comme avant ; une ligne qu'Inter ne porte pas garde au moins
un tronçon réduit, et la police réduite de la 3.6 étant seule, les faces demandées ne changent pas. Un PDF sans caractère
propre à une police réduite garde ses octets ; les empreintes des PDF de référence et de la feuille ne bougent pas ; la
largeur mesurée reste celle des tronçons écrits. Vérification : `pdfRuns.test.ts` et `pdfRunsWrite.test.ts`, avec leurs
témoins de mutation.

## Amendement du 20/12/2026 (reprise 3.5 r2, un défaut majeur de relecture)

**Ce qui change** : une règle passe avant la règle 3 de l'amendement précédent. Le reste tient.

**La règle.** Un *nombre* est une suite de chiffres (`\p{Nd}`), avec les signes `,` `.` `:` `/` pris entre deux
chiffres, et le signe `+`, `−` ou `±` ou la devise (`\p{Sc}`) collé devant. Un *mot* est une suite de deux lettres au
moins qu'Inter porte, en tête de ligne ou derrière un espace blanc, une ponctuation ouvrante, un guillemet droit ou un
caractère qu'Inter ne porte pas. **Un nombre collé derrière un mot et suivi aussitôt d'une lettre (`\p{L}`) qu'Inter ne
porte pas prend la police de cette lettre** (la première candidate qui la porte), si elle porte le nombre entier.
Derrière une seule lettre (`A4`, `F1`, `E001`), ou derrière un signe ou un chiffre (`VIS-E001`, `UTF-8`, `a1b2`), le
nombre fait partie d'un code et la règle 3 tient ; devant une ponctuation (`F1）`, `E013、`) aussi.

**Raison.** Un lecteur lit `2026年` d'un seul tenant. Depuis la reprise r1, `ERP2026年` écrivait `ERP2026` en Inter et
`年` seul dans la police réduite, alors que `≥3日` gardait `3` avec `日`. Une lettre seule collée à un nombre est la
forme d'un repère (un format, une touche, une étape), un signe dans le morceau celle d'un code : le nombre en fait
partie. Un mot collé à un nombre est ambigu (`ERP2026年`, `ISO9001認証`) : la lettre qui suit tranche, comme lorsqu'un
espace sépare le mot du nombre (`ISO 9001認証`, inchangé). Une ponctuation ne tranche pas, `％` compris (classe `Po`,
comme `、`) : sinon `F1）` ou `UTF-8：` couperaient leur code.

**Exemples**, sur Inter et la police réduite de la 3.6 :

| Texte | Avant | Après |
|---|---|---|
| `ERP2026年` | Inter `ERP2026` + réduite `年` | Inter `ERP` + réduite `2026年` |
| `ERP3件`, `ERP45,000円`, `ERP−3件` | Inter `ERP3` + réduite `件` (de même) | Inter `ERP` + réduite `3件` (de même) |
| `ISO9001認証` | Inter `ISO9001` + réduite `認証` | Inter `ISO` + réduite `9001認証`, comme `ISO 9001認証` |
| `A4サイズ`, `VIS-E001受注確認`, `UTF-8で保存`, `ヘルプ（F1）`, `KPI50％` | | inchangés |

**Ce qui tient** : une ligne qu'Inter porte entière s'écrit comme avant ; un nombre ne prend une police réduite que
devant une lettre qui la demande déjà, si bien que les faces demandées ne changent pas, ni les empreintes des PDF de
référence. Vérification : `pdfRuns.test.ts` et `pdfRunsWrite.test.ts`, avec leurs témoins de mutation.
