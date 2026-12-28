<!-- 148-chaque-texte-garde-sa-langue-dans-les-sorties.md -->
<!-- Each text keeps its language and all its characters in the outputs (3.6, lot 2): the language beside each text, added to the views of the Application layer and passed to the screen, the canvases and each line of the PDF, lang set only when it differs from the page; the SVG declares its languages and takes the fonts of a language from its data, after Inter; the guard of a character Inter does not carry (its table drawn from the font at build time, served by a virtual module, the rule of a carried character, the text recomposed at the entry of the PDF, a drawn line measured and abridged as it is drawn); file names that keep their writing, the rules of Windows moved to Interchange and one table of cases; the title and the bookmarks of a PDF in hexadecimal only when needed; the map sheet of the workbook as a separable point; the limits, what is set aside -->

# 148 - Chaque texte garde sa langue et tous ses caractères dans les sorties

Statut : acceptée le 07/12/2026 au lot 2 de la 3.6 (tâche 2.1), écrite avant le code du lot. Écrit les points B4 à B9
du plan de la 3.6, gardé hors du dépôt (III.B, lignes 778-945), sur les mesures M9, M11 et M12 du lot 0
(`lots/lot-0/mesures/`, gardé hors du dépôt) et après les deux contre-lectures du cadrage du lot 2. Suit la décision
134 (une propriété d'une langue est une donnée), la 066 (les exports de la carte, Inter dans le PDF) et la 058 (le nom
des fichiers par la règle de l'hôte). Porte la règle de la table des caractères portés et la recomposition à l'entrée
du PDF, que la décision 139 applique à la police japonaise. La décision 147 dit où une ligne se coupe ; la 149 donne
les valeurs des clés de langue. **Le point 7 (la feuille « Carte ») se retire seul**, avec le point B7 du plan.

## Contexte

- **La langue à l'écran.** Le document porte la langue de l'interface (`web/src/shared/i18n/i18n.ts:70`). La carte et
  la fiche ne déclarent pas la langue montrée du processus. La fiche, l'irritant et le document ne sont jamais traduits
  et gardent leur langue propre. Les vues de l'hôte ne la portent pas toutes : la vue de la fiche la lit sur le
  brouillon, nul pour un lecteur (`src/Topogenia.Application/Sheets/SheetView.cs:58`) ; le reliquat d'une remontée
  vient du cœur fermé sans langue (`FrameView`, exposé par `Maps/MapView.cs:166`) ; ni les repères de la carte
  (`MapView.cs:50`), ni la ligne du plan d'actions (`Documents/ActionPlanQuery.cs:24-38`), ni la corbeille
  (`Trash/TrashCommands.cs:17`) n'en portent. Une comparaison ne porte que la langue d'origine de ses deux côtés, le
  cœur fermé ne donnant aucune langue par ligne.
- **Le SVG** nomme ses polices sans police d'Asie (`features/map/export/svgDraw.ts:16`) et ne déclare aucune langue
  (`svg.ts:231`). Il nourrit l'affiche, les cartes du PDF du projet et la scène de la vidéo. Le SVG téléchargé mêle
  deux langues (`state/actions/exports.ts:280`).
- **Le PDF** écrit en Inter par jsPDF 4.2.1 (décision 066).
  - « Hors d'Inter » est une liste de plages qui s'arrête à U+FFEF (`export/pdf.ts:49-53`), non la couverture réelle.
    Un caractère hors des plages et absent d'Inter disparaît sans trace : `A◎B` s'écrit `AB`. Une tabulation ou un
    autre caractère de commande coupe la fin de sa ligne : `A`, une tabulation, `B` n'écrit que `A`.
  - `fitted` laisse entière une ligne dessinée (`pdf.ts:175-177`) : un nom long recouvre les chiffres du flux de
    valeur (`pdf.ts:193`), le numéro de feuille de l'affiche (`wallPdf.ts:67`) ou la date (`pdf.ts:221-225`).
    `ellipsized` compte des points de code (`pdf.ts:163-167`, lu aussi par `project/projectPdf.ts:247`). Le modèle
    juste existe : `drawnWidth` et `WideMeasure` (`projectPdf.ts:65-78`), `headTexts` (`:219-222`).
  - `Write` (`pdf.ts:136`), `LineDrawer` (`pdf.ts:64`) et `WideMeasure` ne reçoivent aucune langue ; un canevas sans
    langue dessine les idéogrammes avec les formes chinoises dans Chromium (M9).
  - Le titre et les signets sont écrits en chaîne littérale UTF-16, où seuls la barre inverse et les parenthèses sont
    échappées : un octet 0x0D reste nu, et un lecteur strict le lit 0x0A (`不名」` relu `上吊《`, `č` relu `Ċ`, `－` relu
    `＊` dans la famille MuPDF). Le décodeur des essais n'applique pas cette règle (`web/src/test/pdf.ts:109-132`) et
    lit `/Info` par un motif, sans la table des adresses.
- **Les noms de fichiers** ne gardent que les lettres latines et les chiffres (`web/src/shared/download.ts:16-27`,
  `src/Topogenia.Interchange/Files/ExportFileName.cs`), coupés à 30 unités UTF-16. Le repli d'aujourd'hui retire toute
  marque après la décomposition : sous une règle « toute lettre », il changerait `が` en `か` et `й` en `и`. Les règles
  de Windows sur un nom sont écrites en privé dans l'hôte (`src/Topogenia.Host/Desktop/FolderOpening.cs:99-131`).
- **Le classeur Excel** ne porte que des données (`export/workbook.ts:186-195`). Une image d'export va jusqu'à
  12 000 px (`EXPORT_MAXIMUM`, `capture.ts:111`, non exportée) ; un classeur de plus de 10 Mo ne se rouvre pas dans
  l'application. M11 a mesuré la feuille d'image à 12 000 px, avec un repli à 8 000 px.
- **La pratique du marché.** Word marque la langue de chaque passage (`w:lang`), HTML par `lang` : Office et le
  navigateur choisissent ainsi les formes japonaises ou chinoises d'un même caractère. Word, à l'enregistrement en
  PDF, offre de mettre en image le texte d'une police qu'il ne peut pas incorporer. Excel, Word et l'Explorateur
  gardent un nom de fichier tel que tapé, en toute écriture.

## Décision

1. **Une règle pour toute langue.** Chaque point vaut pour une famille, jamais pour une langue :
   - la langue d'un texte (points 2 et 3) : toute langue ; `lang` est posé sur un texte dont la langue diffère de la
     page ;
   - la garde (point 4) : les caractères qu'une police livrée ne porte pas, tirés de la police ;
   - les noms (point 5) : les écritures non latines et les noms saisis décomposés ;
   - le titre (point 6) : toute chaîne dont l'écriture littérale porterait un octet de fin de ligne.
   La seule donnée de langue est `locale.fonts` (point 3), dont la décision 149 donne les valeurs.
2. **La langue à côté de chaque texte (B8).**
   - **L'hôte, dans la couche Application seule.** Aucun nom de schéma ne change ; un champ s'ajoute.
     - La vue de la fiche lit la langue sur la fiche, sinon sur l'étape, jamais sur le brouillon. La fiche du reliquat
       de même.
     - À côté de `FrameView`, que le cœur fermé donne tel quel, une vue nouvelle porte les langues de l'étape remontée,
       de chaque document et de chaque irritant, lues sur l'espace de travail par leur identifiant.
     - `DocumentMarkerView` reçoit `Language`. `StepMarkersView` reçoit les langues de ses irritants, par identifiant :
       le repère `PainPointMarker` est du cœur et reste tel quel.
     - La ligne du plan d'actions prend la langue de son irritant, pour sa description, son action et son responsable.
     - `TrashItem` reçoit un champ de langue.
     - Le contrat est régénéré (`CONTRACT_WRITE=1` sur `ApiContractTests`, puis `npm run api`).
   - **L'interface, sans l'hôte.** La ligne d'une comparaison prend la langue d'origine de son côté. Le nom d'un projet
     prend celle de sa traduction montrée, sinon sa langue d'origine (`ProjectListItem` porte déjà `SourceLanguage` et
     `NameTranslations`). L'étiquette d'une flèche prend celle de son étape de départ. La carte présentée et ses
     couloirs déclarent la leur. La recherche porte déjà la langue.
   - **La vue BPMN** lit les langues propres sur le `MapView` qu'elle reçoit déjà (`bpmn/bpmnSource.ts:52`), par le
     code de chaque couloir et de chaque étape, sans toucher au format.
   - **`lang` n'est posé que si la langue diffère de celle de la page** : une carte française dans une interface
     française ne reçoit aucun attribut.
   - **Les canevas** (la vidéo, les lignes dessinées du PDF, la mesure de `textSize.ts:42`) reçoivent `ctx.lang` (M9).
   - **Dans le PDF**, `Write`, `LineDrawer` et `WideMeasure` reçoivent la langue du texte, chaque appel la sienne :
     - les noms d'une carte, la langue où elle est montrée ;
     - les textes de l'interface (date, classification, pied, titres de section), la langue de l'interface ;
     - une ligne du plan d'actions, celle de son irritant ;
     - les valeurs d'une fiche, la langue d'origine de son étape (`StepView.source_language`) ; ses libellés, celle
       de l'interface.
