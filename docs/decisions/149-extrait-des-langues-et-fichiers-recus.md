<!-- 149-extrait-des-langues-et-fichiers-recus.md -->
<!-- The extract of the languages and the reading of the files received (3.6, lot 2): a virtual module built from the eighteen language files by a plugin that names no language, read by the short code of a language with a written fallback per property; the keys of the section locale this lot sets (help, site, fonts, encoding, headers, own scripts, units), their values, fallbacks and tests of meaning; help and site addresses composed on the key; the encoding of a text file by one shared function and a list offered, never guessed in silence; the import of a table as the plan writes it, amended by the arbitration of lot 0 and the two counter-readings (the actor label in the language layers, full-width alias, the 3.5.0 duration headers as aliases, one Japanese waiting header, units proved by the three widths of CLDR, a bound cut by graphemes); the host remembering whether a file declared its language; Word headings by the invariant name of their style; the limits, what is set aside -->

# 149 - L'extrait des langues et la lecture des fichiers reçus

Statut : acceptée le 07/12/2026 au lot 2 de la 3.6 (tâche 2.1), écrite avant le code du lot. Écrit les points C1 et C2
du plan de la 3.6, gardé hors du dépôt (III.C, lignes 969-1224), et les deux clés de langue de III.F (lignes 1567-1601,
2320-2330), avec les arbitrages du lot 0 sur C2 (`lots/lot-0/mesures/inventaires-c2/arbitrage.md`, gardé hors du
dépôt, cité « A1 » à « A5 »), la mesure M15 et les deux contre-lectures du cadrage du lot 2. Applique la décision 134
(une propriété d'une langue est une donnée) : elle en nomme les premières clés et leurs replis. Suit la décision 140
(les alias écrits sous `locale` passent ses règles R2 et R3) et la 108 (insérer un fichier comme étape détaillée).

## Contexte

- **Les mots qui reconnaissent un tableau** (29 clés aujourd'hui, 14 987 octets, 4 642 compressés) sont lus dans les
  textes chargés. La décision 134 (point 5) prévoit leur lecture synchrone dans un module virtuel, l'extrait.
- **L'aide et le site** choisissent leur langue par `servedInFrench` (`web/src/app/help.ts:13`, `siteLinks.ts:22`,
  `:61`) : le français ou l'anglais, rien d'autre.
- **Le codage.** Un CSV qui n'est pas en UTF-8 est lu en Windows-1252, écrit en dur (`decodeCsv`,
  `web/src/features/project/files/tableRead.ts:80-87`). Le Mermaid et le `.pmap` sont lus par `file.text()`, en UTF-8
  qui remplace sans erreur un octet invalide. Un texte français se lit aussi sans erreur en Shift_JIS : un codage ne
  se devine pas.
- **L'import d'un tableur** lit les libellés de l'interface et une table commune de synonymes français et anglais
  (`tableImport.ts:27-45`). Le plan en écrit la reconnaissance de la langue, la lecture en couches et la lecture des
  cellules (lignes 1044-1187). Le lot 0 a sourcé les alias japonais sur deux inventaires publics et arbitré (A1 à A5).
- **L'insertion d'un fichier sans langue** lui donne la langue par défaut de l'installation
  (`src/Topogenia.Interchange/Pmap/PmapReader.cs:228`, `PmapBuild.Detail.cs:43`), même sous une carte hôte d'une autre
  langue.
- **Un titre d'un document Word** est reconnu par l'identifiant de son style (`Documents/WordText.cs:146`, `:149`),
  numérique dans un Word japonais. M15 l'a confirmé sur trois fichiers : le nom invariant du style (`w:name`) reste
  anglais.
- **La pratique du marché.** L'assistant d'importation de texte d'Excel montre « Origine du fichier », une page de
  codes présélectionnée, avec un aperçu qui change avec le choix ; LibreOffice Calc de même (« Jeu de caractères »).
  Aucun ne devine en silence : l'aperçu montre, la personne corrige.

## Décision

