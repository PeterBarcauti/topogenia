<!-- 140-controles-de-l-ecriture.md -->
<!-- The automatic checks of the writing of a language (3.6, lot 4): one test of the interface, four rules; the rules of a family of writings (no half-width mark against a kana, an ideograph or the side of the sentence of a full-width bracket, no half-width katakana, no text out of its composed form) written in the test by Unicode properties over every language file, a closed list of R2 lifting a text passed to another lot, named, until its retouche there, the data of a language (refused forms and their uses in another sense, endings of a sentence, particles of a question or none) read in its glossary over the texts of the files it governs, the section of the properties of a language aside; how a sentence is read (closed by the full stop or the question mark, never between the marks of a quotation or of parentheses, final groups between parentheses, the particle of a question); what each rule finds and lets pass, a malformed glossary, the limits, the examples and the witnesses that prove each detector and each rule of reading, how a lot adds a governed language without code -->

# 140 - Les contrôles automatiques de l'écriture

Statut : acceptée le 06/12/2026 au lot 4 de la 3.6 (tâche 4.2), écrite avant son essai,
`web/src/test/writingRules.test.ts`. Écrit la règle du plan de la 3.6, gardé hors du dépôt (I, lignes 319-321 ; III.E,
conception, point 3, lignes 1338-1340). Suit la décision 134 (une propriété d'une langue est une donnée) et lit le
glossaire dans la forme de la décision 138. **Révisée le 06/12/2026** (seconde passe de la tâche 4.2), sur la décision
138 révisée et amendée le même jour : les textes lus et la section `locale` hors de R1 et de R4 (point 4) ; une forme
refusée sur plusieurs lignes (point 5) ; la phrase close par `？`, son groupe final entre parenthèses, `「…」`, et la
particule d'une question lue dans le glossaire (point 6) ; les fautes de forme qui en suivent (point 7). **Révisée de
nouveau le 06/12/2026** (troisième passe), avec l'amendement 2 de la décision 138 : la ligne de la particule `か` est au
glossaire (point 6), l'écart des numéros 60 et 61 est levé (point 7), l'essai attend la retouche d'un texte
(« Conséquences »). **Révisée une troisième fois le 06/12/2026** (quatrième passe), après la contre-lecture de la
décision : un `。` ou un `？` entre parenthèses, ou entre les guillemets `『…』`, `“…”` et `‘…’` comme entre `「…」`,
ne clôt pas de phrase, et les groupes finals se retirent avant `？` aussi (point 6) ; R2 compte un crochet de pleine
chasse du côté de la phrase (point 2) ; R3 garde la forme composée des textes (point 3) ; la ligne de la particule peut
dire `aucune`, et les fautes de forme sont celles du point 7 de la décision 138, alignée par son amendement 3
(points 6 et 7) ; une section « Limites ». **Révisée une quatrième fois le 06/12/2026** (cinquième passe) : le texte
chinois que R2 refuse est passé au lot 8, et une liste close de R2 le lève jusqu'à sa retouche là-bas ; une entrée n'y
est admise que pour une clé passée à un autre lot, nommé, et l'essai tombe quand elle ne sert plus (points 1, 2, 8 et
10, « Limites », « Conséquences »). Après la vérification de la révision, deux comptes de « Écarté » sont rejoués
sur la lecture d'aujourd'hui (92 phrases ; 913 sur 1 231).

## Contexte

- Le plan veut des contrôles ajoutés à la série, « écrits comme des règles sur l'écriture et non sur la langue » : une
  variante écartée par le glossaire fait tomber l'essai ; ponctuation japonaise, sans mélange de largeurs ; pas de
  katakana en demi-chasse ; un seul registre de politesse. Et jamais un cas « japonais » dans le code : une correction
  s'écrit pour une famille d'écritures, le chinois en profite par le même code, la liste des langues reste une donnée.
