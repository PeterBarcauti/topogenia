<!-- 134-propriete-d-une-langue.md -->
<!-- A property of a language is data, never a line of code (3.6, lot 0): it lives in the section `locale` of each of the eighteen language files, which marks it as not translated, or in the table of the languages of the host; a flat string, a list with one separator, the absence with one word, never an array nor an empty value; the tests that hold it; read by the texts loaded or by the extract of the virtual module, never by a code of a language written -->

# 134 - Une propriété d'une langue est une donnée

Statut : acceptée le 06/12/2026 au lot 0 de la 3.6 (tâche 0.28), écrite avant le code du lot 1. Écrit la règle du plan
de la 3.6, gardé hors du dépôt (I.2, lignes 345-362 ; VIII.1, ligne 3270 ; VII, ligne 3256). Prolonge l'ADR 057 (un
fichier par langue) et l'ADR 083 (une langue est un fichier et une ligne de la configuration, aucune liste dans le code).

## Contexte

- La 3.6 attache des propriétés à une langue : le codage attendu d'un fichier de texte (Shift_JIS pour le japonais,
  plan III.C, l. 1029-1031), la façon d'écrire la langue dans un PDF (III.B, l. 822-824), les synonymes d'en-têtes d'un
  tableur et les unités de durée (III.C, C2, l. 1110-1114), la langue de l'aide fabriquée et celle du site (III.F,
  l. 1578-1601), l'ordre des cases d'un cartouche (III.H, l. 2069-2072).
- L'interface n'écrit le code d'aucune langue : `web/src/test/languages.test.ts:47-52` refuse, dans tout script hors des
  essais, une chaîne égale au nom d'un fichier de `locales/`, sauf `DEFAULT_LANGUAGE` (`web/src/shared/i18n/i18n.ts:12`).
  Une table indexée par code de langue y tombe (plan, partie 0, l. 55).
- Les dix-huit fichiers ont les mêmes clés : `languages.test.ts:54-81` lit chaque feuille par son chemin (`:55-56`), un
  tableau compris, rangé par ses indices ; un tableau dont la longueur change d'une langue à l'autre donne une clé
  manquante ou inconnue (`:74`, `:78`). Une clé finie par une forme du pluriel y est lue comme un pluriel (`:61-63`).
- « Aucune valeur vide » ne lit que le français et l'anglais (`web/src/shared/i18n/i18n.test.ts:37-40`). Relevé sur les
  sources de la 3.5.0 : aucune valeur vide ni aucun tableau dans les dix-huit fichiers.
- Le dépôt n'a aucun moyen de dire qu'une clé ne se traduit pas ; aucune valeur des fichiers n'est un code de langue.
- Deux lectures existent.
  - Par les textes chargés : `loadLanguage` lit le fichier d'une langue quand elle est montrée la première fois
    (`i18n.ts:60-64`), `shownTexts` donne les textes d'une autre langue que celle de l'interface
    (`web/src/features/map/state/shownTexts.ts:26-33`). Une clé absente prend la valeur française, langue de secours
    (`i18n.ts:53`), et `fr-CA` ou `ja-JP` n'ont aucun paquet de textes (plan III.F, l. 1596-1598).
  - Synchrone : l'extrait que le greffon de `web/vite.config.ts` tirera des dix-huit fichiers à la construction, en
    module virtuel, rien n'étant écrit dans `web/src` (plan III.C, C2, l. 1110-1114).
- L'hôte a sa table des langues, `LanguageOptions` (`src/Topogenia.Host/Composition/ProductOptions.cs:82-117`) : les
  dix-huit codes (`:88-89`) et le nom du premier couloir dans chacune (`:94-100`).
- Le nom du produit n'est admis qu'une fois par fichier de langue
  (`tests/Topogenia.Architecture.Tests/QualityRulesTests.cs:210-220`) ; le français a ses mots bannis et sa forme
  impersonnelle (`i18n.test.ts:42-49`).

## Décision

1. **Une propriété d'une langue est une donnée, jamais une ligne de code.** Une langue de plus ne demande aucune règle de
   code : ses propriétés sont des valeurs de son fichier.
2. **Où elle vit.**
   - Lue par l'interface : dans le fichier de textes de la langue (`web/src/shared/i18n/locales/<code>.json`), sous la
     section de premier niveau **`locale`**, présente dans les dix-huit fichiers avec les mêmes clés. Les clés s'y rangent
     par sujet (`locale.<clé>` ou `locale.<groupe>.<clé>`) ; leur nom est fixé par le lot qui les ajoute.
   - Lue par l'hôte : une ligne de sa table des langues, `LanguageOptions`, sur le modèle du nom du premier couloir.
   - Jamais aux deux endroits : un fait, une source.