1. **L'extrait des langues.**
   - Un greffon, `web/scripts/languageExtract.ts`, chargé par `web/vite.config.ts` **sans `apply: 'build'`** : il sert
     aussi Vitest et le serveur de développement. Il lit `web/src/shared/i18n/locales/` sans nommer une langue et sert
     le module `virtual:language-data`, déclaré dans `web/src/globals.d.ts`. Rien n'est écrit dans `web/src`.
   - Son contenu : pour chaque fichier, sous la clé tirée de son nom (décision 134, point 5), la section `locale`
     entière et les clés de reconnaissance de l'import.
   - La liste de ces clés est une constante de `web/src`, dans `web/src/shared/i18n/languageData.ts`, que le greffon
     lit : `translationKeys.test.ts:49` voit ainsi chaque clé nommée. Pour le rôle `lane`, elle compte en plus le
     libellé de l'acteur, `sheet.actor`, lu dans les couches de langue seulement (point 7).
   - La lecture, dans `languageData.ts`, prend la clé de la langue demandée par `language.toLowerCase().split('-')[0]`,
     comme `i18n.ts:31`. Une langue sans fichier reçoit le repli écrit de chaque propriété (point 2).
2. **Les clés `locale` posées par ce lot.** Chaque feuille a la forme de la décision 134 (point 4). Les valeurs du
   français, de l'anglais et du japonais entrent par les fragments ; celles des quinze autres langues par une pièce
   hors du dépôt, recopiée sans traduction à la fusion. L'essai de forme et « aucune valeur vide » sur les dix-huit
   fichiers entrent avec la première clé (décision 134, point 6).

   | Clé | Valeur | Repli d'une langue sans fichier | Essai de sens |
   |---|---|---|---|
   | `locale.help` | `fr` dans `fr.json`, `en` dans les dix-sept autres | `HELP_URL_EN` | chaque valeur est une langue dont l'aide est fabriquée (`web/src/test/help.test.ts:13-17`) |
   | `locale.site` | `fr` dans `fr.json`, `en` ailleurs | les adresses anglaises d'aujourd'hui, écrites entières | chaque valeur est une langue que le site publie : `fr`, `en` (liste complétée par le lot 9) |
   | `locale.fonts` | `ja` : `Yu Gothic UI\|Meiryo\|Hiragino Sans\|Noto Sans JP` ; `zh` : `Microsoft YaHei UI\|PingFang SC\|Noto Sans SC` ; ailleurs `none` | la liste d'aujourd'hui | des noms anglais, en lettres latines, sans virgule ni guillemet |
   | `locale.encoding` | `windows-1252` : `fr`, `en`, `de`, `es`, `it`, `nl`, `pt`, `sv` ; `windows-1250` : `cs`, `hu`, `pl`, `ro` ; `windows-1251` : `ru`, `uk` ; `windows-1253` : `el` ; `windows-1254` : `tr` ; `shift_jis` : `ja` ; `gb18030` : `zh` | UTF-8 seul | `TextDecoder` accepte le nom |
   | `locale.headers.<rôle>` | point 8 | la table commune seule | un synonyme français ou anglais se replie dans la table commune de son rôle (il ne lit rien de plus) ; aucun en-tête n'a deux rôles sur l'union des dix-huit fichiers, de la table commune et des libellés de l'acteur |
   | `locale.own_scripts` | `ja` : `Hiragana\|Katakana` ; ailleurs `none` | `none` | chaque élément est une valeur de `Script` qu'accepte `\p{Script=…}`, et paraît dans les textes de sa langue |
   | `locale.units.minute`, `.hour`, `.day` | point 8 | la table commune seule | chaque exemple des deux messages de refus d'une durée est lu par l'import, dans les dix-huit langues ; chaque unité est une forme de CLDR ; aucune ne reprend une unité de la table commune dans un autre sens |

   - `locale.help` et `locale.site` valent `en` dans `ja.json`. Le lot 8 passe la première à `ja` quand l'aide
     japonaise est fabriquée ; le lot 9 passe la seconde à `ja` seulement si les pages japonaises du site sont en
     ligne. Chacune change pour elle seule (décision 134, « Conséquences »).
   - `locale.fonts` est lue par le SVG (décision 148, point 3).
   - **`locale.own_scripts`. Tranché au cadrage du lot 2.** Chaque langue nomme les écritures Unicode qu'elle seule
     emploie. La règle d'égalité entre deux langues ex aequo (plan, lignes 1088-1093) s'écrit alors pour toute langue :
     des caractères d'une écriture propre à l'une des langues ex aequo, dans les cellules libres, la désignent.
     **Raison** : sans cette donnée, le code nommerait les kana du japonais, une règle d'une langue (REGLES, interdit
     8 ; décision 134, point 5).
