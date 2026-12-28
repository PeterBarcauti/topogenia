<!-- 159-aide-en-plusieurs-langues.md -->
<!-- The help in several languages (3.6, lot 8): a language of the help is a data file of the tools of the manual, the chapters a table, a fourth language one more file and no line of code; what stops the making and what it gives; the rules of a family of scripts in the tools (line ends between wide characters, keys bounded by Latin letters, no italic, fonts of the language, composed sources, the summary read up to chapter 1, the search that keeps the length); the mark of the labels of the interface declared by the language and looked for in the three governed files, half-width brackets for the labels of the product in Japanese and corner brackets for the rest; one source of the Japanese faces of the manual PDF; the texts typed by the captures one file per language; the page of each value of the help key required in the packages; the notices in three sections; the writing of the Japanese manual checked outside the repository in 3.6; the switch of the help key; the limits, what is set aside -->

# 159 - L'aide en plusieurs langues

Statut : acceptée le 18/12/2026 au lot 8 de la 3.6 (tâche 8.1), écrite avant le code du lot (tâches 8.4 à 8.7 et
8.13) ; sans objet si le lot 8 part dans une version suivante. Écrit la règle du plan de la 3.6, gardé hors du dépôt
(III.F, lignes 1534-1700), sur le cadrage du lot corrigé par ses contre-lectures. Prolonge les décisions 134 (une
propriété d'une langue est une donnée), 138 (le glossaire japonais) et 140 (les contrôles automatiques de l'écriture).
Lit la clé d'aide de la décision 149 et les faces de la police de la décision 139 ; l'exemple japonais est celui de la
décision 145.

## Contexte

- **La notion.** L'aide est le manuel de l'utilisateur rendu pour l'écran : des pages à part, servies par l'hôte à côté
  de l'interface sous `/aide/`, ouvertes dans un autre onglet par le menu Aide ou par F1. Le manuel PDF est le même
  texte, mis en pages. Une documentation en plusieurs langues garde un texte par langue et une seule mise en page, et
  chaque page mène à la même section dans les autres langues, comme le sélecteur de langue de MDN ou de Microsoft
  Learn.
- **Les outils du manuel** sont gardés hors de ce dépôt, dans le dossier du manuel (`Manuel/outils/`) : `aide.py`
  fabrique l'aide, `construire.py` le PDF, rendu par Chromium (`rendre.mjs`) ; le script de la page d'aide y a sa source
  (`aide/aide.js`), recopiée dans `web/public/aide/`. Ils sont écrits pour deux langues : les textes de la page et du
  PDF dans des tables du code (`aide.py:85-144`, `construire.py:26-46`), un seul lien vers « l'autre » langue
  (`aide.py:88`, `:118`), la version écrite à la main (`construire.py:17`), le pied du PDF en Inter seule, qui ne porte
  aucun caractère japonais, le mot « chapitre » toujours avant son numéro, les légendes en italique, le sommaire lu sur
  trois pages fixes (`construire.py:159`). Aucun essai ne les tient.
- **L'aide au dépôt** : `web/public/aide/` en français, `web/public/aide/en/` en anglais, 66 captures chacune ;
  `web/src/test/help.test.ts:16-20` fixe ces deux langues, `web/e2e/help.spec.ts` les parcourt.
- **La clé d'aide** (décision 149) : `web/src/app/help.ts:14-17` compose l'adresse sur `locale.help`, lue dans l'extrait
  des langues ; une langue sans clé ouvre l'aide anglaise (`HELP_URL_EN`, décision 134, point 5). Elle vaut `en` pour le
  japonais : une interface japonaise ouvre l'aide anglaise, et les deux libellés du menu Aide japonais le disent
  (`（英語）`, `web/src/shared/i18n/locales/ja.json:13`, `:31`).
