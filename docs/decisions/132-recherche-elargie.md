<!-- 132-recherche-elargie.md -->
<!-- The search widened (3.5, lot 10, F-222): the purpose, the procedure and the free text of a sheet under the rule of the sheets, the labels of the flows, the names of the maps and their summaries; the sheets read in one pass so that neither the reply nor the time tells what a hidden text holds; revises ADR 110 points 1, 2 and 4 -->

# 132 - La recherche élargie

Statut : acceptée le 29/11/2026 (3.5, lot 10, tâche C2-T1). Ferme F-222. Révise l'ADR 110 (points 1, 2 et 4) ; le
repli des accents et des casses (point 3), le volet (point 5), Ctrl+F (point 6) et le filtre de l'accueil (point 7) ne
changent pas.

## Contexte

- L'ADR 110 cherchait les noms et codes des étapes, les couloirs, les documents, les outils des fiches, les irritants et
  leurs actions. Le texte libre, le but et le déroulé d'une fiche, les libellés des flèches, les noms des cartes et les
  résumés étaient laissés au registre (F-222).
- Le but, le déroulé et le texte libre sont dans la fiche : ils suivent la règle de lecture des fiches, comme les outils.
  Les flèches, les cartes et les résumés sont vus de tout membre (la vue d'une carte les donne au lecteur).
- Le tri des candidates de l'ADR 110 (point 4) appelait la règle des fiches pour toute fiche dont le brouillon **ou** la
  dernière version contenait le mot, même quand la personne ne voyait pas ce brouillon. La réponse ne changeait pas, mais
  le travail fait, donc le temps de réponse, dépendait d'un texte caché : sur cinq mille brouillons qui contiennent le
  mot, un lecteur aurait vu la recherche durer plus longtemps. Avec le but et le texte libre, des textes plus longs et
  plus parlants qu'un outil, cette fuite ne se tolère plus.

## Décision

1. **Ce qui est cherché en plus.** Le nom de chaque carte (sorte `map`) et son résumé (`summary`), dans la langue montrée
   puis la langue d'origine comme tout nom traduit ; le libellé de chaque flèche vivante (`flow`), même règle, sa langue
   d'origine étant celle que donne `TranslationRules.Original` (celle de l'étape d'où elle part) ; dans la fiche d'une
   étape, son but (`purpose`), chaque ligne du déroulé (`procedure`, une ligne de même texte comptée une fois, comme les
   outils) et son texte libre (`free_text`), dans la langue de la fiche. Le responsable d'une action reste exclu (un nom
   de personne). Ordre dans une carte : son nom, son résumé, les couloirs, puis les étapes en ordre de lecture (pour
   chacune : elle-même, ses documents, son but, ses outils, son déroulé, son texte libre, ses irritants), puis les
   flèches dans l'ordre de lecture de l'étape d'où elles partent, puis de celle où elles arrivent. Un résultat par
   objet. Les sortes existantes et leur ordre relatif ne changent pas.
2. **Où mène un résultat.** Une flèche : le résultat porte `flow_id` (champ nouveau, absent pour les autres sortes) ;
   l'interface choisit la flèche et met en vue l'étape d'où elle part, sur sa carte ou à l'arrivée sur une autre carte
   (`ArrivalSubject.flowId`). Une carte et son résumé mènent à la carte, rien n'y est choisi. Le but, le déroulé et le
   texte libre mènent à leur étape, comme un outil.
