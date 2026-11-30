<!-- 130-ecran-de-comparaison.md -->
<!-- The screen of the comparison of two states (3.5, lot 6): the view lives in the screen of the map under the editor, its state in a store of the module, the routes of contract D in one module written by hand until the contract is generated again, the changes marked by classes on the elements that exist, the elements known by the number of their code, the comparison asked once per pair of states and cancelled when given up -->

# 130 - L'écran de la comparaison de deux états

Statut : acceptée le 29/11/2026 au cadrage du lot 6 de la 3.5 (chaîne 6-B, tâche B1), écrite avant le code. Prolonge
l'ADR 121 (comparer deux états, annexe A) et l'ADR 127 (les jalons dans l'application, la base et l'API) ; le contrat
de l'API des jalons, tenu hors du dépôt par le lot 2, fait foi pour les formes JSON.

## Contexte

- Aucune route des jalons n'est dans le contrat généré (`web\src\api\generated\schema.ts`) : le client typé `api`
  (`api\client.ts`, types tirés de `paths`) ne peut pas les appeler. Le contrat sera régénéré quand les routes de
  l'hôte seront fusionnées ; les écrans des lots 6 et 8 se codent avant.
- Une carte se dessine en lecture seule par `flowElements(layout, { ...VIEW_ONLY, showCodes })` dans un `ReactFlow`
  sans glisser, choisir ni supprimer, comme la scène de présentation (`map\presenter\PresenterFlow.tsx`). Le nœud d'une
  étape lit l'éditeur (`map\nodes\StepNode.tsx`) : il ne se dessine que sous `EditorProvider`.
- Un seul flottant est ouvert à la fois (`map\state\floating.ts`) : ouvrir un menu fermerait un flottant.
- Les identifiants d'une vue d'un côté jalon changent à chaque appel (contrat 1.9) ; le résultat d'une comparaison n'a
  aucun identifiant (ADR 121, annexe A).
- Une comparaison prend de l'ordre de 2 s sur 5 000 étapes, l'essentiel pour les indicateurs.

## Décision

1. **La vue vit dans l'écran de la carte**, sous `EditorProvider`, après la scène de présentation
   (`map\MapScreen.tsx`, `<ComparisonHost map={map} />`), et couvre la carte. Raison : les nœuds d'étape et leurs
   classes sont ceux de la carte, sans copie.
2. **Son état est un petit magasin de module**, `features\milestones\comparisonView.ts` (`comparisonView`, sur le
   patron de `bpmnView`) : la demande ouverte (`before`, `after`, `mode` : `compare` ou `before_after`), `open`,
   `choose`, `close`. Pas un genre de `floating.ts` : un menu ouvert ne ferme pas la comparaison.
3. **Un module écrit à la main**, `features\milestones\api\milestonesApi.ts`, appelle `send` (`api\request.ts`) pour
   les sept routes des jalons et l'export modifié, avec les types du contrat recopiés une fois sous leurs noms
   (`MilestoneView`, `MilestonesView`, `StateComparisonView`, `StateMapView`...). `IndicatorChange`, `MapView`,
   `ImportedProject` et les lignes de commentaire de présentation sont repris du contrat généré. Quand le contrat sera
   régénéré, seul ce module change : ses types deviennent des alias de `Schema<...>` et ses appels passent par `api`.
   Les codes d'erreur nouveaux (`JALONS_LIMITE`, `JALONS_VOLUME`, `JALON_ILLISIBLE`) arrivent par `ApiError` comme les
   autres, sans liste à l'écran.
4. **Les changements se marquent par des classes** sur les nœuds et les flèches qui existent (`is-diff-added`,
   `is-diff-changed`, `is-diff-removed`), lisibles sans la couleur (trait plein épais, double, pointillé) ; rien n'est
   ajouté au schéma (ni fantôme, ni étiquette) ; la liste, la légende et l'écart des indicateurs vont dans un volet
   réductible propre à la vue, pas un `DockPanel`. Le marquage d'une proposition de l'assistant (`StepMark`) n'est pas
   réemployé : il n'a ni ajout, ni couloir, ni flèche.
5. **Un élément se reconnaît par le numéro de son code** (`-[ECIS]n` à la fin), jamais par un identifiant d'une vue de
   côté, qui n'est ni gardé ni passé à une autre route ; descendre dans une carte détaillée rappelle la route de la
   carte avec le numéro de l'étape. La carte détaillée touchée se marque sur son étape parente, sur la carte du dessus ;
   une flèche ne touche ni son départ ni son arrivée.
6. **La comparaison se demande une fois par couple d'états**, indicateurs compris ; changer la carte montrée ne la
   relance pas. Changer un côté ou fermer annule l'appel en cours (`AbortController`) et une réponse tardive est jetée ;
   la vue s'ouvre tout de suite, occupée, et dit l'attente après 300 ms ; Échap et « Fermer » restent actifs.

## Conséquences

- Les modèles `differences.ts`, `gap.ts` et le chargement `useComparison.ts` sont réemployés par la présentation du
  lot 8, qui n'en écrit aucune copie.
- Tant que le contrat n'est pas régénéré, une forme fausse du module n'est pas vue par `tsc` : les doublures
  (`web\src\test\milestones.ts`) suivent les exemples du contrat, et la bascule sur le client généré est à faire.

## Écarté

- La vue dans un flottant ou dans le volet de droite : un menu la fermerait, et le volet dépend de `DockPanel`.
- Des fantômes des éléments retirés sur la carte d'après : le schéma ne porte rien qui ne soit sur sa carte.
- Garder les identifiants d'une vue de jalon pour descendre ou pour cadrer : ils changent à chaque appel.