- Les essais qui gardent déjà les textes ne lisent ni leurs mots ni leur ponctuation : les clés, les pluriels et les
  variables (`web/src/test/languages.test.ts`), le tiret cadratin (`web/src/test/noEmDash.test.ts`, qui lit les dix-huit
  fichiers de langue et les trente-six fichiers de messages de l'hôte), le nom du produit
  (`tests/Topogenia.Architecture.Tests/QualityRulesTests.cs`).
- La décision 138 met au dépôt le glossaire japonais, `docs/glossaire-japonais.md`, en quatre tables aux en-têtes fixes :
  les notions et leurs formes refusées, les emplois d'une forme refusée dans un autre sens (liste close, par clé), les
  fins de phrase admises ou refusées, les fichiers gouvernés. Son point 7 dit les textes lus, ce que R1 et R4 en lisent,
  les règles de lecture d'une phrase et ce qui rend le glossaire mal formé ; il laissait à la présente décision l'endroit
  où l'essai lit le `か` d'une question, « une donnée du japonais, jamais écrite dans son code », et son amendement 2 l'a
  écrit là où le point 6 le dit.
- Relevé sur les textes de la branche principale du 06/12 (retouches d'avant la lecture reportées, formes de pluriel
  jamais lues retirées), lus comme le point 4 le dit : 2 527 textes japonais (2 221 de l'interface, 238 messages
  d'erreur, 68 de démarrage), aucune section `locale` encore. Un signe de demi-chasse ne touche aucun kana ni idéogramme,
  dans aucun des 54 fichiers ; un seul touche un crochet de pleine chasse du côté de la phrase, en chinois (`zh.json`,
  `app.help_title`, `（英语）(F1)`), passé au lot 8 (point 2). Aucun katakana en demi-chasse, aucun texte hors de sa
  forme composée. Les 26 formes refusées du glossaire (28 entrées, `振り分け` sur trois lignes) ne tombent sur aucun
  texte hors de leurs 25 clés d'un autre sens, qui portent toutes leur forme.
  1 231 phrases, dont 17 closes par `？` et 69 finies par un groupe entre
  parenthèses ; aucune marque entre guillemets, trois entre parenthèses (`ui:sharing.fault.unreadable`,
  `err:REGLE_DATE`, `err:PMAP_RANGEE`), dont la phrase, coupée à cette marque avant la contre-lecture (1 234 phrases),
  ne lisait jamais le prédicat. Avec les 9 fins admises et les 12 refusées : 1 139 admises, 91 ni l'une ni l'autre,
  1 refusée quand la particule `か` est lue (`ui:analysis.story.unknown`, `…どれだけ待つか？`), aucune sinon.
- Les guillemets du chinois sont `“…”` : 424 signes dans ses trois fichiers, aucun `「…」` ; le japonais emploie `「…」`,
  et `『…』` pour une citation dans une citation.
- Une demi-chasse est légitime dans un texte japonais ou chinois : `https://`, `Server:AllowedHosts`,
  `CODE1 > CODE2 : 标签`, `(F1)` après une espace, une extension entre parenthèses (`（.pmap）`). Un texte qui porte les
  deux largeurs n'est pas fautif en soi ; seul l'est le signe qui ponctue du japonais ou du chinois.

## Décision

1. **Un essai, quatre règles, deux sortes.** L'essai est `web/src/test/writingRules.test.ts`, essai de l'interface (série
   A, contrôle court « interface »).
   - **Une règle d'une famille d'écritures est du code de l'essai** (R2, R3, et la ponctuation qui clôt une phrase de
     R4 ou n'en clôt pas) : écrite par des propriétés d'Unicode ou par des points de code de la ponctuation de la
     famille, elle vaut pour chaque fichier de langue de l'interface et chaque fichier de messages de l'hôte, sans
     nommer de langue.
   - **Une propriété d'une langue est une donnée de son glossaire** (R1, R4) : lue dans le glossaire de la langue, elle
     vaut pour les textes des fichiers qu'il gouverne.
   - L'essai n'écrit ni code de langue, ni nom de fichier de langue, ni forme, ni clé, ni fin de phrase, ni particule,
     hors de ses exemples et de la liste close de R2, qui nomme le fichier et la clé d'un texte passé à un autre lot
     (point 2).
2. **R2 : aucun signe de demi-chasse ne touche un kana, un idéogramme, ou un crochet de pleine chasse du côté de la
   phrase.**
   - Les signes : `,` `.` `!` `?` `:` `;` `(` `)` (U+002C, U+002E, U+0021, U+003F, U+003A, U+003B, U+0028, U+0029).
   - Toucher : être le caractère juste avant ou juste après un kana ou un idéogramme ; juste avant un crochet ouvrant de
     pleine chasse, ou juste après un crochet fermant ; compté par point de code. L'intérieur d'un crochet n'est pas
     compté : une extension ou un code entre parenthèses y est chez lui (`（.pmap）`, `（例：f(x)）`).
   - Un kana ou un idéogramme : un caractère des catégories lettre ou marque d'Unicode (L, M) dont les extensions
     d'écriture (`Script_Extensions`) comptent Han, Hiragana ou Katakana. Le signe d'allongement `ー`, les signes de
     répétition (`々`, `ゝ`, `ヽ`) et les katakana de demi-chasse en sont ; la ponctuation de pleine chasse (`、` `。`
     `「` `」` `・`), qui n'est pas une lettre, n'en est pas. C'est le choix du plan pour reconnaître un kana (III.C,
     ligne 1089 : la propriété d'Unicode, pas un bloc de points de code).
   - Un crochet de pleine chasse : une ponctuation ouvrante ou fermante d'Unicode (catégories Ps, Pe) dont les
     extensions d'écriture comptent Han, Hiragana ou Katakana (`「」『』【】〈〉《》〔〕`), ou la variante de pleine chasse
     d'un signe ASCII, qu'Unicode place de U+FF01 à U+FF5E (`（）［］｛｝`). Les guillemets `“”` et `‘’` n'en sont pas :
     ce sont aussi ceux de l'anglais et l'apostrophe du français (`“Save”.`).
   - Les variables sont masquées avant la recherche : chaque `{{…}}`, `{…}` et `$t(…)`, sans accolade ni parenthèse à
     l'intérieur, devient un caractère neutre ; un masque n'enjambe jamais deux variables (`{{a}}テスト:{{b}}` tombe).
   - Passent donc : `(F1)` après une espace, y compris après un crochet (`ヘルプ（英語） (F1)`) ; `https://` ou
     `Server:AllowedHosts` à côté d'un idéogramme (le signe est entre deux lettres latines, ou entre une lettre et une
     barre oblique) ; `CODE1 > CODE2 : 标签` (le deux-points entre deux espaces) ; une extension de fichier après une
     virgule de pleine chasse (`.pmap、.md`) ou entre parenthèses (`ファイル（.pmap）`) ; une variable à côté d'un kana
     (`$t(menu.file)を開きます。`). Tombent : `ファイル名:{{name}}`, `ヘルプ(F1)`, `読み込み中...`, `标签:{{name}}`,
     `（英语）(F1)`, `「保存」: 説明`. La correction (signe de pleine chasse ou espace) est l'affaire du rédacteur.
   - R2 et R3 lisent chaque texte de chaque fichier, la section `locale` comprise : la décision 138 n'en écarte que R1 et
     R4, et un alias écrit de mots suit la ponctuation de sa langue.
   - **La liste close de R2**, sur le modèle de celle de R1 : un texte dont la clé est passée à un autre lot, qui le
     retouche, est levé jusqu'à cette retouche. Une entrée nomme le fichier, la clé, les signes qu'elle lève (montrés
     entre leurs deux voisins, comme dans le message de l'essai), le lot et la raison ; elle ne lève que ces signes, à
     cette clé, dans ce fichier : un autre signe du même texte, le même texte à une autre clé tombent. **Une entrée n'est
     admise que pour une clé passée à un autre lot, nommé** (`lot` et son numéro, jamais le lot 4), avec sa raison ; la
     passation s'écrit aussi dans la table des passes du chantier, gardée hors du dépôt. **L'essai tombe si l'entrée ne
     sert plus** : le texte corrigé (un signe qu'elle lève n'y est plus) ou la clé absente ; l'entrée se retire alors
     dans le commit de la retouche. Aujourd'hui une entrée, `zh:app.help_title` (`zh.json`, `app.help_title`) : la
     parenthèse de demi-chasse collée après `（英语）` (`）(F`), passée au lot 8, retouche attendue `（F1）` ; la forme
     japonaise de la même clé y est passée par l'arbitrage du paquet 03 (`ヘルプ（英語）を新しいタブで開く（F1）`).
3. **R3 : aucun katakana en demi-chasse, aucun texte hors de sa forme composée.**
   - Aucun caractère de U+FF61 à U+FF9F (les katakana de demi-chasse et la ponctuation de demi-chasse du même bloc)
     dans aucun texte des mêmes fichiers.
   - Chaque texte est dans sa forme composée (NFC : égal à sa normalisation NFC). R1 et R4 lisent caractère pour
     caractère, sans normaliser : un kana voisé décomposé (`た` suivi de U+3099 au lieu de `だ`), venu d'un
     copier-coller, échapperait en silence à une forme refusée ou à une fin. L'essai refuse le texte au lieu de le
     normaliser, et le glossaire de même (point 7) ; la décision 139 recompose ainsi le texte d'un PDF.
4. **Où R1 et R4 lisent leurs données, et quels textes.**
   - Chaque fichier `docs/glossaire-<langue>.md` est le glossaire d'une langue, dans la forme de la décision 138 ; l'essai
     les lit tous, aucun n'est nommé dans le code. Aujourd'hui un seul, le japonais.
   - Un glossaire gouverne les fichiers que liste sa table « Les fichiers gouvernés ». **Un texte lu** est une feuille de
     chaîne d'un de ces fichiers, imbriqué (`ja.json`) ou plat (les deux fichiers de l'hôte), nommée par le préfixe du
     fichier suivi du chemin de ses clés joint par un point (`ui:analysis.story.unknown`, `err:DOSSIER_INJOIGNABLE`) ;
     chaque forme du pluriel est un texte, sous sa propre clé (`_one`, `_other` ; `_ONE`, `_FEW`, `_OTHER`).
   - **La section `locale` n'est lue ni par R1 ni par R4** (décision 138, point 7) : toute clé dont le chemin commence
     par `locale.`, c'est-à-dire la section de premier niveau que la décision 134 met dans chaque fichier de langue
     (`ui:locale.` pour `ja.json`). Ses valeurs sont des données de la langue ; un alias de la 3.5.0 y garde sa forme
     refusée par la règle 7 du glossaire. Une clé du même nom à un autre niveau (`ui:sheet.locale`) ou une clé de premier
     niveau qui commence de même (`ui:locales`) est lue. Le nom de la section est celui que la décision 134 fixe pour
     les dix-huit fichiers, pas une donnée d'une langue. Une ligne de « Les emplois d'un autre sens » sur une clé de
     cette section nomme un texte que l'essai ne lit pas : le glossaire est mal formé (point 7).
5. **R1 : aucune forme refusée hors des clés où elle garde un autre sens**, comme le point 7 de la décision 138.
   - Chaque forme refusée de « Les notions » est cherchée dans chaque texte lu, caractère pour caractère, sans
     normalisation de largeur, d'écriture ni d'espace, textes et glossaire en forme composée (points 3 et 7). Une
     occurrence dans un texte dont la clé n'est pas listée pour cette forme dans « Les emplois d'un autre sens » fait
     tomber l'essai ; une clé listée ne lève la forme qu'à elle-même.
   - **Une même forme peut être refusée sur plusieurs lignes** (`振り分け`, lignes 28, 67 et 68) : elle est cherchée une
     fois, ses clés d'un autre sens valent pour elle, et le message de l'essai nomme toutes ses lignes
     (`ui:…: 振り分け (lines 28, 67, 68)`) ; une forme d'une seule ligne la nomme aussi (`(line 42)`).
   - La liste est close : une clé listée dont le texte ne porte plus sa forme fait tomber l'essai aussi.
6. **R4 : une phrase ne finit pas comme le glossaire le refuse.** Ses règles de lecture sont celles du point 7 de la
   décision 138.
   - **Une phrase** est la suite de caractères close par `。` (U+3002) ou par `？` (U+FF1F), depuis le début du texte ou
     la marque précédente ; ce qui suit la dernière marque n'est pas lu (un libellé sans marque n'est pas lu).
   - **Un `。` ou un `？` entre les deux signes d'une paire ne clôt pas de phrase** : les guillemets `「」` (U+300C,
     U+300D), `『』` (U+300E, U+300F), `“”` (U+201C, U+201D) et `‘’` (U+2018, U+2019), les parenthèses de pleine chasse
     `（）` (U+FF08, U+FF09) et de demi-chasse. Chaque ouvrant est apparié à son propre fermant, les paires imbriquées
     comptées ; un ouvrant qu'aucun fermant de sa paire ne ferme plus loin n'ouvre rien, pour qu'un signe oublié ne cache
     pas les phrases qui le suivent. Ce qui est entre les deux signes appartient à la phrase qui les porte et n'est pas lu
     comme des phrases : `ファイルは今は読めません（同期中ですか？）。` est une phrase, de même
     `{path}：日付が無効です（…日時。T と Z は大文字）。`.
   - **Ce qui est lu** : la phrase sans ses espaces de fin ; sans chaque groupe final entre parenthèses, de pleine ou de
     demi-chasse, les groupes imbriqués comptés, avant `。` comme avant `？` (`…必要です（If-Match ヘッダー）。` se lit
     `…必要です`, `…読めません（同期中ですか？）。` se lit `…読めません`) ; puis, avant `？` seulement, sans la plus longue
     particule d'une question du glossaire qui la finit (`待ちますか？` se lit `待ちます`, admise ; `待つか？` se lit `待つ`,
     refusée ; `削除するか（元に戻せません）？` se lit `削除する`, refusée) ; jamais avant `。` (`どれにするか。` garde son
     `か`). Les espaces de fin sont ôtées après chaque retrait.
   - **Une fin admise l'emporte** : une phrase lue qui finit par une fin admise de « Les fins de phrase » est admise,
     même si cette fin finit elle-même par une fin refusée (`ます` par `す`, `ました` par `た`, `ください` par `い`) ;
     sinon, elle est refusée si elle finit par une fin refusée, et l'essai tombe ; sinon, elle n'est ni admise ni refusée
     (un nom comme `なし`, une variable, un guillemet) : R4 ne la juge pas, le double contrôle la lit. Caractère pour
     caractère, dans l'ordre qu'on voudra de la table. Le message nomme la fin refusée et la marque qui clôt la phrase
     (`ui:analysis.story.unknown: つ？`).
   - La phrase est lue telle qu'écrite : ni guillemet fermant sauté, ni variable ôtée. `「保存する」。` finit par `」`.
   - **Où ces règles se lisent.** Les marques `。` et `？`, les guillemets et les parenthèses sont la ponctuation de la
     famille des écritures Han et kana, guillemets du japonais et du chinois compris : écrits dans l'essai par leurs
     points de code, comme R2, ils valent pour tout glossaire. **La particule d'une question est une donnée de la
     langue** : elle se lit dans le glossaire, table « Les fins de phrase », une ligne par particule, de sort
     `retirée avant ？` (`| か | retirée avant ？ | règle 1 |`). Le glossaire est la donnée des contrôles de l'écriture
     (décision 138, point 1) ; la décision 138 admet ce sort à son point 5, et la ligne du `か` y est entrée par son
     amendement 2. Un glossaire qui donne des fins de phrase porte au moins une ligne de ce sort : une particule par
     ligne, ou la seule ligne `| aucune | retirée avant ？ | … |` pour une langue dont la question n'ajoute pas de
     particule à la fin d'une phrase (amendement 3 de la décision 138). Sinon il est mal formé (point 7) : l'oubli se
     voit au lieu de faire lire `か` comme une fin quelconque, et aucune particule n'est imposée à une langue qui n'en a
     pas.
   - **Ce que la contre-lecture a changé, sans lever aucun rouge.** Couper une phrase à une marque entre parenthèses
     jugeait un morceau, du début du texte à la marque intérieure, et jamais le prédicat de la phrase : une faute
     `…無効だ（…日時。…）。` passait. La phrase entière se lit désormais par son prédicat, et un groupe final se retire
     avant `？` aussi : chaque retrait ne fait que lire plus loin une phrase qui finissait par une parenthèse, ni admise
     ni refusée. Ce qui est entre les deux signes d'une paire n'est plus jugé, comme `「…」` déjà : une question
     intérieure en forme simple (`保存できます（閉じるか？）。`) n'est plus refusée, et reste au double contrôle
     (« Limites »). Sur les textes d'aujourd'hui, les trois phrases ainsi lues entières sont admises, et aucune phrase
     refusée ne cesse de l'être. Une parenthèse de demi-chasse, chaque groupe final retiré et un ouvrant jamais fermé
     ne touchent aucun texte d'aujourd'hui (aucun groupe final de demi-chasse, aucun groupe double, aucun signe
     déséquilibré).