3. **Le SVG (B4).**
   - La racine porte `lang` et `xml:lang` de la langue montrée. Les groupes écrits dans la langue de l'interface
     (classification, flux de valeur, type de couloir) portent la leur. Un texte dont la langue diffère de la racine
     porte la sienne (point 2).
   - **Les polices d'une langue sont sa donnée, `locale.fonts`**, sous leurs noms anglais. **Elles s'insèrent dans la
     liste de `svgDraw.ts:16` après Inter et avant `Segoe UI`. Tranché au cadrage du lot 2. Raison** : une langue à
     `none` garde la liste d'aujourd'hui, et un texte latin garde Inter. Une langue sans fichier garde aussi la liste
     d'aujourd'hui (son repli, décision 149).
   - Aucune police n'entre dans les styles de la page : les polices embarquées dans un SVG restent celles d'aujourd'hui.
   - Le SVG destiné à Office (`exports.ts:119-121`) est mis en page avec la mesure élargie de la coupe. Un caractère
     large hors du plan de base compte un cadratin, un caractère de demi-chasse un demi : `arialWidth.ts:36` lit la
     table des caractères larges de la décision 147 (point 7), au lieu de compter U+FF61 à U+FFEF pour un cadratin.
   - Les nombres d'une sortie suivent la langue de ses textes.
   - Le SVG de référence (`features/map/export/references/sample-map.svg`) est refait. Son seul écart attendu, en
     français, est l'attribut de langue de la racine.
