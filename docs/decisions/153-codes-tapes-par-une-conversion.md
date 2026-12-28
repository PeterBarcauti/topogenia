<!-- 153-codes-tapes-par-une-conversion.md -->
<!-- What a code typed through a conversion becomes (3.6, lot 1): for a family of forms, never for one script; in the eight fields of a project code, typedCode folds the full width Latin letters alone, then capitals, filter and six at most, one shared hook useCodeTyping shows a composition unbounded and filters at its end, no maxLength, a line under the field when a typing keeps no letter; in the command bar « Relier par les codes », one pure function of the Application layer, CommandBarText.Folded, called before the core, folds before the first colon the full width forms, the ideographic space, the dashes and the arrow, the label kept as written, kana and ideographs never folded; what is set aside; what the lot 1 codes and verifies -->

# 153 - Ce qu'un code tapé par une conversion devient

Statut : acceptée le 07/12/2026 au lot 1 de la 3.6 (tâche 1.1), écrite avant le code du lot. Écrit la règle du plan de
la 3.6, gardé hors du dépôt (III.A, faits, lignes 465-470 et 487-488 ; A3, lignes 541-550 ; A5, lignes 562-568), sur les
mesures M4 et M5 de la vraie méthode de saisie (tâche 0.3 du lot 0, `lots/lot-0/mesures/ime-reel/rapport.md`, gardé hors
du dépôt, cité « rapport »). Suit la décision 134 (aucun code de langue dans un script) et la décision 152 (la garde, et
`useComposition`, qui fait suivre la composition à un champ). Ne récrit pas la décision 137, qui dit le code proposé
depuis le nom d'un projet (`PROC`).

## Contexte

- **Deux endroits où se tape un code.** Le code d'un projet, dans huit champs ; les codes des étapes, dans la barre
  « Relier par les codes » (Ctrl+K), une ligne par lien, `CODE1 > CODE2 : libellé`.
- **Le champ du code d'un projet.** `typedCode` (`web/src/features/project/files/pmapText.ts:8`) met en capitales, ne
  garde que A à Z et coupe à six, à chaque frappe. Sept champs y passent : nouveau projet (par `useCodeProposal`,
  `web/src/features/project/useCodeProposal.ts:45-47`), duplication (`files/DuplicateDialog.tsx:45`), ouverture d'un
  `.pmap` (`files/OpenPmapDialog.tsx:107`, `:170`), état cible (`files/TargetStateDialog.tsx:53`), jalon ouvert
  (`web/src/features/milestones/list/OpenMilestoneDialog.tsx:67`), import d'un paquet
  (`web/src/features/project/package/ImportPackageDialog.tsx:103`), collection (`files/collectionForm.ts:53`,
  `files/CollectionDialog.tsx:53`). Le huitième, la confirmation d'une suppression, met en capitales à chaque frappe
  sans passer par `typedCode` (`web/src/features/home/DeleteProjectDialog.tsx:47-49`). Les huit portent
  `maxLength={6}`. Un code a trois à six lettres A à Z, règle du cœur fermé (`src/Topogenia.Domain/Values/ProjectCode.cs:17-18` (non publié)),
  écrite une fois dans l'interface (`PROJECT_CODE`, `pmapText.ts:5` ; essai `web/src/test/singleDefinitions.test.ts:42-52`).
- **Mesuré, M4** (rapport:68-87) : les huit champs, tapés de quatre façons, 32 cas. La méthode compose partout la même
  chose : `かいぜん`, `かいぜんかつどう`, `ｋａｉｚｅｎｎ` (F9), `Ｋａｉｚｅｎ` (Maj sur la première lettre) (rapport:70).
  - Dans les sept champs, rien ne s'affiche à aucune touche et rien n'est gardé après Entrée : le filtre efface tout à
    chaque frappe (rapport:72), et la conversion recommence à chaque touche (rapport:33, :63).
  - Dans la confirmation d'une suppression, le texte se brouille, dépasse six caractères et n'égale jamais le code : la
    suppression ne peut pas être confirmée (rapport:74-83).
  - `maxLength` coupe ce que la méthode confirme, avant tout filtre : `ｋａｉｚｅｎｎ` devient `ｋａｉｚｅｎ` (rapport:41,
    :85).
- **Le repli de la recherche n'est pas celui d'un code.** L'interface et l'hôte replient un texte cherché par
  décomposition de compatibilité (`web/src/shared/text/fold.ts:23-30`, `src/Topogenia.Application/Search/SearchText.cs:176-181`,
  ADR 110) : les lettres de pleine chasse y deviennent A à Z, mais aussi toute autre forme de compatibilité (une
  lettre cerclée, un katakana de demi-chasse).
