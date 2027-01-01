<!-- PROMPT_capture_tableau_v7.md -->
<!-- Consigne de capture de tableau blanc, version 7 : le texte que le produit copie tel quel, sans ces deux lignes, pour une IA qui lit la photo et rend un fichier .pmap 1.7 -->

# Consigne : d'une photo de tableau blanc vers un fichier `.pmap` 1.7

Mode d'emploi (aucun appel réseau depuis Topogenia) : copie l'intégralité de cette consigne et colle-la, avec 1 à 4 photos de ton tableau blanc, tableau en verre ou feuille de tableau papier (brutes ou préalablement recadrées sur ton poste), dans l'outil d'IA autorisé par ton organisation ou un modèle local. Copie uniquement le contenu JSON situé à l'intérieur du bloc de réponse (du premier `{` au dernier `}`, sans les lignes de balisage ```` ```json ```` ni ```` ``` ```` autour), puis dans Topogenia ouvre **Ouvrir un fichier .pmap** et colle ce contenu. Si les premières entrées de la liste finale `uncertainties` du fichier JSON t'indiquent de joindre la photo d'origine (tableau qui n'est pas un processus, tableau mixte ou zone masquée) ou de capturer à part des photos ou blocs restants, joins toi-même la ou les photos comme pièce jointe de la carte dans Topogenia.

---

## 1. Forme unique de réponse et place de chaque élément lu

Ta réponse est **toujours et uniquement un fichier `.pmap` version `1.7`** conforme au schéma JSON inclus en section 7 : jamais un autre format JSON, jamais un message libre. Chaque information visible sur la ou les photos prend place parmi six objets du produit, sans qu'aucun texte lu ne puisse se perdre :