4. **La garde d'un caractère qu'Inter ne porte pas (B5, la part du lot 2).**
   - **La table des caractères portés** d'Inter est produite à la construction par un greffon,
     `web/scripts/fontCoverage.ts`, qui lit la sous-table `cmap` de format 4 et les tables `loca` et `glyf` par un
     lecteur écrit à la main, sans dépendance. Le greffon est chargé par `web/vite.config.ts` sans `apply: 'build'` :
     les essais des PDF lisent la table. Il sert le module virtuel `virtual:font-coverage`, déclaré dans
     `web/src/globals.d.ts`, une table par police (le lot 3 y ajoute la sienne). La table est chargée par `import()`
     au début d'un export de PDF, jamais avec l'application.
   - **La règle d'un caractère porté, la même pour toute police livrée.** Un caractère du plan de base entre dans la
     table si la sous-table `cmap` de format 4 l'associe à un dessin autre que le dessin 0 (`glyphId > 0`), et si ce
     dessin n'est pas vide ou si le caractère n'a pas de dessin par nature : un séparateur d'espace (`Zs`) ou un
     caractère ignorable par défaut (`Default_Ignorable_Code_Point`). **Une marque combinante (`\p{M}`) n'y entre
     jamais**, même portée avec un dessin. Raisons : jsPDF ne lit que cette sous-table et coupe une
     ligne au dessin 0 ; la règle « un dessin non nul » seule ferait dessiner toute ligne qui porte une espace ; jsPDF
     ne pose pas une marque sur sa base. Inter 3.19.0 : 2 474 caractères en format 4, dont 197 marques écartées, les
     mêmes dans les deux graisses ; la construction s'arrête sinon. La décision 139 (point 4) en donne le détail pour
     la police japonaise.
   - **Une ligne qui porte un caractère hors de la table, une tabulation ou un caractère de commande est dessinée en
     une seule image**, jamais coupée à la tabulation ni privée d'un caractère. Une ligne qu'Inter porte entière reste
     écrite comme en 3.5, à l'octet près. Les réponses de `beyondInter` d'aujourd'hui sont gardées (`pdf.test.ts:24`).
   - **La recomposition à l'entrée. Tranché au cadrage du lot 2** (la décision 139, point 5, l'écrivait au lot 3).
     Chaque texte est recomposé (`normalize('NFC')`) et privé du trait d'union conditionnel U+00AD à l'entrée de
     l'écriture et de la mesure du PDF, pour elles seules ; les données gardées ne changent pas. **Raison** : la table
     exclut les marques ; sans la recomposition, une ligne française saisie décomposée (`E` suivi de U+0301) serait
     dessinée au lot 2, là où la 3.5 l'écrivait. Le trait d'union conditionnel n'est montré qu'à une coupure par HTML
     et Canvas ; jsPDF l'écrirait comme un tiret visible.
   - **Une ligne dessinée se mesure comme elle s'écrit** (plan, lignes 800-802). `fitted` l'abrège à sa place par sa
     largeur dessinée ; `drawnWidth` et `WideMeasure` passent de `projectPdf.ts` dans `pdf.ts`. La ligne reste une
     seule image. `ellipsized` compte des grappes (décision 147, point 4). Le titre et le chemin de la page d'une
     carte s'arrêtent devant la date et la classification, comme `headTexts` le fait pour le PDF du projet. Le nom
     d'une page de l'affiche se mesure comme il s'écrit (`wallPdf.ts:61` le mesure dans Inter).