- **La barre « Relier par les codes ».** `ApplyCommandBarCommand.Execute` passe le texte au cœur
  (`src/Topogenia.Application/Flows/FlowCommands.cs:172`), dont l'analyseur ne connaît que `:` et `>`
  (`src/Topogenia.Domain/Flows/CommandLineParser.cs:49` (non publié), `:56`) ; c'est son seul appelant de production, ni l'import ni
  l'assistant n'y passent (plan, lignes 487-488). Le cœur met un code d'étape en capitales avant de le lire
  (`src/Topogenia.Domain/Values/ReadableCode.cs:88` (non publié)). Le cœur est fermé en 3.6 (plan, partie II).
- **Mesuré, M5** (rapport:89-107) : six lignes jouées (rapport:93-100). Les codes reçoivent 12 signes distincts hors
  ASCII : les lettres `Ｅ ｅ ｂ ｚ ｌ`, les chiffres `１ ２ ３ ４`, `＞`, `－` (U+FF0D) et l'espace idéographique ; le
  deux-points arrive en `：` (rapport:102). Pas vus avec cette méthode : `ー`, `→`, les tirets U+2010 à U+2015 et
  U+2212, que d'autres méthodes et le collage produisent (rapport:103). F9 donne des minuscules (`ｅ１`, rapport:104).
  Des lettres tapées sans Maj arrivent en kana (`え`, `い`, `め`) : ce ne sont pas des signes (rapport:105). Le geste 6
  de M2, `ｅ２＞ｅ４：はい`, est refusé (rapport:31, :40).
- **La phrase de l'aide** (rapport:111) : taper les codes la méthode éteinte, ou en tenant Maj sur chaque lettre.

## Décision

1. **Une règle de famille.** Ce qui se replie est une famille de formes, jamais une écriture : dans le champ du code,
   les lettres latines de pleine chasse ; dans la barre, les formes de pleine chasse des signes ASCII, l'espace
   idéographique, les tirets et la flèche. Elles viennent d'une méthode de saisie qui tape en pleine chasse, quelle que
   soit sa langue, ou d'un collage ; la méthode japonaise mesurée en est l'exemple (rapport:70, :102). Les kana, les
   idéogrammes et le hangul ne se replient jamais : ce sont les lettres d'une écriture, pas la forme d'un signe ASCII.
   Aucun code de langue (décision 134).

**Le champ du code d'un projet**

2. **`typedCode` replie les seules lettres latines de pleine chasse**, U+FF21 à U+FF3A et U+FF41 à U+FF5A, vers A à Z
   et a à z, puis met en capitales, ne garde que A à Z et coupe à six. Aucun repli général de compatibilité : `ⒶⒷⒸ`,
   `ｶｲｾﾞﾝ` (des katakana de demi-chasse) et `２０２６` ne donnent rien ; `ｋａｉｚｅｎｎ` et `Ｋａｉｚｅｎ` donnent
   `KAIZEN` ; `vis-2 ach` donne toujours `VISACH` (`web/src/features/project/projectRules.test.ts:42`). Le motif et le
   filtre restent écrits une fois, dans `pmapText.ts`.
3. **Un seul crochet, `useCodeTyping`** (nouveau, `web/src/features/project/files/useCodeTyping.ts`, à côté de
   `pmapText.ts`), pour les **huit** champs : nouveau projet, duplication, ouverture d'un `.pmap`, état cible, jalon
   ouvert, import d'un paquet, collection, confirmation d'une suppression. Il suit la composition par `useComposition`
   (décision 152, point 8) :
   - pendant une conversion, le champ montre ce qui se compose, sans borne ;
   - à la fin de la composition, le texte passe une fois par `typedCode` ;
   - hors conversion, chaque frappe passe par `typedCode`, comme aujourd'hui.
   La confirmation d'une suppression prend le crochet : elle cesse de mettre en capitales à chaque frappe
   (`DeleteProjectDialog.tsx:49`), et un code tapé en pleine chasse la confirme. Le nouveau projet le prend aussi et
   donne sa frappe à `useCodeProposal`, qui garde ses règles : un code tapé n'est jamais remplacé
   (`useCodeProposal.ts:18-22`) ; une composition commencée dans le champ compte comme une frappe, et la proposition
   en attente ne remplace jamais ce qui se compose.
4. **Aucun `maxLength`** sur les huit champs : il coupait le texte confirmé avant tout filtre (rapport:85). La borne de
   six reste dans `typedCode`, appliquée à la fin de la composition.
