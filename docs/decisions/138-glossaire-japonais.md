<!-- 138-glossaire-japonais.md -->
<!-- The Japanese glossary of the product in the repository (3.6, lot 0): one Markdown file under docs whose four sections of fixed columns feed the checks of the writing of lot 4 (the notions with their refused forms in the strict sense and the words not to confuse, the uses of a refused form in another sense by key as a closed list, the admitted and refused endings of a sentence and the particle of a question or none, the governed files), what those checks read and refuse, the writing rules, and how a term changes or a notion is added afterwards (the arbitration of the double control of the plan, then the validation in French by the project owner) -->

# 138 - Le glossaire japonais du produit au dépôt

Statut : acceptée le 06/12/2026 au lot 0 de la 3.6 (tâche 0.30), après la validation du glossaire par le porteur du
projet, écrite avant les contrôles de l'écriture du lot 4 (décision 140). Écrit la règle du plan de la 3.6, gardé hors
du dépôt (III.E, conception, points 1 et 3, lignes 1331-1340 ; protocole des deux contrôleurs, lignes 1419-1434 ; ce
que le contrôle ne remplace pas, lignes 1436-1444). **Révisée le 06/12/2026** après la contre-lecture de conception
des décisions 138 et 139 : l'arbitrage d'un terme est celui du plan, et une notion nouvelle entre de même (point 9) ;
un texte faussement refusé se lève par une clé, jamais en retirant une forme (point 10) ; le parcours des fichiers, la
section `locale` hors du contrôle, une forme refusée sur plusieurs lignes et la lecture d'une fin de phrase (point 7) ;
deux formes refusées corrigées (point 3, « Conséquences »). **Amendée le même jour** par les deux ajouts du lot 4
(« Amendements », 1), puis, **le 06/12/2026, par une révision des points 5 et 7** (« Amendements », 2) : la particule
d'une question, sort `retirée avant ？`, lue dans « Les fins de phrase » et exigée d'une table des fins ; les numéros
60 et 61 retirés des fautes d'un glossaire mal formé ; puis, **le même jour, par l'amendement 3**, après la
contre-lecture de la décision 140 : une marque entre guillemets ou entre parenthèses ne clôt pas de phrase, les groupes
finals se retirent avant `？` aussi (point 7) ; la ligne de la particule peut dire `aucune` (point 5) ; les fautes d'un
glossaire mal formé sont celles de la décision 140, forme composée comprise (point 7).

## Contexte

- Le produit a 2 577 textes japonais, produits par IA : 2 271 dans `web/src/shared/i18n/locales/ja.json`, 238 messages
  d'erreur de l'hôte (`src/Topogenia.Host/Errors/messages.ja.json`) et 68 messages de démarrage
  (`src/Topogenia.Host/Startup/messages.ja.json`). Le dépôt vérifie les clés, les pluriels et les variables de
  l'interface (`web/src/test/languages.test.ts:66-85`, qui ne lit que `locales/`, `:10`, `:22`) ; les clés et les
  variables des messages d'erreur (`tests/Topogenia.Host.Tests/Errors/ErrorMessagesTests.cs:37-38`, `:80-83`) et de
  55 des 68 messages de démarrage (`tests/Topogenia.Host.Tests/Desktop/DesktopRecoveryTests.cs:131-162`) ; le nom du
  produit hors de sa clé (`QualityRulesTests.cs:210-220`, `ErrorMessagesTests.cs:71-76`,
  `DesktopRecoveryTests.cs:160`) ; l'absence de tiret cadratin (`web/src/test/noEmDash.test.ts`). Pas leurs mots.
  Aucun glossaire n'était au dépôt.
- Le plan veut un glossaire des notions du produit, rangé dans le dépôt et écrit avant tout texte : le terme retenu,
  les variantes écartées, une source publique par terme, le nom du produit en lettres latines. Parmi les contrôles
  ajoutés à la série, écrits comme des règles sur l'écriture et non sur la langue : « une variante écartée par le
  glossaire fait tomber l'essai » et « un seul registre de politesse ». Le lot 4 les écrit dans un essai de l'interface
  (décision 140) : une règle d'une famille d'écritures y est du code d'essai, une propriété d'une langue une donnée de
  son glossaire, comme le veut la décision 134. Ses deux règles qui lisent le glossaire : les formes refusées (R1) et
  les fins de phrase (R4).