5. **Les noms de fichiers (B6).** Une seule règle, la même dans l'interface et dans l'hôte.
   - Le nom est recomposé à l'entrée, puis parcouru par caractère entier.
   - Les ligatures s'écrivent d'abord, comme aujourd'hui. Une lettre dont la décomposition commence par une lettre
     latine garde cette lettre : c'est le repli d'aujourd'hui, et les noms français ne changent pas. Toute autre lettre
     ou chiffre décimal est gardé.
   - **Un nombre-lettre (catégorie `Nl`) sans décomposition de compatibilité est gardé aussi. Tranché au cadrage du lot
     2. Raison** : le zéro idéographique `〇` (U+3007) n'est ni lettre ni chiffre décimal ; sans cela, des exemples,
     `〇〇市` donnerait `市` et `令和〇年` donnerait `令和年`. Les chiffres romains (`Ⅱ`, décomposé en `II` par la
     compatibilité) restent retirés comme en 3.5, et aucun nom français ne change.
   - Une marque n'est gardée qu'après un caractère gardé d'une écriture non latine. Le nom est recomposé à la fin.
   - Les lettres latines sans décomposition sont repliées (`ø`, `đ`, `ł`, `ı`, `Ø`, `Đ`, `Ł`, `ẞ`) : elles entrent en
     majuscules dans la table de `web/src/shared/text/fold.ts:12`. `Ærø` donne `AEro` au lieu de `AEr`
     (`download.test.ts:19`, `ExportFileNameTests.cs:19`) : la seule attente qui change, voulue.
   - L'espace, le tiret, le soulignement, le point médian `・` et l'espace idéographique donnent un tiret. La largeur
     n'est pas repliée.
   - La coupe se fait à 30 caractères entiers, jamais devant une marque, sur un tiret, ni devant `ﾞ` et `ﾟ`.
   - **Les règles de Windows** (noms réservés, signes interdits, point ou espace final, caractères invisibles)
     descendent de `FolderOpening.cs:99-131` dans un fichier pur de `src/Topogenia.Interchange/Files/`. La façade de
     l'hôte et ses signatures restent (`SourceRulesTests.Folder.cs:44-54` inchangé). L'interface en porte sa copie.
   - **Une seule table de cas**, `web/src/test/oracle/file-names.json`, lue par les deux séries d'essais, tient la règle
     et la copie égales.
   - Un code réservé (`CON`) n'est jamais proposé seul.