5. **La ligne sous le champ.** Quand une frappe ne laisse rien, une ligne sous le champ dit la règle : « Un code ne
   garde que les lettres A à Z. » (texte `project.code_letters`, fragments de la tâche 1.8). Une frappe est une touche
   hors conversion, ou le texte qu'une composition confirme ; elle ne laisse rien quand elle n'apporte aucune lettre
   que le repli ramène à A à Z (des kana, « 2026 », un tiret). Effacer n'est pas une frappe. La ligne tombe dès qu'une
   frappe garde une lettre. Elle est liée au champ pour un lecteur d'écran. Elle dit les lettres, pas la longueur : une
   septième lettre, coupée par la borne de six, ne la montre pas.
6. **L'essai des définitions uniques** (`singleDefinitions.test.ts:42-52`) est mis à jour : le motif et le filtre
   restent écrits une fois, dans `pmapText.ts` ; les huit champs prennent le crochet unique, et l'essai le vérifie pour
   chacun.

**La barre « Relier par les codes »**

7. **Une fonction pure de la couche Application**, `CommandBarText.Folded` (nouveau,
   `src/Topogenia.Application/Flows/CommandBarText.cs`), appelée par `ApplyCommandBarCommand.Execute`
   (`FlowCommands.cs:172`) avant le cœur, sur le texte entier. Un texte nul reste nul ; un texte tout ASCII revient
   inchangé. Un seul appelant, une seule grammaire : l'analyseur du cœur reste le seul (`CommandLineParser.cs:49`,
   `:56`).
8. **Pour chaque ligne, chacune pour elle-même** :
   - le premier deux-points, `:` ou `：` (U+FF1A), sépare le libellé, laissé tel qu'il est écrit ; le `：` qui sépare
     devient `:` ;
   - devant lui seulement : les formes de pleine chasse U+FF01 à U+FF5E deviennent leur forme ASCII (U+0021 à U+007E) ;
     l'espace idéographique U+3000 devient une espace ; le signe d'allongement U+30FC, les tirets U+2010 à U+2015 et le
     signe moins U+2212 deviennent `-` ; la flèche U+2192 devient `>` ;
   - une ligne sans deux-points est repliée entière.
   Le repli change un caractère pour un caractère : les lignes, leur nombre et leurs fins restent celles du texte, et
   le numéro d'une ligne refusée reste le sien.
9. **Les kana et les idéogrammes ne se replient jamais**, ni les katakana de demi-chasse (U+FF61 à U+FF9F, hors de la
   plage) : une ligne tapée en kana (`え３＞え４：はい`) est refusée par le cœur avec son message, sans lien (mesuré,
   rapport:97 et :105).
10. **Les minuscules repliées sont mises en capitales par le cœur** (`ReadableCode.cs:88`) : le repli ne change pas la
    casse, et `ｅ１＞ｅ３：はい` relie E1 à E3 avec le libellé `はい` (rapport:104).
11. **Les signes s'écrivent dans le code par leur échappement** `\uXXXX`, chacun nommé en commentaire par son nom
    Unicode : aucun caractère de pleine chasse ni tiret à deviner dans la source.
12. **Le registre.** Le repli est inscrit au registre par le lot 5 (tâche 5.8, `lots/lot-5/cadrage.md:210`, gardé hors
    du dépôt), pour entrer dans l'analyseur du cœur à sa prochaine ouverture ; ce lot n'y écrit rien.

## Limites

- **`typedCode` ne replie que les lettres latines de pleine chasse** : une autre forme d'une lettre (cerclée,
  mathématique) ne donne rien, et la ligne sous le champ le dit.
- **Des kana ne donnent jamais de code**, ni dans le champ ni dans la barre : la personne tape les codes la méthode
  éteinte, ou en tenant Maj (rapport:111) ; le manuel le dit (tâche 1.12).
- **Pendant une conversion**, le champ du code montre plus de six caractères ; la borne joue à la fin de la composition.
- **Mesuré avec une seule méthode** (rapport:18) : `ー`, `→` et les tirets n'ont pas été vus (rapport:103) ; la règle les
  replie, les essais le prouvent, la mesure non.
- **Le repli vit hors du cœur jusqu'à sa prochaine ouverture** : un autre appelant de l'analyseur ne replierait pas ; il
  n'en a qu'un aujourd'hui (plan, lignes 487-488).

## Écarté

- **Le repli de compatibilité (NFKC, ou la décomposition de la recherche)** : il change d'autres signes ; `ⒶⒷⒸ`
  deviendrait `ABC` dans un code, un katakana de demi-chasse sa forme de pleine chasse dans la barre (plan, lignes
  541-542). Le repli de la recherche (`fold.ts`, `SearchText.Fold`) reste à la recherche.
