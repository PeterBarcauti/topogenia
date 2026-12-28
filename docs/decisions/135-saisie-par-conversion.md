<!-- 135-saisie-par-conversion.md -->
<!-- The preference « Saisie par conversion » (3.6, lot 1): for a family of input methods that convert, never for one language, the direct typing on a step goes through its own name field, held ready in the step chosen alone, so that a conversion begins at the first letter; the direct typing of the 3.5 stays the default; two keys of preferences.ts (the switch, the witness « already offered »); the switch at the end of the zone Display of the ribbon; the offer made once, when a conversion begins right after the letter that opened the name; Enter opens the sheet while nothing is typed, the step is still dragged, leaving without typing writes nothing, the Space bar stays the Hand (the one key taken by the input method that the guard A1 leaves to the map), Ctrl+V without a text typed stays the paste of the map; the spreadsheets compared, Enter without typing in Excel, LibreOffice Calc and Google Sheets; what is set aside; what the lot 1 codes, the lists of the tests it completes, what it still verifies (screen reader, touch) -->

# 135 - La préférence « Saisie par conversion »

Statut : acceptée le 07/12/2026 au lot 0 de la 3.6 (tâche 0.29), précisée le même jour après relecture (neuf points,
rien ne change de voie), écrite avant le code du lot 1, sur la mesure M3 (tâche
0.4). Écrit la règle du plan de la 3.6, gardé hors du dépôt (III.A, A2, lignes 510-540 ; IV bis, ligne 2928 ; V, ligne
2967 ; VI, lignes 3175-3176), sur la voie que la mesure a retenue. Le rapport de la mesure fait foi
(`lots/lot-0/mesures/saisie-conversion/rapport.md`, gardé hors du dépôt, cité « rapport ») ; la recherche de l'auditeur
sur deux autres tableurs est jointe à côté (`second-tableur-auditeur.md`, citée « recherche »). Le prototype mesuré
(branche `prototype-a2`, commit `b9f3adc`) n'est jamais fusionné : il montre la voie, il n'est pas la livraison. Suit la
décision 134 (aucun code de langue dans un script).

## Contexte

- **Une famille de méthodes de saisie.** Les écritures saisies par conversion se tapent par une méthode de saisie qui
  compose une lecture, puis la convertit, dans un champ qui a le focus. La 3.6 corrige pour la famille, jamais pour une
  langue (plan I.1, lignes 319-321). Le japonais en est l'exemple mesuré, par la méthode japonaise de Windows (rapport,
  section 2) ; le chinois, saisi par conversion lui aussi, en profite par le même code, sans avoir été mesuré. Le
  coréen compose ses syllabes sans fenêtre de candidats dans le cas courant, mais ouvre lui aussi une composition
  (UI Events du W3C, section 3.6) : le même défaut s'y produit, et le même code le couvre, sans avoir été mesuré. Le
  nom du réglage reste « Saisie par conversion », celui du plan : il parle aux personnes qui convertissent, les plus
  nombreuses ; « composition » est un mot technique. Le manuel nomme les trois familles.
- **La frappe directe d'aujourd'hui.** Sur une étape choisie seule, une lettre ouvre le nom de l'étape avec cette lettre
  (`web/src/features/map/canvas/useCanvasKeys.ts:91-103`, `text: event.key`). La touche est prise hors d'un champ, là où
  le navigateur tient la méthode de saisie éteinte (plan, lignes 477-478). Mesuré, méthode allumée : « k » arrive en
  clair et ouvre le nom, la conversion ne commence qu'à la touche suivante, et le nom devient « kあ ». C'est le défaut de
  la première lettre. Méthode éteinte, « kaku » se tape comme aujourd'hui (rapport, section 4, « La proposition et la
  voie sûre » ; capture 01).
- **Ce que la méthode envoie.** Sous Windows, une touche prise par la méthode arrive en appui « Process » (code 229), puis
  en deux relâchements, « Process » et son vrai nom, au même `code` ; une Espace qui convertit de même (mesure 0.3 du lot
  0, `lots/lot-0/mesures/ime-reel/rapport.md`, lignes 55-56). La garde de A1, codée au lot 1, arrête ces touches avant
  les gestionnaires et écarte le relâchement d'un appui pris par son `code` (plan, lignes 491-497 ; mesure 0.3, ligne
  122). Le prototype a été mesuré sans cette garde.
