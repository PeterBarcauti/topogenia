<!-- 136-difference-de-la-feuille-de-synthese.md -->
<!-- The difference made by the summary sheet of an improvement (3.6, lot 6): the gap between the two charges, rounded once to the tenth on its size, and its product by twelve are the only operations on figures of the core, in one pure named function with its test, with the four cases of completeness and the effect in money from a rate of the person; no negative number nor negative zero; the interface computes no figure of the core again -->

# 136 - La différence faite par la feuille de synthèse

Statut : acceptée le 06/12/2026 au lot 0 de la 3.6 (tâche 0.28), écrite avant le code du lot 6 ; sans objet si le lot 6
se retire. Écrit la règle du plan de la 3.6, gardé hors du dépôt (III.H, lignes 2016-2063 ; VIII.1, lignes 3276-3277).
Prolonge l'ADR 085 (le flux de valeur : chaque chiffre calculé par le cœur à chaque lecture) et l'ADR 121 (comparer deux
états d'un projet).

## Contexte

- La feuille de synthèse (plan III.H) est bâtie dans le navigateur. Ses chiffres sont ceux du cœur, lus par des routes
  existantes : les douze indicateurs (`src/Topogenia.Domain/ValueStreams/StreamIndicators.cs:69-73` (non publié)) et leur
  comparaison (écart, part, sens) par `comparison`, ou par la route des photos (`changes_by_role`, `current_by_role`) ;
  la charge de chaque côté par `comparison/map` (`value_stream.totals.charge_hours` et `charge_complete`).
- La charge n'est pas l'un des douze indicateurs (plan l. 1893-1895) : une photo ne garde que ces douze nombres
  (`src/Topogenia.Domain/Model/SnapshotRecords.cs:30-64` (non publié)). La charge est en heures par mois : l'équivalent temps plein
  la divise par les heures d'un temps plein par mois (`src/Topogenia.Domain/ValueStreams/ValueStream.cs:169` (non publié)).
- Une charge incomplète compte pour zéro ses étapes non chiffrées (`ValueStream.cs:162-163`) : c'est un minorant.
- La charge est une somme sans arrondi (`ValueStream.cs:162`) : deux charges égales sommées dans un autre ordre
  diffèrent d'un reste infime (0,1 + 0,2 + 0,3 donne 0,6000000000000001 ; 0,1 + (0,2 + 0,3) donne 0,6 ; rejoué dans
  Node).
- Les heures s'impriment au dixième au plus (`hoursText`, `web/src/features/map/model/valueStream.ts:35`, par le
  formateur de `:25-26`) ; `Intl.NumberFormat` arrondit une moitié au plus loin de zéro. `Math.round` arrondit une
  moitié vers le haut : -0,25 h donne -0,2 h par `Math.round` et `-0,3` à l'impression, +0,25 h donne 0,3 h des deux
  façons ; `Math.round(-0,5)` rend `-0`, que le formateur imprime `-0` (nombre seul), `-￥0` en japonais et `-0,00 €` en
  français (rejoué dans Node ; plan l. 2040-2046). Sorties exactes de `Intl.NumberFormat` en monnaie sous Node : en
  `fr-FR` et `EUR`, `0` donne `0,00 €`, `-0` donne `-0,00 €` et `12500` donne `12 500,00 €` ; en `ja-JP` et
  `JPY`, `0` donne `￥0`, `-0` donne `-￥0` et `12500` donne `￥12,500`. Dans les trois sorties françaises, l'espace avant
  `€` est l'espace insécable U+00A0, et celle du groupe de milliers de `12 500` l'espace fine insécable U+202F ; aucune
  n'est l'espace ordinaire U+0020. La sortie japonaise n'a aucune espace et son signe est U+FFE5.
- Le formateur des écarts d'indicateurs de la 3.5 ne teste que le zéro exact
  (`web/src/features/map/model/snapshots.ts:66-69`) : un reste infime s'imprime `−0 h` (plan l. 2016-2021).

## Décision

1. **Une seule fonction opère sur des chiffres du cœur.** Pure et nommée, dans le modèle de la feuille (le lot 6 la nomme
   et la range), sans état, sans lecture de l'hôte, du navigateur ni des préférences : elle reçoit la charge et sa
   complétude de chaque côté, et le taux. Elle fait la différence (avant moins après : une baisse de charge est un
   gain), son arrondi, son produit par douze, et le produit de ces heures par le taux. Rien d'autre dans la feuille ne
   calcule sur un chiffre du cœur.
