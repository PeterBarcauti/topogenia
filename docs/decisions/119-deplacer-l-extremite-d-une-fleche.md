<!-- 119-deplacer-l-extremite-d-une-fleche.md -->
<!-- Moving one end of a flow to another step (3.5, lot 1): one rule of the closed core, FlowRules.Reconnect, with the refusals of the creation in its order, the flow kept (identifier, label, translations), its share kept only when its source stays, its route back to the automatic drawing; one method that follows the language of the source of a flow, for the reversal, the move and the carry of a label (F-228); the cut of a chosen flow written once in the core (F-214); F-82 left as it is; a moved flow reads removed then added in the comparison of two states -->

# 119 - Déplacer l'extrémité d'une flèche

Statut : acceptée le 28/11/2026 (3.5, lot 1). Prolonge les ADR 005 (le journal des opérations), 085 (la part d'une
sortie), 091 (le tracé imposé), 100 (la langue d'origine) et 108 (insérer un fichier). Révise l'ADR 091 (ses limites),
l'ADR 108 (point 5) et l'ADR 099 (point 16). Traite, côté cœur, quatre lignes du registre `docs\a-peaufiner.md` (non publié) : F-81
et F-159 (brancher le bout d'une flèche sur une autre étape), F-214 (la coupure d'une flèche écrite hors du cœur) et
F-228 (le libellé d'une flèche dont la source change de langue, inscrite dans ce lot). Le cœur fermé
(`src\Topogenia.Domain` (non publié)) est ouvert pour cette partie par l'accord du porteur du projet du 24/11/2026 ; il ne se
modifie qu'au lot 1.

## Contexte

- **Une flèche ne change pas d'étape.** Aucune opération ne change une extrémité. Pour brancher une flèche ailleurs, il
  faut la supprimer et la redessiner : elle perd son libellé, ses traductions et son commentaire de présentation. C'est
  une limite écrite de l'ADR 091. Visio, draw.io et Bizagi offrent le geste : tirer le bout d'une flèche sur une autre
  forme.
- **Le libellé d'une flèche ne suit pas sa langue.** Une flèche n'a pas de langue à elle : la langue d'origine de son
  libellé est celle de son étape source (ADR 100, point 4). Inverser une flèche change sa source, mais
  `FlowRules.Reverse` ne lit ni n'écrit aucune traduction. Entre deux étapes de langues d'origine différentes, le
  libellé reste écrit dans l'ancienne langue alors qu'il est tenu pour un original de la nouvelle, et sa traduction
  dans cette nouvelle langue reste à côté de lui (F-228). Il en va de même quand une opération recrée une flèche à
  partir d'une autre en changeant sa source : la recouture après une suppression, le regroupement en sous-carte, la
  remontée d'un détail. Le cas est rare, parce que tout texte créé prend la langue du projet ; il demande par exemple
  une étape venue d'un fichier inséré dans une autre langue (ADR 108, point 9).
- **La coupure d'une flèche est écrite trois fois.** Deux fois dans le cœur (les deux branches de
  `StepInsertion.InFlow`, pour « avant » et pour « après » une étape), une fois hors du cœur
  (`InsertPmapCommand.OnFlow`, ADR 108, point 5). Le cœur ne savait couper que la seule flèche d'un côté d'une étape,
  pas une flèche nommée parmi plusieurs, et il était fermé (F-214). Trois textes pour une règle peuvent diverger.

## Décision

1. **Le geste, et ce qui est gardé.** Une règle du cœur, `FlowRules.Reconnect(workspace, context, request)`, à côté de
   `Reverse`. La requête nomme la flèche, l'extrémité et la nouvelle étape. L'extrémité est une liste fermée publique,
   `FlowEnd`, déclarée à côté de la règle : `source` ou `target` ; un autre code est refusé par `FlowRules.ParseEnd`
   (`VALEUR_INVALIDE` sur `end`). La flèche n'est ni supprimée ni recréée : c'est une seule modification du même
   enregistrement.
   - Gardés : son identifiant, sa carte, sa date et son auteur de création, l'extrémité qui n'est pas demandée.
   - Gardés aussi : son libellé et ses traductions, remis dans la langue de sa source quand elle change (point 6).
   - Son commentaire de présentation suit sans rien faire : il est rangé hors du cœur, par l'identifiant de la flèche
     (ADR 099, point 16).
   - Changés : l'extrémité demandée, la part (point 4), le tracé (point 5).
2. **Les refus sont ceux de la création, écrits une fois, dans son ordre.** `Reconnect` n'écrit aucun contrôle à lui :
   il appelle les deux lectures que la création d'une flèche appelle déjà.
   - D'abord, la flèche est absente ou supprimée : `INTROUVABLE`.
   - Puis `FlowLinks.Refusal`, sur la carte de la flèche et ses deux étapes telles qu'elles seraient après le
     changement, dans cet ordre : la flèche bouclerait sur une étape (`LIEN_REFLEXIF`) ; l'étape demandée est absente ou
     supprimée (`INTROUVABLE`) ; l'étape demandée est sur une autre carte (`LIEN_HORS_CARTE`).
   - Enfin `FlowLinks.LiveBetween` : une autre flèche vivante joint déjà ces deux étapes dans ce sens (`LIEN_DOUBLON`).
     Une flèche supprimée, ou une flèche vivante dans l'autre sens, n'est pas un doublon.
   - Aucun code d'erreur nouveau. Un refus n'écrit rien. `Reconnect` ne lit la carte d'aucune étape lui-même : la règle
     RG-C05 reste écrite une seule fois.
   - Le plan donnait un autre ordre (étape vivante, même carte, boucle). L'ordre retenu est celui que la création
     applique et qu'un essai du domaine fixe (`FlowRefusalOrderTests`). L'écart ne se voit pas : pour une flèche
     vivante, les trois refus de `FlowLinks.Refusal` s'excluent l'un l'autre.
3. **La même étape : rien.** Quand l'étape demandée est déjà à ce bout de la flèche, la flèche est rendue telle quelle.
   Rien n'est écrit : l'ensemble des changements est vide, donc aucune entrée n'entre au journal des opérations, et il
   n'y a rien à annuler. Ce contrôle vient juste après celui de la flèche vivante, avant les autres refus du point 2.
4. **La part suit la règle du report.** Une part est la part des sorties d'une étape (ADR 085). Elle est calculée par
   la lecture existante, `StructureEdits.CarriedShareOf` : gardée quand le départ ne change pas (c'est l'arrivée qui
   est déplacée) et que l'étape de départ partage encore ses cas ; effacée quand le départ change. Les relais du
   Makigami ne sont pas enregistrés : ils se recalculent à chaque lecture.
5. **Le tracé revient à l'automatique, et c'est le domaine qui l'efface.** Le côté de départ, le côté d'arrivée et le
   passage sont effacés tous les trois, dans la même modification.
   - Le bout qui ne bouge pas perd aussi son côté : une seule règle, et aucun tracé absurde après le geste. C'est le
     seul choix de cette partie qui se voit à l'écran.
   - `Reconnect` efface lui-même. La règle du cœur qui libère un passage périmé (`ReleaseStalePassages`, ADR 091,
     point 5) ne voit qu'une étape qui change de case ou de carte, pas une extrémité qui change d'étape ; et elle
     laisse tel quel un passage que l'opération a changé elle-même, ce qui rend l'annulation exacte.
   - `FreeDeparture` n'est pas appelé : un côté vide n'a rien à arbitrer, même au départ d'un branchement.
   - L'inversion ne change pas sur ce point : elle échange les deux côtés et garde le passage.
6. **Une seule méthode suit la langue de la source d'une flèche (F-228).** `OriginalExchange.FollowSource`, interne au
   cœur (`Translations\OriginalExchange.cs`). Elle reçoit la flèche déjà écrite avec sa nouvelle source, et l'étape
   dont son libellé vient. Trois appelants, et aucune autre règle sur ce sujet :
   - l'inversion (`FlowRules.Reverse`), avec la source d'avant l'inversion ;
   - le déplacement (`FlowRules.Reconnect`), avec la source d'avant le déplacement ; déplacer l'arrivée ne change pas
     la source, donc rien ;
   - la reprise d'un libellé (`TranslationRules.CarryFrom`), avec la source de la flèche modèle, après la copie de ses
     traductions. La méthode est derrière les six appels du cœur à la reprise, qui ne changent pas. La source change
     dans trois d'entre eux (la recouture, le regroupement en sous-carte, la remontée d'un détail) ; elle ne change pas
     dans les trois autres (les deux insertions d'une étape, l'insertion d'un bloc sur une ancre). Une flèche recréée
     qui n'a pas le libellé de son modèle ne reprend rien : il n'y a alors rien à suivre.

   Sa règle, dans cet ordre :
   - la langue de la nouvelle source est celle de l'ancienne : rien, aucune écriture ;
   - la langue change, et aucune traduction du libellé n'existe dans la nouvelle langue : rien. Le libellé reste tel
     quel, dans l'ancienne langue. **Il n'est jamais vidé** ;
   - la langue change, une traduction existe dans la nouvelle langue, et la flèche n'a pas de libellé : la traduction
     est retirée, rien d'autre ;
   - la langue change, et la traduction n'a pas de texte (impossible par les écritures du cœur) : elle est retirée, le
     libellé reste ;
   - la langue change, la traduction a un texte et la flèche a un libellé : la traduction devient le libellé et elle
     est retirée ; l'ancien libellé devient la traduction saisie de l'ancienne langue.

   Autrement dit : dès que la langue change, la traduction écrite dans la nouvelle langue d'origine est **toujours**
   retirée, parce qu'un original n'est jamais sa propre traduction (ADR 100, point 3) ; elle devient le libellé quand
   la flèche en a un.
   - Ajout du 28/11/2026 (relecture du lot 1) : une traduction qui a un texte et qui est déjà rangée dans l'ancienne
     langue est gardée telle quelle, et l'ancien libellé n'est alors pas rangé, parce qu'une inversion de la 3.4 a pu y
     laisser le seul texte juste de la flèche, que l'écrire effacerait ; une place vide ou sans texte reçoit l'ancien
     libellé comme avant.
   - Les traductions des autres langues ne bougent pas, les automatiques comprises : le sens du libellé n'a pas changé.
   - Une traduction automatique devient le libellé comme une traduction saisie.
   - **La fin de l'échange est partagée avec l'ADR 100.** Retirer la traduction devenue l'original et garder l'ancien
     original en traduction saisie est écrit une fois (`OriginalExchange.Settle`), appelé aussi par le changement de
     langue d'origine d'un projet (`OriginLanguage.Exchange`), dont le comportement ne change pas. La langue d'origine
     d'une flèche se lit à un seul endroit (`OriginalExchange.FlowLanguage`) : celle de son étape source, même
     supprimée ; celle du projet si l'étape est inconnue. Deux langues ne se comparent que par
     `LocalizedText.TakesTranslationIn`, comme partout dans le cœur.
   - **Quand la langue ne change pas, la méthode ne retire rien, exprès.** Une flèche abîmée par une inversion de la 3.4
     porte parfois son seul texte juste dans la traduction restée à côté d'elle. Aucune migration ne la répare
     d'office ; une inversion en 3.5 la remet d'aplomb par la règle elle-même.
   - **Limite de l'aller-retour.** Inverser deux fois rend le libellé d'origine, mais la traduction qui a servi
     d'original revient « saisie », même si elle était automatique : le cœur ne garde pas la source d'un texte d'origine
     (la famille de F-160). Ctrl+Z, lui, rend tout à l'identique (point 7).
   - **Limite sans traduction.** Sans traduction dans la nouvelle langue, le libellé reste dans l'ancienne et rien ne le
     signale ; la personne corrige le libellé ou saisit sa traduction, comme aujourd'hui. C'est le défaut de la 3.4
     réduit à ce seul cas.
   - Ce n'est pas la règle des commentaires de présentation (ADR 099, point 16) : un commentaire n'a pas d'original
     obligatoire, son original est par définition la ligne de la langue de la source, et il n'a rien à échanger.
7. **Annuler et rétablir : un pas, aucun code nouveau.** Le déplacement est une opération du journal comme une autre.
   L'extrémité, la part, les deux côtés, le passage, le libellé échangé et ses traductions sont dans le même ensemble
   de changements : un Ctrl+Z les rend tous comme ils étaient, un Ctrl+Y déplace à nouveau et efface à nouveau le
   tracé. Les refus sont ceux des invariants existants (`StructureInvariants`, `CARTE_MODIFIEE`) : l'annulation est
   refusée quand l'ancienne étape a été supprimée depuis, ou qu'une flèche a été tracée depuis entre les anciens
   bouts ; le rétablissement, quand la nouvelle étape a été supprimée ou jointe depuis. Une flèche relibellée depuis
   rend l'annulation dépassée, par le contrôle existant. Un passage rendu dont le couloir a été supprimé depuis revient
   libéré (ADR 091, point 5). Aucun fichier de `Workspace\` ni de `Structure\` ne change : seulement des essais.
8. **La coupure d'une flèche est écrite une fois (F-214).** « Insérer sur cette flèche » devient une opération du
   cœur, `StepInsertion.InsertOnFlow(workspace, context, request)`. La requête nomme la carte, la flèche, le couloir,
   le libellé et, sur option, le type de l'étape.
   - Ses contrôles, dans l'ordre de la règle écrite jusque-là hors du cœur, tous avant toute écriture : la flèche est
     vivante (sinon `INTROUVABLE`) ; elle est de la carte demandée (sinon `INTROUVABLE`) ; le couloir est de la carte
     (un couloir inconnu ou d'une autre carte : `VALEUR_INVALIDE` sur `lane_id` ; un couloir supprimé :
     `COULOIR_SUPPRIME`) ; le libellé ; le type.
   - La case : la colonne après l'étape d'origine ; sa rangée quand le couloir est le sien, la première rangée dans un
     autre couloir.
   - La coupure elle-même est une seule fonction privée du cœur. La flèche coupée part dans le lot de l'opération. Une
     première flèche va de sa source à la nouvelle étape, avec son libellé, sa part, ses traductions (par la reprise du
     point 6, dont la source ne change pas) et son seul côté de départ ; elle n'a pas de côté d'arrivée. Une seconde
     flèche va de la nouvelle étape à sa cible, sans libellé, sans part ni côté de départ, et garde le côté d'arrivée.
     Chaque côté suit le bout qui reste le même : le côté d'arrivée appartient à la flèche qui arrive sur la cible
     d'origine, et la première flèche arrive sur l'étape nouvelle (`StepInsertion.Cut`, `StructureEdits.CarriedSides`).
     Le côté de départ n'est repris que s'il est encore libre : au départ d'un branchement, un côté qui est son entrée
     ou qu'une autre de ses sorties a déjà choisi est laissé au tracé automatique (`StructureEdits.FreeDeparture`,
     AR-24). Essais `InsertOnFlowTests.The_label_the_share_the_translations_and_the_departure_stay_on_the_side_of_the_origin`,
     `InsertOnFlowTests.The_second_flow_has_no_label_and_keeps_the_arrival` et
     `RouteCarryTests.A_departure_another_exit_of_the_gateway_already_chose_is_not_carried_but_the_arrival_is`.
   - « Insérer une étape avant / après » (`StepInsertion.InFlow`) garde sa règle de case et appelle la même coupure
     quand l'étape n'a qu'une flèche de ce côté ; ses deux branches disparaissent.
   - L'ordre des enregistrements créés ne change pas (l'étape, le lot, les flèches), ni le lot unique, ni le Ctrl+Z
     unique. Rien ne change à l'écran, ni dans les fichiers.
9. **Limite dite : la comparaison de deux états.** La comparaison de deux états d'un projet (ADR 121, écrite dans le
   même lot) apparie une flèche par le couple des codes de ses deux étapes. Une flèche inversée ou déplacée y paraît
   donc **retirée puis ajoutée**, bien que son identifiant soit gardé. C'est accepté et écrit ; cette partie ne fait
   rien d'autre.
10. **Ce qui n'est pas fait : F-82.** Un bloc déplacé libère toujours le passage choisi de ses flèches internes, au lieu
    de le décaler avec lui. C'est voulu par l'ADR 091 : une règle simple, la même pour toute case changée ; décaler
    demanderait un passage relatif à la source, donc une autre donnée. Le déplacement d'une extrémité ne l'aggrave
    pas : `Reconnect` efface son passage lui-même et ne touche pas à `ReleaseStalePassages`. La règle du bloc déplacé,
    ses essais et la voie hors du cœur (`FlowRoutes.Set`) restent tels quels. F-82 reste « non fait en 3.5 ».

## Écarté

- **Supprimer puis recréer la flèche** : une autre flèche, donc un commentaire de présentation perdu, des traductions
  à reporter, et deux écritures là où une suffit.
- **Garder la part sur une autre décision** : une part est celle des sorties de son étape ; reportée ailleurs, elle
  fausserait les débits du flux de valeur.
- **L'ordre des refus écrit à la main dans `Reconnect`** : une seconde écriture de RG-C05, qui divergerait de la
  création à la première retouche.
- **Une règle de langue par appelant** (une dans l'inversion, une dans le déplacement, une par reprise) : plusieurs
  textes pour une règle, qui divergent à la première retouche ; une méthode, appelée par trois.
- **Garder le côté du bout qui ne bouge pas** : deux règles pour un geste, et un côté gardé peut donner un tracé
  absurde vers la nouvelle étape.
- **Vider le libellé, ou le marquer, quand la traduction manque** : un texte perdu, ou une donnée de plus dans le cœur.
- **Une migration qui répare les flèches abîmées par une inversion de la 3.4** : le cas est rare, et une inversion en
  3.5 remet la flèche d'aplomb.

## Conséquences

- **Le cœur fermé change.** Fichiers : `Flows\FlowRules.cs`, `Translations\OriginalExchange.cs` (neuf),
  `Translations\TranslationRules.cs`, `Projects\OriginLanguage.cs`, `Steps\StepRequests.cs`, `Steps\StepInsertion.cs`.
  Surface publique ajoutée : `FlowEnd`, `ReconnectFlowRequest`, `FlowRules.Reconnect`, `FlowRules.ParseEnd`,
  `FlowRules.EndField`, `InsertOnFlowRequest`, `StepInsertion.InsertOnFlow`. `OriginalExchange` reste interne. Le paquet
  du cœur est refait en 3.5.0 après le lot, par le chef d'orchestre.
- **Rien ne change dans les formats ni dans la base** : ni `.pmap`, ni `.topogenia`, ni colonne, ni migration, ni code
  d'erreur. L'empreinte du résumé d'une carte porte la source, la cible et le libellé de chaque flèche : un déplacement
  périme le résumé, comme une inversion aujourd'hui.
- **Les commandes doivent charger les traductions.** L'espace de travail ne sait pas ce qui est chargé : sans les
  traductions, la méthode du point 6 ne fait rien, et ne le dit pas. La commande de l'inversion (`ReverseFlowCommand`)
  ne les charge pas aujourd'hui : elle doit les déclarer (`WorkspaceContent.Translations`). La commande du déplacement
  (`ReconnectFlowCommand`) aussi. Un essai par commande le prouve. Les commandes qui recousent, regroupent ou remontent
  copient déjà des traductions par la reprise : leur chargement est à vérifier une à une au lot 2.
- **Application.** `ReconnectFlowCommand` : réservée à l'animateur, `If-Match` sur la flèche, journal
  `changer_extremite_lien`, l'extrémité lue par `FlowRules.ParseEnd`. `InsertPmapCommand.OnFlow` devient un appel de
  `StepInsertion.InsertOnFlow` (lot 2) ; ses essais de l'hôte restent verts sans retouche. Les commentaires de
  présentation n'ont rien à écrire ; un essai de l'hôte fixe qu'une flèche déplacée garde le sien.
- **API et interface (lot 5).** `POST /api/flows/{id}/reconnect`, corps : `end` et l'étape. Les refus possibles ont
  déjà leur message dans les dix-huit langues. La réponse porte la flèche : côtés et passage vides, libellé peut-être
  échangé. La liste des étapes permises se calcule sur la vue ; le refus reste celui du serveur. F-81, F-159 et la
  limite de l'ADR 091 sont levés pour l'utilisateur quand ce geste est livré.
- **Les propositions de l'assistant** recréent encore une flèche déplacée au lieu d'appeler `Reconnect` (F-74) : hors
  de cette partie.
- **La comparaison de deux états** voit une flèche inversée ou déplacée retirée puis ajoutée (point 9).

## Révision (29/11/2026, lot 2) : la route livrée au lot 2, son corps, l'ordre de ses refus de forme

- **La route est livrée au lot 2**, pas au lot 5 comme le disait « API et interface (lot 5) » : la partie VI du plan, plus
  récente, la met au lot 2 ; le lot 5 n'a plus que le geste de l'interface. F-81 et F-159 restent ouverts pour
  l'utilisateur jusqu'à ce geste.
- **`POST /api/flows/{id}/reconnect`**, réservée à l'animateur, en-tête `If-Match` (version de la flèche), corps
  `{"end": "source" | "target", "step_id": "<uuid>"}` (`ReconnectFlowBody`). La réponse est celle d'une opération de
  structure et porte la flèche (comme l'inversion) ; la même étape ne donne aucune opération et rien au journal.
- **L'ordre des refus de forme** : `end` d'abord (lu par `FlowRules.ParseEnd`, absent ou autre que `source` et
  `target` : `VALEUR_INVALIDE` sur `end`), puis `step_id` (absent : `CHAMP_OBLIGATOIRE`), puis un `If-Match`
  illisible (`VERSION_INVALIDE`) ; ensuite la version (`VERSION_REQUISE`, `CONFLIT_VERSION`), puis les refus du cœur
  dans son ordre. Aucune traduction de refus : une étape d'un autre projet est absente de l'espace et rend `INTROUVABLE`.
- **Les deux côtés sont effacés**, celui du bout immobile compris : le code fait foi, l'arbitrage du lot 1 (§ 14,
  point 7) qui semblait dire « gardé » visait la recommandation ; aucun paquet 3.5.1 n'est demandé.
- Fait au même lot : `ReverseFlowCommand`, `ReconnectFlowCommand` et les commandes qui reprennent un libellé déclarent
  `WorkspaceContent.Translations` ; `InsertPmapCommand.OnFlow` appelle `StepInsertion.InsertOnFlow`.
- Essais : `FlowCommandsTests` (application : le déplacement, la même étape, les refus, le tracé rendu au dessin, la
  déclaration des traductions), `CarriedLabelContentTests`, `FlowReconnectRoutesTests` et `FlowLanguageRoutesTests`
  (hôte), `IfMatchCoverageTests.Moving_an_end_of_a_flow_needs_the_version_read_of_the_flow`, la ligne de la route dans
  `RouteTableTests` et dans la matrice des droits ; `PmapInsertionTests` verts sans retouche.

## Vérification

Aucun essai n'existe à la date de cette décision : chacun est écrit avec le code de sa tâche, vu rouge avant lui.

- Domaine, essais neufs : `FlowReconnectTests` (ce qui est gardé, chaque refus, un refus qui n'écrit rien, la même
  étape, la part selon le bout déplacé, les côtés et le passage, le code d'extrémité), `FlowLabelLanguageTests` (la
  règle du point 6 sur l'inversion, cas par cas, l'aller-retour, l'annulation), `CarriedFlowLanguageTests` (un essai par
  reprise dont la source change, et la reprise dont la source ne change pas), `ReconnectUndoTests` (point 7, sans
  toucher au code), `InsertOnFlowTests` (point 8).
- Domaine, essais existants gardés verts sans retouche : `FlowReversalTests`, `OriginLanguageTests`,
  `ManualTranslationTests`, `CarriedFlowTranslationTests`, `CarriedShareTests`, `RouteCarryTests`, `InsertStepTests`,
  `TextLanguageTests`, `PassageReleaseTests`.
- Hôte : `PmapInsertionTests` sans retouche après le remplacement du lot 2 ; l'essai de l'inversion d'une flèche
  commentée entre deux langues (`FlowCommentRoutesTests`) à revoir vert.
- Règles d'architecture : RG-C05 écrite une fois, la langue d'origine comparée une fois, l'ordre des dossiers du cœur.
- Témoins de mutation : l'appel de la méthode retiré de `Reverse`, puis de `CarryFrom` ; le doublon, le passage et la
  part dans `Reconnect`.