- **Les gestes voisins.** Hors d'un champ, `v` et `h` choisissent la flèche et la Main
  (`web/src/features/map/state/commands/toolCommands.ts:61-62`, `useCanvasKeys.ts:113` ; essai
  `web/src/features/map/canvas/naming.test.tsx:139-140`). Entrée sur une étape choisie ouvre sa fiche
  (`useCanvasKeys.ts:66-84`, `web/src/features/map/state/commands/menuCommands.ts:129-130`) ; le nom s'ouvre par F2, le
  double clic, le second clic et le menu (plan, lignes 478-479). Le champ du nom, qui sert aux étapes et aux couloirs,
  garde toutes ses touches (`web/src/features/map/nodes/LabelInput.tsx:39-49`) et porte la classe qui interdit le glisser
  (`:51`). Une traduction s'écrit sans comparer au texte d'avant
  (`web/src/features/map/state/actions/translations.ts:61-62`).
- **Où se règle une préférence.** L'application n'a aucun écran de préférences (`web/src/app/AccountMenu.tsx:73` : la
  langue, la mise à jour, Quitter). Les préférences de la carte sont des bascules gardées par le navigateur, jamais par
  la base (`web/src/features/map/state/preferences.ts`) ; la question de la voix est posée une fois, son témoin gardé
  (`preferences.ts:27-28`, `web/src/features/map/presenter/voiceSwitch.ts:23`, `:50`). Les bascules d'affichage sont
  dans la zone Affichage du ruban (`toolCommands.ts:86-92`, `web/src/features/map/state/commands/mapCommands.ts:89`),
  montrée à tous les rôles et dans la vue BPMN (`mapCommands.ts:186`).
