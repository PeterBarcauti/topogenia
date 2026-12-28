<!-- 144-marque-d-une-saisie-de-fiche-perdue.md -->
<!-- The mark of a lost sheet entry, and the wait for the writes before a request aimed at a sheet (3.6, lot 6 bis): the button beside the notes, which reads the state of the panel, waits until every typing is saved and only then opens the panel; the aim of the turn kept through copy, paste and retry; one gate of a sheet (wait for the pending writes, then read the mark: ready, unsaved or lost) called by the panel and by the review card; the panel busy from the entry of the request and freed by a finally, nothing left in the thread when the wait fails, a notification instead, the buttons of the turns already there kept; the mark held per step by the editor of the map, never kept, set after the closing flush when the entry is still unsaved, never in onFailure, dropped by a successful send or by the closing of a panel that has shown the editable form (an effect of the mounted panel, read at unmount, never onView), a marked step reopened on the free text; the rule of the queue of a closed sheet unchanged; what is set aside -->

# 144 - La marque d'une saisie de fiche perdue, et l'attente des écritures avant une demande qui vise une fiche

Statut : acceptée le 07/12/2026 au lot 6 bis de la 3.6 (tâche 6b.1), écrite avant le code des tâches 6b.4, 6b.5 et
6b.6. Écrit la règle du plan de la 3.6, gardé hors du dépôt (III.M, lignes 2504-2526, 2545-2580, 2669-2709), sur le
cadrage du lot corrigé par sa contre-lecture. Prolonge les décisions 064 (la file d'enregistrement de la fiche), 115 (les
écritures en attente que suit `pendingWrites`) et 142 (les écritures et les états de la page). Elle est le côté de la
page de la décision 143 : sa règle « toute demande qui vise un objet que la page écrit encore attend d'abord ses
écritures », pour la fiche d'une étape.

## Contexte