3. **La marque « non traduisible » est la section elle-même.** Tout ce qui est sous `locale` est une donnée de la langue,
   jamais traduite du français : sa valeur dans chacune des dix-huit langues est fixée par le lot qui ajoute la clé, sur
   une source (une norme, un usage public attesté, la liste des aides fabriquées), et recopiée telle quelle par la
   traduction des autres langues. Hors de `locale`, tout est texte à traduire. Une valeur faite de mots d'une langue (des
   synonymes d'en-têtes, des unités) suit en plus les règles des textes de cette langue (glossaire, contrôle) ; une valeur
   technique (un codage, un code de langue, un identifiant) n'en relève pas.
4. **Une chaîne plate, jamais un tableau ni une valeur vide.**
   - La forme de toute feuille sous `locale` : soit `none` seul, soit un ou plusieurs éléments non vides séparés par `|`.
     Un seul élément s'écrit sans barre (`Shift_JIS`), deux éléments avec une barre (`en|ja`) : une chaîne sans barre est
     donc admise.
   - Une valeur : une chaîne, sans espace à ses bords ; c'est la liste d'un seul élément.
   - Une liste de plusieurs éléments : ses éléments dans une seule chaîne, séparés par `|` (barre verticale, U+007C), sans
     élément vide ni espace autour d'un séparateur ; un élément ne contient pas `|`.
   - L'absence : le mot `none`, le même pour toute clé et dans toute langue, jamais une chaîne vide.
   - Ni variable (`{{...}}`), ni renvoi (`$t(...)`), ni le nom du produit ; dans `fr.json`, ni mot banni ni tutoiement,
     comme tout texte du fichier.
   - Un nom de clé ne finit pas par une forme du pluriel (`_zero`, `_one`, `_two`, `_few`, `_many`, `_other`).
5. **La lecture.**
   - Par défaut, par les textes d'une langue déjà en place : `t('locale.<clé>')` dans la langue de l'interface, ou
     `shownTexts(language)` pour une autre langue (une carte montrée dans sa langue, une sortie). Elle convient quand la
     valeur de la langue par défaut est un repli juste pour une langue sans fichier.
   - Par l'extrait du module virtuel (C2) quand la lecture doit être immédiate, sans attendre le chargement d'une langue
     (l'aide ouverte dans le geste de la personne, la reconnaissance d'un tableau importé), ou quand le repli français
     serait faux (l'aide, le site). L'extrait est une table dont la clé est le code court de la langue, qui est aussi le nom de son
     fichier sans `.json` (`ja` pour `ja.json`, `fr` pour `fr.json` : la clé que `i18n.ts:16` tire du chemin, `$1` de
     `(.+).json`) ; il n'existe aucune clé `ja.json`. La lecture calcule la clé de la langue demandée par
     `language.toLowerCase().split('-')[0]` (comme `i18n.ts:31`) : `ja-JP` et `JA` lisent `ja`, `fr-CA` lit `fr`. Une
     langue dont ce code n'est pas une clé de l'extrait est une langue sans fichier : elle reçoit le repli explicite de sa
     propriété (la liste ci-dessous), que le lecteur nomme sans écrire de code de langue. La liste des clés extraites est
     une constante de `web/src`.
   - **Une langue sans fichier : le repli de chaque propriété**, une ligne par propriété, sans jamais supposer une langue.
     - Codage attendu d'un fichier de texte : UTF-8 seul ; aucun autre codage n'est essayé ni supposé.
     - Langue de l'aide : les adresses anglaises entières, `HELP_URL_EN` (`web/src/app/help.ts:10`), une adresse et non un
       code de langue.
     - Langue du site : les adresses anglaises du site d'aujourd'hui (`web/src/app/siteLinks.ts`), écrites entières.
     - Synonymes d'en-têtes d'un tableur : la table commune seule, aucun alias d'une langue.
     - Unités de durée : la table commune seule, aucune unité d'une langue.
     - Écriture de la langue dans un PDF : le texte reste dessiné en image, comme le chinois en 3.6 ; aucune police ni
       aucun répertoire de caractères n'est supposé.
     - Ordre des cases du cartouche : l'ordre de base, rédigé, vérifié, approuvé, puis la date et le dernier jalon ; aucun
       ordre propre à une langue n'est supposé.
     - Une propriété que la 3.6 ajoute plus tard à `locale` écrit son repli dans la décision ou le fragment de son lot, sur
       la même forme ; sans repli écrit, l'essai de sens de sa clé est rouge. L'extrait porte aussi des textes (libellés des colonnes,
     mots des types) : ils restent hors de `locale` et se traduisent.
   - Jamais : un code de langue écrit dans un script (`=== 'ja'`, `?? 'en'`), une table indexée par langue, une propriété
     déduite d'un texte par une règle propre à une langue (une correction s'écrit pour une famille d'écritures, plan I.1,
     l. 319-321).