- **La mesure.** Le prototype tient le champ du nom prêt dans l'étape choisie seule, sous le réglage ; il est essayé dans
  Edge, sur la vraie méthode japonaise de Windows, avec l'automate de la tâche 0.3 (rapport, sections 2 et 3). Au passage
  retenu, les six points de robustesse (curseur, copier-coller, raccourcis, lecteur d'écran, clavier tactile, barre
  d'espace) et les trois effets d'un champ tenu prêt (plan, lignes 531-537) sont justes, la condition de la proposition
  aussi (rapport, sections 1 et 4). La conversion commence dès la première lettre : かくにん puis 確認, une seule
  composition, dans le même champ, le nom enregistré sans lettre latine (rapport, section 4, « Curseur » ; captures 03 à
  06). Deux défauts du prototype, le second clic et Maj+clic, ont été corrigés et rejoués justes (rapport, section 6).
  Le lecteur d'écran et le toucher n'y sont que simulés (rapport, section 9).
- **Les tableurs, référence du réglage** (plan, lignes 538-539). Excel est mesuré (rapport, section 7). LibreOffice Calc
  et Google Sheets sont décrits sur leur documentation officielle (recherche, section 1) : LibreOffice n'est pas
  installé, le second tableur n'est pas mesuré (rapport, section 9).

  | Geste | Excel (mesuré) | LibreOffice Calc (documenté) | Google Sheets (documenté) | La carte, avec le réglage (mesuré) |
  |---|---|---|---|---|
  | Première lettre sur une cellule ou une étape choisie | La conversion commence à la première lettre | Se tape dans la cellule choisie, conversion comprise ([S1], [S5]) | Se tape dans la cellule qui a le focus, sans mode d'édition à ouvrir d'abord ([S6], [S7]) ; l'amorce de la conversion n'est pas documentée | La conversion commence à la première lettre |
  | **Entrée sans rien taper** | Descend d'une cellule | Descend, dans la direction réglée, quand l'option qui fait passer Entrée en mode d'édition est décochée ; ouvre l'édition quand elle est cochée ([S2], [S3]) | Sur une cellule seule, ouvre l'édition de son contenu ; dans une plage choisie, descend ([S7]) | Ouvre la fiche de l'étape |
  | Échap pendant la frappe | Abandonne : la cellule reste vide | Abandonne la saisie de la cellule ([S1], [S4]) ; l'effet sur la seule composition n'est pas documenté | Non documenté | Abandonne : le nom ne change pas |
  | Espace seule, méthode allumée | Tape un blanc U+3000, validé par Entrée | Non documenté | Non documenté | La Main ; rien n'est tapé |
  | Entrée après la conversion | Valide la conversion, puis la cellule ; le choix descend | Valide la conversion ([S5], [S9]), puis la cellule, et descend ([S1] à [S4]) ; le nombre d'appuis n'est pas documenté | Valide la conversion ([S9]), puis la cellule ([S6]) ; le partage des appuis n'est pas documenté | La méthode valide sa conversion ; un nouvel appui valide le nom ; l'étape reste choisie |

  Les trois tableurs se tapent dès la première lettre sur une cellule choisie, conversion comprise : la frappe directe
  par le champ prêt suit le geste courant (rapport, section 7 ; recherche, section 3, point 1). **Entrée sans rien taper
  les sépare** : Excel descend d'une cellule ; Calc aussi quand l'option est décochée, ou ouvre l'édition quand elle est
  cochée ; Google Sheets ouvre l'édition de la cellule seule et ne descend que dans une plage choisie. Ce geste touche
  la navigation à vide, pas la frappe (recherche, section 3, point 2). Les sources citées : [S1] à [S4], l'aide
  japonaise de LibreOffice Calc ([S2] : les options générales de Calc ; [S3] : ses raccourcis) ; [S5], le ticket
  152293 du suivi des défauts de The Document Foundation ; [S6] à [S8], l'aide japonaise de Google Sheets ([S7] : Google
  Sheets avec un lecteur d'écran) ; [S9], l'aide de la méthode japonaise de Microsoft. Leurs adresses, lues le
  07/12/2026, sont dans la recherche, section 2.

## Décision

1. **Une préférence de la personne, pour une famille de méthodes de saisie.** Le réglage « Saisie par conversion » fait
   passer la frappe directe par le champ du nom lui-même, tenu prêt dans l'étape choisie seule, pour toute méthode de
   saisie par conversion ; le japonais en est l'exemple. Le réglage ne lit ni la langue de l'interface, ni celle de la
   carte : il est à la personne, et un employé japonais dont l'interface est en anglais en profite (plan, lignes 515-517).
   - Sans le réglage, la frappe directe de la 3.5 reste le défaut, à la ligne près, pour toutes les langues (plan,
     lignes 513-514 ; essai `naming.test.tsx:109`).
   - La voie sûre ne change pas : F2, le double clic, le second clic et le menu « Renommer » ouvrent le champ du nom,
     tout le nom choisi ; Entrée ouvre la fiche (plan, lignes 511-512 ; rapport, section 4).
2. **Deux clés de `preferences.ts`**, sur le modèle de la question de la voix (`preferences.ts:27-28`) :
   - `imeTyping`, gardée sous `app.imeTyping` : la bascule ;
   - `imeTypingOffered`, gardée sous `app.imeTypingOffered` : le témoin « déjà proposé ».
   Deux bascules comme les autres : écrites `'1'` ou `'0'`, éteintes par défaut, hors des calques qui s'excluent
   (`LAYERS`, `preferences.ts:64`). Rien dans le fichier, rien vers l'hôte (plan, ligne 530).
3. **La bascule dans la zone Affichage du ruban.** Une commande `ime-typing`, bascule de `toolCommands.ts` sur la clé
   `imeTyping`, texte `ribbon.ime_typing`, icône `Languages` de `lucide-react`, déjà livrée ; à la fin de la zone
   `display`, après `bpmn` (`mapCommands.ts:89`), comme dans le prototype (rapport, section 3). Elle est enfoncée quand
   le réglage est allumé (capture 02). La zone est montrée à tous les rôles et dans la vue BPMN (`mapCommands.ts:186`) :
   la bascule aussi, puisque le réglage suit la personne et non ses droits sur une carte ; elle se rallume et s'éteint
   depuis n'importe quelle carte. C'est le seul endroit où le réglage se règle, hors de la proposition (plan, lignes
   518-521).
4. **La proposition, une seule fois.**
   - **Quand** : le nom vient d'être ouvert par une lettre, par la frappe directe sans le réglage ; rien d'autre n'y est
     tapé ; une composition commence. C'est le signe qu'une conversion commence juste après la première lettre (plan,
     lignes 517 et 2928). Sans conversion, rien n'est proposé (rapport, section 4 : « kaku »).
   - **Si** ni le réglage n'est allumé, ni le témoin posé : une notification d'information dit que la saisie passe par
     une conversion et offre « Activer » (textes `map.ime_typing_offer` et `map.ime_typing_on`). Le témoin est posé quand
     la notification est montrée, que la personne active ou non. « Activer » allume la bascule (captures 01 et 02).
   - La proposition ne touche pas au nom en cours : la lettre tapée en clair y reste, la personne la corrige comme
     aujourd'hui. L'application ne remet jamais le témoin à zéro : éteindre la bascule ne fait pas reproposer.
5. **Le champ prêt.** Le réglage allumé, le champ du nom est tenu prêt dans l'étape quand toutes ces conditions
   tiennent : une étape choisie seule, sans flèche ; la personne peut la nommer, comme pour la frappe directe (le droit
   de structure, ou une traduction en cours, `useCanvasKeys.ts:96-98`) ; la carte en mode normal (hors de l'outil Relier :
   `EditorMode`, `mapStore.ts:20`) ; aucun nom en cours ;
   aucun dialogue ouvert ; le focus nulle part, sur le fond du canevas ou sur cette étape. Un panneau, un dialogue, un
   menu, une autre étape ou une flèche atteints au clavier gardent le focus : le champ ne le reprend jamais. Sur le
   prototype (rapport, sections 3, 4 et 6) :
   - C'est le champ du nom (`LabelInput.tsx`), jamais un second champ qui lui passerait le texte : la conversion se
     perdrait à la bascule (plan, lignes 522-523). Il est hors de la vue : un pixel, transparent, sans pointeur. Le nom
     de l'étape reste affiché et laisse passer le pointeur ; aucun curseur ne se voit (capture 03). Rien n'est ajouté
     au schéma.
   - Il garde ce qui tape un texte : un caractère sans Ctrl ni Alt (AltGr compris), une touche prise par la méthode, une
     touche morte. Tout le reste va aux calques de la carte comme si l'étape avait le focus : Entrée, Suppr, les
     flèches, Échap, les raccourcis (Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+K). F2 donne tout le nom choisi, comme aujourd'hui.
     Maj seule remonte à React Flow, pour que Maj+clic étende le choix ; Maj et une lettre font un caractère, gardé par
     le champ. Dès qu'un texte est tapé, le champ est celui de toujours et garde toutes ses touches. **Une composition
     ouverte compte comme un texte tapé** : tant qu'elle l'est, Retour arrière, les flèches, Entrée et Échap vont à la
     méthode, jamais aux calques de la carte (UI Events du W3C, section 3.6.5 : les appuis continuent d'arriver pendant
     la composition). Seule exception, la composition de blancs ouverte par Espace (point 9).
   - Avec le réglage, quand une étape seule est choisie, une lettre seule n'est plus une commande de la carte : elle
     commence le nom. Sans étape choisie, ou avec plusieurs, `v` et `h` gardent leur outil, dans les deux casses (plan,
     lignes 524-526 ; rapport, section 4, « Raccourcis »).
   - À l'appui du pointeur sur l'étape, l'étape prend le focus, comme un clic sans le réglage, et le champ s'écarte le
     temps du second clic (une seule durée nommée : `DOUBLE_CLICK_MS`, 500 ms, plus 150 ms, soit 650 ms ; le prototype la
     tient dans `SECOND_CLICK_MS`) : l'étape se glisse, et le second clic la nomme comme
     aujourd'hui (rapport, section 6).
   - Après un appui au toucher ou au stylet, aucun champ n'est tenu prêt jusqu'au prochain appui de la souris : il
     appellerait le clavier tactile à chaque étape touchée (rapport, section 4, « Clavier tactile »).
   - **Pour un lecteur d'écran**, le champ prêt est annoncé comme une zone de saisie, avec le nom de l'étape et l'aide de
     ses touches, suivie d'une phrase qui dit qu'une lettre tapée commence son nom par la conversion (texte
     `map.ime_typing_ready` ; rapport, section 4, « Lecteur d'écran »). Ce rôle est accepté : il dit vrai, puisqu'une
     lettre tapée nomme l'étape. Il reste à entendre avec un vrai lecteur d'écran au lot 1 (« Conséquences »).
6. **Entrée ouvre toujours la fiche tant que rien n'est tapé**, avec le réglage comme sans lui (`useCanvasKeys.ts:66-84` ;
   rapport, section 4, premier effet ; capture 07). La fiche fermée par Échap, le champ est de nouveau prêt. Entrée ne
   descend pas, à la différence d'Excel et de Calc : la carte n'a pas de cellule suivante, et Entrée ouvre l'objet choisi,
   comme Google Sheets ouvre l'édition de la cellule seule (Contexte, les tableurs).
   **L'application ne valide jamais une conversion** : tant qu'une composition ou sa fenêtre de candidats est ouverte,
   Entrée et Échap sont à la méthode (le pinyin ferme sa fenêtre par Entrée et garde le texte saisi ; Échap l'efface).
   Entrée valide le nom quand rien ne se compose et qu'un texte est posé.
7. **L'étape se déplace toujours à la souris** : le champ prêt n'a ni pointeur ni la classe qui interdit le glisser
   (`LabelInput.tsx:51` ; rapport, section 4, deuxième effet ; capture 08).
8. **Quitter sans rien taper n'écrit rien**, y compris quand la carte est montrée dans une langue traduite (plan, lignes
   535-537 ; rapport, section 4, troisième effet ; capture 09). Un clic sur le fond, Tab ou un clic sur une autre étape
   n'écrivent rien ; Tab quitte pour de bon. La règle vaut pour le champ du nom ouvert de toute façon : un texte laissé
   tel qu'il était, quitté ou validé par Entrée, n'écrit rien, dans la langue d'origine comme dans une traduction, pour
   une étape comme pour un couloir. Mesuré : F2 sur « Facturation », dans une vue traduite, quitté sans rien taper,
   aucune écriture ; la traduction reste `{"fr":"Facturation"}`. Un nom ouvert par une lettre est écrit s'il diffère du
   nom enregistré ; laissé vide, ou égal au nom enregistré, il n'écrit rien (le prototype ne rend jamais un texte vide,
   `LabelInput.tsx`).