3. **L'aide et le site, composés sur la clé.**
   - La clé d'aide égale à la langue par défaut donne `aide/index.html`, une autre clé `aide/<clé>/index.html` ; une
     langue sans fichier, `HELP_URL_EN`. `HELP_URL_FR` et `HELP_URL_EN` restent exportées ; `servedInFrench` disparaît.
   - Le site : `versions/` et `modeles/` pour la langue par défaut, `<clé>/versions/` et `<clé>/templates/` sinon. La
     clé du site est un paramètre facultatif des fonctions, l'extrait par défaut. Les signatures `(profile, language)`
     restent, les appelants ne changent pas.
   - **Le repli du site. Tranché au cadrage du lot 2.** Une langue sans fichier lit les adresses anglaises
     d'aujourd'hui, écrites entières (plan, lignes 2329-2330). **Raison** : c'est le repli de l'aide, et des adresses
     « sans segment de langue » mèneraient aux pages françaises. La décision 134 (point 5) est alignée sur cette ligne.
4. **Le codage d'un fichier de texte (C1).**
   - Une fonction partagée, `web/src/shared/text/decodeText.ts`. Les marques d'ordre d'octets d'abord : UTF-8 ;
     UTF-16 LE et BE en mode strict, si bien qu'un fichier tronqué est refusé avec son message. Puis UTF-8 si les
     octets le sont. Sinon `locale.encoding` de la langue de l'interface, par `TextDecoder`, sans bibliothèque.
   - Une langue sans fichier lit l'UTF-8 seul : un autre fichier est refusé avec son message, et la liste est offerte.
   - Elle remplace `decodeCsv`. Le Mermaid passe par elle. Un fichier UTF-8 valide se lit à l'identique, sa marque
     retirée comme aujourd'hui.
   - **La liste « Codage »** offre UTF-8, UTF-16 LE, UTF-16 BE et les codages distincts de l'extrait, sous leurs noms
     techniques, sans traduction. Elle paraît quand le fichier n'est pas en UTF-8, sur un refus et à l'insertion. Le
     choix automatique est présélectionné, jamais imposé.
   - Le bouton « Lire un fichier texte » de l'assistant (`assistant/panel/Composer.tsx:56`), qui n'a pas de dialogue,
     choisit seul et nomme le codage dans sa notification quand ce n'est pas UTF-8.
   - `.txt` et `.tsv` entrent dans les fichiers ouverts (`fileConversion.ts:11`) et s'ouvrent comme un CSV : la
     tabulation est déjà un séparateur.
   - Le `.pmap` reste lu en UTF-8 seul (`OpenPmapDialog.tsx:84`, `map/panels/insertPmapForm.ts:168`), comme son format
     le fixe (`docs/format-pmap.md:27`).
5. **L'import d'un tableur (C2) : la règle du plan, reprise telle quelle.** Le plan en est la référence, par ligne :
   - le repli des en-têtes (lignes 1057-1063) ;
   - la reconnaissance de la langue par ses seuls libellés et alias, jamais par la table commune, règles (1) à (5)
     (lignes 1063-1095) ;
   - la lecture en couches : d'abord ce que lit la 3.5, puis la langue reconnue, puis, au second rideau, la langue
     choisie et les alias de l'interface, les mots de phase en dernier ; chaque couche ne prend qu'un rôle encore libre,
     à une colonne encore libre (lignes 1096-1110) ;
   - les trois traducteurs : la structure, les messages dans la langue de l'interface, le contenu dans la langue
     choisie (lignes 1119-1124) ;
   - la conversion rejouée quand la langue change dans le dialogue, et le fichier source gardé (lignes 1124-1131) ;
   - les cellules de structure repliées en largeur, jamais un texte libre (lignes 1137-1139) ;
   - les étapes suivantes en trois recherches, les sorties étiquetées (ligne 1140) ; le couloir vide (ligne 1141) ;
   - les durées (lignes 1142-1165) ; la feuille des liens (ligne 1166) ;
   - la langue du contenu et l'insertion : la liste de langue paraît pour un contenu qui ne porte pas la sienne,
     bornée aux langues configurées, aussi sur un refus ; la langue qui a reconnu les en-têtes est présélectionnée,
     « à vérifier » sur une égalité ; un tableau mêlé présélectionne la langue de l'interface, « à vérifier » ; à
     l'insertion, un fichier sans langue prend la langue d'origine de la carte hôte (lignes 1167-1183).
   Les mots de reconnaissance passent par l'extrait (point 1).
