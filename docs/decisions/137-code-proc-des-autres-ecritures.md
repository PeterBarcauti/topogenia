<!-- 137-code-proc-des-autres-ecritures.md -->
<!-- The neutral code PROC proposed for the name of a project written in another script (3.6, lot 1): a name whose letters A to Z give no code and that carries a letter the fold leaves outside A to Z receives PROC, made free by the rule of the trash called as it is; amends arbitration 8 of the lot 3 of the 3.4 (ADR 111 point 7) for every name with a letter left outside A to Z by the fold; RH and 2026 stay without a proposal -->

# 137 - Le code `PROC` pour un nom d'une autre écriture

Statut : acceptée le 06/12/2026 au lot 0 de la 3.6 (tâche 0.28), écrite avant le code du lot 1. Amende l'ADR 111
(point 7, arbitrage 8 du lot 3 de la 3.4) pour tout nom dont une lettre reste hors de A à Z après le repli : les autres
écritures et quelques lettres latines (`þ`, `ð`, `ə`, `ŋ`). Écrit la règle du plan de la 3.6, gardé hors
du dépôt (III.A, A4, lignes 551-561 ; VIII.1, ligne 3271 ; IV, ligne 2909).

## Contexte

- La règle de la 3.4 (`src/Topogenia.Application/Projects/ProjectCodeProposal.cs:28-61`, ADR 111 point 7) : le nom est
  replié par `SearchText.Fold` puis mis en capitales ; ses mots sont les suites de lettres A à Z (`:45-61`) ; une
  proposition de moins de trois lettres n'en est pas une (`:41`) : la personne tape le code (arbitrage 8, `:15`).
- Le repli décompose chaque caractère hors ASCII (NFKD) et ne retire que les accents U+0300 à U+036F
  (`src/Topogenia.Application/Search/SearchText.cs:176-181`) : les lettres latines de pleine chasse deviennent A à Z
  (`ＫＡＩＺＥＮ` donne `KAIZEN`) ; les kana, les idéogrammes, le cyrillique et le grec restent hors de A à Z.
- Un nom en japonais, en chinois, en russe, en ukrainien ou en grec ne donne donc aucun code, et l'essai l'attend
  (`tests/Topogenia.Application.Tests/Projects/ProjectCodeProposalTests.cs:38-45`, lignes `:39-41`). Un nom mêlé non
  plus : `IT資産管理` donne `IT`, `5S活動` donne `S`, `B2B受注` donne `BB` (plan l. 471-474, et relevé de l'audit du
  plan). La création attend un code tapé.