- Le glossaire a été établi au lot 0 : 59 notions, 7 ajouts et deux autres mots pour l'irritant. Ses termes ont été
  comptés dans les 2 577 textes, contrôlés par deux contrôleurs distincts du rédacteur, puis validés en français par le
  porteur du projet le 06/12/2026, sans ligne contestée. 56 des 68 lignes ont une source publique lue ; les 12 autres
  disent ce qui a été cherché.
- Une forme écartée pour une notion est souvent juste ailleurs, dans un autre sens. Comptés dans les textes de la
  3.5.0 : `入力` (la saisie) dans 60 textes, `件` (le compteur après un nombre) dans 119, `作業` dans 55, `プロセス`
  dans 43 ; `担当者` est le terme retenu de « Responsable ». Un contrôle qui refuserait toute forme écartée tomberait
  sur des centaines de textes justes.

## Décision

1. **Place.** Le glossaire est un seul fichier, `docs/glossaire-japonais.md`, écrit en français, ses formes en
   japonais. Il n'est ni livré ni lu par le produit : c'est la règle des textes japonais et la donnée des contrôles de
   l'écriture, pas une propriété que le produit lit (la section `locale` de l'ADR 134). Les pièces de travail du lot 0
   (la page de validation, les fiches de lecture, les documents téléchargés, les échanges des contrôleurs) restent hors
   du dépôt : une source se cite par son repère, que la section « Sources » relie à son titre, à son organisme et à son
   adresse publique, jamais par un chemin.
2. **Sections.** Les deux lignes d'en-tête, une introduction, « Règles d'écriture », puis quatre sections lues par les
   contrôles, chacune une table aux en-têtes fixes : `## Les notions`, `## Les emplois d'un autre sens`,
   `## Les fins de phrase`, `## Les fichiers gouvernés` ; puis « Le mot de l'irritant », « Limites » et « Sources »,
   lues par les personnes. Une section se trouve par son titre exact, sa table par sa ligne d'en-tête exacte, la
   première qui suit le titre. Une liste se sépare par ` ; ` (espace, point-virgule, espace) ; une liste vide s'écrit
   `aucune`. Aucune cellule ne contient de barre verticale ; une forme, une clé ou un chemin s'écrit sans guillemet ni
   accent grave.