6. **Les amendements de l'arbitrage du lot 0, repris.**
   - Les alias japonais : `業務名` (libellé), `係名` (couloir), `１回あたり時間（ｈ）` (travail, seulement avec la règle
     A1). Aucun autre alias japonais (A3). Aucun alias chinois (plan, lignes 1155-1163).
   - **La règle A1, une règle de famille.** L'unité nommée par l'en-tête d'un alias, entre parenthèses de l'une ou
     l'autre largeur, s'applique aux nombres nus de sa colonne ; une unité écrite dans la cellule reste prioritaire ;
     un point à vérifier le dit, une fois pour le tableau, avant les points des lignes. Elle vaut pour l'alias de toute
     langue ; seules les colonnes reconnues par un alias d'usage en relèvent, et aucune lecture de la 3.5 ne change.
   - Les essais du plan qui supposent un alias non attesté se réécrivent avec `№`, `No.`, `業務名`, `係名`,
     `１回あたり時間（ｈ）` ou `レーン` (A4).
   - La limite A5 : un inventaire japonais s'importe avec son libellé, son identifiant, son service et sa durée par
     exécution ; il ne donne pas de flèches, qui se tracent sur la carte.
7. **Après les contre-lectures.**
   - **Le libellé de l'acteur de chaque langue** (`sheet.actor` : par exemple `Acteur`, `Actor`, `担当`, `Akteur`,
     `执行者`) entre dans les clés de reconnaissance du rôle `lane`. Il est lu dans les couches de langue (reconnue,
     choisie) et au vote, jamais dans la première couche, qui reste celle de la 3.5 (`ownNames`, `tableImport.ts:60-74`,
     ne lit pour `lane` que `raci.names.R`, `files.insert_lane` et `export.stream.lane`). **Raison** : c'est un libellé
     de l'interface, non un alias d'usage, qui ne demande pas de source d'inventaire ; lu dans les couches de langue
     seulement, il ne change aucune lecture de la 3.5. L'essai du plan `Code | Step | 担当 | Type | Next` (ligne 1202)
     est donc gardé tel quel, contre A4 sur ce seul point. `Acteur` et `Actor` sont déjà dans la table commune
     (`tableImport.ts:31`) : rien n'y change.
   - **Limite** : une feuille de tâches à trois niveaux, chacun sous sa colonne `№`, sans colonne de libellé reconnue
     (un exemple : la feuille des tâches de l'inventaire public de la ville de Suwa, `業務`, `事務`, `作業`), reste
     refusée comme en
     3.5. Les autres en-têtes des inventaires publics que cite la contre-lecture ne s'écrivent pas (plan, lignes
     1134-1136 ; A3) et vont au registre, à sourcer par un lot futur comme des données de `locale.headers`.