- La fonction a deux appelants : la route `POST /api/projects/code-proposal`
  (`src/Topogenia.Application/Projects/ProjectCodeQueries.cs:30-38`) et l'aperçu d'une collection, pour un élément qui
  ne porte pas de code (`src/Topogenia.Application/Exchange/PmapCollectionPreview.cs:70-71`). Le code proposé est
  ensuite rendu libre (`FreeProjectCodeQuery.FirstFreeAsync`, `ProjectCodeQueries.cs:58-71`) par la règle de la
  corbeille du cœur fermé, appelée telle quelle : le code, puis ses cinq premières lettres (toutes, s'il en a moins) suivies d'une
  lettre A à Z, puis ses quatre premières (toutes, s'il en a moins) suivies de deux lettres AA à ZZ (`Candidates`, `:48-58`,
  qui prend `code[..Math.Min(code.Length, 5)]`, puis `TrashCodePrefix`, `:42-46`, de quatre lettres au plus) (`src/Topogenia.Domain/Projects/ProjectCodeRules.cs:28-60` (non publié)).
- L'interface demande la proposition par `useCodeProposal` (`web/src/features/project/useCodeProposal.ts:33`), qui ne
  remplace jamais un code tapé et laisse le champ vide sur un refus ou sans proposition (`:18-22`, `:34-37`).
  L'ouverture d'un fichier ne demande rien : elle prend le code du fichier
  (`web/src/features/project/files/OpenPmapDialog.tsx:65-66`), et un tableur converti n'en porte pas
  (`web/src/features/project/files/tableImport.ts:372`).
- Un code reste de trois à six lettres A à Z, règle du cœur fermé (`src/Topogenia.Domain/Values/ProjectCode.cs:17` (non publié)).

## Décision

1. **Quand.** `ProjectCodeProposal.FromName` rend `PROC` quand la règle de la 3.4 ne donne aucun code (moins de trois
   lettres A à Z au bout de la règle) **et** que le nom porte au moins une lettre que le repli laisse hors de A à Z : une
   lettre au sens d'Unicode (catégorie « lettre »), lue dans le nom replié **puis mis en capitales** : la
   chaîne même dont la règle de la 3.4 tire ses mots, `SearchText.Fold(nom).ToUpperInvariant()`. La lettre se lit donc
   après le repli et après la mise en capitales, jamais avant : les capitales font de `r` et `h` les lettres `R` et `H`,
   dans A à Z, si bien que « rh » se comporte comme « RH » et ne reçoit pas `PROC`. La borne est la règle du repli, non
   l'écriture du nom : elle vaut pour tout nom dont une lettre reste hors de A à Z après le repli, ce qui comprend les
   autres écritures et quelques lettres latines (`þ`, `ð`, `ə`, `ŋ`). Le japonais, le chinois, le russe,
   l'ukrainien, le grec, et les noms mêlés (`IT資産管理`, `5S活動`, `B2B受注`) reçoivent `PROC`. La règle regarde les
   lettres du nom, jamais la langue de l'interface ni celle du projet.
2. **Ce qui ne change pas.** Un nom dont la règle donne un code le garde (`発注 Achats` donne `ACHATS`,
   `ProjectCodeProposalTests.cs:42-43`). Un nom sans autre lettre que A à Z reste sous l'arbitrage 8, qu'il soit écrit en
   capitales ou en minuscules : « RH », « rh », « A », « 2026 », un nom vide ou fait de signes restent sans proposition, et la personne tape le code.
3. **Libre par la règle existante.** `PROC` passe par `FreeProjectCodeQuery.FirstFreeAsync` comme toute proposition.
   Le code a quatre lettres, moins que les cinq que la règle garde : elle les garde donc toutes, et la suite que le code
   produit, vérifiée dans `ProjectCodeRules.cs:48-58`, est `PROC` s'il est libre, puis `PROCA` à `PROCZ` (`PROC` et une
   lettre, 26 codes de cinq lettres), puis `PROCAA` à `PROCZZ` (`PROC` et deux lettres, 676 codes de six lettres), soit
   1 + 26 + 676 = 703 codes. La règle n'est ni réécrite ni complétée : sa formule générale et cette suite disent la même
   chose, et les 703 codes sont tous distincts, une série de cinq lettres et une de six ne se recoupant pas (pour un code
   de cinq ou six lettres, comme `ACHATS`, les deux séries se recoupent en partie). La suite se lit parmi les projets vivants, la corbeille et,
   dans une collection, les codes déjà proposés plus haut (ADR 114, point 6). La règle de la corbeille est appelée,
   jamais réécrite.
4. **Les appelants suivent sans code nouveau** : la route de proposition et l'aperçu d'une collection. L'ouverture d'un
   fichier qui ne porte pas de code (un `.pmap` sans code, un tableur, un Mermaid) demande la même proposition, sur le
   nom lu, par `useCodeProposal`, avec ses règles : un code tapé n'est jamais remplacé. **Le nom lu** est le nom que le
   code de la 3.5 donne au calcul, dans cet ordre : (1) le nom du projet porté par le contenu, `project.name`, lu par
   `headerOf` (`web/src/features/project/files/pmapText.ts:34`, rangé dans le champ du nom par
   `OpenPmapDialog.tsx:50` et `:66-67`) ; (2) à défaut, pour un tableur ou un Mermaid, le nom du fichier sans son
   extension (`baseOf`, `fileConversion.ts:17`, `:25-27`), que le convertisseur écrit lui-même dans `project.name` du
   contenu converti (`tableImport.ts:372`, `mermaidImport.ts:442`) ; (3) si ce nom est vide, le texte
   `files.table.default_project` (« Processus importé » en français). Le nom du fichier n'est donc lu qu'en dernier
   recours et toujours à travers le contenu converti ; il n'est jamais lu sur le disque à part. Un `.pmap` sans nom de
   projet n'a pas de nom lu, donc pas de proposition.
