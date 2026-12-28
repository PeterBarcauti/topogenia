<!-- 152-garde-des-touches-d-une-methode-de-saisie.md -->
<!-- The guard of the keys an input method takes (3.6, lot 1): for a family of input methods that compose, never for one language, one guard in keyboard.ts, after the watchers and before everything else, stops a key taken by a composition (isComposing, or the code 229) without cancelling its default action, sets aside both releases of a taken press by its physical code, forgets the note at a new press out of conversion and when the window loses the focus; an open composition keeps its keys; the Escape watcher follows the physical key; the four local guards removed, one test of the interface keeps the reading in keyboard.ts; the keys of the input method and of composition without shortcut; the fields that rewrite, filter or split what is typed follow the composition by one shared hook, useComposition; the token fields never split during a conversion and split at the ideographic and full width separators, the tools field writes nothing then (F-256 and its witness « typing written »), the reading of a saved text unchanged; the Space of the ready field of decision 135 the one exception; what is set aside; amendment 2, extending point 8: a composition dropped with no end closed by the next input of no composition after the focus back, no gesture of a token field while a conversion is open, Escape out of the proposals left to the one guard -->

# 152 - La garde des touches prises par une méthode de saisie, et les champs qui suivent la composition

Statut : acceptée le 07/12/2026 au lot 1 de la 3.6 (tâche 1.1), écrite avant le code du lot ; **amendée le 19/12/2026 à
la tâche 1.10**, avant son code (« Amendements », 1), puis à ses reprises r2 et r2 bis (« Amendements », 2). Écrit la
règle du plan de la 3.6, gardé hors du dépôt (III.A, faits, lignes 456-488 ; A1, lignes 491-509 ; F-256, lignes
605-632), avec les précisions de la mesure sur la vraie méthode de saisie (tâche 0.3 du lot 0,
`lots/lot-0/mesures/ime-reel/rapport.md`, gardé hors du dépôt, cité « rapport » ; les événements reçus par la page,
`resultats.json` du même dossier, cité « résultats »). Suit la décision 134 (aucun code de langue dans un script). Ne
récrit ni la décision 135 ni la 137 : elle tient ce que la 135 dit d'une composition ouverte (point 5) et de l'Espace du
champ prêt (point 9), et renvoie à la 137 pour `PROC`. La décision 153 dit ce que deviennent les codes tapés par une
conversion.

## Contexte

- **Une famille de méthodes de saisie.** Le japonais, le chinois et le coréen se tapent par une méthode de saisie qui
  compose un texte dans le champ qui a le focus, puis le convertit ou le valide. Pendant la composition, la méthode
  tient des touches : Espace convertit, Entrée confirme, Échap abandonne, Retour arrière et les flèches travaillent dans
  la composition. La 3.6 corrige pour la famille, jamais pour une langue (plan I.1, lignes 319-321). Le japonais en est
  l'exemple mesuré, avec la méthode de Microsoft, dans Edge, sous Windows (rapport:18) ; le chinois et le coréen, qui
  ouvrent eux aussi une composition (UI Events du W3C, section 3.6), sont couverts par le même code et joués par la
  simulation, sans mesure.
- **Un seul gestionnaire de touches.** `web/src/shared/keyboard/keyboard.ts` écoute la fenêtre en phase de capture,
  avant tout autre écouteur (`:119-129`). Son `dispatch` (`:81-100`) sert ses veilleurs, puis les raccourcis globaux
  (Ctrl+S), puis laisse au champ ce qui est tapé dans un champ (`:93`), puis sert le calque modal, le panneau et le
  canevas ; une touche servie est arrêtée, action par défaut comprise (`stop`, `:62-65`). Le seul veilleur est celui
  d'Échap pendant une présentation (`web/src/features/map/presenter/escapeKey.ts:96-101`) : il tient l'état réel de la
  touche pour ne rendre au navigateur le verrou du plein écran qu'une fois la touche relâchée (`:40-49`), et ne lit que
  le nom de la touche (`:97`).
- **Quatre gardes locales, une vingtaine de champs sans garde.** Quatre gestionnaires lisent `isComposing` :
  `web/src/features/assistant/panel/Composer.tsx:130`, `web/src/features/map/presenter/PresenterComment.tsx:155-156`,
  `web/src/features/map/search/SearchPanel.tsx:121`, `web/src/features/map/canvas/useCanvasKeys.ts:94`. Le nom d'une
  étape ou d'un couloir, les dialogues, les menus, la barre « Relier par les codes », la fiche et les autres champs
  relevés n'en lisent pas (plan, lignes 459-464).