8. **Tranché au cadrage du lot 2, chacun avec sa raison.**
   - **L'alias de travail s'écrit en pleine chasse**, `１回あたり時間（ｈ）`, et non `(ｈ)` comme A2. **Raison** : la règle
     R2 de la décision 140 lit la section `locale` et refuse le mélange de largeurs ; la forme est attestée (note 11 de
     l'inventaire public) et se replie comme l'autre. L'en-tête de la feuille, `１回あたり時間(ｈ)`, aux parenthèses de
     demi-chasse, n'est pas refusé : le repli des largeurs le ramène à l'alias.
   - **Les formes 3.5.0 des en-têtes de durée deviennent des alias** : `1 回あたりの所要時間`, `最短の所要時間`,
     `最長の所要時間`, de `work`, `work_min`, `work_max`. **Raison** : un texte que l'import lit comme en-tête garde sa
     forme de la 3.5.0 comme alias du même rôle (REGLES, § 5), pour que les trois libellés puissent être retouchés.
     Le libellé du délai ne change pas en 3.6 : pas d'alias.
   - **Les mots d'une colonne d'attente** : en français `Attente|Temps d’attente`, en anglais
     `Wait|Waiting time|Wait time`, en japonais `待ち時間` seul ; ailleurs `none`. **Raison** : le glossaire japonais
     validé l'atteste (ligne 5, l'en-tête d'une source publique), le plan en fait son essai (lignes 1153, 1217), et le
     point qu'il déclenche ne lit rien. Contre A3 sur ce seul mot. Les autres candidats restent hors, non attestés en
     en-tête au lot 0 (l'un d'eux est la forme refusée de la même ligne du glossaire).
   - **Les valeurs de `locale.headers`** : en français et en anglais, les synonymes de la table commune propres à
     chaque langue, en orthographe naturelle ; en japonais, `label` `業務名`, `lane` `係名`, `work`
     `１回あたり時間（ｈ）|1 回あたりの所要時間`, `work_min` `最短の所要時間`, `work_max` `最長の所要時間`, `wait`
     `待ち時間` ; tout le reste `none`. Les rôles : `id`, `label`, `lane`, `next`, `connector`, `type`, `work`,
     `work_min`, `work_max`, `time`, `raci_a`, `raci_s`, `raci_c`, `raci_i`, `wait`.
   - **Les unités d'une langue sont les formes que citent ses deux messages de refus** (`unknown_duration`,
     `unknown_time` ; plan, lignes 1164-1165 : un exemple cité est une forme lue). Chacune est vérifiée contre les trois
     largeurs de CLDR, courte, étroite **et longue**, lues dans l'ICU de Node (`Intl.NumberFormat` en style `unit`),
     sans internet. Une forme de CLDR terminée par un point est attestée avec ou sans lui ; une unité de
     `locale.units` se lit avec ou sans son point final, la table commune restant celle de la 3.5. Aucune unité ne
     reprend dans un autre sens une unité de la table commune (`d` y est le jour). **Raison** : une preuve sans la
     largeur longue aurait demandé à tort une retouche du hongrois ; l'étroite `d` de la minute turque serait lue comme
     le jour. Relevé sur le poste (Node 24.5.0, ICU 77.1, CLDR 47.0), les neuf langues qui citent une unité que la
     table commune ne lit pas :

     | Langue | Cité | Attesté par CLDR | `minute`, `hour` |
     |---|---|---|---|
     | `de` | `Min.` | courte et étroite `Min.` | `Min.`, `none` |
     | `el` | `λεπ.`, `ώ.` | `ώ.` courte ; `λεπ.` dans aucune largeur | `λεπτά`, `ώ.` |
     | `hu` | `perc`, `ó` | `perc` longue seule ; `ó` courte | `perc`, `ó` |
     | `ja` | `分`, `時間` | courtes | `分`, `時間` |
     | `nl` | `u` | étroite | `none`, `u` |
     | `ru` | `мин`, `ч` | courtes | `мин`, `ч` |
     | `tr` | `dk`, `sa` | `dk.` courte ; `sa` étroite, `sa.` courte | `dk`, `sa` |
     | `uk` | `хв`, `год` | courtes | `хв`, `год` |
     | `zh` | `分钟`, `小时` | courtes | `分钟`, `小时` |

     `day` vaut `none` partout : aucun message ne cite un jour hors de la table commune. Les langues dont les messages
     ne citent que des formes communes ont `none`. Une forme que CLDR ne donne pas n'est pas écrite : son message est
     retouché vers une forme lue (le grec `15 λεπ.` devient `15 λεπτά`, la forme longue, lisible seule).
   - **Les durées.** Des heures et des minutes écrites ensemble donnent des minutes, dans la colonne de travail comme
     dans celle du délai ; un nombre décimal de pleine chasse se lit après le repli des cellules de structure.
     Exemples : `1時間30分` donne 90 minutes, `１．５時間` donne 90. Une écriture d'usage non attestée au lot 0 n'est pas
     lue et donne le point à vérifier existant, jamais un silence. Exemples : `半日`, `1営業日`, `2〜3日`, `1時間半`,
     `約15分`, `15分程度`. **Raison** : la règle du plan lit ou refuse en clair une écriture sourcée (lignes 1147-1150) ;
     aucune de celles-ci ne l'a été (A3). Une cellule faite de tirets est vide, sans point (plan, ligne 1148). Un jour
     ne s'écrit sous `locale.units.day` que dans une langue où il est attesté ; aucune ne l'est en 3.6 (un exemple :
     `日`, non attesté au lot 0).
   - **Un texte coupé à sa borne** (`bounded`, `tableImport.ts:190-195`) l'est par grappes, jamais devant une marque ni
     dans un émoji à modificateur ; aujourd'hui seule une paire de substitution est protégée (`:193`). **Raison** : la
     règle des grappes de la décision 147 (point 4) vaut pour toute coupe.