3. **Les notions**, `| n° | notion en français | terme retenu | formes refusées | sens | source |`, une ligne par notion :
   - `n°` : un entier, unique, qui ne change jamais et ne se réemploie pas ; 60 et 61, les deux autres mots de
     l'irritant, vivent dans leur section ;
   - `notion en français` ; `terme retenu`, la forme à écrire, ses formes dérivées entre parenthèses après leur nom
     français (les contrôles ne le lisent que pour leur message) ;
   - `formes refusées` : `aucune`, ou une liste. **Une forme refusée est une chaîne qui n'a d'autre emploi dans les
     fichiers gouvernés qu'aux clés de « Les emplois d'un autre sens ».** Jamais égale au terme retenu de sa ligne ;
   - `sens` : ce que dit le terme japonais, en français ; puis, s'il y en a, **les mots à ne pas confondre** : une forme
     écartée pour la notion mais juste ailleurs, un mot d'un autre sens (`入力`, la saisie ; `件`, après un nombre) ou
     le terme retenu d'une autre ligne (`担当者`, `関連付け`), dite avec la phrase du glossaire validé. Un mot à ne pas
     confondre n'est jamais une forme refusée : le double contrôle le tient dans les textes de sa notion ;
   - `source` : `lue :` suivi des repères, des pages et des citations, ou `aucune source trouvée` et ce qui a été
     cherché.

   Au lot 0, une forme écartée par le glossaire validé est refusée quand, dans les textes de la 3.5.0, elle n'a d'autre
   emploi que les textes que le glossaire validé dit à changer et les emplois d'un autre sens qu'il nomme, par clé ou
   par forme, et qu'il ne la laisse pas possible ailleurs ; sinon, c'est un mot à ne pas confondre. Il en sort 25 formes
   refusées et 22 mots à ne pas confondre. Deux corrections de transcription, qui tiennent l'intention validée, ont
   suivi la contre-lecture : la ligne 65 refuse aussi `この枠はすでに完了しています`, le texte de
   `err:REMONTEE_TERMINEE` en 3.5.0, que le glossaire validé dit à changer (sa forme écartée,
   `この枠の整理はすでに完了しています`, n'était dans aucun texte) ; les lignes 28, 67 et 68 refusent le radical `振り分け`
   au lieu de `振り分ける`, qui couvre aussi le nom et `振り分けます` et n'est dans aucun texte de la 3.5.0. Soit 26
   formes refusées.
4. **Les emplois d'un autre sens**, `| forme refusée | clé | raison |`, une ligne par texte où une forme refusée garde
   un autre sens : la forme, telle qu'écrite dans « Les notions » ; la clé, préfixe du fichier suivi du chemin de la
   clé, ses niveaux joints par un point (`ui:ribbon.link`, `err:DOSSIER_INJOIGNABLE`,
   `start:CHAINE_CONNEXION_ABSENTE`) ; la raison, l'autre sens et la ligne qui le dit. **Liste close.** Au lot 0, elle
   porte les seules clés que le glossaire validé nomme (`接続` à 14 clés, `別の担当から案件を受け取る` à une). Les
   emplois qu'il nommait par une forme, sans clé (`待機中`, `推定所要時間`, les types BPMN en `タスク`,
   `情報セキュリティ責任者`, les en-têtes d'import de la règle 7), y sont entrés au lot 4 par leurs clés
   (amendement 1).
5. **Les fins de phrase**, `| fin de phrase | sort | règle |` : une fin d'une phrase close par `。` ou par `？`, son
   sort (`admise` ou `refusée`) et la règle d'écriture qui la fonde. Au lot 0, le glossaire validé ne nommait que
   `です` et `ます`, admises (règle 1) ; les autres formes polies et les formes simples refusées sont entrées au lot 4
   (amendement 1). **Un troisième sort, `retirée avant ？`, désigne la particule d'une question** (`か`), une donnée
   de la langue que R4 retire avant `？` et jamais avant `。` (point 7) ; une table des fins de phrase qui donne des
   fins sans aucune ligne de ce sort rend le glossaire mal formé (amendement 2). Une langue dont la question n'ajoute
   pas de particule à la fin d'une phrase l'écrit par la seule ligne `| aucune | retirée avant ？ | … |`
   (amendement 3).
6. **Les fichiers gouvernés**, `| fichier | préfixe des clés | textes |` : les trois fichiers japonais, par leur chemin
   dans le dépôt, avec le préfixe qui nomme leurs textes (`ui:`, `err:`, `start:`) et ce qu'ils portent. La table dit
   aussi que la section `locale` de `ja.json` n'est pas lue (point 7).
7. **Ce que les contrôles en lisent et refusent.**
   - **Les textes lus.** Un texte est une valeur de chaîne d'un fichier gouverné : dans `ja.json`, chaque feuille de
     l'arbre imbriqué, nommée par le chemin de ses clés joint par un point (`ui:analysis.story.unknown`) ; dans les deux
     fichiers de l'hôte, plats, chaque valeur, nommée par sa clé. Une forme du pluriel est un texte, sous sa propre clé
     (`_one`, `_other` dans `ja.json` ; `_ONE`, `_FEW`, `_OTHER` dans l'hôte). **La section `locale` de `ja.json`
     (décision 134) n'est lue ni par R1 ni par R4** : toute clé qui commence par `ui:locale.`. Ses valeurs sont des
     données de la langue, non des phrases : des listes séparées par `|`, où un alias de la 3.5.0 garde sa forme
     refusée par la règle 7 (`1 回あたりの所要時間`, que le lot 2 y écrit). Celles qui sont faites de mots suivent le
     glossaire au double contrôle (décision 134, point 3).
   - **R1, les formes refusées.** R1 cherche chaque forme refusée dans chaque texte lu, caractère pour caractère, sans
     normalisation de largeur, d'écriture ou d'espace : une occurrence dans un texte dont la clé n'est pas listée pour
     cette forme fait tomber l'essai, et une clé listée dont le texte ne porte plus sa forme aussi. Une même forme peut
     être refusée sur plusieurs lignes (`振り分け`, lignes 28, 67 et 68) : c'est valide, la liste des clés d'un autre
     sens vaut pour la forme, et le message de R1 nomme toutes ses lignes.
   - **R4, les fins de phrase.** Une phrase est la suite de caractères close par `。` ou par `？` ; un `。` ou un `？`
     entre les deux signes d'une paire, guillemets (`「…」`, `『…』`, `“…”`, `‘…’`) ou parenthèses de pleine ou de
     demi-chasse, ne clôt pas une phrase : ce qui est entre eux appartient à la phrase qui les porte
     (`ファイルは今は読めません（同期中ですか？）。` est une phrase) ; chaque signe ouvrant est apparié à son propre
     fermant, les paires imbriquées comptées, et un ouvrant qu'aucun fermant de sa paire ne ferme plus loin n'ouvre
     rien. Sa fin se lit sur ses derniers caractères, tels qu'écrits, après deux retraits : chaque groupe final entre
     parenthèses, les groupes imbriqués comptés, avant `。` comme avant `？` (`…必要です（If-Match ヘッダー）。` se lit
     `…必要です`) ; puis, avant `？` seulement, la plus longue particule d'une question qui la finit, `か` pour le
     japonais (`待ちますか？` se lit `待ちます`, admise ; `待つか？` se lit `待つ`, refusée).
     **Une fin admise l'emporte** : une phrase qui finit par une
     fin admise est admise, même si cette fin finit elle-même par une fin refusée (`ます` finit par `す`) ; sinon, elle
     est refusée si elle finit par une fin refusée ; une phrase qui ne finit par aucune des deux (un nom, une variable,
     un guillemet) n'est ni admise ni refusée. Ce sont des règles de lecture, pas des lignes de la table ; le `か` est
     une donnée du japonais, lue dans « Les fins de phrase », sur sa ligne de sort `retirée avant ？` (point 5 ;
     décision 140, point 6), jamais écrite dans le code de l'essai (décision 134). Un texte sans `。` ni `？` (un
     libellé) n'est pas lu.
   - Les tables que R1 et R4 lisent sont celles du glossaire : « Les notions » (formes refusées), « Les emplois d'un
     autre sens » (clés), « Les fins de phrase » (fins et sorts), « Les fichiers gouvernés ».
   - Un glossaire mal formé fait tomber l'essai avant toute recherche : un glossaire hors de sa forme composée (NFC) ;
     une section ou une ligne d'en-tête absente ou inexacte, une ligne sans séparateur sous l'en-tête, une ligne d'une
     autre largeur ; un numéro qui n'est pas un entier ou en double dans « Les notions » ; une liste mal séparée ou un
     élément vide ; une forme refusée égale à l'un des termes retenus de sa ligne (les formes dérivées entre
     parenthèses de demi-chasse ôtées d'abord, puis la cellule coupée sur ` ; `, un groupe de pleine chasse gardé dans
     son terme) ; un emploi d'une forme qui n'est pas refusée ou d'une clé qui n'est pas un texte lu (absente des
     fichiers gouvernés, ou sous `locale`) ; un sort autre que `admise`, `refusée` ou `retirée avant ？` ; une table des
     fins de phrase sans ligne de la particule, ou `aucune` ailleurs que seule sur cette ligne ; un fichier gouverné
     absent ; et, les listes étant closes, un emploi ou une fin écrits deux fois, un préfixe pris par deux fichiers.
     C'est la liste de la décision 140, point 7 (amendement 3). Les contrôles ne lisent ni la notion, ni le sens, ni
     la source, ni les sections de l'irritant, des règles, des limites et des sources : qu'un numéro ne se réemploie
     pas, 60 et 61 compris (point 3), se tient au double contrôle. L'essai, ses détecteurs prouvés sur des
     exemples fautifs et son nom sont ceux de la décision 140 (lot 4).