- **Ce que Windows envoie**, relevé sur tous les morceaux tapés (rapport:51-60) ; la simulation du 05/12 jouait une
  autre suite (famille `windows`, `web/e2e/support/ime.ts:7-14`), d'où une quatrième famille au lot 1 (rapport:66) :
  - une touche prise par la méthode (lettre, chiffre, signe, Maj, F9) descend en « Process », code 229, puis remonte
    **deux fois**, « Process » 229 puis son vrai nom, au même `code` (rapport:55 ; résultats, lignes 319-328 et
    361-380) ; l'Espace qui convertit de même (rapport:56) ;
  - l'Entrée qui confirme descend en « Process » 229 et ne remonte qu'en « Process » 229, jamais en « Enter », 20 cas
    sur 20 (rapport:57 ; résultats, lignes 986-1037) ;
  - l'Échap qui abandonne descend en « Process » 229, puis remonte en « Process » 229 et en « Escape » 27, tous deux
    hors conversion (rapport:58 ; résultats, lignes 2511-2572) ;
  - l'Échap qui suit une Espace ne ferme pas la conversion : le texte revient vers sa lecture (rapport:59, geste 7,
    rapport:32) ;
  - Entrée et Échap sans conversion arrivent comme sur tout clavier (rapport:60 ; résultats, lignes 1954-1973).
- **`isComposing` ne suffit pas.** La première touche d'une composition descend avant son début, « Process » 229,
  `isComposing` faux (résultats, lignes 319-328). Dans un champ qui réécrit sa valeur à chaque frappe, la conversion
  recommence à chaque touche et les touches arrivent `isComposing` faux : seul le 229 les signale (rapport:63 et :124).
  Safari termine la conversion d'abord, puis envoie la touche sous son nom, 229, `isComposing` faux
  (`web/e2e/support/ime.ts:12`). Une fois, la première touche n'a donné aucun événement de touche, seulement le début
  de la composition (rapport:64).
- **Les touches de la méthode arrivent à la page sous leur nom** (« KanjiMode », « Hankaku », rapport:192-196) ;
  `chordOf` en fait un accord (`keyboard.ts:25-34`) : seules les touches de `MODIFIERS` n'en ont pas (`:17`, `:26`).
- **Les champs qui réécrivent, filtrent ou découpent ce qui est tapé.** Les champs du code filtrent à chaque frappe, et
  rien ne s'affiche pendant une conversion (rapport:72) ; la confirmation d'une suppression met en capitales à chaque
  frappe, et le texte se brouille (rapport:74-81) : la décision 153 les règle. Les deux champs à jetons découpent à
  chaque frappe, à la virgule, au point-virgule et au retour à la ligne (`web/src/features/sheet/model/tools.ts:43-46`,
  `ruleIds.ts:86-89`), et le champ des outils écrit la fiche à chaque frappe
  (`web/src/features/sheet/form/ToolsField.tsx:50-59`).
- **F-256, un piège** (registre, `docs/a-peaufiner.md:277` (non publié) ; plan, lignes 605-632). Le champ des outils relit ses
  pastilles dans le texte du champ, moins le dernier outil quand il égale la frappe en cours (`ToolsField.tsx:48`,
  `tools.ts:49-53`) : retaper `Excel` sur un `Excel` posé écrit `Excel, Excel`. Dédoublonner à la seule écriture ferait
  tomber la pastille et, au Retour arrière, écrirait `Exce` à la place de l'outil posé (plan, lignes 608-611). Une
  frappe écrite pendant une composition qui porte deux outils serait recoupée par la relecture à chaque frappe
  (`わーど,えくせる`, plan, lignes 626-628).
- **La relecture d'un texte enregistré** coupe à la virgule, au point-virgule et au retour à la ligne
  (`web/src/features/sheet/model/draft.ts:142-144`), comme le cœur, qui en tire les outils proposés sur la carte
  (`src/Topogenia.Domain/Sheets/SheetSuggestions.cs:55-56` (non publié)).