- **Filtrer pendant la composition** : rien ne s'affiche, et la conversion recommence à chaque touche (rapport:72,
  :63).
- **La borne `maxLength`** : elle coupe le texte confirmé avant tout filtre (rapport:85).
- **Translittérer les kana** : les kanji demandent un dictionnaire de lectures, les kana seuls donnent les particules
  (plan, lignes 557-558 ; décision 137, « Écarté ») ; une lettre tapée sans Maj devient un kana, faute de frappe que
  l'aide traite (rapport:105, :111).
- **Le repli dans le cœur** : le cœur est fermé en 3.6 (plan, partie II) ; le repli y entre à sa prochaine ouverture
  (point 12).
- **Un second analyseur** : deux grammaires à tenir d'accord (plan, lignes 566-567).
- **Replier le libellé** : c'est le texte de la personne ; `ｅ１＞ｅ３：ＯＫ` garde `ＯＫ`.

## Conséquences

- **Ce que le lot 1 code** (cadrage du lot 1, tâches 1.6 et 1.8) :
  - `pmapText.ts`, `useCodeTyping.ts`, les huit champs, `singleDefinitions.test.ts:42-52`, et un texte,
    `project.code_letters`, par les fragments `36-lot1-t8` en français, en anglais et en japonais le jour même, le
    japonais au double contrôle (tâche 1.8) ;
  - `CommandBarText.cs` et son appel dans `FlowCommands.cs:172` (tâche 1.6).
- **Les essais d'abord**, sur une famille : des compositions japonaises et chinoises simulées dans les huit champs
  (kana, pleine chasse, Maj), le français et l'anglais inchangés ; dans la barre, les 12 signes mesurés, les tirets, le
  signe d'allongement et la flèche, le premier deux-points, une ligne sans deux-points, les kana, un texte ASCII, un
  texte nul ; `ｅ１＞ｅ３：はい` qui relie E1 à E3 et `え３＞え４：はい` refusé sans lien, sur les deux moteurs.
- **Les témoins de mutation** (règles d'écriture) : un repli NFKC dans `typedCode`, `ⒶⒷⒸ` donne `ABC` et l'essai
  tombe ; le filtre joué pendant la composition, l'essai de la composition tombe ; `DeleteProjectDialog.tsx` sans le
  crochet, l'essai de la suppression tombe ; le repli appliqué au libellé, `ｅ１＞ｅ３：ＯＫ` perd son `ＯＫ` et l'essai
  du libellé tombe ; un repli NFKC dans la barre, un katakana de demi-chasse change et l'essai des kana tombe.
- **Le cœur ne change pas** : `CommandLineParser.cs`, `ReadableCode.cs`, `ProjectCode.cs` et
  `tests/Topogenia.Domain.Tests/Flows/CommandBarTests.cs` (non publié) restent tels quels. Ni route, ni contrat, ni droit, ni
  message de l'hôte nouveaux ; ni la base, ni le format.
- **`usePmapForm`** reste sous 80 lignes (`OpenPmapDialog.tsx:45-122`, 78 aujourd'hui) : le champ du code n'y ajoute
  rien, le crochet porte la composition.
- **Le manuel** français et anglais (tâche 1.12) : ce que le champ du code montre pendant une conversion, les lettres de
  pleine chasse lues, la ligne « Un code ne garde que les lettres A à Z », la barre qui lit les signes de pleine chasse
  devant le deux-points, le libellé tel qu'il est écrit, et la phrase de l'aide (rapport:111).
- **Le rejeu final sur la vraie méthode** (tâche 1.13) : les huit champs de quatre façons (`ｋａｉｚｅｎｎ` et
  `Ｋａｉｚｅｎ` donnent `KAIZEN` ; les kana ne gardent rien et la ligne s'affiche ; la suppression se confirme en
  pleine chasse) ; les six lignes de la barre (les lignes en pleine chasse relient, les lignes en kana sont refusées
  sans lien).

## Vérification

- Depuis `web/` : `npx vitest run src/features/project/projectRules.test.ts
  src/features/project/files/codeTyping.test.tsx src/test/singleDefinitions.test.ts`, puis la série entière de
  l'interface ; `npm run lint` et `npx tsc -b`.
- `dotnet test tests/Topogenia.Application.Tests --filter "FullyQualifiedName~CommandBarText|FullyQualifiedName~FlowCommands"` ;
  `dotnet test tests/Topogenia.Host.Tests --filter "FullyQualifiedName~CommandBarRoutesTests"`, sur les deux moteurs.
- Les témoins de mutation, gardés avec les pièces des tâches 1.6 et 1.8.
- L'automate sur la vraie méthode, à la fin du lot (tâche 1.13).