2. **L'arrondi, une fois, avant tout le reste.** La différence est arrondie au dixième d'heure sur sa grandeur, une moitié
   au plus loin de zéro (la règle du formateur de `hoursText`), et son sens est gardé à part : gain, hausse, ou égal
   quand la grandeur arrondie est nulle. Quand l'écart est établi (point 3), trois grandeurs s'impriment, une phrase chacune ;
   quand il est non établi, aucune ne s'imprime. Les heures par mois sont la
   grandeur arrondie, sans taux. Les heures par an sont les heures par mois multipliées par douze, sans taux. L'argent est
   les heures par an multipliées par le taux : le taux ne multiplie ni les heures par mois ni un autre nombre, et la
   feuille n'écrit aucune somme par mois (le plan, III.H, dit « les heures gagnées multipliées par un taux » sans dire
   laquelle des deux grandeurs en heures ; il est muet, la somme porte donc sur l'année). Aucun nombre négatif ni zéro négatif ne sort de la fonction : un signe ne
   s'imprime jamais, le sens se dit par les mots (« heures gagnées » ou « hausse de charge » ; « gain » ou « hausse de
   coût »).
3. **Quatre cas, selon `charge_complete` des deux côtés**, lus après l'arrondi :
   - avant et après complets : l'écart exact ; égal (une grandeur arrondie nulle, même venue d'un reste infime ou d'un
     écart de moins de 0,05 h) : 0 h, et 0 en argent seulement quand un taux est utilisable (point 4), ni hausse ni
     « non établi » ; sinon un gain ou une hausse, par mois et
     par an ;
   - avant incomplet, après complet : « au moins » l'écart, si c'est un gain non nul après l'arrondi ; sinon non établi
     (un minorant ne borne pas une hausse) ;
   - après incomplet, avant complet ou non : non établi (une étape ajoutée sans durée, ou un débit pas encore saisi,
     ferait sinon un gain qui n'existe pas) ;
   - non établi : aucune des trois phrases du point 2, ni heures gagnées ni argent ; la feuille imprime seulement les deux charges avec leur marque et dit laquelle est
     incomplète quand un seul côté l'est (« la charge d'avant est incomplète » ou « la charge d'après est incomplète ») ;
     quand les deux le sont, elle dit « les deux charges sont incomplètes ».
4. **L'effet en argent, dans la même fonction.** Le taux est retenu s'il est un nombre fini strictement positif ; vide,
   nul, négatif ou non fini, il ne l'est pas : l'effet reste en heures et **aucune somme d'argent n'est écrite, même nulle**
   (un écart égal s'écrit alors « 0 h » seulement). La somme prend la marque des heures (exacte ou
   « au moins ») et leur sens (gain ou hausse de coût), et manque quand elles manquent. La monnaie n'entre pas dans le
   calcul : la somme s'écrit par `Intl.NumberFormat` avec la monnaie choisie et la langue de l'interface, ses décimales
   comprises (`￥12,500` en japonais, plan l. 2064-2066). Le taux et la monnaie sont gardés par `preferences.ts`, jamais
   dans un fichier ni vers l'hôte ; la fonction les reçoit, elle ne les lit pas.
5. **L'interface ne recalcule aucun chiffre du cœur.**
   - Les indicateurs, leur écart, leur part et leur sens sont lus tels que la route les rend.
   - Le décompte des étapes retirées, ajoutées et modifiées, et celui des relais, sont les comptes de la comparaison
     (`Counts`, ADR 121, point 9).
   - Les irritants fermés, rouverts, encore ouverts ou nouveaux sont un compte des lignes de `before_pain_points` et
     `after_pain_points`, appariées par le numéro du code : un compte de lignes, pas un calcul sur un chiffre du cœur, que
     l'essai tient égal à lui (les ouverts d'avant, moins les fermés, plus les ouverts nouveaux et les rouverts, égalent
     `open_pain_points` d'après). Chaque ligne porte son état, ouvert ou non (plan, III.H). Les états, pour un numéro de code :
     - présent seulement avant : si la ligne d'avant est ouverte, l'irritant est **fermé** (retiré après : son étape est à la
       corbeille, ou il a été effacé) ; si elle ne l'est pas, il n'entre dans aucun compte ;
     - présent avant et après : ouvert des deux côtés, **encore ouvert** ; ouvert avant, non ouvert après, **fermé** ; non
       ouvert avant, ouvert après, **rouvert** ; non ouvert des deux côtés, dans aucun compte ;
     - présent seulement après : **nouveau**, et compté parmi les ouverts après s'il y est ouvert.
     « Rouvert » est donc un irritant présent dans les deux listes, non ouvert avant et ouvert après (le plan III.H :
     « présent avant sans y être ouvert, ouvert après ») ; un irritant présent seulement après est nouveau, jamais rouvert.
     Les deux listes suffisent à les distinguer : la présence dans `before_pain_points` sépare le rouvert du nouveau.
   - Une seule règle d'affichage s'ajoute, dans une fonction nommée à côté de `changeRowsOf` (`snapshots.ts:72`), lue
     par la feuille et par la diapositive « Avant et après » (plan III.I) : un écart dont la grandeur écrite n'a aucun
     chiffre autre que zéro s'imprime `0`, sans signe, et l'indicateur est dit inchangé. Le panneau des jalons de la 3.5
     (`web/src/features/milestones/model/gap.ts:35`) garde sa lecture.
6. **Avec une photo**, la fonction n'est pas appelée : la photo ne garde pas la charge, et la feuille dit que les heures
   gagnées et l'effet en argent ne sont pas disponibles (plan l. 1938-1941).

## Écarté

- **L'écart lu tel quel, sans arrondi** : deux charges égales sommées dans un autre ordre feraient un gain ou une hausse
  d'un reste infime, imprimé `-0 h` ou `-￥0`.
- **`Math.round` sur l'écart signé** : il fait un `-0` à corriger ensuite, et arrondit une hausse autrement qu'un gain
  (une hausse de 0,25 h deviendrait 0,2 h, un gain de 0,25 h 0,3 h, quand l'impression dit 0,3 h pour les deux).
- **Arrondir après le produit par douze ou après le taux** : l'année ne serait plus douze fois le mois imprimé, ni la
  somme le produit des heures imprimées.
- **Un gain négatif** (`-￥45,000`, `-281,25 €`) : la feuille dit une hausse de coût, sans signe (plan l. 2056-2057).
- **La différence calculée par l'hôte** : la feuille et son taux vivent dans le navigateur, l'hôte donne déjà les deux
  charges, et le contrat grandirait pour une soustraction ; le taux, donnée sensible, ne va jamais vers l'hôte.
- **Recalculer l'écart d'un indicateur dans l'interface** pour corriger `−0 h` : deux règles du même écart ; la règle
  d'affichage lit le texte écrit, pas un nouveau calcul.

## Conséquences

- L'essai de la fonction joue (plan l. 2099-2105) : les quatre cas de `charge_complete` ; un écart négatif, imprimé en
  hausse de charge et en hausse de coût, sans signe moins ni le mot « gain » ; un écart nul, 0 h et 0 en argent avec un taux utilisable, 0 h seulement et aucune somme
  (ni `￥0` ni `0,00 €`) sans taux utilisable, y
  compris deux charges égales sommées dans un autre ordre (0,1 + 0,2 + 0,3 contre 0,1 + (0,2 + 0,3), dans les deux sens)
  et un écart de -0,04 h, le texte imprimé valant `0`, `￥0` et `0,00 €` (U+00A0 avant `€`) ; une moitié des deux côtés (un gain et une
  hausse de 0,25 h impriment tous deux 0,3 h) ; un minorant négatif ; une charge d'après nulle et incomplète, sans gain
  imprimé ; un taux vide, nul ou négatif non retenu ; en yens sans décimales et en euros.
- La liste des clés écrites par `preferences.ts` (`web/src/features/map/state/preferences.test.ts:155-164`) reçoit le
  taux et la monnaie ; le stockage du navigateur reste aux deux fichiers admis (`:166-177`).
- L'essai du contenu de la feuille contre les routes tient le reste : chaque chiffre du cœur imprimé est celui que rend
  la route.
- `hoursText`, le formateur des écarts de la 3.5 et le panneau des jalons ne changent pas.

## Vérification

- L'essai de la fonction et l'essai du contenu de la feuille, depuis `web/`, par `npx vitest run` sur leurs fichiers
  (lot 6).