6. **Les essais qui la gardent.**
   - Inchangés : `languages.test.ts:47-52` (aucun code de langue dans un script), `languages.test.ts:54-81` (la même clé
     dans les dix-huit fichiers), `web/src/test/translationKeys.test.ts:49-57` (toute clé nommée par un script existe dans
     chaque fichier).
   - Nouveau, dans `languages.test.ts` : dans chacun des dix-huit fichiers, aucun tableau ; sous `locale`, chaque feuille
     est une chaîne non vide : `none` seul, ou un ou plusieurs éléments non vides séparés par `|` (un seul élément sans
     barre, `Shift_JIS` ; deux avec une barre, `en|ja`), sans espace en bord, sans `{{` ni
     `$t(`, et aucun nom de clé ne finit par une forme du pluriel. Son détecteur est prouvé sur des exemples fautifs (un
     tableau, une valeur vide, un élément vide, une variable) et sur les deux formes admises (un élément, deux éléments), comme `:91-96`.
   - Étendu : « aucune valeur vide » (`i18n.test.ts:37-40`) lit les dix-huit fichiers, toutes les clés.
   - Chaque clé a de plus l'essai de son sens, écrit par le lot qui l'ajoute : par exemple, la langue de l'aide est une
     langue dont l'aide est fabriquée (`web/src/test/help.test.ts:13-17`) ; un codage est un nom que `TextDecoder`
     accepte.
   - L'essai de forme et l'extension entrent avec la première clé de `locale`.

## Écarté

- **Une table dans le code** (un objet indexé par code de langue, une condition sur la langue) :
  `languages.test.ts:47-52` la refuse (plan, partie 0, l. 55), et une langue de plus demanderait du code.
- **Un tableau JSON** : sa longueur, variable d'une langue à l'autre, fait tomber `languages.test.ts:72-80`, et sa
  lecture par `t()` rend un message d'erreur au lieu d'une valeur (plan I.2, l. 352-354).
- **Une chaîne vide pour l'absence** : elle ne se distingue pas d'un oubli, et « aucune valeur vide » la refuse.
- **Un second fichier par langue** (`ja.data.json`) : le motif unique qui lit `locales/` (`i18n.ts:16`) en ferait une
  langue, et `languages.test.ts:38-45` exige que les langues soient exactement les fichiers.
- **Un suffixe dans le nom de la clé, ou une liste des clés techniques tenue à part** : deux endroits à tenir d'accord ;
  la section se voit dans le fichier même, là où travaille qui traduit.
- **La langue de secours de la bibliothèque de textes** pour une langue absente de l'extrait : elle rend la valeur
  française (`i18n.ts:53`), fausse pour l'aide et le site (plan III.F, l. 1585-1587).
- **Lire l'aide et le site dans les textes chargés** : `fr-CA` et `ja-JP` n'ont aucun paquet de textes, et `fr-CA`
  ouvrirait l'aide anglaise (plan III.F, l. 1596-1599).

## Conséquences

- Chaque propriété de la 3.6 s'écrit sous `locale`, avec sa valeur pour les dix-huit langues et l'essai de son sens : le
  codage d'un fichier de texte (III.C, C1), la langue de l'aide et celle du site (III.F ; dans `ja.json`, chaque valeur change pour
  elle seule : celle de l'aide reste `en` tant que l'aide japonaise n'est pas fabriquée, celle du site reste `en` tant
  que `/ja/` n'est pas en ligne ; l'une passe à `ja` sans attendre l'autre, et chaque lien mène toujours à une page qui
  existe), les synonymes et les unités
  (III.C, C2), l'écriture d'une langue dans un PDF (III.B, B5), l'ordre des cases du cartouche (III.H).
- Les fragments d'une tâche (`web/src/shared/i18n/fragments/`) ne portent que le français, l'anglais et le japonais : la
  valeur des quinze autres langues est donnée par la tâche qui ajoute la clé, en même temps, et recopiée sans traduction.
  Tant qu'elle manque, l'essai des clés est rouge sur elle, comme sur un texte non traduit.
- Une langue ajoutée par la seule configuration, sans fichier, reçoit par les textes chargés les valeurs françaises,
  comme ses textes, et par l'extrait le repli explicite de chaque propriété (point 5, « Une langue sans fichier »), jamais
  une langue supposée.
- La table des langues de l'hôte reste pour ce que l'hôte lit. Son précédent, le nom du premier couloir
  (`ProductOptions.cs:94-100`), répète la valeur de `map.new_lane` de chaque fichier pour un couloir numéroté 1, sans
  essai qui les tienne égales : relevé, laissé tel quel ; une propriété nouvelle ne s'écrit jamais aux deux endroits.
- Ni le format, ni la base, ni un schéma ne changent : les fichiers de langue sont des sources de l'interface.

## Vérification

- Depuis `web/` : `npx vitest run src/test/languages.test.ts src/shared/i18n/i18n.test.ts src/test/translationKeys.test.ts`.
- L'essai de sens de chaque clé, avec le lot qui l'ajoute.