- **Les paquets** exigent `wwwroot/index.html`, jamais une page d'aide (`build/package.mjs:224-232`). **Les notices**
  (`build/portable-readme.txt`, `build/server/server-readme.txt`) ont deux sections, le français puis un résumé anglais,
  séparées par une ligne de 114 tirets (`portable-readme.txt:41`, `server-readme.txt:28`) ; la vérification de la copie
  et sa ligne `Get-FileHash` ne sont que dans la section française (`portable-readme.txt:29-33`,
  `server-readme.txt:23-26`).
- **Les captures du manuel** (`web/scripts/manuel/`) se jouent en français ou en anglais seulement (`texts.ts:9-10`) ;
  leurs textes tapés et leurs codes basculent d'une langue à l'autre par `FRENCH ?`, dans six scripts.
- **Les contrôles de l'écriture** (décision 140) lisent les trois fichiers que le glossaire gouverne, des fichiers de
  textes du dépôt : ni le manuel, hors du dépôt, ni l'aide, page fabriquée.
- Le porteur du projet ne lit pas le japonais : ce qui demanderait de le lire se vérifie par un outil ou par les deux
  contrôleurs.

## Décision

1. **Une langue de l'aide est un fichier de données des outils du manuel**, `outils/langues/<code>.json` (`fr`, `en`,
   puis `ja`). Il porte tout ce que la page et le PDF disent hors du manuel :
   - les textes de la page, les noms des touches et les mots qui les relient, le motif des renvois (le nom cité dans le
     groupe que l'outil lit : `chapitre « … »` en français, `chapter “…”` en anglais, en japonais le nom entre `「 」`
     suivi de son mot) ;
   - les textes du PDF (titre, sous-titre, sommaire, note, sujet), le modèle de la date et les noms des mois, le modèle
     du mot « chapitre » et sa place (`Chapitre {n}`, `Chapter {n}`) ;
   - le nom de la langue écrit dans la langue elle-même (`Français`, `English`, `日本語`), le fichier de son manuel
     (`manuel.md`, `manuel.en.md`, `manuel.ja.md`), le dossier de ses captures (`captures`, `captures-en`,
     `captures-ja`), le nom de son PDF, en lettres latines dans toute langue (le titre du document, lui, est dans la
     langue) ;
   - la marque des libellés (`marque_libelles`, facultative, point 4), l'écriture sans italique (`italique`), les
     fichiers des polices du PDF, face par face, et `racine` : vrai pour la seule langue servie sans dossier, la langue
     par défaut, comme `help.ts:16` la sert ; toute autre langue va dans `aide/<code>/`, le dossier que `help.ts`
     compose sur la valeur de la clé.
   `outils/chapitres.json` porte l'ordre des chapitres, leur clé et leur icône ; chaque fichier de langue donne le nom
   et la phrase de la carte de chaque clé. **Une quatrième langue est un fichier de plus, sans ligne de code.**
2. **Ce qui arrête la fabrication, et ce qu'elle rend.**
   - Une langue n'est fabriquée que si son manuel existe. Un fichier de langue sans son manuel, un chapitre du manuel
     absent de `chapitres.json`, une clé sans nom dans une langue, un manuel à qui manque un chapitre, un fichier de
     police nommé et absent arrêtent la fabrication.
   - Chaque page porte la liste des autres langues fabriquées, un lien par langue (`class="lang-switch"`, `hreflang`,
     `lang`), et chaque lien reçoit l'ancre de la section lue. Avec deux langues, la liste a un lien : l'aide française
     et anglaise reste identique à l'octet à celle de l'outil d'avant.
   - La date et la version de l'aide et du PDF se lisent dans `web/package.json` (`releaseDate`, `version`), avec le
     modèle et les noms des mois de la langue : plus rien n'est écrit à la main. Les outils lisent et écrivent dans le
     dossier `web` qu'on leur donne (`--web`), par défaut celui des sources, relatif à l'outil comme aujourd'hui :
     chaque copie des sources fabrique son aide.
   - Aucun fichier des outils ne passe 600 lignes (décision 003) ; la lecture commune du texte passe dans un module à
     part s'il le faut. La feuille de style reste une : elle ne reçoit que les règles de l'écriture sans italique et de
     la liste des langues.