6. **Le titre et les signets d'un PDF (B9).**
   - Les signets : la fonction `doc.outline.makeString` de l'instance est remplacée.
   - Le titre : jsPDF n'offre aucun crochet ; le fichier produit est retouché par sa table des adresses. `/Info` est
     repéré par `startxref`, les entrées de 20 octets sont vérifiées, les adresses suivantes décalées. La retouche lève
     une erreur sur une fin de fichier inattendue.
   - Une seule fonction pour les trois PDF (carte, projet, affiche), que le lot 6 reprend pour la feuille de synthèse.
   - **L'hexadécimal seulement quand il le faut. Tranché au cadrage du lot 2.** Une chaîne s'écrit en hexadécimal
     (`<FEFF…>`) seulement si sa forme littérale, telle que jsPDF l'écrit, porterait un octet 0x0D ou 0x0A ; sinon ses
     octets restent ceux de jsPDF. **Raison** : M12 retenait « littéral pour l'ASCII imprimable, sinon hexadécimal »,
     qui change les octets de tout titre accentué ; la règle d'ici corrige les mêmes cas (`不` = 0x4E 0x0D, `」` =
     0x30 0x0D, `－` = 0xFF 0x0D, `č` = 0x01 0x0D) et garde à l'octet les PDF français.
   - Le décodeur des essais lit l'hexadécimal et applique la règle de fin de ligne. Un essai lit la table comme un
     lecteur strict : l'adresse écrite après `startxref` tombe sur le mot `xref`, chaque entrée en usage sur le
     `n 0 obj` de son objet. Un essai tombe si une montée de jsPDF change ce que la retouche lit.
7. **La feuille « Carte » du classeur (B7). Point séparable : il se retire avec B7, et le classeur sort alors comme en
   3.5.**
   - Elle est posée en dernier, pour ne déplacer aucune feuille.
   - Elle porte une image JPEG du dessin fait hors écran (`export/project/mapRaster.ts`), qualité 0,92, déclarée comme
     telle au classeur. Son plus grand côté est au plus `EXPORT_MAXIMUM`, **une seule constante** avec l'export d'image
     (`capture.ts:111`), exportée sans changer de valeur (12 000 px) : un plafond, jamais un agrandissement. Le PNG et
     le presse-papiers ne changent pas.
   - Elle porte la classification dans l'en-tête d'impression et dans l'image.
   - Elle est omise pour une carte sans étape. Le classeur sort aussi de la vue BPMN avec elle.
   - L'attente se dit par le texte existant `export.running`.
   - **L'image gardée. Tranché au cadrage du lot 2.** La page garde en mémoire la dernière image, avec le texte SVG
     dont elle est tirée ; un export suivant dont le texte SVG est le même, à l'octet, la reprend sans redessiner.
     **Raison** : ce texte porte tout ce qui change l'image, la carte, sa version, la langue montrée, la
     classification, les préférences (codes, pictogrammes, RACI, flux de valeur), la couche « Analyse », les lignes
     vides et l'apparence (`exports.ts:116-131`) ; une clé de quatre champs reprenait l'image d'avant après un bandeau
     allumé.
   - **Le repli à 8 000 px** n'est pas un réglage du code. Il ne vaut que si l'essai de poids (moins de 5 Mo) ou l'essai
     réel sur la plus grande carte tombe ; alors la feuille seule prend une constante à elle, et le PNG garde
     `EXPORT_MAXIMUM`.