7. **Un glossaire mal formé fait tomber l'essai avant toute recherche**, comme le point 7 de la décision 138, aligné par
   son amendement 3 : un glossaire hors de sa forme composée (NFC) ; une section ou une ligne d'en-tête absente ou
   inexacte, une ligne sans séparateur sous l'en-tête, une ligne d'une autre largeur ; un numéro qui n'est pas un entier
   ou en double dans « Les notions » ; une liste mal séparée ou un élément vide ; une forme refusée égale à l'un des
   termes retenus de sa ligne ; un emploi d'une forme qui n'est pas refusée ou d'une clé qui n'est pas un texte lu
   (absente des fichiers gouvernés, ou sous `locale`) ; un sort autre que `admise`, `refusée` ou `retirée avant ？` ;
   une table des fins de phrase sans ligne de la particule, ou `aucune` ailleurs que seule sur cette ligne ; un fichier
   gouverné absent ; et, les listes étant closes, un emploi ou une fin écrits deux fois, un préfixe pris par deux
   fichiers.
   - **Les termes retenus d'une ligne** : la cellule sans les formes dérivées entre parenthèses de demi-chasse qui
     suivent leur nom français, ôtées d'abord (leur liste porte elle-même un `;`), puis coupée sur ` ; ` ; un groupe de
     pleine chasse appartient à son terme. `関連付け (relier : 関連付ける ; délier : 関連付けを解除)` se lit `関連付け` ;
     `枠内の残り項目を整理する ; この枠の残り項目はすでに整理済みです`, deux termes ; `（データファイルと）同じフォルダーに`
     et `メモから項目を提案（AI）…` restent entiers.
   - **Les numéros 60 et 61 : l'écart est levé.** L'essai vérifie qu'un numéro est un entier et qu'il est unique.
     L'amendement 2 de la décision 138 a retiré « ou 60 ou 61 » de ses fautes : l'essai ne pouvait les refuser qu'en les
     écrivant dans son code (une liste propre au japonais) ou en lisant la section de l'irritant, que la décision 138
     exclut, et une règle générale (« un numéro déjà pris par une autre table ») tomberait sur 42, porté par les deux.
     **La règle « un numéro ne se réemploie pas », 60 et 61 compris (décision 138, point 3), reste au double contrôle**,
     comme la notion et le sens.