- **Le lint refuse `keyCode`.** Les types du DOM marquent la propriété obsolète ; la règle
  `@typescript-eslint/no-deprecated` de `strictTypeChecked` (`web/eslint.config.mjs:13`) la refuse, à la lecture
  comme à la construction d'un événement, et aucune levée en ligne n'est admise
  (`tests/Topogenia.Architecture.Tests/QualityRulesTests.cs:77-89`). Aucun script de `web/src` ne la lit aujourd'hui.

## Décision

1. **Une règle de famille.** Une méthode de saisie par conversion tient les touches pendant une composition ;
   l'application le reconnaît à la composition, jamais à une langue. Les règles du lot sont écrites pour la famille :
   - la garde reconnaît une touche prise par `isComposing` ou par le code 229, en un seul endroit, quelle que soit la
     méthode (points 2 à 4) ;
   - un champ qui réécrit, filtre ou découpe ce qui est tapé attend la fin de la composition, `compositionstart` puis
     `compositionend` (points 8 et 9) ;
   - ce qui se replie est une famille de formes (lettres latines de pleine chasse, tirets, virgules idéographiques),
     jamais une écriture (point 9 ; décision 153) ;
   - `PROC` vient d'une lettre que le repli laisse hors de A à Z, jamais d'une langue (décision 137, point 1) ;
   - le réglage « Saisie par conversion » est à la personne, ni à la langue de l'interface ni à celle de la carte
     (décision 135, point 1) ;
   - les touches de méthode et de composition de UI Events, celles du coréen et du japonais comprises, n'ont pas de
     raccourci (point 7).
   Aucun code de langue, aucune branche propre à une langue (décision 134 ; `web/src/test/languages.test.ts:59-64`).
   Le japonais mesuré, le chinois et le coréen simulés sont des exemples de la famille, jamais la règle.