3. **Une règle d'une famille d'écritures, jamais d'une langue**, dans les outils comme dans le code (décision 134) :
   - un retour à la ligne entre deux caractères larges (propriété Unicode East Asian Width `W` ou `F`) se lit sans
     espace ; dès qu'un côté ne l'est pas, il reste une espace. La règle s'applique au HTML rendu, après la mise en
     figures, dans le seul texte, hors de `pre` et de `code` : dans l'aide, le PDF, les légendes et les renvois. Les
     manuels restent écrits à la ligne ;
   - une touche se dessine quand elle n'est pas collée à une lettre latine, accents compris : la garde reste la classe
     `\w`, moins les caractères larges, et un chiffre collé l'empêche toujours ;
   - une écriture sans italique le déclare : l'aide pose une classe sur `<html>`, et la page comme le PDF rendent `em`
     et les légendes en romain ;
   - les polices du PDF sont celles de la langue (corps, pied, secours du code) ; un caractère absent des polices de sa
     langue arrête la fabrication, comme un titre sans page l'arrête déjà ;
   - une source du manuel non recomposée (NFC), ou qui garde seule une marque U+0300 à U+036F après recomposition,
     arrête la fabrication ;
   - le sommaire du PDF se lit de la page 2 jusqu'à la page du chapitre 1 exclue, que donne le lien de `s1`, et non sur
     trois pages fixes ;
   - la recherche de l'aide (`aide/aide.js`) replie en gardant la longueur : décomposition, retrait des seules marques
     U+0300 à U+036F, recomposition, puis U+30A1 à U+30F6, U+30FD et U+30FE reculés de 0x60 et U+FF01 à U+FF5E de
     0xFEE0, minuscules ; la demi-chasse n'est pas repliée. Un mot d'un seul caractère est gardé quand c'est un
     idéogramme ou un kana, selon les plages de la recherche de l'application (décision 110) ; l'extrait se centre sur
     le premier mot trouvé ; chaque chapitre a son entrée, son texte d'ouverture compris ; une touche prise par une
     méthode de saisie (`isComposing`, ou le code 229) passe sans rien faire dans les trois écouteurs de la page, comme
     la garde de la décision 152 dans l'interface : l'aide est un document à part, qui ne charge pas le clavier de
     l'application.