8. **Chaque détecteur et chaque règle de lecture sont prouvés sur des exemples**, dans l'essai même, comme
   `noEmDash.test.ts` : chaque faute en japonais et en chinois ; ce qui doit passer (le point 2) ; des textes français et
   anglais qui passent R2 inchangés ; un signe collé à un crochet de pleine chasse du côté de la phrase, et à
   l'intérieur (qui passe) ; deux variables ; un kana voisé décomposé ; R1 et R4 sur deux petits glossaires écrits dans
   l'essai, l'un japonais, l'autre chinois, chacun avec sa particule d'une question (`か`, `吗`), pour prouver que la
   règle est la donnée de la langue ; pour chaque règle de lecture, un texte fautif qu'elle refuse et un texte juste
   qu'elle épargne (la section `locale` et ses voisines, une forme de deux lignes et sa clé, la question polie et la
   question simple, `か` devant `。`, une question suivie d'un groupe, un groupe de pleine chasse, de demi-chasse et
   imbriqué, une marque entre `「」`, `『』`, `“”`, `‘’` et entre parenthèses des deux chasses, un ouvrant jamais fermé,
   la ligne `aucune`) ; chaque malformation du point 7 sur un glossaire d'exemple, les trois formes d'un terme retenu
   comprises ; la liste close de R2 (une entrée levée à sa clé et pour ses signes seulement, une entrée qui ne sert
   plus, texte corrigé ou clé absente, un lot qui n'est pas un autre lot nommé, une raison vide).
   Un témoin de mutation par détecteur et par règle de lecture (retirer la règle, voir l'essai tomber, la
   remettre à l'octet près) est gardé avec les pièces de la tâche.
9. **Comment un lot ajoute une langue gouvernée, sans code.**
   - Il écrit `docs/glossaire-<langue>.md` dans la forme de la décision 138 (ses quatre tables, ses fins et ses
     particules d'une question, ou `aucune`, ses fichiers gouvernés) et sa décision ; l'essai le lit au passage suivant,
     R1 et R4 valent pour ses fichiers.
   - R2 et R3 valent déjà pour chaque fichier de langue. Une langue écrite sans kana ni idéogramme n'en est pas touchée.
     Une règle d'une autre famille d'écritures s'ajoute à l'essai par une décision, écrite par une propriété d'Unicode,
     jamais par un code de langue.
   - Un fichier de langue ajouté à l'interface et à l'hôte est lu par R2 et R3 sans changement ; les nombres de fichiers
     que l'essai vérifie (18 et 36, comme `noEmDash.test.ts`) se complètent d'une ligne par le lot qui ajoute la langue.
10. **Quand l'essai tombe**, un texte se corrige (le report du chef d'orchestre, au lot 4 par son outil de chantier,
    gardé hors du dépôt), ou le glossaire complète une liste par un amendement de la décision 138 (son point 10). Jamais
    une forme écrite dans l'essai, jamais une règle assouplie ; une clé ne s'y écrit que dans la liste close de R2, pour
    un texte passé à un autre lot, nommé, qui le retouche (point 2).

## Limites

- **R2 ne voit que le contact.** Un signe de demi-chasse entouré d'espaces passe, ce qui est voulu pour `(F1)` après
  une espace et pour `CODE1 > CODE2 : 标签` ; le point médian ` · ` (U+00B7) et le tiret demi-cadratin ` – ` (U+2013)
  ne sont pas de ses signes. Un mélange de largeurs qui ne colle aucun signe à un kana, à un idéogramme ou au côté de la
  phrase d'un crochet de pleine chasse reste au double contrôle.
- **R4 ne juge que la fin d'une phrase close.** Une phrase ni admise ni refusée (91 sur la branche du 06/12 : un nom,
  une variable, une citation, une fin hors de la table comme `て`, `し` ou `と`), un libellé sans marque, une question
  sans particule de la table, et ce qui est entre les deux signes d'une paire (une précision ou une citation, qui n'est
  pas lue comme des phrases) restent au double contrôle.