3. **La règle des fiches, appelée et jamais réécrite, lue en une passe.** Le contenu d'une fiche est celui que donne
   `VisibleSheets.Of(workspace, viewer).ContentOf(stepId)` (ADR 121, point 10), le regard de chaque étape restant
   `SheetRights.ViewerOf(workspace, step, role, userId)` ; une étape sans contenu (`StepTypes.HasNoContent`) n'a ni but,
   ni déroulé, ni texte libre, ni outil. `VisibleSheets` lit les fiches et leurs dernières versions une fois, ne donne
   le brouillon qu'à qui le voit et ne lit le déroulé des brouillons que pour lui. Le tri des candidates et le jeu réduit
   de l'ADR 110 (point 4) sont retirés : la règle est demandée pour **chaque** étape qui a un contenu, quel que soit le
   mot, si bien que le travail ne dépend que de ce que la personne peut lire. Le compte (`total`) ne compte que les
   résultats vus ; une carte sans résultat vu n'est pas rendue : ni le nombre, ni une carte vide, ni le temps ne disent
   qu'un texte caché contient le mot.
4. **L'oracle reste.** `ProjectSearchWalk.Run(..., narrowed: false)` appelle `SheetVisibility.VisibleContent` étape par
   étape sur le projet entier ; les essais de propriété comparent les deux chemins pour chaque rôle (cent projets d'une
   graine fixe, des brouillons, des versions anciennes et des textes du but, du déroulé et du texte libre tirés).
5. **Le contrat.** Ajouts purs : six valeurs de `SearchKind` (`flow`, `map`, `summary`, `purpose`, `procedure`,
   `free_text`) et le champ facultatif `flow_id`. La route, son corps, ses bornes et ses refus ne changent pas. Le contrat
   OpenAPI et `schema.ts` sont à régénérer par le chef d'orchestre ; d'ici là, l'interface lit la forme nouvelle par une
   doublure de types écrite une fois (`searchResults.ts`).

## Écarté

- **Garder le tri des candidates en le bornant au côté vu** : il faudrait savoir, avant d'appeler la règle, si la
  personne voit le brouillon ou la version, c'est-à-dire récrire la règle.
- **Appeler la règle étape par étape sur le projet entier** : juste, mais des secondes sur cinq mille étapes ; c'est
  l'oracle des essais.
- **Rendre le texte libre coupé autour du mot** : les places des marques sont en unités du texte entier ; l'extrait est
  déjà coupé par l'interface (ADR 110, point 3, R9b).
- **Chercher le responsable d'une action** : un nom de personne.

## Conséquences

- Chaque recherche décode la dernière version de chaque fiche pour qui ne voit pas le brouillon (le tri de l'ADR 110 le
  faisait déjà pour toute fiche dont le brouillon ne contenait pas le mot) ; qui voit le brouillon ne décode plus aucune
  version. Mesure au compte rendu de C2-T1.
- Un projet de cinq mille étapes rend toujours au plus 200 résultats ; le texte libre est rendu entier dans le résultat.

## Vérification

- Application : `ProjectSearchQueryTests` (chaque sorte nouvelle, sa langue, sa place ; un essai par rôle : le lecteur ne
  trouve aucun mot du but, du déroulé ni du texte libre d'un brouillon, le contributeur ceux des fiches qu'il remplit et
  la version validée ailleurs, l'animateur et l'administrateur tout brouillon ; le compte après le filtre) ;
  `ProjectSearchNarrowingTests` (les deux chemins égaux pour chaque rôle ; la règle demandée pour les mêmes étapes quel
  que soit le mot et quoi que contienne un texte caché).
- Hôte : `ProjectSearchRoutesTests` (forme d'un résultat avec `flow_id` ; but, déroulé et texte libre égaux à ce que
  montre la copie `purpose=view` pour chaque rôle).
- Interface : `searchWidened.test.tsx` (une flèche trouvée choisit la flèche, sur cette carte et à l'arrivée sur une
  autre ; un nom de carte ouvre la carte ; les pictogrammes et les noms des sortes), `arrival.test.ts`.
- Témoin de mutation : le regard forcé à voir le brouillon dans la lecture des fiches de la recherche, vu rouge puis remis.

## Révision (3.6, lot 13, ADR 161)

- **Point 1.** Les textes d'une fiche sont annoncés dans la langue du contenu lu : celle de la version validée pour qui
  lit une version, et non celle de la fiche vivante.