2. **La garde, au seul endroit où passent toutes les touches.** Dans `dispatch` de `keyboard.ts`, **après les
   veilleurs, avant tout le reste** : avant les raccourcis globaux, les champs, le calque modal, le panneau et le
   canevas (plan, lignes 491-509 ; rapport:51-66).
   - **Un appui pris** : `isComposing` vrai, ou `keyCode` 229. Le 229 couvre Safari, la première touche d'une
     composition et le champ qui réécrit sa valeur, où la mesure voit `isComposing` faux (rapport:63 ; résultats,
     lignes 319-328). La garde arrête sa propagation (`stopPropagation`) et **laisse son action par défaut** (jamais
     `preventDefault`) : ni un gestionnaire de touches d'un champ, ni un dialogue, ni un menu, ni un raccourci global,
     ni un calque ne la voient, et le champ reçoit son texte et ses événements de composition. Le `code` de la touche
     est noté, s'il en a un ; une touche sans `code` n'est pas notée.
   - **Un relâchement pris lui-même** (`keyCode` 229, ou `isComposing` vrai) est écarté de même ; la note de son
     `code` reste.
   - **Un relâchement qui n'est pas pris lui-même et dont le `code` est noté** est écarté, et la note tombe. Sous
     Windows, les deux relâchements d'une touche prise sont ainsi écartés, « Process » 229 par le 229, le vrai nom par
     le `code` noté à l'appui (rapport:55 et :122) ; l'Échap qui abandonne aussi, ses deux relâchements arrivant hors
     conversion (rapport:58 ; résultats, lignes 2553-2572). Le relâchement est reconnu par son `code`, jamais par son
     nom.
   - **Un appui nouveau, hors conversion**, efface d'abord la note de son `code`, puis va son chemin. C'est le cas de
     l'Entrée qui confirme : elle ne remonte qu'en « Process » 229 (rapport:57 et :123), et sa note resterait ; sans
     cette règle, l'Entrée suivante, qui valide le nom, perdrait son relâchement (résultats, lignes 1954-1973). La
     règle vaut pour toute touche, pas pour la seule Entrée.
   - **La fenêtre perd la main** (`blur` de la fenêtre écoutée par `attach`) : la liste des appuis notés est vidée.
     Une note ne vit donc que dans la fenêtre où l'appui a été vu.
   - **Le 229 se lit dans `keyboard.ts` seul, par une seule fonction nommée.** Comme le lint refuse `keyCode` sans
     levée possible (Contexte), cette fonction lit la propriété à travers un type qui la déclare seule, et dit en
     commentaire pourquoi : aucune autre propriété ne signale partout une touche que la méthode traite hors
     composition, Safari lui laissant son vrai nom et `isComposing` faux (UI Events du W3C, propriétés héritées de
     l'événement de touche, la valeur 229). Les essais construisent leurs événements 229 par une aide écrite de même,
     jamais par une levée du lint.
3. **Une composition ouverte garde ses touches** (décision 135, point 5). Tant qu'elle l'est, Retour arrière, les
   flèches, Entrée et Échap sont à la méthode, jamais à un gestionnaire de champ, à un dialogue, à un menu ni à la carte :
   leurs appuis arrivent marqués pendant la composition (UI Events du W3C, section 3.6.5), et la garde les arrête.
   L'application ne valide ni n'abandonne jamais une conversion (décision 135, point 6). L'Échap qui suit une Espace,
   la conversion restée ouverte (rapport:59), est encore pris : le champ ou le dialogue reste ouvert (geste 7,
   rapport:32). Seule exception, l'Espace du champ prêt, même quand elle ouvre une composition de blancs (point 10) ;
   une autre touche prise pendant cette composition reste à la méthode (décision 135, point 9).
4. **Les veilleurs voient toute touche, prise ou non, avant la garde.** Le veilleur d'Échap suit la touche par son
   `code` quand l'événement en porte un, sinon par son nom : sous une méthode de saisie, l'appui arrive en « Process »
   avec le code `Escape` (rapport:126), et les essais du veilleur envoient Échap sans code
   (`web/src/features/map/presenter/escapeKey.test.tsx:34`). Il tient ainsi l'état réel de la touche, quel que soit le
   nom sous lequel elle descend ou remonte, et ne rend le verrou du plein écran que touche relâchée (`escapeKey.ts:40-49`).
5. **Les quatre gardes locales sont retirées** : `Composer.tsx:130`, `PresenterComment.tsx:155-156`,
   `SearchPanel.tsx:121`, `useCanvasKeys.ts:94` (la lecture de `isComposing` seule). Une règle, un endroit : tout champ
   futur est gardé sans y penser.
6. **Un essai de l'interface tient l'endroit unique** : `web/src/test/inputMethod.test.ts` refuse, dans les scripts de
   `web/src/` hors des essais, toute lecture de `isComposing` ou de `keyCode` ailleurs que dans
   `web/src/shared/keyboard/keyboard.ts`. Les essais, qui fabriquent des événements, n'y sont pas lus. Son témoin : une
   lecture remise dans `SearchPanel.tsx`, l'essai tombe. La page d'aide, qui ne charge pas `keyboard.ts`, porte sa
   propre garde, au lot 8 (plan III.F).
7. **Les touches de méthode et de composition n'ont pas de raccourci.** Elles rejoignent les touches sans accord de
   `keyboard.ts` (`:17`, lues par `chordOf`, `:26`) : la liste entière que la spécification des valeurs de `key` de
   UI Events donne pour les touches de méthode et de composition, avec celles qu'elle range à part pour le coréen et le
   japonais (par exemple `Convert`, `NonConvert`, `ModeChange`, `Alphanumeric`, `CodeInput`, `HangulMode`, `HanjaMode`,
   `KanaMode`, `KanjiMode`, `Eisu`, `Zenkaku`, `Hankaku`, `ZenkakuHankaku`). La liste est prise telle que la
   spécification la donne : elle ne choisit aucune langue. Restent hors de la liste `Process`, que la garde traite, et
   `Dead`, un caractère en cours, que le français tape.
8. **Les champs suivent la composition, sans lire `isComposing`.** Un crochet partagé, `useComposition` (nouveau,
   `web/src/shared/keyboard/useComposition.ts`), suit `compositionstart` et `compositionend` pour le champ qui le
   prend. Un champ qui réécrit, filtre ou découpe ce qui est tapé attend la fin de la composition : pendant qu'elle est
   ouverte, il montre ce qui se compose et n'écrit rien ; à sa fin, le crochet lui passe la valeur du champ une seule
   fois, quel que soit l'ordre dans lequel le navigateur envoie le dernier `input` et `compositionend`. Réécrire la
   valeur pendant la composition la relancerait à chaque touche (rapport:63 et :74).
9. **Les champs à jetons** (les outils et les règles d'une fiche) :
   - **ils ne découpent pas pendant une conversion** : ils suivent la composition par `useComposition` (point 8), et
     découpent ce qui est tapé à sa fin ;
   - **ils découpent aussi aux séparateurs de pleine chasse et idéographiques** : à la virgule, au point-virgule et au
     retour à la ligne s'ajoutent la virgule idéographique `、` (U+3001), la virgule de pleine chasse `，` (U+FF0C), le
     point-virgule de pleine chasse `；` (U+FF1B) et la virgule idéographique de demi-chasse `､` (U+FF64). C'est la
     famille des séparateurs que tape une méthode de la famille, pas une ponctuation de langue (plan, lignes 506-507 ;
     cadrage du lot 1, question E). La liste s'écrit une fois, lue par les deux champs ;
   - **pendant une conversion, le champ des outils n'écrit rien** : il garde la frappe pour lui et la passe à `type` à
     la fin de la composition (plan, lignes 624-625). Un numéro de règle n'est pas coupé pendant une conversion, et il
     est cité à sa fin quand un séparateur le termine ;
   - **le témoin « frappe écrite »** : le champ des outils retient si la frappe en cours a été écrite au champ ; la
     relecture (`settledTools`) ne prend la frappe qu'à cette condition. Le témoin se pose dans `write` même, à chaque
     écriture : la croix d'une pastille, pendant que l'on retape cet outil, le rend vrai, et la frappe reste en cours
     (plan, lignes 618-623 ; `ToolsField.tsx:77`) ;
   - **un outil posé, retapé quelle que soit sa casse, n'est pas écrit une seconde fois** : le champ s'écrit sans la
     frappe, le témoin faux. Sur un `Excel` posé, retaper `Excel` ou `excel` puis Retour arrière garde la pastille, et
     aucun envoi ne porte `Excel, Excel` ; Entrée ou une virgule, à la place du Retour arrière, laissent `Excel` seul.
     La frappe qui complète un outil posé écrit tout de même le champ, sans elle : `Exce` puis `Excel` donnent
     `Excel, Exce` puis `Excel` (plan, lignes 605-623). Les autres gestes du champ restent ceux de la 3.5 ;
   - **la relecture d'un texte enregistré ne change pas** (`draft.ts:142-144`) : elle coupe comme la 3.5 et comme le
     cœur (`SheetSuggestions.cs:56`). Un outil enregistré `Excel、Word` reste un seul outil, à l'écran, dans la lecture
     et dans les exports, et le champ écrit toujours `, ` entre deux outils (plan, lignes 629-632).
10. **L'exception de la décision 135, point 9, et elle seule.** Dans le champ prêt, rien de tapé, l'Espace prise par
    la méthode (« Process », code `Space`, sans Ctrl ni Alt) est l'Espace de la carte : la garde la laisse passer à son
    appui, à ses répétitions et à ses relâchements, quel que soit le nom sous lequel ils arrivent, la composition de
    blancs qu'elle peut ouvrir comprise ; ni son appui ni ses répétitions ne sont notés. Ses conditions sont celles de
    la décision 135 ; elle se code avec le champ prêt (tâche 1.7), dans `keyboard.ts`, à côté de la garde. Partout
    ailleurs la garde est entière : une touche prise pendant une conversion n'est jamais une commande.

## Limites

- **La garde ne connaît une touche prise que par ses deux signes**, `isComposing` et le 229. Une méthode qui
  n'enverrait ni l'un ni l'autre ne serait pas gardée ; aucune n'est connue (rapport:51-60 ; `web/e2e/support/ime.ts:7-14`).
- **Mesuré avec une seule méthode** : celle de Microsoft, dans Edge, sous Windows, sur une disposition japonaise d'un
  clavier non japonais (rapport:18). Une autre méthode, Firefox, macOS et Linux ne sont vus que par la simulation ; le
  chinois et le coréen sont simulés, pas mesurés.
- **L'Échap qui suit une Espace laisse la conversion ouverte** (rapport:59) : un second Échap ferme ce qui est ouvert.
  C'est la méthode qui le veut ; l'application n'abandonne jamais une conversion (point 3).
- **Une note peut survivre à sa touche** quand ses relâchements sont tous pris eux-mêmes : l'Entrée qui confirme, qui
  ne remonte qu'en « Process » 229 (rapport:57), ou une lettre dont le second relâchement arrive encore pendant la
  composition (résultats, lignes 371-380). Elle tombe au prochain appui de la même touche hors conversion, ou quand la
  fenêtre perd la main ; d'ici là, seul un relâchement de cette touche sans appui vu dans la fenêtre serait écarté à
  tort.
- **La relecture d'un texte enregistré coupe comme la 3.5** : `Excel、Word` saisi avant la 3.6, ou collé dans le champ
  pendant une composition, reste un seul outil (plan, lignes 629-632). Voulu, sans inscription au registre.
- **La page d'aide** n'est pas gardée par ce code : sa garde est au lot 8 (plan III.F).

## Écarté

- **Une garde par champ** : quatre aujourd'hui, une vingtaine de champs sans garde (plan, lignes 459-464) ; chaque champ
  futur devrait y penser.
- **La garde avant les veilleurs** : le veilleur d'Échap ne verrait plus la touche réelle et rendrait le verrou du plein
  écran touche enfoncée (`escapeKey.ts:40-49` ; plan, lignes 497-499).
- **`isComposing` seul** : Safari envoie la touche après la fin de la composition, `isComposing` faux
  (`web/e2e/support/ime.ts:12`) ; sous Windows, la mesure voit la première touche d'une composition et les touches d'un
  champ qui réécrit sa valeur `isComposing` faux (rapport:63 et :124 ; résultats, lignes 319-328).
- **Annuler l'action par défaut** (`preventDefault`) : la composition serait perdue, le champ ne recevrait plus son
  texte.
- **Une liste de touches par langue** : un cas de langue dans le code (plan I.1, lignes 319-321 ; décision 134) ; la
  liste de UI Events est prise entière (point 7).
- **Reconnaître le relâchement par son nom** : sous Windows, l'appui arrive en « Process » et le relâchement sous son
  vrai nom (rapport:55) ; l'Entrée qui confirme ne remonte jamais en « Enter » (rapport:57).
- **Faire tomber la note au premier relâchement écarté** : sous Windows, le relâchement « Process » la ferait tomber, et
  le second, « Escape » 27 hors conversion, passerait (rapport:58 ; résultats, lignes 2553-2572).
- **Un essai d'architecture .NET pour la lecture de `isComposing`** : les agents ne jouent pas ces essais ; un essai de
  l'interface, qu'ils jouent, tient la même règle (point 6 ; cadrage du lot 1, question H).
- **Lire le 229 par une levée du lint** (`eslint-disable`) : l'interface n'en admet aucune
  (`QualityRulesTests.cs:77-89`) ; une seule fonction, son type et sa raison écrits, la remplace (point 2).
- **Couper la relecture d'un texte enregistré à `、`** : toute composition à deux outils écrite au champ serait recoupée,
  et `わーど` resterait au champ après la conversion (plan, lignes 626-628) ; le cœur coupe comme la 3.5
  (`SheetSuggestions.cs:56`).
- **Couper un champ à jetons au point médian `・` (U+30FB) et à sa forme de demi-chasse `･` (U+FF65)** : ils lient les
  parties d'un seul nom d'outil (`人事・給与システム`, un exemple), qui deviendrait deux pastilles (amendement 1 ;
  contre-lecture du cadrage du lot 1, m-2).
- **Replier `ー` (U+30FC) et les tirets (U+2010 à U+2015, U+2212) dans un numéro de règle** : la seule règle qui les
  replie est celle de la barre « Relier par les codes », écrite en C# dans la couche Application (décision 153), que
  l'interface ne peut pas appeler ; un repli conditionnel dans l'interface serait une seconde règle, différente de
  celle de la barre (amendement 1 ; contre-lecture du cadrage du lot 1, M-2, point 2).

## Conséquences

- **Ce que le lot 1 code** (plan, III.A, lignes 596-598 ; cadrage du lot 1, tâches 1.3, 1.7 et 1.10) :
  - la garde, le 229, la note et sa chute, la perte de la main et les touches sans raccourci dans `keyboard.ts` ;
    `useComposition.ts` ; le veilleur d'Échap par son `code` ; les quatre gardes locales retirées ;
    `web/src/test/inputMethod.test.ts` (tâche 1.3) ;
  - l'exception de l'Espace du champ prêt, avec le champ prêt (tâche 1.7) ;
  - les champs à jetons, le témoin « frappe écrite » et l'outil retapé (tâche 1.10).
- **Les essais d'abord**, sur une famille : les quatre suites de touches (`windows`, la suite mesurée, `others`,
  `safari`) ; des compositions japonaises et chinoises simulées ; le français et l'anglais inchangés, touche morte
  comprise (« ê »). Les essais nommés par le cadrage du lot 1 (tâches 1.3 et 1.10), et ceux que la décision 135 ajoute :
  une composition ouverte garde Retour arrière, les flèches, Entrée et Échap, jamais la carte.
- **Les témoins de mutation** (logique et règles d'écriture) : le test du 229 retiré, l'essai du 229 sans `isComposing`
  tombe ; la liste gardée à la perte de la main, l'essai de la main tombe ; la note gardée à l'appui nouveau, l'essai de
  l'Entrée tombe ; la garde placée avant les veilleurs, l'essai des veilleurs tombe ; une lecture de `isComposing` remise
  dans `SearchPanel.tsx`, l'essai de lecture tombe ; le témoin « frappe écrite » posé hors de `write`, l'essai de la
  croix tombe ; la comparaison sensible à la casse, l'essai de `excel` tombe ; une écriture pendant la conversion,
  l'essai de `わーど` tombe ; la relecture coupée à `、`, l'essai de la relecture tombe.
- **La relecture qui ne coupe pas à `、` demande son essai** : `draft.test.ts:117` lit la virgule, le point-virgule et le
  retour à la ligne, et ne porte aucun texte à `、` ; un cas écrit (`Excel、Word` relu comme un seul outil) tient la
  règle et fait tomber le témoin.
- **Les parcours** : la quatrième famille (tâche 1.2) porte les passages de 64 à 88 ; la garde en place, 64 conformes
  et 24 en échec attendu (les quatre gestes que le reste du lot règle) ; à la fin du lot, tous conformes. Contre-épreuve :
  la garde retirée, les familles `others` et `safari` tombent.
- **Le rejeu sur la vraie méthode avant le reste du lot** (tâche 1.4) : les 12 gestes égaux à ceux du 06/12, les
  événements égaux à la suite mesurée, l'Entrée finale du geste 1 qui valide le nom (la preuve de l'appui nouveau).
  Un écart arrête le lot.
- **Ce que la garde change** : rien sous Windows pour les gestes mesurés, la touche y arrivant en « Process »
  (rapport:121) ; les huit gestes des autres systèmes deviennent justes (plan, ligne 509). Le risque : toutes les
  touches y passent (plan, ligne 600). La parade : la série entière de l'interface, le clavier français dans les quatre
  familles, le rejeu sur la vraie méthode.
- **F-256 se clôt** avec la tâche 1.10 ; **F-281** est rejoué avant tout code (`sheetRules.test.tsx:228-266`, le cas
  `:235-242`) et clos sans code s'il passe.
- Interface seule : ni route, ni droit, ni message de l'hôte ; ni le cœur, ni la base, ni le format. Aucun texte nouveau.
  Les décisions 135 et 137 ne sont pas récrites.

## Vérification

- Depuis `web/` : `npx vitest run src/shared/keyboard/keyboard.test.ts src/shared/keyboard/useComposition.test.tsx
  src/features/map/presenter/escapeKey.test.tsx src/test/inputMethod.test.ts`, puis les essais des champs à jetons
  (`src/features/sheet/model/tools.test.ts`, `ruleIds.test.ts`, `src/features/sheet/form/toolsField.test.tsx`,
  `src/features/sheet/sheetRules.test.tsx`), puis la série entière de l'interface ; `npm run lint` et `npx tsc -b`.
- Les témoins de mutation, gardés avec les pièces des tâches.
- Les parcours au clavier simulé dans les quatre familles et les deux modes ; l'automate sur la vraie méthode, la garde
  en place (tâche 1.4), puis à la fin du lot (tâche 1.13).

## Amendements

1. **19/12/2026, tâche 1.10 du lot 1, avant son code, sur la contre-lecture du cadrage du lot 1 (M-2 retenue en
   partie, m-2)** : un numéro de règle tapé en pleine chasse est cité en ASCII (point 9).
   - **Ce qui se replie** : les formes de pleine chasse des seuls caractères permis dans un numéro (décision 118,
     point 6 ; `web/src/features/sheet/model/ruleIds.ts:16`) deviennent ces caractères : les lettres U+FF21 à U+FF3A et
     U+FF41 à U+FF5A, les chiffres U+FF10 à U+FF19, le point `．` (U+FF0E), le tiret bas `＿` (U+FF3F) et le trait
     d'union `－` (U+FF0D). Le trait d'union tapé sous la méthode, mesuré, est `－` (rapport:98 et :102) : il est replié.
   - **Le moment du repli** : quand le numéro est cité, par un séparateur, par Entrée ou à la sortie du champ (la fiche
     qui s'en va comprise), jamais pendant la frappe ; le champ ne se réécrit pas pendant une conversion (point 8).
   - **La casse reste** : un numéro se compare à l'identique (décision 118, point 6 ; `RuleIdList.cs:10-13`). `ｐｒｉｍ`
     propose `PRIM-1` par la recherche, qui ignore la casse ; `ｐｒｉｍ－１` cité seul reste `prim-1`, comme `prim-1`
     tapé en ASCII.
   - **La recherche** : la recherche par numéro lit la frappe repliée ; la recherche par titre lit la frappe telle
     qu'elle est écrite, si bien qu'un titre qui porte des lettres de pleine chasse se trouve par elles.
   - **Tout autre signe reste**, et sa faute le nomme tel qu'il est tapé (`＃`, `ー`, l'espace idéographique par son
     code, U+3000). Le numéro enregistré reste en ASCII ; le cœur refuse tout le reste comme avant
     (`src/Topogenia.Domain/Values/RuleIdList.cs:29` (non publié)) ; les numéros de la décision 118 ne changent pas.
   - **Une seule fonction de repli** : celle du code d'un projet (décision 153, point 2), écrite une fois dans
     l'interface, `web/src/shared/text/fullWidth.ts` (cadrage du lot 1, question J), appelée avec l'ensemble permis
     d'un numéro.
   - **`ー` et les tirets ne se replient pas dans un numéro** : la seule règle qui les replie est celle de la barre
     « Relier par les codes », en C#, dans la couche Application (décision 153), que l'interface ne peut pas appeler ;
     `ー` n'a pas été vu dans un code tapé sous la méthode (rapport:103). Un `ー` ou un tiret typographique tapé reste
     en faute, son signe nommé : voulu, sans inscription au registre.
   - « Écarté » reçoit deux lignes : couper un champ à jetons à `・` et à `･` ; replier `ー` et les tirets dans un
     numéro.
   - **Conséquences et vérification** : `ruleIds.ts` cite un numéro par son repli et le lit dans la recherche par
     numéro ; les essais de `ruleIds.test.ts` et de `sheetRules.test.tsx` nommés par le cadrage du lot 1 (tâche 1.10).
     Témoin : un repli de compatibilité (NFKC) à la place du repli borné, la faute de `ＰＲＩＭ＃１` nomme `#` et l'essai
     du numéro tombe.
2. **19/12/2026, tâche 1.10 du lot 1, reprises r2 et r2 bis, sur les contre-lectures de la reprise r2** : prolonge le
   point 8.
   Pour éviter qu'un champ reste bloqué si un navigateur ou une méthode de saisie clôt une conversion sur perte de focus
   sans émettre `compositionend`, `useComposition` referme la conversion au premier `input` suivant le retour du focus
   dont l'`inputType` est non vide et distinct des quatre natures de composition (`insertCompositionText`,
   `deleteCompositionText`, `insertFromComposition`, `deleteByComposition`), ce rattrapage n'étant armé qu'au retour du
   focus après un `blur` retenu conversion ouverte et désarmé dès `compositionstart`, `compositionend` ou tout `input`
   de composition. Tant qu'une conversion reste ouverte dans un champ à jetons, aucun geste du champ (Entrée, Retour
   arrière, sortie du champ, clic sur une proposition, flèches ou Échap des propositions) n'agit, sans lire
   `isComposing` hors `keyboard.ts`. Un Échap conversion ouverte hors des propositions reste arrêté par la seule garde
   de `keyboard.ts` (touche marquée `isComposing` ou code 229) : rien n'est ajouté au volet de la fiche.
   - **Conséquences et vérification** : le rattrapage est aussi désarmé par `compositionupdate`, que Blink envoie avant
     de vider par `deleteContentBackward` une conversion d'un seul caractère (reprise r2 bis) ; les champs à jetons
     passent ce gestionnaire à leur champ, avec `onBlur` et `onFocus`. Les essais de `useComposition.test.tsx`,
     `toolsField.test.tsx`, `rulesField.test.tsx` et `sheetRules.test.tsx` nommés par la tâche 1.10 (reprises r2 et
     r2 bis). Témoins : la nature non lue, les quatre natures réduites à une, la nature vide qui referme, le
     désarmement retiré, `compositionupdate` ignoré ; la garde de la page coupée ou le code 229 non lu, l'Échap marqué
     ferme la fiche.