9. **Espace reste la Main.** Le champ prêt, rien de tapé, Espace est l'Espace de la carte, même prise par la méthode
   (appui « Process », code `Space`) : tenue, elle donne la Main et la vue se déplace ; relâchée, elle rend l'outil
   (rapport, section 4, « Barre d'espace », douze répétitions). Méthode allumée, Espace peut ouvrir une composition d'un
   blanc (U+3000 avec la méthode japonaise mesurée ; une autre méthode peut poser un autre blanc, ou aucun) : tout blanc
   qu'Espace pose quand rien n'est tapé, composé ou non, est effacé par le champ : rien n'est tapé ni écrit, le champ
   reste prêt. C'est la seule
   différence voulue avec Excel, où Espace seule tape U+3000 (rapport, section 7).
   - **Ce que la garde de A1 en fait.** Cette Espace est la seule touche prise par la méthode que la garde laisse à la
     carte, et seulement ici : la cible est le champ prêt, rien n'y est tapé, la touche a le code `Space`, sans Ctrl ni
     Alt. Ni son appui ni ses répétitions ne sont notés comme pris, et ses relâchements vont à la carte : relâchée, la
     Main est rendue, quel que soit le nom sous lequel le relâchement arrive. Sinon la garde écarterait le relâchement
     par son `code`, et la Main resterait tenue. Partout ailleurs la garde reste entière : une touche prise pendant une
     conversion n'est jamais une commande.
10. **Ctrl+V sans texte tapé reste le collage de la carte** (rapport, section 4, « Copier-coller » ; section 10). Rien de
    tapé : Ctrl+C puis Ctrl+V copie et colle l'étape comme aujourd'hui
    (`web/src/features/map/state/commands/editCommands.ts:82-87`), Ctrl+Z reprend. Un
    texte dans le presse-papiers du système et aucune étape copiée : « Rien à coller », rien n'entre dans le nom, rien
    n'est écrit. Un texte tapé : Ctrl+A, Ctrl+C, Ctrl+V agissent dans le champ, comme aujourd'hui.

## Limites

- **Le réglage vit dans le navigateur.** Un autre navigateur, ou un autre poste, ne le connaît pas, et la proposition
  y revient une fois. Un stockage qui refuse le laisse à la visite (`preferences.ts:135-139`, B-7-04) : la proposition
  revient alors à chaque visite.
- **Le nom qui a fait proposer le réglage** garde sa lettre en clair (« kあ ») : la personne la corrige.
- **Après un toucher ou un stylet**, tant que la souris n'est pas appuyée, la frappe directe est celle d'aujourd'hui,
  avec le défaut de la première lettre.
- **Avec le réglage, `v` et `h` ne choisissent plus d'outil quand une étape seule est choisie** : la zone Outils du
  ruban (`mapCommands.ts:90`) et Espace tenue restent.

## Écarté

- **La voie de secours** (le réglage éteint la frappe directe au lieu de la détourner : une lettre sur une étape choisie
  ne fait plus rien, la voie sûre reste ; plan, lignes 537-538) : elle était écrite pour le cas où la voie du réglage ne
  tiendrait pas ; elle tient (rapport, sections 1 et 8).
- **Éteindre la frappe directe, pour toutes les langues ou pour une** : retirerait une fonction aux langues qui n'en
  souffrent pas (plan, lignes 513-514 ; essai `naming.test.tsx:109`).
- **Un réglage déduit de la langue de l'interface ou de celle de la carte** : la langue de l'interface ne dit pas
  comment on tape (plan, lignes 515-517), et un code de langue dans un script est refusé (décision 134 ;
  `web/src/test/languages.test.ts:47-52`).
- **Allumer le réglage d'office à la première conversion vue** : il change ce que fait une lettre sur une étape choisie
  seule (point 5) ; la personne le choisit, et le défait dans le ruban (plan, lignes 518-521).
- **Proposer à chaque conversion vue** : le plan veut une seule proposition (lignes 517 et 527-528) ; le témoin la
  garde.
- **Un second champ qui passerait le texte au champ du nom** : la conversion se perdrait à la bascule (plan, lignes
  522-523).
- **Un écran de préférences, ou le réglage dans le menu du compte** : l'application n'en a pas (`AccountMenu.tsx:73`), et
  la personne retrouve le réglage là où se règlent les autres bascules de la carte (plan, lignes 518-521).
- **Un champ prêt visible**, son curseur dans l'étape, sa classe qui interdit le glisser : l'étape ne se déplacerait
  plus à la souris (`LabelInput.tsx:51` ; plan, ligne 535), et chaque étape choisie montrerait un curseur.
- **Espace qui tape un blanc, comme dans Excel** : Espace tenue est la Main de la carte, et un nom ne commence pas par un
  blanc (rapport, section 7).
- **Ctrl+V sans texte tapé qui colle dans le nom le texte du système** : le même raccourci collerait tantôt des étapes,
  tantôt un texte, selon un presse-papiers que la personne ne voit pas ; le champ prêt tient lieu de l'étape (point 5).
- **Entrée sans rien taper qui descend, comme dans Excel et dans Calc** : la carte n'a pas de cellule suivante, et
  Entrée ouvre aujourd'hui l'objet choisi (`useCanvasKeys.ts:66-84`) ; Google Sheets fait le geste le plus proche,
  l'édition de la cellule seule ([S7]).
- **Un champ prêt après un toucher** : il appellerait le clavier tactile à chaque étape touchée (point 5).

## Conséquences

- **Ce que le lot 1 code** (plan, III.A, lignes 596-598 ; V, ligne 2967), sur la voie du prototype et ses deux
  corrections (le second clic, Maj+clic) :
  - les deux clés de `preferences.ts` (point 2) ;
  - la bascule `ime-typing` dans `toolCommands.ts`, à la fin de la zone `display` de `mapCommands.ts` (point 3) ;
  - le champ prêt, la proposition et la règle du texte inchangé (points 4, 5 et 8). Le prototype porte le crochet qui
    tient le champ prêt et la proposition dans `LabelInput.tsx`, à 249 lignes pour 250 au plus d'un composant
    (`web/eslint.config.mjs:28-29`) : le lot 1 les sort du composant ;
  - dans `web/src/shared/keyboard/keyboard.ts`, avec la garde de A1, ce que le champ prêt garde et ce qu'il laisse aux
    calques (point 5), et la seule Espace que la garde laisse à la carte (point 9) ;
  - quatre textes, `ribbon.ime_typing`, `map.ime_typing_offer`, `map.ime_typing_on` et `map.ime_typing_ready`, par les
    fragments de sa tâche, en français, en anglais et en japonais le jour même ; le japonais sur le glossaire
    (décision 138), qui n'a pas encore de terme pour le nom du réglage ; les quinze autres langues par la tâche de
    traduction ;
  - le manuel français et anglais : la notion d'abord (pourquoi la première lettre se perd), puis le geste ; le manuel
    japonais, au lot 8, donne la voie sûre en premier (plan, ligne 512).
  - La règle des références de la carte vaut (plan, lignes 539-540 ; `web/src/test/interfaceLayout.test.ts:80-85`) : le
    prototype n'y garde que des éléments de la page et des drapeaux.
- **Les listes de clés que les essais fixent**, complétées d'un élément chacune, jamais assouplies. Ce sont les sept
  essais que le prototype fait tomber, et eux seuls (rapport, section 3) :
  - `web/src/features/map/state/preferences.test.ts:36-41`, les noms gardés (`imeTyping: 'app.imeTyping'`,
    `imeTypingOffered: 'app.imeTypingOffered'`) ; `:45-49`, les défauts, éteints ; `:56-60`, la lecture, éteintes ;
    `:158-159`, les bascules écrites de l'essai « rien d'autre n'est gardé » (`:155-164` ; plan VI, lignes 3175-3176) ;
  - `web/src/features/map/state/commands/menus.test.ts:293` (l'animateur) et `:304` (le lecteur) : la zone Affichage
    finit par `ime-typing`, éteinte ; `:356` : la fin de la zone lue sur quatre éléments, `analysis`, `plan`, `bpmn`,
    `ime-typing`, pour que l'essai garde ce qu'il garde (le plan d'actions suit l'analyse).
  - `naming.test.tsx:109` et `:139-140` restent tels quels : sans le réglage, rien ne change.
- **Les essais nouveaux du lot 1**, sur une famille d'écritures : des compositions japonaises, chinoises et coréennes
  simulées (une syllabe hangul, sans fenêtre de candidats), le français et l'anglais inchangés. Les deux clés ; la bascule, enfoncée quand le réglage est allumé, pour chaque rôle et
  dans la vue BPMN ; le champ prêt (ses conditions, le focus jamais repris, le toucher et le stylet, le second clic,
  Maj+clic, son nom et son aide pour un lecteur d'écran) ; ce qu'il garde et ce qu'il laisse aux calques ; l'Espace
  laissée par la garde, son appui, ses répétitions et ses relâchements, la garde entière ailleurs ; la proposition (une
  fois, le témoin posé à l'affichage, jamais avec le réglage allumé, jamais sans composition) ; le texte inchangé qui
  n'écrit rien, langue d'origine et traduction, étape et couloir, avec son témoin de mutation (une règle sur
  l'écriture). Les parcours au clavier simulé, dans les trois familles de systèmes (plan, ligne 594) et les deux modes.
  La série entière de l'interface : la mesure n'a passé que les essais voisins des fichiers touchés (rapport, section 3).
- **Ce qui reste à vérifier au lot 1** :
  - **le lecteur d'écran** : la mesure a lu l'arbre d'accessibilité de Chromium, ni NVDA ni le Narrateur (rapport,
    section 9). Le champ prêt s'entend avec un vrai lecteur (son rôle, son nom, son aide), et la lettre tapée le nomme ;
  - **le toucher** : simulé, sans écran tactile ni appel réel du clavier tactile (rapport, section 9). Sur un écran
    tactile s'il en est un ; sinon la limite est écrite dans les notes de version ;
  - **la garde de A1 en place** : les six points, les trois effets et la proposition rejoués par l'automate sur la vraie
    méthode, Espace tenue puis relâchée comprise (point 9) ;
  - **le reste du champ de la mesure** : un seul navigateur (Edge), une seule méthode, Windows seul, le mode Serveur non
    essayé (rapport, section 9) ; le chinois n'est pas mesuré. Les parcours au clavier simulé les couvrent.
- Interface seule : ni route, ni droit, ni message de l'hôte ; ni le cœur, ni la base, ni le format. `preferences.ts`
  reste le seul module de la carte qui touche au stockage du navigateur (`preferences.test.ts:166-177`).

## Vérification

- Au lot 1, depuis `web/` : `npx vitest run src/features/map/state/preferences.test.ts
  src/features/map/state/commands/menus.test.ts src/features/map/canvas/naming.test.tsx`, les essais nouveaux du
  clavier et du champ du nom, puis la série entière de l'interface ; `npm run lint` et `npx tsc -b`.
- Le témoin de mutation de la règle du texte inchangé, gardé avec les pièces de la tâche.
- Les parcours au clavier simulé dans les deux modes ; l'automate sur la vraie méthode, la garde de A1 en place ; le
  lecteur d'écran et le toucher réels, ou leur limite écrite.