- La fiche et le volet de l'assistant occupent la même place : ouvrir le volet referme la fiche
  (`web/src/features/map/state/actions/sheet.ts`, l'abonnement au volet ouvert), et l'échange reste.
- Une fiche qui se ferme enregistre sans attendre : `save.flush()` au démontage
  (`web/src/features/sheet/state/useSheetState.ts:32`). Sa file reste suivie par `pendingWrites` jusqu'à la réponse de
  son dernier envoi (`web/src/shared/state/pendingWrites.ts:36-42`) ; `sendPendingWrites` attend toutes les files suivies
  et dit si rien de tapé n'est resté hors de l'hôte. « Quitter », la fermeture de l'onglet et le partage l'attendent
  déjà (décisions 115 et 142).
- **Si ce dernier envoi échoue, la 3.5 cesse de suivre la file alors que la saisie attend encore**
  (`pendingWrites.ts:41`, `web/src/features/sheet/state/autoSave.ts:99`) : une attente posée après cette réponse rend vrai
  sans rien envoyer (rejoué). Une demande, un second clic après un premier refusé pendant l'envoi, ou une application,
  partiraient alors avec la version lue par l'hôte, qu'il accepte, ces notes n'ayant jamais été écrites : le modèle
  lirait une fiche amputée, et l'application se ferait sur des notes perdues sans le dire.
- Sur un `409`, l'envoi remet la saisie en attente, appelle `onFailure`, puis attend la relecture de la fiche avant que
  le `flush` se résolve (`autoSave.ts:94-104`) ; la relecture appelle `onView` (`:77-85`), même après la fermeture du
  panneau.
- La vue BPMN 2.0 bascule fiche ouverte sans démonter le panneau (`Alt+B` ou le ruban) ; le formulaire modifiable est
  montré quand la fiche est en brouillon pour qui la remplit, hors de la lecture seule
  (`web/src/features/sheet/SheetPanel.tsx:66`).
- Le lint de l'interface applique la règle des références de React (`react-hooks/refs`) : une mémoire écrite pendant le
  rendu est refusée. `web/src/features/assistant/panel/ProposalPreview.tsx:46-51` retient un état par un effet après le
  rendu et le lit au démontage.
- Le volet ne se dit occupé (`running`) qu'en envoyant, après avoir écrit la demande au fil ; « Réessayer » et « Lire la
  réponse » ne sont inactifs que pendant `running` (`web/src/features/assistant/panel/TurnCards.tsx`). Le volet jamais
  ouvert se croit en mode Modèle et ne lit son état qu'à son ouverture (décision 142). Les commentaires de présentation,
  entrée hors du volet, ouvrent le volet avant de lire son état
  (`web/src/features/map/state/actions/commentDrafts.ts:42-48`).

## Décision

1. **Le bouton** est dans le champ des notes (`FreeText`, `web/src/features/sheet/SheetBody.tsx:14-25`) : l'icône de
   l'assistant, un libellé, une info-bulle `title`. Il est là pour qui voit le formulaire de la fiche, fiche validée
   comprise ; un lecteur, qui ne lit que la version validée, ne le voit pas. Il est inactif sur des notes vides ou faites
   d'espaces, par `aria-disabled`, pour que l'info-bulle le dise, et grisé comme un bouton inactif. Au clic, dans cet
   ordre :
   1. il devient inactif ;
   2. il lit l'état du volet s'il ne l'a jamais été : sans connecteur, la consigne est alors copiée, au lieu d'une
      demande partie vers le modèle et refusée (`IA_INDISPONIBLE`) ;
   3. il attend que tout ce qui est tapé soit enregistré, une frappe arrivée pendant l'attente comprise
      (`await save.flush()` tant que `save.unsaved()`) ;
   4. rien n'est envoyé si `save.failed()` : la fiche reste ouverte, la saisie sous les yeux ;
   5. alors seulement il ouvre le volet, ce qui ferme la fiche, et envoie la demande, visée sur l'étape, avec sa phrase
      courte (`assistant.notes.request`).
   C'est l'ordre inverse de celui des commentaires : ouvrir d'abord fermerait la fiche pendant la lecture de l'état, et
   une frappe dont l'enregistrement échouerait alors serait perdue. Aucune tuile du volet n'offre ce genre : il part du
   bouton.
2. **La visée** du tour, `SheetNotesAim` (la carte, l'étape et, en copier-coller, la version que l'hôte a lue avec la
   consigne), rejoint `Translation` et `SummaryAim` (`web/src/features/assistant/panel/assistantStore.ts:17-32`). Elle
   est gardée au copier-coller et au réessai, et chaque copie, réessai compris, porte la version de sa propre consigne ;
   la sélection n'y joue pas (décision 143, point 1).
3. **La porte d'une fiche est une seule fonction**, `sheetReady` (`web/src/features/map/state/sheetMarks.ts`) : elle
   attend `sendPendingWrites`, puis lit la marque de l'étape visée, et rend `ready`, `unsaved` (des écritures de fiche
   en échec) ou `lost` (l'étape marquée). Le magasin du volet (point 4) et l'application de la carte de relecture
   (décision 143, point 12) l'appellent l'un et l'autre ; aucun des deux ne réécrit l'ordre attente puis marque. La
   marque se lit après l'attente : la réponse en échec d'un envoi en vol, arrivée pendant l'attente, pose la marque que
   la lecture voit.
4. **Toute demande qui vise une fiche** (la première, « Réessayer », « Lire la réponse ») :
   - le volet se dit occupé (`running`) **dès l'entrée** de la demande, avant l'attente ; la porte d'une fiche s'appelle
     dans un `try` dont le `finally` le rend libre ;
   - **`unsaved`** : rien n'est envoyé ni lu ; **aucun tour n'est ajouté au fil** ; une notification d'erreur dit
     `assistant.panel.failures.sheet_unsaved` ; les tours déjà là gardent leurs boutons, actifs dès le `finally`
     (« Réessayer » d'un tour d'échec, « Lire la réponse » d'une consigne copiée, la réponse collée encore dans son
     champ) ;
   - **`lost`** : rien n'est envoyé ni lu, aucune demande ne reste au fil, et le volet dit que des notes de la fiche
     n'ont pas été enregistrées et qu'il faut la rouvrir (`assistant.panel.failures.sheet_lost`), par un tour d'échec
     sans « Réessayer » ;
   - **`ready`** : la demande entre au fil, et alors seulement elle part.
   À l'application, la carte de relecture dit les mêmes textes sous son bouton (décision 143, point 12).
5. **La marque**, par étape, est tenue par l'éditeur de la carte (`editor.sheetMarks`), comme le fil de l'assistant
   (`editor.assistant`) : elle vit avec l'éditeur et n'est jamais gardée.
   - **Posée** quand un panneau de fiche fermé reçoit la réponse de son dernier envoi, sa saisie toujours non
     enregistrée : **dans la suite du `flush` de la fermeture** (`useSheetState.ts:32`), si `save.unsaved()`. Jamais
     dans `onFailure` : sur un `409`, l'envoi l'appelle avant d'attendre la relecture, et `onFailure` vaut aussi pour un
     panneau encore ouvert.
   - **Tombée** à un enregistrement réussi de la fiche de cette étape, puisque la version a bougé et que l'application
     serait refusée : le succès d'un envoi, que la file signale par `onSaved`, jamais une relecture après un conflit. Ou
     à la fermeture, sans rien à enregistrer (`save.unsaved()` faux), d'un panneau de cette étape qui a montré au moins
     une fois le formulaire modifiable, puisque la personne a eu la fiche sous les yeux après la perte.
   - **Le formulaire modifiable montré** (la condition de `SheetPanel.tsx:66`, hors de la vue BPMN 2.0) se retient
     **dans un effet de `SheetPanel.tsx`**, après le rendu, tant que le panneau est monté, et se lit à son démontage,
     comme `ProposalPreview.tsx:46-51`. Jamais dans `onView`, que la relecture d'un conflit appelle encore après la
     fermeture (`autoSave.ts:77-85`).
   - Une ouverture restée en lecture seule ne la fait pas tomber, une simple relecture non plus : l'envoi en échec peut
     répondre après elle.
   - **Rouverte**, une étape marquée s'ouvre sur « Écrire librement », où sont les notes et le bouton, quel que soit le
     contenu de la fiche, sauf quand un irritant est visé (le formulaire) ; la marque est lue à la réponse de la lecture
     de la fiche, et l'onglet ne change plus ensuite sous les yeux de la personne. Une étape sans marque s'ouvre comme en
     3.5.
   - Six ordres d'événements, rejoués hors du dépôt, tiennent sous cette règle : fiche rouverte pendant l'envoi en vol,
     l'envoi en échec, puis la saisie retapée et enregistrée (A), ou la fiche refermée sans frappe (A bis) : la marque
     tombe ; fiche rouverte et refermée avant que l'envoi échoue (A prime) : elle reste ; fiche rouverte qui enregistre
     avant que l'envoi reçoive `409` (A seconde) : marquée ou non, jamais appliquée ; fiche rouverte en lecture seule (B) :
     elle reste ; deux fiches fermées en échec, la seconde rouverte et refermée (C) : la première reste marquée.
6. **Ce qui ne change pas.** La règle de la file d'une fiche fermée (la 3.5 cesse de la suivre à la réponse de son
   dernier envoi), et avec elle « Quitter », la fermeture de l'onglet et les attentes du partage ; l'onglet d'ouverture
   d'une étape sans marque ; les autres genres de demande, qui ne lisent aucune marque. La marque ne change rien d'autre
   que les demandes et l'application qui visent une fiche, et l'onglet d'ouverture d'une étape marquée.