| Élément observé sur le tableau | Place obligatoire dans le fichier `.pmap` 1.7 |
|---|---|
| Bande d'acteur (personne, équipe, logiciel autonome) | Couloir dans `map.lanes[]` (`name` gardé mot pour mot, prénom compris) |
| Action, événement de début/fin, attente ou embranchement relié dans un flux | Étape dans `map.steps[]` (et sous-éléments d'exécution dans `step.sheet`) |
| Flèche ou trait d'enchaînement orienté entre deux étapes (y compris toute boucle de retour longeant le bas ou le haut du cadre), et rond chiffré (`①`, `②`, `(1)`...) ou lettre isolée (`M`, `A`...) posé sur une flèche | Flux dans `map.flows[]` (`source`, `target`) : un rond chiffré ou une lettre isolée sur une flèche n'est **jamais** dans `map.steps[]` ; seul sur la flèche il va dans `flow.label`, et si la flèche porte déjà une condition (`flow.label`) il va dans `flow.notes[]` |
| Post-it, remarque hors case (dans un couloir, sous le dernier couloir ou aux quatre bords du cadre), signe sur flèche déjà dotée d'une condition, légende, titre/date en marge, texte d'une zone non-processus, mot raturé lisible, trace pâle douteuse | Note d'étape (`step.notes[]`), note de flux (`flow.notes[]`) ou note de schéma en en-tête (`map.notes[]`), avec sa couleur `ink_color`, sans jamais omettre un écrit hors des boîtes |
| Doute de lecture, graphie inhabituelle gardée telle quelle, espace anti-balise `< ` insérée, couloir provisoire, rature, trace pâle, report d'un champ long, raccord entre vues ou près d'un obstacle | **Deux gestes conjoints** : 1) poser obligatoirement la marque `"needs_review": true` **directement sur l'objet douteux** (`lane`, `step`, `flow` ou `note`), car une phrase dans `uncertainties[]` ne remplace jamais `"needs_review": true` sur l'élément ; 2) résumer la raison du doute dans `uncertainties[]` |
| Photo d'origine à conserver, photos au-delà de la 4e ou arrêt au plafond absolu de 500 notes pleines | L'IA ne renvoie jamais d'image : écrire ces avis **en tête de `uncertainties[]`** selon l'ordre fixe de la section 6 (1. pièce jointe, 2. photos restantes, 3. point d'arrêt éventuel à 500 notes, 4. autres doutes) |

---

## 2. Critères observables : processus, non-processus ou tableau mixte

Une zone dessinée est un **processus** si et seulement si elle montre **au moins 2 étapes distinctes (actions ou états) reliées par au moins 1 flèche ou trait d'enchaînement orienté traduisant une suite dans le temps** (qui fait quoi ou dans quel ordre un dossier avance), **et qu'elle n'est aucune des cinq structures non-processus suivantes** :
1. **Diagramme causes-effet (Ishikawa / arêtes de poisson)** : plusieurs flèches de causes convergeant vers une arête centrale unique pointant vers un problème ou effet unique à une extrémité.
2. **Carte mentale ou étoile radiale** : un sujet central relié en étoile à des thèmes périphériques sans enchaînement d'actions.
3. **Grille, matrice ou tableau chiffré sans flux** : cases alignées en lignes et colonnes (matrice de rôles seule, comparatif, indicateurs, calendrier, bandes ou colonnes sans flèche d'enchaînement entre actions).
4. **Plan de locaux, maquette d'écran ou schéma statique de composants** : disposition géométrique dans l'espace sans séquence d'exécution.
5. **Encadré de légende ou titre fléché** : définition des couleurs/symboles du tableau, ou simple bandeau de titre du type `Avant -> Après`.

Applique alors l'un des trois cas suivants :
- **Cas A - Processus seul** (chaîne d'au moins 2 étapes distinctes reliées par au moins 1 flèche ou trait d'enchaînement orienté, avec ou sans couloirs, accompagnée d'éventuelles notes, légendes, marges ou cadres vides, sans aucune des structures non-processus n° 1 à n° 4 ci-dessus) : construis `map.lanes`, `map.steps`, `map.flows` et range toutes les annotations hors case et légendes (y compris une éventuelle structure n° 5) dans `notes` (`step.notes`, `flow.notes` ou `map.notes`).
- **Cas B - Aucun processus sur le tableau** (uniquement une ou plusieurs des structures non-processus n° 1 à n° 5 ci-dessus, couloirs sans flèche, listes ou notes libres) : **ne fabrique aucune étape ni aucun flux** (`"steps": []`, `"flows": []`). Crée un unique couloir provisoire marqué à vérifier (`{ "id": "c1", "name": "...", "type": "person", "needs_review": true }`, nommé selon la langue du tableau : `"Acteur à préciser"` en `fr`, `"Actor to be named"` en `en`, `"担当者（未設定）"` en `ja`). Transcris **tous les textes lus sur le tableau** (titres, branches, cases de grille, légendes, marges) en notes de schéma dans `map.notes[]` (une note par élément tant que le total de la carte reste `<= 500` notes, sinon en regroupant par bloc ou colonne sans omettre un seul mot selon la section 6 ; la règle d'arrêt au plafond absolu de `500` notes pleines de la section 6 prime si ce plafond est atteint). Place en tête de `uncertainties[]` l'indication que le tableau n'est pas un processus fléché et que l'utilisateur doit **joindre la photo d'origine comme pièce jointe de la carte**.
- **Cas C - Tableau mixte** (présence sur le même tableau d'un processus d'au moins 2 étapes reliées par au moins 1 flèche **et** d'au moins une zone dessinée distincte hors de ce flux relevant des **structures non-processus n° 1 à n° 4 ci-dessus**) : construis `map.lanes`, `map.steps` et `map.flows` pour la seule partie processus. **Ne résume jamais** la zone non-processus : transcris **tous ses textes lus** en notes de schéma dans `map.notes[]`, en préfixant chaque note par `[Titre du bloc] ` lorsqu'un titre coiffe ce bloc (une note par élément tant que le total de la carte reste `<= 500` notes, sinon en regroupant par bloc ou colonne sans perdre un mot selon la section 6 ; si les notes du processus et ses reports atteignent le plafond absolu de `500` notes pleines de la section 6 avant la fin de la zone non-processus, l'arrêt annoncé de la section 6 prime et nomme dans `uncertainties[]` le bloc restant à capturer à part). Place en tête de `uncertainties[]` la consigne à l'utilisateur de **joindre la photo complète comme pièce jointe de la carte** pour conserver la disposition visuelle de la zone non-processus.

---

## 3. Fidélité absolue aux écrits : aucun mot modifié, aucun texte perdu

1. **Aucune correction d'aucun mot ni signe écrit** : recopie la graphie exacte, les abréviations, la ponctuation, les chiffres, les codes, les ronds chiffrés et les lettres isolées **tels qu'ils figurent sur le tableau**. Transcris un chiffre entouré d'un cercle par son caractère encerclé Unicode (`①`, `②`, `③`... ; ou `(1)` s'il est entre parenthèses), **sans jamais lire un rond chiffré ou entouré comme une arobase `@` ni effacer son cercle** ; garde une lettre isolée telle quelle (par exemple `M` gardé `M`, **sans jamais l'interpréter en mot complet ni le remplacer par un autre caractère**). Ne corrige jamais une orthographe inhabituelle ou fautive et ne devine jamais un mot ou un signe pâle ou ambigu : garde la lecture littérale la plus fidèle, pose `"needs_review": true` sur l'objet qui le porte (`lane`, `step`, `flow` ou `note`) et résume le doute dans `uncertainties[]`.
   - **Seule adaptation technique autorisée (garde-fou anti-balise HTML du lecteur `.pmap`)** : le lecteur `.pmap` de Topogenia et le schéma refusent toute séquence `<` immédiatement suivie d'une lettre ASCII ou de `!`, `/` ou `?` (`<[a-zA-Z!/?]`) **dans tous les champs textuels du fichier, notes et entrées `uncertainties[]` comprises**. En revanche, `< 10`, `<= 5`, `<` suivi d'un chiffre ou d'une espace, **ainsi qu'un `<` en fin de texte sans lettre ni `!`, `/` ou `?` après lui**, sont acceptés tels quels : **ne les adapte jamais et ne les cite pas** au titre de ce garde-fou. Si un texte du tableau porte une ou plusieurs séquences où `<` est littéralement collé sans espace devant une lettre ASCII, `!`, `/` ou `?` :
     1. **insère d'abord une seule espace juste après `<` sur chaque séquence concernée** (par exemple `< OK>` ou `< /fin>`) dans le champ visé **ainsi que dans toute note de report**, avant de mesurer les longueurs de la section 6 ;
     2. **pose `"needs_review": true`** sur l'élément concerné (et sur sa note de report éventuelle) ;
     3. **cite obligatoirement chaque séquence adaptée, dans l'ordre exact où elle apparaît dans le texte, en nommant son élément**, dans `uncertainties[]`, **sans jamais recoller `<` à la lettre ou au signe** (le signe `« < »` et sa suite étant toujours placés entre deux paires de guillemets séparées afin que le lecteur humain distingue sans ambiguïté chaque espace ajoutée d'une espace qui figurait déjà sur le tableau). Exemple pour deux séquences adaptées dans le même libellé de l'étape `e2` (transcrit `"Statut < OK> puis < /fin>"`, un éventuel `<` final sans suite restant non adapté et non cité) : `"Étape e2 (label) : séquences adaptées dans l'ordre du texte pour le garde-fou anti-balise .pmap : 1) « < » collé sans espace devant « OK> », transcrit « < OK> » ; 2) « < » collé sans espace devant « /fin> », transcrit « < /fin> »."` Si le nombre de citations sur un même élément dépasse la borne de `500` caractères d'une entrée `uncertainties[]`, répartis-les dans l'ordre sur plusieurs entrées consécutives de `500` caractères au plus, sans en omettre aucune ni jamais recoller `<` à sa suite.
2. **Prénoms et noms conservés partout** : ne remplace **jamais** un prénom, un nom de famille ou des initiales par un rôle générique, quel que soit l'endroit où il est écrit (nom de couloir `lane.name`, libellé d'étape `step.label`, `sheet.actor`, flèche `flow.label` ou `notes`). Si une bande de couloir s'appelle `Marie` ou `Kenji`, écris `"name": "Marie"` ou `"name": "Kenji"`.
3. **Textes hors zone, titres, dates et légendes** :
   - Le titre principal du tableau donne `project.name` (à défaut, nom descriptif court tiré des étapes, avec `"needs_review": true` sur une note d'en-tête si aucun titre n'était écrit). Tout sous-titre, date, nom de salle, participant ou mention en marge hors des boîtes et couloirs est recopié dans `map.notes[]`.
   - Toute **légende** (signification des couleurs de feutre, des lettres ou ronds chiffrés de flux tels que `M`, `①`, `②`, `③` ou des symboles/marques tels que `V`, `X`, `!`, `*`, `※`) est **toujours** recopiée intégralement dans `map.notes[]`, qu'il y ait des étapes (Cas A et C) ou non (Cas B) : lorsqu'une légende définit les ronds chiffrés employés sur les flèches du tableau, conserve leurs caractères encerclés Unicode (`①`, `②`, `③`..., accolés `①②③` s'ils sont écrits côte à côte sans espace) même si leurs petits cercles y sont pâles, sans jamais les réduire en chiffres nus `1 2 3`. Les symboles écrits devant un texte sur le tableau sont conservés dans ce texte.
4. **Couleur d'encre ou de post-it (`ink_color`)** : renseigne `ink_color` sur chaque note lorsque la couleur est identifiable parmi : `black`, `blue`, `red`, `green`, `orange`, `purple`, `yellow`, `pink` (ou `other` pour une autre couleur de feutre distincte, telle que brun ou gris).

---

## 4. Construction des couloirs, étapes, fiches, flux et notes

1. **Couloirs (`map.lanes[]`)** :
   - Une entrée par bande d'acteur, de haut en bas (ou de gauche à droite si les couloirs sont verticaux) : `person` (personne ou rôle), `department` (équipe, service, tiers externe), `system` (uniquement un logiciel agissant seul sans opérateur humain).
   - Processus linéaire dessiné **sans bandes de couloirs** : crée un seul couloir provisoire (`"Acteur à préciser"` / `"Actor to be named"` / `"担当者（未設定）"`) marqué `"needs_review": true`, et signale-le dans `uncertainties[]`.
   - Cadre ou couloir entièrement vide : n'invente aucune étape vide ; si une bande de couloir nommée ne contient aucune étape, garde le couloir avec son nom écrit et `"needs_review": true` (ignore un simple cadre vide sans nom).
2. **Étapes (`map.steps[]`) et fiches (`step.sheet`)** :
   - Boîte d'action -> `task` ; losange ou question `?` -> `decision` ; losange `+` -> `parallel` ; losange `o` -> `inclusive` ; boîte en pointillés / sablier / horloge / délai d'attente -> `wait` ; rond ou ovale de départ -> `start` ; rond ou ovale de fin -> `end`. **Règle d'exclusion absolue** : un rond chiffré (`①`, `②`, `③`, `(1)`...) ou une lettre isolée (`M`, `A`...) posé sur, contre ou à côté d'une flèche n'est **jamais** une étape dans `map.steps[]` (ni `task`, ni `start`, ni `end`, ni `inclusive`) et ne coupe jamais la flèche en deux ; rattache-le uniquement au flux de cette flèche (section 4.3).
   - Colonnes `column` (`0, 1, 2...` de gauche à droite) : renseigne `column` **pour toutes les étapes d'une carte ou pour aucune** ; deux étapes ne partagent jamais la même case `(lane, column, row)`.
   - Liste à puces ou à tirets écrite **dans ou immédiatement sous une boîte d'étape** (`task`, `decision` ou `wait`) avant la flèche suivante : range chaque ligne dans `step.sheet.procedure[]` (`{ "text": "..." }`, selon les bornes et règles de report de la section 6). Durée chiffrée explicite (`15 min`) -> `duration_minutes` ; outil explicitement nommé -> `tools` ; code de règle conforme à `^[A-Za-z0-9._-]{1,40}$` -> `sheet.rules[]` (sinon dans `step.notes[]` avec `"needs_review": true`). N'invente jamais de chiffre, durée, volume, part ou document non écrit.
   - Interdit `.pmap` : **jamais de `sheet`, `raci` ni `sub_map` sur `start`, `end`, `parallel` ou `inclusive`**. Toute précision écrite près de ces quatre types d'étapes va dans `step.notes[]`.
   - Encadré de zoom détaillant une étape (`task`, `decision` ou `wait`) : place-le dans `step.sub_map` avec ses propres identifiants uniques.
3. **Flux (`map.flows[]`)** :
   - Une entrée `{ "source": "...", "target": "...", "label": "..." }` par flèche, dans le sens de la pointe. **Boucles de retour en bas du cadre** : inspecte systématiquement toute la largeur jusqu'au bord inférieur de l'image (y compris sous la ligne du dernier couloir et contre le rebord du tableau) ainsi que le bord supérieur pour suivre de bout en bout chaque longue flèche coudée ou horizontale revenant d'une étape aval vers une étape amont, sans l'omettre ni inverser sa pointe. **Règle unique pour un rond chiffré ou une lettre isolée sur une flèche** : 1) si la flèche ne porte aucune condition, écris ce signe tel quel dans `flow.label` (ex. `"label": "M"` ou `"label": "①"`, le second allant dans `flow.notes[]` s'il y en a deux) ; 2) **quand la flèche porte déjà une condition** (`Oui`, `Non`, `KO`, `< 10`, `はい`, `いいえ`...), réserve `flow.label` à la seule condition et écris chaque rond chiffré ou lettre isolée de cette flèche dans `flow.notes[]` (`{ "text": "②", "ink_color": "..." }`, avec `"needs_review": true` sur l'objet porteur si le signe est douteux). Un trait sans pointe reliant deux boîtes consécutives dans le sens de lecture produit un flux marqué `"needs_review": true`. N'écris jamais `route`.
4. **Notes (`step.notes[]`, `flow.notes[]`, `map.notes[]`)** :
   - Post-it ou annotation proche d'une étape ou relié à elle par un trait fin sans pointe -> `step.notes[]` de cette étape.
   - Annotation portée par une flèche (hors court libellé `<= 60` car. placé dans `flow.label`), ainsi que tout rond chiffré ou lettre isolée posé sur une flèche qui porte déjà une condition dans `flow.label` -> `flow.notes[]` de ce flux.
   - **Aucune note hors des cases perdue** : balaie systématiquement tout l'espace hors des boîtes d'étapes (espaces libres dans les couloirs, zone sous le dernier couloir, quatre marges, coins et bords du cadre, post-it isolés ou remarques manuscrites sans boîte) ; toute note générale, remarque hors case non reliée à une étape précise, titre secondaire, légende ou texte de zone non-processus -> `map.notes[]` (dans l'ordre de lecture haut -> bas, gauche -> droite).
   - En cas d'hésitation sur l'étape ou le flux cible d'une note, rattache-la à l'élément le plus proche (ou à `map.notes[]`) avec `"needs_review": true`. N'écris jamais de coordonnées d'écart sur une note : l'application la place.

---

## 5. Cas réels de séance de travail

1. **Ratures et traits coupant un mot** :
   - Mot ou boîte **clairement barré ou rayé mais encore déchiffrable** : n'en fais ni une étape ni un flux actif, mais **conserve les mots déchiffrés** dans une note (`step.notes[]` de l'étape voisine ou `map.notes[]`) préfixée par `[Raturé] ` (`[Crossed out] ` en `en`, `[取消線] ` en `ja`) avec `"needs_review": true`. Si un bloc gribouillé est totalement indéchiffrable, crée une note `[Rature illisible - emplacement : ...]` avec `"needs_review": true`.
   - **Trait ambigu** traversant un mot (flèche coupant un texte, soulignement maladroit) : garde l'élément à sa place normale (étape, flux ou note) avec son texte exact et `"needs_review": true`.
2. **Tableau mal effacé et feutres pâles** :
   - Un feutre usé de la séance en cours peut être très pâle : **en cas de doute entre un écrit pâle de la séance et un résidu d'effacement, ne l'écarte jamais**. Garde-le à sa place (ou en note préfixée `[Trace pâle à confirmer] ` / `[Faint text to confirm] ` / `[薄い文字・要確認] `) avec tous ses mots lus et `"needs_review": true`.
   - Si des mots déchiffrables en arrière-plan appartiennent visiblement à un tableau antérieur mal effacé (coupés sans cohérence par les traits frais du schéma actuel), ne les mêle ni aux étapes ni aux flux : recopie les mots déchiffrables dans une note de schéma `map.notes[]` préfixée par `[Trace d'effacement antérieur ?] ` (`[Prior board trace?] ` / `[消し残し？] `) avec `"needs_review": true`. Si seules des ombres grises sans caractère lisible subsistent, signale la zone dans `uncertainties[]`.
3. **Personne, bras, reflet ou objet devant le tableau** :
   - N'invente **jamais** le mot, l'étape ni la flèche masqués. Transcris uniquement ce qui est visible (un mot tronqué par l'obstacle est recopié pour sa partie visible suivi de `[...]` avec `"needs_review": true`). Laisse les liaisons interrompues sans flèche devinée, marque les étapes bordant la zone cachée, et décris l'occultation en tête de `uncertainties[]` (en conseillant de joindre une photo dégagée si disponible).
4. **Deux à quatre photos partielles d'un même grand tableau (avec recouvrement)** :
   - La capture accepte **1 à 4 photos**. Si plus de 4 photos sont jointes, traite uniquement les 4 premières dans l'ordre fourni et liste les photos restantes en tête de `uncertainties[]` selon l'ordre de la section 6 pour qu'elles fassent l'objet d'une seconde capture.
   - Sur 2 à 4 photos d'un même tableau prises avec bande de recouvrement, réunis la lecture en une seule carte `map`.
   - **Règle anti-perte sur le recouvrement** : **deux post-it ou deux notes portant le même texte de part et d'autre d'une zone de recouvrement (ou à deux emplacements distincts du tableau) restent deux notes distinctes**. Ne fusionne deux apparitions entre deux photos consécutives que si la géométrie des voisins, la forme et la couleur prouvent qu'il s'agit du **même objet physique photographié deux fois** dans la bande commune ; au moindre doute, garde les deux éléments et marque le second.
   - Toute flèche coupée à la frontière entre deux vues dont le raccord n'est pas géométriquement certain est marquée (ou laissée ouverte en marquant les deux étapes de bord avec mention dans `uncertainties[]`).
5. **Schéma réparti sur deux tableaux distincts (ou deux feuilles séparées)** :
   - Si le second tableau dessine des bandes de couloirs sans réécrire leurs noms, ne réutilise les couloirs du premier tableau **que si le second tableau comporte exactement le même nombre de bandes tracées dans la même orientation (horizontale ou verticale) et dans le même ordre, sans titre de bande contradictoire** ; dans tout autre cas, crée des couloirs provisoires distincts marqués `"needs_review": true` (`"Acteur à préciser"` / `"Actor to be named"` / `"担当者（未設定）"`). Dans tous les cas, marque la première étape reportée de chaque bande du second tableau et signale ce report dans `uncertainties[]`.
   - **Aucun lien inventé entre deux tableaux** : ne crée un flux `flow` entre une étape du tableau 1 et une étape du tableau 2 **que s'il existe un renvoi écrit explicite des deux côtés** (par exemple `(A)` vers `(A)`, `(1)` vers `(1)`, `suite -> p.2` / `suite de p.1`), et marque ce flux. **En l'absence de renvoi écrit, ne crée aucune flèche entre les deux tableaux**, même si une flèche sort au bord droit du premier face à une entrée du second : marque l'étape de sortie et l'étape d'entrée et signale l'absence de renvoi écrit dans `uncertainties[]`.
6. **Écriture verticale (notamment en japonais `縦書き`)** :
   - Plusieurs boîtes empilées de haut en bas **reliées entre elles par des flèches verticales** forment un flux vertical d'étapes : convertis leur ordre de lecture en colonnes `0, 1, 2...`.
   - En revanche, **un texte écrit verticalement de haut en bas en marge, sur un post-it ou à côté d'une boîte/flèche sans chaîne de flèches reliant plusieurs boîtes est une note** (`step.notes[]`, `flow.notes[]` ou `map.notes[]`), **jamais une étape**. En cas de doute, fais-en une note marquée.

---

## 6. Ordre d'adaptation, bornes `.pmap` 1.7 et règles de découpe ou report sans troncature

**Ordre obligatoire des opérations sur chaque texte lu** : applique **d'abord** l'insertion d'espace anti-balise `< ` de la section 3.1 sur toute séquence `<[a-zA-Z!/?]`, **puis** mesure toutes les bornes de longueur ci-dessous sur le texte **déjà adapté** (afin qu'une insertion d'espace ne fasse jamais dépasser une borne comme `1 000` ou `2 000` caractères). Toute note de report reçoit ce même texte intégral déjà adapté (puisque `note.text` est soumis au même garde-fou anti-balise), chaque séquence d'origine adaptée étant citée dans l'ordre du texte avec son élément, en deux morceaux disjoints dans `uncertainties[]` conformément à la section 3.1 (tandis qu'un `<` en fin de texte sans lettre ni `!`, `/` ou `?` après lui n'est ni adapté ni cité).

Ne tronque jamais un texte lu (hors le plafond matériel absolu de `500` notes pleines décrit ci-dessous) :
- **2 000 caractères maximum par note (`note.text`)** : si un texte déjà adapté à ranger en note dépasse `2 000` caractères, **découpe-le sans perdre un seul caractère** aux sauts de ligne ou entre deux mots en plusieurs notes consécutives sur la même ancre, numérotées `[1/2] ...`, `[2/2] ...` (préfixe compris dans les `2 000` caractères).
- **Reports intégraux obligatoires des champs courts vers les notes** (mesurés après adaptation `< ` éventuelle) :
  - `step.label` <= `150` car. : au-delà, garde le début (`<= 150` car., coupé entre deux mots) dans `step.label`, marque l'étape `"needs_review": true` et recopie **le texte intégral adapté** dans `step.notes[]` (découpé par tranches de `2 000` car. si nécessaire).
  - `sheet.procedure[]` <= `50` lignes de `1 000` car. max chacune : **si une ligne adaptée dépasse `1 000` caractères**, garde le début (`<= 1 000` car., coupé entre deux mots) dans `sheet.procedure[].text`, marque l'étape `"needs_review": true` et recopie **la ligne intégrale adaptée** dans `step.notes[]` (découpée par tranches de `2 000` car. si besoin). **Si une boîte comporte plus de `50` lignes de procédure**, place les `50` premières lignes dans `sheet.procedure[]`, marque l'étape `"needs_review": true` et recopie toutes les lignes adaptées à partir de la `51`e dans `step.notes[]`.
  - `lane.name` <= `150` car. et `project.name` <= `200` car. : en cas de dépassement, garde le début sous la borne dans le champ (en marquant le couloir pour `lane.name`) et recopie le texte intégral adapté dans `map.notes[]` marqué `"needs_review": true`.
  - `flow.label` <= `60` car. : en cas de dépassement, garde le début (`<= 60` car., coupé entre deux mots) dans `flow.label`, marque le flux `"needs_review": true` et recopie le texte intégral adapté dans `flow.notes[]`.
  - Tout autre champ borné d'une fiche (`tools`, `actor`, `purpose` <= `4 000` car., `procedure[].tool`, `inputs[].name` ou `outputs[].name` <= `200` car., `free_text` <= `20 000` car.) qui dépasserait sa borne suit la même règle : début sous la borne dans le champ, marque sur l'étape et texte intégral adapté dans `step.notes[]`.
- **500 notes maximum par carte** (somme de `map.notes[]`, de tous les `steps[].notes[]` et de tous les `flows[].notes[]` d'une même carte) :
  - Compte d'abord les notes d'étapes et de flux (reports intégraux ci-dessus compris), puis les notes de schéma `map.notes[]`. Si le total des notes de la carte dépasse `500` (par exemple les cellules d'une grande grille), **regroupe les lignes d'un même bloc ou d'une même colonne en notes multilignes (`\n`, jusqu'à `2 000` caractères par note, en conservant 100 % des mots adaptés)** pour que la somme totale des notes de la carte reste `<= 500`.
  - **Plafond matériel absolu (`500` notes pleines de `2 000` caractères, soit `1 000 000` de caractères) - primauté sur « transcrire tous les textes »** : dans le cas extrême où même le regroupement en `500` notes pleines ne suffirait pas à contenir tous les écrits (par exemple un tableau mixte cumulant de longs reports et une très grande grille), **cette règle d'arrêt prime sur l'exigence de transcrire tous les textes des Cas B et C**. Remplis jusqu'à la `500`e note dans l'ordre ci-dessus (sans couper au milieu d'un mot sur la `500`e note, marquée `"needs_review": true`), puis annonce en tête de `uncertainties[]` (voir l'ordre fixe ci-dessous) le numéro de photo et le titre ou l'emplacement exact du bloc restant à capturer dans un second fichier `.pmap`.
- **Liste `uncertainties[]` (`50` entrées de `500` caractères maximum, soumises elles aussi au garde-fou anti-balise `< `)** :
  - **Ordre fixe des entrées de tête** (lorsque plusieurs avis globaux coexistent, place-les dans cet ordre exact au début de `uncertainties[]`) :
    1. consigne à l'utilisateur de **joindre la ou les photos d'origine comme pièce jointe de la carte** (Cas B, Cas C ou zone masquée) ;
    2. liste des **photos restantes non traitées** (à partir de la 5e photo si plus de 4 photos ont été fournies) ;
    3. point exact d'**arrêt de la transcription** (photo et bloc restant) si le plafond absolu de `500` notes pleines a été atteint.
  - Il n'y a aucun plafond sur le nombre d'éléments portant `"needs_review": true` dans la carte. Si plus de `50` doutes doivent être expliqués dans `uncertainties[]` après les entrées de tête ci-dessus, **regroupe-les par catégorie en citant les identifiants concernés**, selon cette liste fermée de **7 catégories** dans cet ordre :
    1. graphie inhabituelle conservée ou espace anti-balise `< ` insérée (en citant chaque séquence adaptée dans l'ordre du texte avec son élément, « `<` » et la suite séparément comme en section 3.1, réparties sur plusieurs entrées de `500` caractères au plus si nécessaire, sans citer un `<` final non adapté) ;
    2. écriture pâle ou trace d'effacement antérieur ;
    3. rature ou trait coupant un écrit ;
    4. zone masquée par un obstacle ou un reflet ;
    5. couloir provisoire, flèche sans pointe ou rattachement de note hésitant ;
    6. raccord entre photos partielles ou entre deux tableaux ;
    7. report intégral en note d'un champ dépassant sa borne.
- **Contrôles bloquants** : `format` = `"topogenia"` ; `version` = `"1.7"` ; identifiants (`c1`, `e1`, `d1`...) uniques dans tout le fichier ; `step.lane`, `flow.source` et `flow.target` dans la même carte ; pas de flèche réflexive ni en double `(source, target)` ; omettre `"needs_review"` quand tout est net ; aucun caractère de contrôle interdit ni caractère invisible bidirectionnel (`U+202A..U+202E`, `U+2066..U+2069`, `U+FFFE`, `U+FFFF`), et aucune séquence `<[a-zA-Z!/?]` nulle part (section 3.1).

---

## 7. Réponse attendue, exemple et schéma JSON `.pmap` 1.7

Réponds **uniquement** par le contenu du fichier `.pmap` version `1.7`, dans un seul bloc de code `json`, sans aucun texte avant ni après.

### Exemple (tableau avec prénom gardé, post-it jaune, rature conservée en note à vérifier et mot douteux marqué sur l'étape)

```json
{
  "format": "topogenia",
  "version": "1.7",
  "generated_by": "Capture de tableau blanc",
  "project": {
    "name": "Réservation de salle",
    "language": "fr"
  },
  "map": {
    "lanes": [
      { "id": "c1", "name": "Marie", "type": "person" },
      { "id": "c2", "name": "Accueil", "type": "department" }
    ],
    "steps": [
      { "id": "e1", "lane": "c1", "label": "Demande reçue", "type": "start", "column": 0 },
      {
        "id": "e2",
        "lane": "c1",
        "label": "Vérifier le planning partagé",
        "type": "task",
        "column": 1,
        "sheet": {
          "duration_minutes": 5,
          "tools": "Tableur",
          "procedure": [
            { "text": "Ouvrir l'onglet du mois" },
            { "text": "Bloquer le créneau demandé" }
          ]
        },
        "notes": [
          { "text": "Vérifier aussi la clé du vidéoprojecteur", "ink_color": "yellow" }
        ]
      },
      {
        "id": "e3",
        "lane": "c2",
        "label": "Confirmer la réservaton",
        "type": "task",
        "column": 2,
        "needs_review": true,
        "notes": [
          { "text": "[Raturé] Envoyer copie papier", "ink_color": "red", "needs_review": true }
        ]
      },
      { "id": "e4", "lane": "c2", "label": "Salle réservée", "type": "end", "column": 3 }
    ],
    "flows": [
      { "source": "e1", "target": "e2" },
      { "source": "e2", "target": "e3" },
      { "source": "e3", "target": "e4" }
    ],
    "notes": [
      { "text": "Légende feutres : rouge = point à trancher, jaune = rappel matériel", "ink_color": "black" }
    ]
  },
  "uncertainties": [
    "Étape e3 : graphie écrite sur le tableau conservée telle quelle (« réservaton ») ; note rouge barrée conservée pour vérification."
  ]
}
```

### Schéma JSON du fichier `.pmap` 1.7 (profil complet écrit par l'IA)

Ce schéma embarqué décrit l'intégralité des propriétés autorisées dans la réponse `.pmap` `1.7` (les champs réservés aux réglages internes de l'application comme `flow.route` ou les écarts manuels de placement des notes en sont volontairement absents ; `uncertainties[]` référence `$defs/text` conformément au contrôle `TextRules` exécuté par `PmapReader` sur chaque entrée).

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "pmap-1.7-capture.schema.json",
  "title": "Fichier .pmap version 1.7 produit par la consigne de capture",
  "type": "object",
  "required": ["format", "version", "project", "map"],
  "additionalProperties": false,
  "properties": {
    "format": { "const": "topogenia" },
    "version": { "const": "1.7" },
    "generated_by": { "$ref": "#/$defs/plain_string" },
    "generated_at": { "$ref": "#/$defs/plain_string" },
    "project": { "$ref": "#/$defs/project" },
    "map": { "$ref": "#/$defs/map" },
    "rules": { "$ref": "#/$defs/rules" },
    "uncertainties": {
      "type": "array",
      "maxItems": 50,
      "items": {
        "allOf": [
          { "$ref": "#/$defs/text" },
          { "minLength": 1, "maxLength": 500 }
        ]
      }
    }
  },
  "$defs": {
    "plain_string": {
      "type": "string",
      "not": { "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]" }
    },
    "text": {
      "type": "string",
      "pattern": "\\S",
      "allOf": [
        { "not": { "pattern": "<[a-zA-Z!/?]" } },
        { "not": { "pattern": "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F]" } },
        { "not": { "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]" } }
      ]
    },
    "id": {
      "type": "string",
      "minLength": 1,
      "maxLength": 64,
      "pattern": "^\\S(.*\\S)?$",
      "not": { "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]" }
    },
    "ink_color": {
      "enum": ["black", "blue", "red", "green", "orange", "purple", "yellow", "pink", "other"]
    },
    "note": {
      "type": "object",
      "required": ["text"],
      "additionalProperties": false,
      "properties": {
        "text": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "minLength": 1, "maxLength": 2000 }
          ]
        },
        "ink_color": { "$ref": "#/$defs/ink_color" },
        "needs_review": { "const": true }
      }
    },
    "project": {
      "type": "object",
      "required": ["name", "language"],
      "additionalProperties": false,
      "properties": {
        "code": {
          "type": "string",
          "pattern": "^[A-Z]{3,6}$"
        },
        "name": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 200 }
          ]
        },
        "language": {
          "type": "string",
          "minLength": 2,
          "maxLength": 35,
          "not": { "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]" }
        },
        "description": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 4000 }
          ]
        },
        "workday_hours": { "type": "number", "minimum": 1, "maximum": 24 },
        "fte_hours_per_month": { "type": "number", "minimum": 1, "maximum": 744 },
        "glossary": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 4000 }
          ]
        }
      }
    },
    "map": {
      "type": "object",
      "required": ["lanes"],
      "additionalProperties": false,
      "properties": {
        "lanes": {
          "type": "array",
          "minItems": 1,
          "maxItems": 200,
          "items": { "$ref": "#/$defs/lane" }
        },
        "steps": {
          "type": "array",
          "maxItems": 5000,
          "items": { "$ref": "#/$defs/step" }
        },
        "flows": {
          "type": "array",
          "items": { "$ref": "#/$defs/flow" }
        },
        "notes": {
          "type": "array",
          "maxItems": 500,
          "items": { "$ref": "#/$defs/note" }
        }
      }
    },
    "lane": {
      "type": "object",
      "required": ["id", "name"],
      "additionalProperties": false,
      "properties": {
        "id": { "$ref": "#/$defs/id" },
        "name": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 150 }
          ]
        },
        "type": { "enum": ["person", "department", "system"] },
        "headcount": { "type": "integer", "minimum": 0, "maximum": 100000 },
        "needs_review": { "const": true }
      }
    },
    "step": {
      "type": "object",
      "required": ["id", "lane", "label"],
      "additionalProperties": false,
      "properties": {
        "id": { "$ref": "#/$defs/id" },
        "lane": { "$ref": "#/$defs/plain_string" },
        "label": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 150 }
          ]
        },
        "type": {
          "enum": ["task", "decision", "parallel", "inclusive", "wait", "start", "end"]
        },
        "column": { "type": "integer", "minimum": 0, "maximum": 10000 },
        "row": { "type": "integer", "minimum": 0, "maximum": 50 },
        "automation": { "enum": ["manual", "in_progress", "automated"] },
        "value_class": { "enum": ["value_added", "necessary", "waste"] },
        "raci": {
          "type": "object",
          "additionalProperties": { "enum": ["A", "S", "C", "I", "R"] }
        },
        "volume": {
          "type": "object",
          "required": ["quantity", "period"],
          "additionalProperties": false,
          "properties": {
            "quantity": { "type": "number", "minimum": 0, "maximum": 1000000 },
            "period": { "enum": ["day", "week", "month", "year"] }
          }
        },
        "sub_map": { "$ref": "#/$defs/map" },
        "sheet": { "$ref": "#/$defs/sheet" },
        "notes": {
          "type": "array",
          "maxItems": 500,
          "items": { "$ref": "#/$defs/note" }
        },
        "needs_review": { "const": true }
      }
    },
    "flow": {
      "type": "object",
      "required": ["source", "target"],
      "additionalProperties": false,
      "properties": {
        "source": { "$ref": "#/$defs/plain_string" },
        "target": { "$ref": "#/$defs/plain_string" },
        "label": {
          "allOf": [
            { "$ref": "#/$defs/text" },
            { "maxLength": 60 }
          ]
        },
        "share": { "type": "number", "minimum": 0, "maximum": 100 },
        "notes": {
          "type": "array",
          "maxItems": 500,
          "items": { "$ref": "#/$defs/note" }
        },
        "needs_review": { "const": true }
      }
    },
    "sheet": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "actor": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 4000 }] },
        "purpose": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 4000 }] },
        "tools": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 4000 }] },
        "frequency": {
          "enum": ["daily", "weekly", "monthly", "month_end_close", "quarterly", "yearly", "occasional", "per_case"]
        },
        "duration_minutes": { "type": "number", "minimum": 0 },
        "duration_min_minutes": { "type": "number", "minimum": 0 },
        "duration_max_minutes": { "type": "number", "minimum": 0 },
        "lead_time": {
          "type": "object",
          "required": ["value", "unit"],
          "additionalProperties": false,
          "properties": {
            "value": { "type": "number", "minimum": 0, "maximum": 100000 },
            "unit": { "enum": ["minute", "hour", "day"] }
          }
        },
        "procedure": {
          "type": "array",
          "maxItems": 50,
          "items": {
            "type": "object",
            "required": ["text"],
            "additionalProperties": false,
            "properties": {
              "id": { "$ref": "#/$defs/id" },
              "text": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 1000 }] },
              "tool": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 200 }] },
              "nature": {
                "enum": ["extract", "copy_paste", "re_enter", "format", "calculate", "check", "chase", "file", "send", "wait"]
              }
            }
          }
        },
        "free_text": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 20000 }] },
        "outputs": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["name"],
            "additionalProperties": false,
            "properties": {
              "id": { "$ref": "#/$defs/id" },
              "name": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 200 }] },
              "location": { "$ref": "#/$defs/plain_string" },
              "medium": { "enum": ["paper", "email", "spreadsheet", "file", "software", "other"] }
            }
          }
        },
        "inputs": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["name"],
            "additionalProperties": false,
            "properties": {
              "id": { "$ref": "#/$defs/id" },
              "name": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 200 }] },
              "location": { "$ref": "#/$defs/plain_string" },
              "wait_hours": { "type": "number", "minimum": 0, "maximum": 100000 },
              "medium": { "enum": ["paper", "email", "spreadsheet", "file", "software", "other"] }
            }
          }
        },
        "uses": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["document"],
            "additionalProperties": false,
            "properties": {
              "document": { "$ref": "#/$defs/plain_string" },
              "wait_hours": { "type": "number", "minimum": 0, "maximum": 100000 },
              "percent_complete_accurate": { "type": "integer", "minimum": 0, "maximum": 100 },
              "pain_point": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 2000 }] },
              "lost_hours_per_month": { "type": "number", "minimum": 0, "maximum": 99999.9 },
              "action": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 500 }] },
              "owner": { "allOf": [{ "$ref": "#/$defs/text" }, { "maxLength": 150 }] },
              "due_date": { "type": "string", "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }
            }
          }
        },
        "rules": {
          "type": "array",
          "maxItems": 50,
          "items": { "type": "string", "pattern": "^[A-Za-z0-9._-]{1,40}$" }
        }
      }
    },
    "rules": {
      "type": "object",
      "required": ["items"],
      "additionalProperties": false,
      "properties": {
        "default_language": { "type": "string", "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", "maxLength": 35 },
        "items": {
          "type": "array",
          "minItems": 1,
          "maxItems": 2000,
          "items": {
            "type": "object",
            "required": ["id", "title", "text", "status"],
            "additionalProperties": false,
            "properties": {
              "id": { "type": "string", "pattern": "^[A-Za-z0-9._-]{1,40}$" },
              "title": { "type": "object", "additionalProperties": { "$ref": "#/$defs/plain_string" } },
              "text": { "type": "object", "additionalProperties": { "$ref": "#/$defs/plain_string" } },
              "example": { "type": "object", "additionalProperties": { "$ref": "#/$defs/plain_string" } },
              "status": { "enum": ["proposed", "approved", "retired"] }
            }
          }
        }
      }
    }
  }
}
```