- **Les guillemets comptés** sont ceux du japonais et du chinois écrits à l'horizontale (`「」『』“”‘’`) ; `〝〟` et les
  formes verticales ne le sont pas, aucun texte ne les emploie. Une apostrophe `’` ne ferme un `‘` que s'il en est un
  ouvert avant elle.
- **La liste close de R2 garde une faute connue le temps de sa passation.** Tant qu'une entrée vit, son texte reste
  fautif dans le dépôt ; l'essai ne dit pas quand l'autre lot le retouche, il tombe le jour où l'entrée ne sert plus.

## Écarté

- **Un essai du japonais** (`ja.json` nommé, une règle propre à la langue) : une règle sur la langue, que le plan
  exclut ; le chinois en demanderait une copie.
- **Les formes, les clés et les fins écrites dans le code de l'essai** : deux sources du même fait ; la décision 138 les
  met dans le glossaire.
- **Le `か` écrit dans l'essai** : une donnée du japonais dans le code (décision 134 ; décision 138, point 7).
- **Le `か` sous la section `locale` de `ja.json`** : une valeur que le produit ne lit pas, à tenir dans les dix-huit
  fichiers ; le glossaire est la donnée des contrôles (décision 138, point 1), et la décision 138 écarte le glossaire
  sous `locale`.