## Limites

- **La langue d'une ligne de comparaison**, du nom d'un document et de la description d'un irritant restés dans
  l'ancienne langue après un changement de langue d'origine, et de la description d'un projet : ils sont déclarés dans
  la langue du projet. Le cœur ne porte pas une langue par texte ; une ouverture du cœur et du format la porterait
  (registre, `docs/a-peaufiner.md` (non publié)).
- **Une fiche dans le PDF du projet** est déclarée dans la langue d'origine de son étape : le PDF lit les fiches dans
  la copie `.pmap`, dont le format ne porte pas la langue d'une fiche (`schemas/pmap-1.6.schema.json`, `sheet`).
  Registre, format fermé.
- **Une ligne dessinée en image** se lit, mais ne se sélectionne ni ne se cherche. Le texte japonais d'un PDF reste
  dessiné tant que le lot 3 ne l'écrit pas (décision 139).
- **Le SVG dans Word et PowerPoint** (mesure M10 du lot 0) n'est pas encore mesuré : la mesure se fait avant la fusion
  de la tâche qui code le SVG. Si Office ignore `lang` ou les polices, une limite s'écrit ici, sans code de plus.
- **Une ligne recomposée ou qui garde une marque combinante change** : une ligne saisie décomposée s'écrit recomposée ;
  une ligne qui garde une marque après la recomposition est dessinée, là où la 3.5 l'écrivait avec la marque mal
  posée ; un trait d'union conditionnel n'est plus écrit.
- **La feuille « Carte »** est une image, pas des formes modifiables.

## Écarté

- **Une seule langue posée sur toute la fiche** : elle serait fausse dès qu'une traduction est montrée (plan, ligne
  931).
- **`lang` posé sur chaque texte** : une carte française dans une interface française changerait sans raison.
- **Une police japonaise dans les styles de la page, ou livrée pour le SVG** : le SVG nomme des polices du système ;
  aucune n'est livrée, et les polices copiées dans un SVG restent celles d'aujourd'hui.
- **Les polices de la langue avant Inter** : un texte latin quitterait Inter ; une langue à `none` changerait de liste.
- **La liste des plages « hors d'Inter » gardée seule** : un caractère hors des plages et absent d'Inter disparaît.
- **Une table d'Inter écrite à la main ou gardée au dépôt** : une seconde source du fait que porte la police.
- **Un greffon réservé à `vite build`** : les essais des PDF ne liraient pas la table.
- **Laisser entière une ligne dessinée** (l'essai d'avant, « fitted leaves a drawn line whole ») : elle recouvre les
  chiffres, la date ou le numéro de feuille.
- **La recomposition au lot 3** : la garde du lot 2 ferait dessiner une ligne française saisie décomposée.
- **La règle du plan seule pour un nom de fichier** (lettre ou chiffre décimal) : `〇` serait retiré.
- **Tout nombre-lettre gardé** : les chiffres romains entreraient, là où la 3.5 les retire.
- **Replier la largeur dans un nom de fichier** : les logiciels de bureau gardent la chasse choisie par l'auteur
  (plan, lignes 879-882 ; le point est fermé).