9. **L'hôte retient si un fichier déclarait sa langue.** `PmapProject` (`Interchange/Pmap/PmapModel.cs:62`) et
   `PmapInsertionFile` (`Application/Ports/IPmapFormat.cs:66`, construit par `PmapFiles.cs:34`) retiennent si
   `project.language` était écrit. Un fichier sans langue inséré prend alors la langue d'origine de la carte hôte, une
   fois et avant tout usage : l'aperçu, le libellé proposé et ses traductions, la construction du détail
   (`Exchange/PmapInsertion.cs:142`, `:160`, `:194`, `:196`, `:248`, `:302`, `:306`). Ouvrir un fichier sans langue
   donne toujours la langue par défaut. Ce sont des enregistrements en mémoire : ni cœur ni format.
10. **Les titres d'un document Word** se reconnaissent par le nom invariant de leur style (`w:name`, `heading 1` à
    `heading 9`, `Title`), lu dans `word/styles.xml`, et non plus par son identifiant. Les titres d'un document
    français ou anglais se lisent comme aujourd'hui.
11. **La description de l'import**, `docs/format-tableur.md`, est complétée par le lot 2, par ajouts seulement (alias,
    unités, en-têtes reconnus), relus ligne à ligne. Rien de ce que Topogenia écrit dans un classeur ne change. C'est
    la seule exception admise à « aucun `docs/format-*.md` ne change » : ce fichier décrit une lecture, non un fichier
    que Topogenia écrit.

## Limites

- **Une feuille de tâches à trois niveaux** sans colonne de libellé reconnue reste refusée (point 7).
- **Un inventaire japonais ne donne pas de flèches** (A5) : aucun inventaire public lu n'a de colonne des suivantes.
- **Un en-tête d'attente qui porte son unité** (un exemple : `待ち時間（分）`) ne correspond pas à l'alias après le
  repli : il reste hors lecture, sans point.
- **Les écritures de durée non attestées** ne sont pas lues ; elles donnent leur point à vérifier.
- **Un tableau chinois aux en-têtes d'usage** est refusé comme en 3.5 : aucun alias chinois en 3.6. La règle
  d'égalité et `locale.own_scripts` restent écrites pour le jour où le chinois aura les siens.
- **Une langue mal désignée** ne coûte rien de ce que lit la 3.5 ; elle coûte la langue présélectionnée, les deux noms
  par défaut et ce que seule la vraie langue lirait en plus, que le dialogue montre et laisse changer.

## Écarté

- **Deviner un codage en silence** : un texte français se lit sans erreur en Shift_JIS ; la liste présélectionne et
  laisse corriger, comme Excel.
- **Une bibliothèque de décodage** : `TextDecoder` lit les codages de l'extrait.
- **Le `.pmap` lu par la fonction partagée** : son format le fixe en UTF-8.
- **Un fichier de données généré dans `web/src`** : il porterait les codes de langue que `languages.test.ts` refuse.
- **Charger les autres fichiers de langue quand celle de l'interface ne reconnaît pas tout** : 2,5 Mo à chaque import,
  pour les 36 classeurs exportés sur 36 (plan, lignes 1115-1117).
- **Les kana nommés dans le code pour départager deux langues** : une règle d'une langue (point 2).
- **L'alias `１回あたり時間(ｈ)` aux parenthèses de demi-chasse** (A2) : R2 de la décision 140 le refuse sous
  `locale` ; le repli des largeurs le lit sans lui.
- **Le libellé de l'acteur dans la première couche** : une colonne nommée par lui prendrait le couloir que la 3.5 lit
  ailleurs.