## Limites

- **Une marque redondante reste possible** (la fiche rouverte a enregistré, puis l'envoi en vol reçoit `409`) :
  l'application serait refusée de toute façon, et rouvrir puis refermer la fiche fait tomber la marque.
- **Les notes perdues ne reviennent pas** : retapées et enregistrées, elles font refuser l'application, comme toute
  fiche changée.
- **La file d'une fiche fermée cesse d'être suivie après un échec**, défaut de la 3.5 au registre (plan, IV) : la marque
  le contourne pour ce qui vise une fiche, sans le corriger ailleurs.
- **La marque vit avec l'éditeur de la carte** : la carte refermée, elle s'en va avec le fil de l'assistant, et aucune
  carte de relecture ne reste à appliquer.

## Écarté

- **Garder suivie la file d'une fiche fermée après un échec** : changerait « Quitter », la fermeture de l'onglet et les
  attentes du partage, ferait tomber deux essais et, après un `409`, renverrait la saisie ancienne par-dessus une plus
  récente.
- **La marque tombée à toute relecture** : fausse sur trois des six ordres (A, A bis, B).
- **Un numéro d'ouverture**, qui empêche de poser la marque après la fermeture propre d'une ouverture plus récente :
  laisse appliquer sur des notes perdues quand cette ouverture s'est fermée avant la réponse en échec (A prime).
- **Une mémoire écrite pendant le rendu** : elle enfreint la règle des références de React (`react-hooks/refs`), que le
  lint de l'interface applique.
- **La condition du formulaire montré lue au seul démontage, ou figée à la lecture de la fiche** : la première garderait
  la marque d'une fiche vue modifiable puis passée en vue BPMN 2.0 ; la seconde, celle d'une fiche ouverte à côté de la
  vue BPMN 2.0 puis rendue modifiable.
- **La pose dans `onFailure`, le formulaire montré levé dans `onView`** : sur un `409`, `onFailure` précède la relecture
  et vaut aussi pour un panneau ouvert ; `onView` est appelé par la relecture après la fermeture.
- **L'ordre des commentaires** (ouvrir le volet avant de lire son état) : il fermerait la fiche pendant cette lecture, et
  une frappe dont l'enregistrement échouerait serait perdue.
- **Le volet occupé seulement à l'envoi, ou l'attente après la demande écrite au fil** : entre le contrôle et l'envoi,
  « Réessayer » resterait actif et un double clic enverrait deux demandes ; après la demande écrite, une attente en
  échec laisserait une demande sans suite ; sans le `finally`, elle laisserait le volet occupé, ni « Arrêter » ni
  « Nouvelle conversation » ne le libérant.
- **Un tour d'échec quand les écritures échouent** : une demande sans suite resterait au fil ; la notification le dit, et
  les tours déjà là gardent leurs boutons.
- **L'attente puis la marque écrites par chaque appelant** : deux sources du même ordre, que l'une pourrait inverser ; la
  porte d'une fiche est la seule.
- **La marque lue avant l'attente** : la réponse en échec arrivée pendant l'attente poserait la marque après sa lecture,
  et la demande partirait sur des notes perdues.

## Conséquences

- Interface seule : aucune route, aucun droit, aucun message de l'hôte ne change ; ni le cœur, ni la base, ni le format.
- L'éditeur de la carte gagne `sheetMarks` ; le panneau de fiche, une propriété facultative (`marks`) ; la file
  d'enregistrement, un signal `onSaved` au seul succès d'un envoi. Une étape sans marque s'ouvre comme en 3.5, et les
  essais de l'onglet d'ouverture tiennent.
- Deux textes, `assistant.panel.failures.sheet_unsaved` et `assistant.panel.failures.sheet_lost`, écrits avec la marque
  en français, en anglais et en japonais, sont lus par la demande et par la carte de relecture ; les quinze autres
  langues par la tâche de traduction.
- Retirable avec le lot : sans lui, aucune marque n'est posée, et la fiche s'ouvre comme en 3.5.

## Vérification

- Tâche 6b.4 : `web/src/features/map/panels/sheetMarks.test.tsx` (les six ordres, le formulaire montré puis passé en vue
  BPMN 2.0, l'onglet d'ouverture d'une étape marquée et d'une étape sans marque, la porte d'une fiche jouée sur l'ordre
  A prime), `autoSave.test.ts` (`onSaved` au succès d'un envoi, jamais à une relecture après un conflit),
  `SheetPanel.test.tsx` ; les essais de `sheetDock`, `saving` et `SheetPanel` d'avant inchangés et verts ; lint, dont
  `react-hooks/refs`. Témoins : la marque tombée à toute relecture fait tomber A, A bis et B ; la condition du formulaire
  montré retirée fait tomber B ; la marque lue avant l'attente fait tomber l'essai de la porte.
- Tâche 6b.5 : `SortNotesButton.test.tsx`, `sheetNotes.test.ts`, `sheetNotesAim.test.tsx` (le bouton pour qui remplit,
  inactif sur des notes vides, l'état du volet lu d'abord, l'attente de chaque frappe, rien si l'enregistrement échoue,
  les écritures en échec sans tour ajouté et les boutons gardés, l'étape marquée, le volet occupé dès l'entrée et libéré,
  un seul envoi au double clic, la visée gardée au copier-coller, la version du tour copié). Témoins : sans l'attente du
  clic, l'essai des notes tapées dans la seconde tombe ; sans `running` dès l'entrée, le double clic envoie deux
  demandes.
- Tâche 6b.6 : l'application attend les écritures et lit la marque par la porte (décision 143, « Vérification »).