- **Les règles de Windows recopiées dans l'interface sans table commune** : deux règles qui divergeraient en silence.
- **« Littéral pour l'ASCII imprimable, sinon hexadécimal »** (M12) : les octets de tout titre accentué changeraient.
- **Un abonnement à un événement interne de jsPDF** pour le titre : des détails non documentés (plan, ligne 939).
- **L'image du canevas montré pour la feuille « Carte »** : le classeur sort aussi de la vue BPMN, où aucun canevas
  n'est monté.
- **Une clé de l'image faite de quelques champs** (la carte, sa version) : elle reprenait l'image d'avant après un
  bandeau allumé.
- **Une constante à part pour la feuille dès le départ** : elle n'est utile que si un essai de poids tombe.

## Conséquences

- Le navigateur et Office choisissent les formes de caractères de la langue de chaque texte, quelle que soit celle de
  l'interface : un nom japonais dans une interface française garde ses formes japonaises.
- Aucun caractère ne disparaît plus d'un PDF, aucune ligne n'y est plus coupée par une tabulation ; un nom long n'y
  recouvre plus rien.
- Les PDF français et anglais restent identiques à l'octet (empreintes des six PDF d'essai figées avant le lot,
  `/CreationDate` et `/ID` écartés), sauf une ligne à marque combinante ou à trait d'union conditionnel.
- Le contrat de l'hôte s'élargit de champs de langue ; aucun nom de schéma ne change. Ni le cœur, ni la base, ni le
  format ne changent.
- Le lot 3 ajoute sa table au module `virtual:font-coverage` et reçoit le texte déjà recomposé ; le lot 6 reprend la
  fonction du titre et des signets.
- Le registre reçoit la langue d'une fiche dans le PDF du projet et la langue par texte de la comparaison.

## Vérification

- Hôte : les essais des routes de la fiche, de la carte, du plan d'actions et de la corbeille, en mode Poste et en
  mode Serveur, pour l'animateur, le contributeur et le lecteur ; `ApiContractTests` sur le contrat régénéré.
- Interface : les essais du SVG (`svg.test.ts`, la référence refaite), de l'export pour Office (`arialWidth.test.ts`),
  du PDF (`pdf.test.ts`, `projectPdf.test.ts`, `wallPdf.test.ts`, `pdfStrings.test.ts`), des noms (`download.test.ts`
  sur la table commune), du classeur (`workbook.test.ts`), de la langue posée à l'écran.
- La garde est essayée avec `⋯` (U+22EF, absent d'Inter et du répertoire japonais réduit), U+1F12F, COPYLEFT SYMBOL, nommé ici sans être écrit (porté par Inter hors du
  plan de base seulement), et `A`, une tabulation, `B`.
- Témoins de mutation : la langue lue sur le brouillon, l'essai du lecteur tombe ; l'attribut toujours posé ; la langue
  de la racine du SVG retirée ; la table retirée de la garde ; la recomposition retirée ; `fitted` rendu à « une ligne
  dessinée reste entière » ; la règle hexadécimale retirée ; une adresse suivante laissée sans décalage ; la
  recomposition d'entrée d'un nom retirée ; la règle du code réservé retirée ; la clé de l'image réduite à la carte et
  à sa version.
- En essai réel : le titre et les signets relus dans deux lecteurs du marché. Le titre a pour second lecteur la boîte
  des propriétés du document d'Edge ; à défaut, une bibliothèque d'une autre famille que MuPDF, hors du dépôt ; à
  défaut, une limite s'écrit ici (le signet garde ses deux lecteurs).

## Révision (3.6, lot 13, ADR 161)

- **Point 2.** Une fiche, un document et un irritant se traduisent. La vue d'une fiche annonce la langue du contenu lu,
  qui peut être celle de la version validée.