5. **Où vit `PROC`** : une constante de `ProjectCodeProposal`, dans la couche Application. Ce n'est pas un texte de
   l'interface : il ne se traduit pas et il est le même dans toutes les langues. La personne le retape comme toute
   proposition.

## Écarté

- **Translittérer le nom** : les kanji demandent un dictionnaire de lectures, livré et tenu ; les kana seuls donnent les
  particules (plan l. 557-558 ; IV, l. 2909).
- **Garder la 3.4, sans proposition** : tout nom écrit sans lettre latine attend un code tapé, et une collection de
  modèles japonais arrive sans code ; dans la version faite pour le marché japonais, c'est le cas courant.
- **Une table des écritures** (les plages d'Unicode du latin, des kana, des idéogrammes) : .NET ne donne pas l'écriture
  d'un caractère ; il faudrait des plages écrites dans le code, une règle par écriture au lieu d'une règle de famille.
- **Un code par écriture ou par langue** (`JPN`, `ZHO`) : un cas de langue dans le code (plan I.1, l. 319-321), et
  l'écriture du nom ne dit rien du processus.
- **`PROC` pour les noms latins courts** (« RH », « 2026 ») : l'arbitrage 8, décidé en 3.4, n'est amendé que là où la
  règle ne sait pas lire le nom ; un nom latin court se complète de ses propres lettres.
- **Un autre mot neutre** (`PROJ`, `NEW`, `XXX`) : `PROC` dit ce que décrit un projet, un processus, et se lit ainsi
  dans la plupart des langues de l'interface en écriture latine (process, processus, proceso, processo, proces) ; ses
  quatre lettres laissent à la règle de la corbeille ses 703 codes, sans dépasser six lettres.

## Conséquences

- `ProjectCodeProposalTests.cs:38-45` est retouché avec le lot 1, son nom avec lui : `発注`, `Закупки` et `Αγορές`
  attendent `PROC` (`:39-41`), les deux noms mêlés gardent `ACHATS` (`:42-43`) ; s'y ajoutent `IT資産管理`, `5S活動`,
  `B2B受注` (`PROC`), et « RH », « rh » et « 2026 » toujours sans proposition. Comportement changé par la décision, pas essai
  affaibli.
- Une lettre latine que le repli ne ramène pas à A à Z (`þ`, `ð`, `ə`, `ŋ`) entre dans la règle comme une lettre hors de A à Z : « Þú »
  reçoit `PROC` au lieu de rien. Limite assumée : la création n'est jamais bloquée, et la personne retape le code.
- Des projets écrits en japonais portent `PROC`, `PROCA`, `PROCB`... : lisibles, peu parlants ; les manuels invitent à
  retaper le code.
- Les noms latins qui commencent par « Proc » (« Processus » donne `PROCES`) partagent la série : la recherche du code
  libre saute les codes pris. Au-delà des 703 codes de la série, la règle de la corbeille refuse
  (`PROJET_CODES_CORBEILLE_EPUISES`, `src/Topogenia.Application/Projects/ProjectCodeErrors.cs:26-39`) et le champ reste
  vide, comme aujourd'hui pour toute proposition épuisée.
- La route répond le code libre de la série là où elle répondait `{ "code": null }` ; sa forme, son droit
  (administrateur) et ses bornes ne changent pas, ni le contrat.
- Le cœur, la base et le format ne changent pas.

## Vérification

- `dotnet test tests/Topogenia.Application.Tests --filter "FullyQualifiedName~ProjectCodeProposal"`.
- Lot 1 : l'aperçu d'une collection (deux éléments japonais sans code reçoivent `PROC` puis `PROCA`) et l'ouverture d'un
  fichier sans code dans l'interface (le code proposé s'affiche, un code tapé reste).