8. **Les règles d'écriture.** Les sept règles du glossaire sont celles des textes japonais. R1 tient la fin de la
   règle 2 (une variante écartée fait tomber l'essai), R4 la première phrase de la règle 1 ; la ponctuation, les
   largeurs et la demi-chasse sont des règles de la famille d'écritures (décision 140) ; les règles 4 à 7 et les mots à
   ne pas confondre se tiennent au double contrôle. Le glossaire s'écrit comme les documents du dépôt : UTF-8 sans BOM,
   fins de ligne LF, espaces simples (aucune espace insécable : les contrôles lisent les caractères tels qu'écrits),
   aucun tiret cadratin, aucun nom de personne, aucun chemin du poste. Une forme japonaise garde les caractères des
   textes (`回／件` garde sa barre de pleine chasse).
9. **Comment un terme change, et comment une notion s'ajoute.**
   - **La proposition.** Un terme retenu, une forme écartée ou un sens ne change, et une ligne nouvelle (une notion que
     le glossaire n'a pas, comme le calque ou un bloc de la feuille de synthèse) n'entre, que sur une proposition
     écrite qui donne la ligne, la forme proposée, ses emplois comptés dans tous les textes du produit, et une source
     publique (titre, adresse, page, citation) ou « aucune source trouvée » avec ce qui a été cherché. Une ligne
     nouvelle prend un numéro jamais donné, le suivant du plus grand (69 pour la première).
   - **Le double contrôle du plan** (III.E) : deux contrôleurs, deux tours, le rédacteur de la proposition n'étant pas
     l'un d'eux. Son arbitrage vaut pour un terme. Les deux tiennent le changement : il est retenu. Un signalement d'un
     seul contrôleur, appuyé sur une source publique que l'autre, dans sa réponse, ne conteste pas : la source tranche.
     Une source que l'autre conteste ne tranche pas : le désaccord porte sur un terme, il remonte au glossaire, et le
     porteur du projet le tranche en français. Sans source : le terme le plus neutre est retenu, et le point est inscrit
     au registre.
   - **La validation.** Le changement ou la ligne nouvelle est présenté au porteur du projet en français (le terme, son
     sens, sa source) : sans sa validation, rien ne change ni n'entre. Validé, il entre en un seul commit : la ligne du
     glossaire, tous les textes alignés, comptés par un script, et, pour un texte que l'import lit comme en-tête,
     l'alias de sa forme ancienne (règle 7). Jamais texte par texte : un désaccord sur un terme remonte au glossaire.
10. **Comment une liste se complète.** Une clé d'un autre sens, une fin de phrase admise ou refusée ou un fichier
    gouverné ne change aucun terme : les deux contrôleurs le décident, avec le texte et son compte, au compte rendu du
    lot ; il entre avec une ligne d'amendement à cette décision, sans nouvelle validation du porteur du projet. Un
    texte que les deux tiennent pour fautif s'aligne au lieu d'être admis. Un texte faussement refusé par R1, parce
    qu'une forme refusée y garde un autre sens, se lève par une ligne de « Les emplois d'un autre sens », jamais en
    retirant la forme de sa ligne : la forme reste refusée partout ailleurs. Faire d'une forme refusée un mot à ne pas
    confondre, ou l'inverse, change la ligne : c'est le point 9.

## Écarté

- **Le glossaire dans un fichier de langue ou sous `locale`** : le produit ne le lit pas, et il se lit en français par
  des personnes.
- **Un fichier JSON ou CSV** : illisible pour la validation en français, ou une seconde copie à tenir à côté du
  document. Le Markdown à tables fixes se lit par une personne et par un essai.
- **Refuser toute forme écartée** : `入力` (60 textes), `件` (119), `作業` (55) et `プロセス` (43) tomberaient dans
  leurs sens justes.
- **Un drapeau par forme** (cherchée ou non) **ou des formes admises** à côté des clés : la distinction tient dans la
  colonne où la forme s'écrit, et un emploi admis se nomme par sa clé, qu'un essai vérifie.
- **Écrire au lot 0 des clés ou des fins que le glossaire validé ne nomme pas** : sa transcription changerait sans
  contrôle ; le point 10 les ajoute.
- **Lire la section `locale` de `ja.json` par R1 et R4** : ses alias gardent par la règle 7 une forme refusée, ses
  listes n'ont pas de phrase ; une ligne d'un autre sens par alias ferait du glossaire une seconde liste des alias.
- **Lever un faux positif en déclassant une forme refusée** sans validation : la forme ne serait plus cherchée dans
  aucun des textes.
- **Une règle de langue pour deviner le sens** (une particule, une forme verbale) : une règle sur la langue, que le
  plan exclut, et un contrôle qui ne se prouve pas.
- **Garder au dépôt la provenance du travail** (les échanges, les tours, les colonnes d'état, de note et de l'anglais)
  **et les pièces du lot 0** (la page, les fiches, les documents) : le dépôt public garde le résultat validé et ses
  sources publiques.

## Conséquences

- Passée au lot 0 sur les textes de la 3.5.0, la table des notions faisait tomber R1 sur 107 textes ; avec les deux
  formes corrigées (point 3), sur 108 : 101 que le glossaire validé dit à changer (les textes à aligner, les 46 de
  l'irritant, et pour les ajouts 16 textes de `接続`, 2 de `横に` et 3 de la ligne 65, les 2 de `枠を完了` et
  `err:REMONTEE_TERMINEE`) ; 7 emplois d'un autre sens qu'il nommait par une forme, sans clé (trois types BPMN en
  `タスク`, `待機中`, `情報セキュリティ責任者`, deux `推定所要時間`), dont les clés sont entrées au lot 4
  (amendement 1).
- Avec la table et la règle de l'amendement 1 et les règles de lecture du point 7, amendement 3 compris, R4 lit
  1 259 phrases de la 3.5.0, dont 17 closes par `？` (1 262 avant l'amendement 3, quand une marque entre parenthèses
  coupait la phrase : trois textes), et en refuse 3 : `…シートに基づく。` (`ui:report.journey_scale`),
  `…シートを閉じる。` (`ui:shortcuts.escape`), et la question `…どれだけ待つか？` (`ui:analysis.story.unknown`), que
  seule la lecture des questions fait voir. Lue de même, sans la priorité des fins admises, la table en refuserait
  926 (873 comptées au lot 0 sans les règles de lecture). Le retrait d'un groupe final entre parenthèses fait lire 71
  phrases closes par `）。` (55 admises, 16 sans fin de la table, aucune refusée ; 52 et 19 avant l'amendement 3) ;
  aucun `。` ni `？` n'est à l'intérieur de `「…」` dans les trois fichiers.
- Sur les textes de la branche principale du 06/12 (retouches de la tâche 4.7 reportées), avec l'amendement 1 : R1 ne
  tombe sur aucun texte et aucune clé listée n'a perdu sa forme ; R4 refuse une phrase, `…どれだけ待つか？`
  (`ui:analysis.story.unknown`), un texte à retoucher au lot 4, au double contrôle.
- Les textes à changer que R1 ne voit pas (un mot à ne pas confondre, comme `プロセス` ou `作業`, ou un défaut qui n'est
  pas une forme) restent au double contrôle et à la liste close des textes à aligner du lot 4.
- Le manuel, l'aide, les exemples, les modèles et le site de la 3.6 suivent le glossaire par le double contrôle ; R1 et
  R4 ne lisent que les fichiers gouvernés.
- Le glossaire dit, comme les notes de version, que ses termes et les textes japonais ont été établis et contrôlés par
  des IA, sans relecture par une personne de langue maternelle.
- Le cœur, la base et le format ne changent pas ; aucun code du produit ne change au lot 0. Un classeur `.xlsx` exporté
  en japonais par la 3.6 s'ouvre dans une 3.5.0 sans les colonnes dont l'en-tête change (le temps de travail, ses deux
  bornes, le délai) : la 3.5.0 ne reconnaît que ses propres en-têtes
  (`web/src/features/project/files/tableImport.ts:62-70` en 3.5.0) et laisse de côté une colonne inconnue. Le sens
  inverse, un classeur de la 3.5.0 ouvert par la 3.6, est tenu par la règle 7.

## Vérification

- Lot 0 : la transcription a été comparée ligne à ligne à la pièce validée, aux phrases du sens et aux fiches des
  sources par un script gardé avec les pièces du lot (0 écart) ; les quatre tables ont été lues comme le point 7 le dit
  et passées sur les textes de la 3.5.0 (les chiffres des conséquences).
- Les essais de forme des documents : en-tête, UTF-8 sans BOM, LF et émoji (`tests/Topogenia.Architecture.Tests`),
  tiret cadratin (`web/src/test/noEmDash.test.ts`).
- Contre-lecture du 06/12 : les comptes des « Conséquences » rejoués par un script en lecture seule, gardé avec les
  pièces du lot 0, qui lit les tables comme le point 7 le dit, sur les textes de la 3.5.0 et de la branche principale ;
  rejoués de nouveau avec l'amendement 3 (lot 4, tâche 4.2), par la lecture de la décision 140, sur les textes de la
  3.5.0 (commit d'ouverture du chantier) et de la branche, par un script gardé avec les pièces de la tâche.
- Lot 4 : l'essai des contrôles de l'écriture (décision 140), ses exemples fautifs, puis son passage vert après
  l'alignement des textes et les ajouts du point 10.

## Amendements

1. **06/12/2026, lot 4 (tâche 4.7), après le double contrôle** : les deux contrôleurs ont tenu justes les éléments
   soumis qui touchent le glossaire.
   - « Les emplois d'un autre sens » reçoit les clés des sept emplois que le glossaire validé nommait par une forme
     (`ui:bpmn.kinds.manualTask`, `ui:bpmn.kinds.userTask`, `ui:bpmn.kinds.serviceTask`, `ui:sharing.save_held`,
     `ui:assistant.warning_strict`, `ui:video.estimated_duration`, `ui:video.too_long`), et trois lignes provisoires
     pour les en-têtes lus à l'import (`ui:sheet.duration`, `ui:sheet.duration_min`, `ui:sheet.duration_max`), qui
     tombent au report de leur retouche avec l'alias du lot 2.
   - La phrase qui annonçait un autre emploi d'`アクション` (ligne 44) est retirée : aucun texte ne l'emploie dans un
     autre sens.
   - « Les fins de phrase » reçoit sept fins admises (`でした`, `ました`, `ません`, `ませんでした`, `でしょう`,
     `ましょう`, `ください`) et douze refusées (`う`, `く`, `ぐ`, `す`, `つ`, `ぬ`, `ぶ`, `む`, `る`, `た`, `だ`, `い`),
     avec la règle « une fin admise l'emporte » (point 7) ; `て`, `し` et `と` restent hors de la table.
2. **06/12/2026, lot 4 (tâche 4.2), révision des points 5 et 7, sur l'arbitrage du chef d'orchestre** :
   - le sort `retirée avant ？` est admis à côté de `admise` et `refusée`, pour la particule d'une question ; « Les fins
     de phrase » reçoit la ligne `| か | retirée avant ？ | règle 1 |`, l'endroit où la décision 140 lit le `か` ;
   - une table des fins de phrase sans particule rend le glossaire mal formé ;
   - « ou 60 ou 61 » est retiré des fautes d'un glossaire mal formé : l'essai ne lit pas la section de l'irritant où ces
     numéros vivent, et ne peut les écrire dans son code ; la règle du point 3 reste au double contrôle.
   - Conséquence : R4 refuse `ui:analysis.story.unknown` (`…どれだけ待つか？`, lu `待つ`), un texte à retoucher au
     double contrôle du lot 4.
3. **06/12/2026, lot 4 (tâche 4.2), révision des points 5 et 7, après la contre-lecture de la décision 140** :
   - un `。` ou un `？` entre les deux signes d'une paire, guillemets (`「…」`, `『…』`, `“…”`, `‘…’`) ou parenthèses,
     ne clôt pas une phrase, et chaque groupe final entre parenthèses se retire avant `？` comme avant `。` : trois textes
     japonais (`ui:sharing.fault.unreadable`, `err:REGLE_DATE`, `err:PMAP_RANGEE`) se lisent par leur prédicat, admis ;
   - une langue dont la question n'ajoute pas de particule l'écrit par la seule ligne `| aucune | retirée avant ？ | … |`,
     pour qu'aucune particule ne soit imposée à une langue qui n'en a pas ; le glossaire japonais garde `か` ; la phrase
     du glossaire qui suit sa table des fins le dit : « Une table des fins sans ligne de ce sort (une particule, ou
     aucune) rend le glossaire mal formé. » ;
   - les fautes d'un glossaire mal formé sont celles de la décision 140, point 7 : la ligne de séparation, une clé sous
     `locale`, les termes retenus d'une ligne, les doublons d'une liste close, la forme composée.
   - Conséquence : aucune phrase refusée ne cesse de l'être ; R4 refuse toujours la seule `ui:analysis.story.unknown` ;
     les comptes des « Conséquences » sur la 3.5.0 sont rejoués avec cette lecture.