- **Une particule devinée** (retirer avant `？` tout dernier caractère qui n'est pas une fin de la table) : une règle de
  langue ; elle refuserait `…をする前？`, que la décision 138 ne refuse pas.
- **Lire la particule dans le texte du glossaire ou de la décision** (« une question en か？ ») : une phrase n'est pas une
  table ; une retouche de rédaction ferait tomber l'essai ou le rendrait muet.
- **Une particule facultative** (aucune ligne, aucun retrait) : R4 manquerait en silence la règle de la décision 138 pour
  le glossaire qui l'oublie ; la ligne exigée fait voir l'oubli.
- **Une particule exigée de toute langue** (sans la ligne `aucune`, la phrase d'avant la contre-lecture) : une propriété
  de grammaire imposée à chaque langue gouvernée ; une langue dont la question n'ajoute rien à la fin devrait inventer
  une particule.
- **Lire comme des phrases ce qui est entre parenthèses** (couper à la marque intérieure, la lecture d'avant la
  contre-lecture) : la phrase qui porte le groupe perd son prédicat, et `…無効だ（…日時。…）。` passe.
- **Ne retirer un groupe final qu'avant `。`** (la phrase d'avant la contre-lecture) : `削除するか（元に戻せません）？`
  finissait par une parenthèse, ni admise ni refusée.
- **Compter un crochet de pleine chasse des deux côtés**, ou toute la ponctuation de pleine chasse (la phrase de la
  contre-lecture, qui n'excepte que le point d'une extension après `、` ou `。`) : 16 textes justes tomberaient, une
  extension juste après une parenthèse ouvrante (`（.pmap`, `（.xlsx`, `（.docx`), en japonais et en chinois.
- **Compter `“”` et `‘’` dans R2** : ce sont aussi les guillemets de l'anglais et l'apostrophe du français ; `“Save”.`
  tomberait, 19 signes collés dans `en.json`.
- **Un intervalle de points de code pour les crochets** (`U+3008` à `U+301B`) : il compte `〒` et `〓`, qui ne sont pas
  des crochets ; les catégories Ps et Pe d'Unicode les disent.
- **La liste close de R2 dans le glossaire** : la passation d'un texte à un autre lot n'est pas une propriété de la
  langue, et R2 vaut pour chaque fichier de langue, gouverné ou non (le chinois n'a pas de glossaire).
- **Normaliser les textes avant de les lire** (NFC) : cacherait le texte décomposé au lieu de le faire corriger.
- **Lire la section `locale` par R1 et R4**, ou l'écarter aussi de R2 et R3 : la décision 138 l'exclut des deux
  premières et d'elles seules.
- **Refuser 60 et 61 par une liste de l'essai ou en lisant la section de l'irritant** : une donnée du japonais dans le
  code, ou une section que la décision 138 exclut ; la règle reste au double contrôle (point 7).
- **Refuser toute demi-chasse dans un texte japonais ou chinois** : tomberait sur `https://`, `Server:AllowedHosts`,
  `(F1)` après une espace, les codes des projets.
- **Reconnaître un kana ou un idéogramme par des blocs de points de code** (`U+3040` à `U+30FF`, `U+4E00` à `U+9FFF`) :
  le bloc compte le point médian `・` et manque les idéogrammes des extensions ; la propriété d'Unicode suit ses
  versions.
- **Compter toute la ponctuation que les extensions d'écriture rattachent aux idéogrammes** (sans le filtre lettre ou
  marque) : 13 textes justes de plus tomberaient, une extension de fichier après `、` ou `。` (`.md`, `.pmap`) en
  japonais et en chinois, et le point médian grec.
- **R4 par une liste des fins admises seules** (toute fin non admise refusée) : sur la branche du 06/12, 92 phrases
  finissent autrement que par une fin admise, presque toutes justes (un nom, une variable, une citation) ; la décision
  138 refuse par la fin refusée, et une fin qu'elle ne nomme pas reste au double contrôle.
- **R4 par les fins refusées seules, ou par la plus longue fin de la table** : avec des fins refusées d'une syllabe, la
  première refuserait 913 phrases sur 1 231 (`ます` finit par `す`) ; la seconde dépendrait de la longueur des fins
  écrites, quand la règle est qu'une fin admise l'emporte.
- **Sauter un guillemet fermant ou ôter une variable avant de lire une fin** : une citation (`「保存する」。`) ne finit
  pas par la forme simple d'une phrase, ni une phrase finie par une variable ; la lecture telle qu'écrite se prouve.
- **Lire le glossaire dans un module du produit** : le produit ne le lit pas (décision 138, point 1) ; sa lecture vit dans
  l'essai.
- **Passer R2 et R3 sur les fragments, le manuel et l'aide** : un fragment entre dans les fichiers de langue avant la
  fusion et y est contrôlé ; le manuel et l'aide relèvent du lot 8 et du double contrôle.

## Conséquences

- Sur les textes de la branche du 06/12, avec les amendements 2 et 3 de la décision 138, l'essai tombe sur un texte :
  `ui:analysis.story.unknown` (`…どれだけ待つか？`, lue `待つ`), R4. **Ce rouge attend la retouche de son texte**, par
  le report du chef d'orchestre ; il ne se lève jamais en assouplissant une règle ni par une clé d'exception. **La
  tâche 4.2 ne se fusionne qu'avec cette retouche.** R1, sa liste close, R3 et la forme du glossaire ne tombent sur
  rien.
- `app.help_title` de `zh.json` (`在新标签页中打开帮助（英语）(F1)`, la parenthèse de `(F1)` collée à `）`), un texte
  chinois publié en 3.5.0, tombait sous R2 depuis la troisième révision. Il est passé au lot 8 avec la forme japonaise
  de la même clé, et la liste close de R2 le lève (point 2) : l'essai tombe de nouveau si le lot 8 le retouche sans
  retirer l'entrée, ou si la clé disparaît.
- Les trois lignes provisoires de `所要時間` (en-têtes lus à l'import) tombent au report de leur retouche, puisqu'une clé
  qui ne porte plus sa forme fait tomber l'essai : elles se retirent dans le même commit.
- Les alias que le lot 2 écrira sous `locale` ne sont lus ni par R1 ni par R4 ; R2 et R3 les lisent.
- Les formes nouvelles d'un report et la forme qui l'emporte à l'arbitrage passent les mêmes règles : l'outil de report
  du chantier, gardé hors du dépôt, lit une phrase et un signe de demi-chasse comme cette décision (`？`, les paires,
  les groupes finals avant `。` et `？`, la particule du glossaire ou `aucune`, sa ligne exigée comme au point 7, le
  côté de la phrase d'un crochet, la forme composée, la section `locale` écartée). Il ne lit que le japonais : la liste
  close de R2 ne vit que dans l'essai.
- Les textes japonais et chinois écrits par les lots suivants (fragments) passent l'essai une fois fusionnés.
- Rien ne change dans le produit : aucun code livré, aucun fichier de langue, ni le format, ni la base.

## Vérification

- Depuis `web/` : `npx vitest run src/test/writingRules.test.ts` ; `npm run lint` et `npx tsc -b`.
- Les témoins de mutation de chaque détecteur et de chaque règle de lecture, gardés avec les pièces de la tâche 4.2.
- La contre-lecture du 06/12 (aucun bloquant, trois majeurs, cinq mineurs) : chaque constat rejoué par un script en
  lecture seule sur les textes de la branche, gardé avec les pièces de la tâche 4.2, avant sa correction. Après la
  vérification de la révision (un mineur), les nombres de « Contexte », « Limites » et « Écarté » rejoués de même sur la
  branche du 06/12 par la lecture d'aujourd'hui.
- L'essai tombe sur `ui:analysis.story.unknown` (R4) seul ; il passe vert après sa retouche. L'entrée
  `zh:app.help_title` de la liste close de R2 se retire avec la retouche du lot 8.