4. **La marque des libellés de l'interface.** Une langue qui déclare `marque_libelles`, une paire de signes, voit chaque
   texte ainsi marqué dans son manuel cherché, entier, dans les textes de la même langue que l'interface et l'hôte
   affichent : les trois fichiers que son glossaire gouverne (`web/src/shared/i18n/locales/<code>.json`,
   `src/Topogenia.Host/Errors/messages.<code>.json`, `src/Topogenia.Host/Startup/messages.<code>.json`).
   - Les variables `{{…}}` et `{…}` y valent n'importe quel texte ; `$t(clé)` est remplacé par le texte de sa clé
     avant la comparaison ; un chemin de menus s'écrit une paire par étape (`[A] > [B]`), chaque étape cherchée seule ;
     le code (blocs et passages entre accents graves) n'est pas lu ; la légende d'une figure se lit comme du texte.
   - Un texte marqué absent arrête la fabrication et se nomme : c'est l'essai « chaque libellé cité dans le manuel
     japonais existe dans l'interface » du plan (III.F, point 2).
   - **En japonais**, les crochets de demi-chasse `[` et `]` marquent **les seuls libellés du produit** (bouton, menu,
     onglet, case, champ, titre d'une boîte), sans espace à l'intérieur, une espace de demi-chasse de chaque côté, sauf
     contre une ponctuation japonaise ou en début et en fin de ligne. Les crochets japonais `「 」` gardent le reste, que
     la règle ne cherche pas : les renvois, les valeurs citées (un texte de l'exemple, un texte tapé), un message du
     produit cité en entier, et les boutons et textes d'applications tierces (Windows SmartScreen, les boîtes de
     Windows, Excel, PowerPoint). Les touches s'écrivent sans crochets. La marque a été tranchée après la lecture, par
     les deux contrôleurs, du guide de style japonais de Microsoft (Japanese Style Guide) et de l'aide japonaise de
     Windows et d'Office, sur la façon de citer un libellé de l'interface.
   - Le français et l'anglais citent par « » et “ ”, comme toute citation, et ne déclarent pas de marque.
   - La marque est écrite une fois par langue : la règle 8 du glossaire, que son amendement du lot 8 ajoute
     (décision 138, point 9), la dit pour le manuel et l'aide ; le fichier de la langue la déclare ; l'outil de l'aide
     et le vérificateur du lot (point 9) la lisent là, jamais en dur.
5. **Une seule source des faces japonaises du PDF du manuel.** Noto Sans JP 2.004, Regular et Bold, les deux fichiers
   entiers du paquet que lit la décision 139 (`@expo-google-fonts/noto-sans-jp` 0.4.4), copiés tels quels avec leur
   licence (SIL OFL 1.1) dans les polices des outils du manuel (`outils/polices/`), à côté d'Inter, quel que soit le
   sort du lot 3. Elles sont aussi la police de secours du code dans les trois PDF. Le rendu les reçoit par
   `@font-face` : aucune police du poste n'entre dans le PDF, rien n'est lu sur le réseau. L'aide, elle, s'appuie sur
   les polices du poste, comme l'interface (plan, III.F, point 5) : rien ne s'ajoute au paquet.
6. **Les textes tapés par les captures sont un fichier par langue**, `web/scripts/manuel/texts/<code>.json` (les textes
   tapés et les codes d'une langue), que `texts.ts` lit sur `MANUEL_LANG` ; une langue sans ce fichier, ou sans son
   fichier de l'interface, arrête le script.
   - **Ce que l'exemple porte se lit dans l'exemple**, jamais retapé : la flèche conforme de l'état cible se trouve par
     ses deux bouts, et son libellé doit égaler celui de la même flèche de l'exemple, lu par l'API dans la langue des
     captures ; une flèche introuvable, ou un autre libellé, arrête le script.
   - **Un texte de l'interface se lit sur son modèle** : le nom du fichier partagé sur `sharing.status_saved`, le modèle
     pris à la lettre, `{{file}}` la plus longue suite, `{{time}}` la plus courte ; un nom vide arrête le script.
   - **Les codes restent latins** : `KYUKA` pour l'exemple japonais (décision 145), `TARGET` et `BEFORE` pour l'état
     cible et le jalon, le code que l'hôte propose au petit projet des achats (décision 137) ; le préfixe des numéros
     des règles est une valeur du fichier de la langue (`CONGE` en français et en anglais, `KYUKA` en japonais).
   - Aucune bascule `FRENCH ?` ni code de langue écrit dans les scripts des captures ; les valeurs françaises et
     anglaises sont celles d'aujourd'hui, mot pour mot.
   - Les captures se prennent en mode Poste, dans les trois langues, avec les mêmes figures dans les trois manuels ; ce
     que le mode Serveur change, le manuel le dit en mots.
7. **La page d'aide de chaque langue est exigée dans les paquets, sur la valeur de la clé d'aide.** Une fonction de
   `build/help-pages.mjs`, appelée par `build/package.mjs`, ajoute à la liste des fichiers exigés :
   - la page de la langue par défaut, `wwwroot/aide/index.html` ;
   - la page anglaise, `wwwroot/aide/en/index.html`, celle qu'ouvre une langue sans clé (`HELP_URL_EN`) ;
   - la page de chaque autre valeur de `locale.help` lue dans la section `locale` des fichiers de langue de
     l'interface, `wwwroot/aide/<valeur>/index.html`, comme l'extrait la lit (`web/scripts/languageExtract.ts`).
   Un fichier de langue sans la clé n'ajoute rien ; tant que la clé japonaise vaut `en`, rien de japonais n'est exigé ;
   quand elle passe à `ja`, la page japonaise l'est, sans autre changement. Aucune liste de langues n'est écrite dans
   `build/` : la clé est la seule source.
8. **Les notices à trois sections.** `build/portable-readme.txt` et `build/server/server-readme.txt` ont chacune trois
   sections, le français, l'anglais et le japonais, dans cet ordre, séparées par la même ligne de 114 tirets :
   - chaque section garde chaque jeton `{{…}}` de la section française (`{{PRODUCT}}` et `{{VERSION}}` aujourd'hui), sa
     ligne `Get-FileHash`, à l'octet, et ses chemins `%LOCALAPPDATA%\…` ; aucune ne nomme une adresse `/ja/` ;
   - les résumés anglais reçoivent la vérification de la copie qui leur manque : l'empreinte SHA-256 publiée à côté du
     ZIP, à vérifier sous PowerShell, et la même ligne de commande ;
   - la section japonaise suit le résumé anglais, vérification comprise ; celle du Poste ne promet aucune page
     japonaise du site, et dit que l'application ouvre la page des versions et la galerie sans en dire la langue ;
   - les fichiers restent en UTF-8 sans BOM.
   Les trois sections sont celles des langues du manuel, nommées par l'essai des notices : ni le compte des langues de
   l'interface, ni celui des valeurs de la clé d'aide.
9. **La vérification de l'écriture du manuel japonais se fait hors du dépôt en 3.6.** Les contrôles de la décision 140
   lisent des fichiers de textes du dépôt ; le manuel est hors du dépôt, et l'aide est une page fabriquée. En 3.6, un
   vérificateur du lot, hors du dépôt, passe sur chaque chapitre japonais, avant chaque envoi au double contrôle et à
   l'assemblage du manuel, les règles lues dans le même glossaire (décision 138) et la marque du point 4 : une forme
   refusée hors de ses emplois d'un autre sens, une fin de phrase hors des fins admises, une marque de libellé collée
   à un kana ou à un idéogramme, un chemin dans une seule paire, un libellé marqué absent des trois fichiers
   gouvernés, le mot du calque sans le nom d'un calque devant lui, un renvoi à un titre introuvable ; il refuse un
   tiret cadratin, une source non recomposée, une fin de ligne CRLF, une section, une figure ou un ordre autres que
   ceux du français. Il lit la marque et le motif des renvois dans le fichier de la langue, jamais en dur. Chaque
   chapitre passe ensuite le double contrôle en deux tours, son rédacteur n'étant jamais un contrôleur. Des contrôles
   automatiques sur l'aide fabriquée, après la 3.6, vont au registre.
10. **La bascule de la clé d'aide.** `locale.help` de `ja.json` passe de `en` à `ja` au commit même où l'aide
    japonaise entre au dépôt, avec `ja` dans les langues de `web/src/test/help.test.ts` : jamais avant, pour que chaque
    lien mène à une page qui existe (décision 134). Au même commit, les deux libellés du menu Aide japonais perdent
    `（英語）` et `app.help_title` prend `（F1）` de pleine chasse ; `zh:app.help_title` reçoit `（F1）`, et son entrée
    dans la liste close de R2 (décision 140) tombe et se retire ; le chinois garde `（英语）`, son aide n'existant pas.
    Ces valeurs changent par un report dans les fichiers de langue, jamais par un fragment.

## Limites

- **La recherche de l'aide** cherche des suites de caractères, sans découper les mots japonais : un mot d'un seul
  caractère trouve beaucoup de sections. La demi-chasse n'y est pas repliée, pour garder la longueur.
- **Le manuel et l'aide japonais** sont écrits et contrôlés par des IA, sans relecture par une personne de langue
  maternelle, comme le glossaire (section « Limites »).
- **Aucune capture du mode Serveur**, dans aucune langue : le manuel dit la différence en mots. Au registre.
- **Les contrôles de la décision 140 ne lisent pas l'aide fabriquée** : en 3.6, le vérificateur du lot passe ces règles
  sur chaque chapitre (point 9). Au registre.

## Écarté

- **Des tables des langues dans le code des outils** (les textes de la page, du PDF, le mot « chapitre » et les
  manuels indexés par langue, comme aujourd'hui) : une langue de plus demanderait du code (décision 134).
- **Un lien unique vers « l'autre » langue** : avec trois langues, une page ne mènerait qu'à une seule des deux
  autres.
- **Une seconde feuille de style** pour une écriture : elle changerait les pages françaises et anglaises ; l'écriture
  sans italique et la liste des langues sont quelques règles de la même feuille.
- **La jonction des lignes sur le Markdown brut** : un titre suivi de son paragraphe sans ligne vide s'y souderait à
  lui ; la règle porte sur le HTML rendu.
- **Les faces japonaises lues dans la construction de l'interface** (décision 139), ou la copie seulement si le lot 3
  se retire : deux sources selon le sort d'un lot, une fabrication qui changerait de source sans le dire, et des
  essais des outils qui attendraient une construction.
- **Une police japonaise du poste dans le PDF** : le PDF changerait d'un poste à l'autre.
- **Un nom du PDF écrit en japonais** : en lettres latines, le nom passe partout (une archive, un courriel, une adresse
  du site) sans souci de codage ; le titre du document, lui, est en japonais.
- **Les libellés entre `「 」`, comme les autres citations** : un libellé se confondrait avec une valeur citée ou un
  texte de l'exemple, et l'essai des libellés cités ne saurait pas quoi chercher.
- **La marque écrite dans l'outil de l'aide ou dans le vérificateur** : deux sources de la même règle ; le fichier de
  la langue la déclare.
- **Les textes des captures dans les scripts** (`FRENCH ?`) : une langue de plus demanderait une bascule par texte.
  **Le libellé de la flèche conforme ou le nom du fichier partagé retapés** dans le fichier de la langue : deux sources
  d'un même texte, que l'exemple ou l'interface portent déjà.
- **Une liste des langues de l'aide écrite dans `build/`** : un fait tenu à deux endroits ; la clé d'aide le porte.
- **Une section de notice par langue de l'interface, ou par valeur de la clé d'aide** : une section est un texte à
  écrire et à contrôler, et le nombre des sections ne suit pas la clé.
- **Les contrôles de la décision 140 étendus à l'aide fabriquée en 3.6** : faire lire une page fabriquée par ces
  contrôles demanderait d'amender la décision 140, et rien ne le presse ; le vérificateur du lot passe les mêmes
  règles, lues dans le même glossaire.
- **Des captures du mode Serveur en japonais seul** : les trois manuels gardent les mêmes figures
  (`web/src/test/help.test.ts`).
- **La clé d'aide basculée avant l'aide japonaise** : une interface japonaise ouvrirait une page absente.

## Conséquences

- **Rien du cœur, de la base ni du format** ; aucune dépendance livrée, aucun appel hors de l'hôte. Les faces
  japonaises sont des fichiers des outils du manuel, hors du produit. Une 3.5 ouvre tout ce que la 3.6 écrit.
- **Le français et l'anglais** : sur les mêmes manuels, l'outil nouveau rend l'aide identique à l'octet et les deux PDF
  au même texte, page par page, couverture et pieds compris ; un banc d'identité le prouve, hors du dépôt.
- **Au dépôt** : l'aide fabriquée (`web/public/aide/`, puis `web/public/aide/ja/`), `web/public/aide/aide.js` aux mêmes
  octets que sa source, les textes des captures par langue (`web/scripts/manuel/texts/`), `build/help-pages.mjs` et les
  notices, une ligne de `PublicationRulesTests.cs`, les essais de l'aide. Les valeurs de la bascule (point 10) sont des
  reports dans les fichiers de langue. L'hôte sert `/aide/ja/` sans changement (`InterfaceCaching.cs`, règle par
  préfixe de `/aide/`).
- **Le chapitre nouveau du lot**, « Conduire une amélioration », est une ligne de `chapitres.json` et de chaque fichier
  de langue ; les ancres `#s1` à `#s11-5` ne bougent pas.
- **Une langue de l'aide de plus** : son fichier `outils/langues/<code>.json`, son manuel, son fichier des textes des
  captures, la valeur de `locale.help` dans son fichier de langue ; une section de notice seulement si elle est écrite
  et contrôlée. Aucune ligne de code.
- **Si le lot 8 part dans une version suivante** : `help.test.ts` reste sur le français et l'anglais, la clé japonaise
  reste `en`, les deux libellés du menu Aide gardent `（英語）`, les notices gardent leurs deux sections.

## Vérification

- Outils du manuel, hors du dépôt (`outils/essais/`, `python -I -X utf8 -m unittest`), sur un manuel d'essai de deux
  chapitres dans une langue d'essai, jamais sur le vrai manuel japonais : une langue ajoutée par un fichier donne sa
  page sans ligne de code ; un chapitre absent ou manquant, un fichier de langue sans manuel, un libellé marqué
  absent, une source non recomposée, un caractère absent des polices, un fichier de police absent arrêtent la
  fabrication ; la jonction des lignes entre deux caractères larges (paragraphe, légende, renvoi ; une espace si un
  côté est latin), un titre collé à son paragraphe qui reste un titre, le code gardé ; la touche bornée par les lettres
  latines ; le renvoi au motif de la langue ; la liste des langues ; un libellé trouvé dans les trois fichiers
  (`$t(app.name)`, variables, chemin `[A] > [B]` ; code et `「 」` non cherchés) ; l'écriture sans italique ; la date
  et la version lues dans `web/package.json` du dossier donné ; un sommaire qui dépasse la page 4 lu en entier ; le
  mot « chapitre » au modèle de la langue ; la sortie dans le dossier donné. Le banc d'identité, sans différence.
- Interface, depuis `web/` : `src/test/helpScript.test.ts` (le repli et sa longueur, le mot d'un caractère, l'extrait,
  l'entrée de chaque chapitre, l'ancre de chaque lien de langue, la touche d'une méthode de saisie),
  `src/test/help.test.ts` (mêmes ancres et mêmes captures dans chaque page, chaque page menant aux autres, chaque clé
  d'aide une langue dont l'aide est fabriquée), `src/app/help.test.tsx` (le menu et F1), `scripts/manuel/texts.test.ts`
  (un fichier par langue, les valeurs de la 3.5, les codes latins, le préfixe des règles, le nom du fichier partagé, la
  flèche conforme, aucun `FRENCH`), et le parcours `e2e/help.spec.ts` en mode Poste et en mode Serveur.
- `build/` : `notices.test.mjs` (trois sections nommées, la ligne de 114 tirets, les jetons, la ligne `Get-FileHash` à
  l'octet, les chemins, aucune adresse `/ja/`), `help-pages.test.mjs` (la page par défaut et l'anglaise toujours, la
  page de chaque autre valeur, rien pour un fichier sans clé, une valeur sans sa page nommée) ;
  `PublicationRulesTests` vérifie que `package.mjs` appelle la fonction.
- Après la bascule : `web/src/test/writingRules.test.ts` vert sans entrée dans la liste close de R2.