- **`作業` comme alias de libellé** (contre-lecture, A3 maintenu) : hors des candidats du plan ; la feuille a trois
  niveaux et trois colonnes `№` ; même lue, elle n'a pas de colonne de couloir, et son identifiant dépendrait de la
  colonne `№` retenue : un libellé sans identifiant ni couloir ne fait pas de table (`tableImport.ts:94`).
- **Aucun mot d'attente en japonais** (A3, sur ce seul mot) : le glossaire validé atteste `待ち時間`, le plan en fait
  son essai, et le point qu'il déclenche ne lit rien.
- **Les autres mots d'une colonne d'attente** : non attestés en en-tête au lot 0 ; au registre.
- **`レーン` à la place de `担当` dans l'essai du plan de la ligne 1202** (A4, sur ce seul point) : `担当` est le libellé
  de l'acteur, lu par la règle du point 7, et non un alias à sourcer.
- **Lire `半日` et `1営業日` en jours dans la colonne du délai** (plan, lignes 1149-1150, si le lot 0 les sourçait) : le
  lot 0 ne les a pas attestés ; ils donnent leur point à vérifier.
- **Un alias pour le libellé du délai** : il ne change pas en 3.6.
- **Une unité prouvée par les seules largeurs courte et étroite** : `perc` ne serait pas attesté, et le hongrois serait
  retouché à tort.
- **L'étroite `d` pour la minute turque** : c'est le jour de la table commune.
- **`15 λ.` pour le grec** : la forme courte, attestée, se lit mal seule.
- **Des alias chinois** : aucun lecteur pour les sourcer (plan, partie IV).
- **Le repli du site « sans segment de langue »** : une langue sans fichier ouvrirait les pages françaises.
- **Les titres Word reconnus par une liste de noms de styles traduits** : une entrée par langue, et un Word japonais
  numérote ses identifiants.

## Conséquences

- Une langue de plus ne demande aucun code pour l'import, le codage, l'aide ni le site : ses valeurs sous `locale`.
- Tant que les quinze autres langues n'ont pas reçu leurs valeurs, l'essai des mêmes clés est rouge sur elles, et la
  lecture prend le repli écrit.
- Ce que la 3.5 lit dans un classeur reste lu de la même façon : les 648 lectures des 36 classeurs exportés, figées
  avant le lot, ne changent pas.
- Le chef d'orchestre retouche, à la fusion : les trois libellés japonais de durée, le message japonais d'une durée non
  lue, le message grec, et recopie les valeurs `locale` des quinze autres langues.
- Les lots 8 et 9 font passer `locale.help` et `locale.site` à `ja` dans `ja.json`, chacun à sa condition.
- Ni le cœur, ni la base, ni le format ne changent ; aucune requête sortante : les deux greffons lisent des fichiers du
  dépôt et CLDR se lit dans l'ICU de Node.

## Vérification

- Depuis `web/` : les essais de l'extrait (`scripts/languageExtract.test.ts`, `shared/i18n/languageData.test.ts`), de
  la forme des clés (`test/languages.test.ts`), de l'aide et du site, du codage (`shared/text/decodeText.test.ts`), de
  l'import (`tableImport`, `tableHeaders`, `tableLanguage`, `tableNext`, `tableDurations`, `refusalExamples`), du
  dialogue d'ouverture ; `legacyHeaders.test.ts` vert sans changement ; `app/help.test.tsx:100`,
  `app/siteLinks.test.ts:19` et `:64` tels quels et verts.
- L'en-tête mêlé de la feuille de l'inventaire public, `１回あたり時間(ｈ)` avec `0,5` dessous, donne 30 minutes.
- Hôte : la langue d'un fichier inséré, en mode Poste et en mode Serveur ; les titres Word
  (`DocumentTextReaderTests`).
- Témoins de mutation : la clé complète au lieu du code court ; le repli d'une langue sans fichier retiré ; le mode
  strict de l'UTF-16 retiré ; la langue reconnue lue avant la 3.5 ; le libellé de l'acteur lu dans la première couche ;
  la règle A1 retirée ; la largeur longue retirée de la preuve des unités ; la borne rendue aux unités de code ; la
  marque de la langue déclarée retirée ; le nom du style retiré.
