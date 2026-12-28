<!-- 143-demande-qui-vise-un-objet.md -->
<!-- A request of the assistant aimed at an object written by its own route (3.6, lot 6 bis): the rule for the family (the object named in the body, read with its version by the reading that writes the prompt, the reply reviewed in the panel and applied by the route of the object with that version, the writes of the page waited for first), no branch on a language; its first case, the notes of a step sorted into the sections of its sheet: the genre `notes` and the form `sheet`, the step in the three bodies, the checks of the host (right to fill, step with content, step of the map, notes not empty, classification), the home routes refusing it after the right of the administrator, the version read with the prompt and kept by the turn, the block `<notes_of_step>`, the instruction and its quotations, the strict form with null tool and nature, the reading line by line with the codes of the lines left out, the view of the contract, the review card and the application by the route of the sheet; what is set aside -->

# 143 - Une demande de l'assistant qui vise un objet écrit par sa propre route

Statut : acceptée le 07/12/2026 au lot 6 bis de la 3.6 (tâche 6b.1), écrite avant le code des tâches 6b.2, 6b.3 et 6b.6.
Écrit la règle du plan de la 3.6, gardé hors du dépôt (III.M, lignes 2447-2878), sur le cadrage du lot corrigé par sa
contre-lecture. Prolonge les décisions 078 (le volet de l'assistant), 093 (un genre qui n'admet qu'une forme, comme le
rapport), 107 (une réponse relue avant d'être gardée, un texte saisi à la main décoché d'avance) et 064 (la fiche
d'étape). Le côté de la page, la marque d'une saisie perdue et l'attente des écritures, est la décision 144.

## Contexte

- En atelier, le temps manque pour remplir les rubriques d'une fiche : ce qui se dit sur une étape est tapé en vrac dans
  sa description libre (« Écrire librement », 20 000 caractères au plus), pour être rangé plus tard. Le porteur du
  projet demande un bouton d'IA qui range ces notes dans les rubriques.
- Le modèle reçoit déjà ces notes : toute demande emporte la carte ouverte avec ses fiches telles que la personne les
  voit, description libre comprise (`src/Topogenia.Interchange/Pmap/PmapOutline.cs:233`, `:242-244`), et le guide du
  format lui apprend à remplir une fiche.
- Une proposition appliquée n'écrit une fiche que sur une étape qui n'en a pas
  (`src/Topogenia.Domain/Proposals/ProposalPlan.Sheets.cs:16-21` (non publié)), règle du cœur, fermé en 3.6 ; une étape dont les notes
  sont saisies a une fiche. Rien ne range donc aujourd'hui des notes déjà tapées.
- La fiche a sa propre route d'écriture, hors de toute proposition : `PUT /api/steps/{id}/sheet`, la fiche entière
  avec sa version (`SheetIfMatch.Ensure`, `src/Topogenia.Application/Sheets/SheetCommands.cs:40-44`), sous la règle des
  droits des fiches (`SheetRights.CanFill` : l'animateur toutes, un contributeur celles de ses étapes et de son couloir,
  un lecteur aucune) ; une fiche validée qui change repasse en brouillon. Aucune route de l'assistant n'écrit
  (`tests/Topogenia.Host.Tests/Api/IfMatchRequirementTests.cs:87-92`).
- L'assistant a neuf genres de demande et sept formes de réponse
  (`src/Topogenia.Application/Assistant/AssistantExchange.cs:14`, `:25`) ; un genre peut n'admettre qu'une forme
  (`src/Topogenia.Application/Assistant/AssistantExchanges.cs:217-227`). Les commentaires de présentation (décision 107)
  sont le précédent le plus proche, mais leur cible est la carte, que la réponse décrit ; la fiche d'une étape est un
  objet que la carte ne réécrit pas.
- Le geste connu : le remplissage assisté des formulaires de Power Apps propose une valeur champ par champ, que la
  personne accepte une à une ; le remplissage automatique de Notion conseille de ne remplir que le vide et de relire ce
  que l'IA a écrit. Trois gestes en sortent : proposer rubrique par rubrique, ne rien écraser sans que la personne le
  demande, ne rien appliquer sans relecture. Un quatrième vient des fiches : les notes restent la source, jamais
  effacées sans une case cochée.
- L'essai réel du lot 0, sur neuf notes fictives d'atelier en trois langues, a gardé le point : 91,4 % des rubriques
  justes au global, 89,5 % sur les notes japonaises, aucune lecture nommée fausse (seuil : 80 %). Il a joué une ébauche
  de la consigne et un schéma de la réponse, sur lesquels porte la mesure.

## Décision

1. **La règle, pour une famille d'objets.** Une demande de l'assistant peut viser un objet que la carte ne réécrit pas,
   et qui a sa propre route d'écriture. La fiche d'une étape en est le premier cas ; la règle est écrite pour la
   famille, pas pour la fiche :
   - l'objet visé est nommé dans le corps de la demande, jamais déduit de la sélection ;
   - l'hôte lit l'objet **et sa version** dans la lecture même qui écrit la consigne ; la version voyage avec le tour ;
   - la réponse se relit dans le volet et s'applique **par la route de l'objet**, avec cette version, ses règles
     inchangées ; un objet changé depuis est refusé, rien n'est écrit ;
   - toute demande qui vise un objet que la page écrit encore attend d'abord ses écritures (décision 144).
   Un objet de plus de cette famille reprend ces quatre règles, avec son genre, sa forme et sa vue.
2. **Aucune branche de langue.** Rien dans le code ne dépend de la langue des notes. La langue propre de la fiche est
   une donnée transmise au modèle (`sheet_language`, point 6). Les lectures propres à une langue sont des exemples de la
   consigne, nommés comme tels (par exemple `さん` après un nom, `半日`, `済`, « le lendemain »), jamais une branche du
   code. Les essais du code portent sur la famille des écritures : des notes japonaises et chinoises se lisent comme des
   notes françaises, et le français et l'anglais ne changent pas.
3. **Le genre et la forme.** Le genre `notes` et la forme `sheet`, chacun d'un seul mot, que lit l'essai des clés de
   traduction (`web/src/test/translationKeys.test.ts:78`, `:88`, `[a-z]+`). La forme `sheet` est la seule admise pour ce
   genre, comme `report` pour le rapport. La phrase « A proposal is not allowed » ne part pas avec lui : `Notes` rejoint
   `Report`, `Summaries` et `Comments` dans la condition de `src/Topogenia.Assistant/AssistantInstructions.cs:121-122`.
4. **La demande et ses contrôles, côté hôte.**
   - **L'étape visée** (`step`, son identifiant) entre dans les trois corps : l'échange, la consigne, le collage
     (`src/Topogenia.Host/Api/Assistant/AssistantPanelApi.cs:30-31`, `:63-64`). Elle est exigée pour ce genre
     (`CHAMP_OBLIGATOIRE` sur `step`) et refusée avec un autre (`VALEUR_INVALIDE` sur `step`), pour qu'aucun corps ne
     porte une visée sans effet.
   - **Cinq contrôles, avant tout envoi, dans la lecture qui écrit la consigne**, par la couche Application et les
     fonctions publiques du cœur appelées telles quelles :
     1. le droit de remplir cette fiche, `SheetRights.CanFill`, la règle de la route de la fiche, avec son refus. Ce
        n'est pas un changement de la carte : le résultat ne va que dans le brouillon que la personne peut déjà écrire ;
     2. une étape dont le type admet une fiche, `SheetQueries.WritableStep` (`ETAPE_SANS_CONTENU`), que le droit de
        remplir ne regarde pas ;
     3. une étape de la carte de la route, celle que porte `<map>`, sinon `VALEUR_INVALIDE` sur `step` : `<map>` ne
        porterait pas ses notes ;
     4. des notes non vides, sinon `VALEUR_INVALIDE` sur `intent`, comme les commentaires demandés sur une carte sans
        étape (`AssistantExchanges.cs:209-210`) : des notes effacées par un autre entre le clic et cette lecture, ou une
        demande venue d'ailleurs que la page, n'envoient rien au modèle, et au collage des notes effacées depuis la copie
        font refuser de même ;
     5. la classification du projet, inchangée (`:214-215`).
   - **Les routes de l'accueil refusent ce genre.** `CreationPromptAsync` (`AssistantExchanges.cs:262-281`) sert les
     trois routes sans carte (`/api/assistant/exchanges`, `/prompt`, `/replies` : `:79-85`, `:91-97`, `:103-109`) et ne
     lit aujourd'hui ni le genre ni la visée. Le contrôle `!user.IsAdmin` (`:266-267`) y reste le premier : un membre qui
     n'est pas administrateur reçoit `403` quel que soit le corps (`RightsMatrixTests.cs:98-105`). Après lui seulement :
     le genre `notes` est refusé sur `intent`, un `step` non nul sur `step`, un `sheet_version` non nul sur
     `sheet_version` (`VALEUR_INVALIDE`). Rien ne change pour les autres genres, que l'accueil traite en création.
   - **Sur les routes d'une carte**, `step` et `sheet_version` donnés avec un autre genre que `notes` sont refusés sur
     leur champ dans `PromptAsync`, donc après le droit de la route, jamais avant la lecture qui écrit la consigne.
     L'exigence de `sheet_version` pour `notes` est au collage, après cette lecture.
5. **L'objet et sa version, lus avec la consigne.** `AssistantContextQuery` lit la fiche de l'étape visée par la
   projection de `GET /api/steps/{id}/sheet` (`SheetProjection.Of`, `src/Topogenia.Application/Sheets/SheetView.cs:46-66`),
   règles citées comprises, dans la transaction qui écrit la carte envoyée au modèle. Une description non vide suppose
   une fiche enregistrée, que voit en brouillon qui peut la remplir : la version lue n'est jamais nulle. Le contenu lu
   n'entre pas dans la consigne : il revient à la page avec la réponse.
   - **Mode Modèle** : la version est dans la vue de la réponse.
   - **Copier-coller** : la route de la consigne rend aussi `sheet_version` (`AssistantPanelApi.cs:75`) ; le tour copié
     la garde et la renvoie au collage, où elle est exigée (`CHAMP_OBLIGATOIRE` sur `sheet_version`). Le collage
     reconstruit la consigne et relit donc la fiche : relue changée depuis la copie, la vue le dit
     (`changed_since_copy`).
   - **Un réessai**, dans un mode comme dans l'autre, relit la fiche avec la consigne qu'il reconstruit, et la version de
     cette lecture remplace celle du tour.
6. **Le bloc de la demande.** `<notes_of_step step="{code}" sheet_language="{langue}" />` suit `</exchange>`, ses
   attributs échappés par `Attribute`, à côté de `<map>` et jamais dedans : `<map>` reste un seul document `.pmap`
   (`AssistantInstructions.cs:100-101`). Sa longueur entre dans `EnsureSize` (`AssistantExchanges.cs:334-344`), qui ne
   somme que des parties nommées. Rien d'autre ne part : les notes partent déjà avec la carte.
   - **Précisé au lot 13 (ADR 161, point 7)** : `<map>` donne une fiche d'une autre langue que le projet par sa
     traduction ; celle de l'étape visée y garde ses mots, que nomme `sheet_language` : ranger n'est pas traduire.
7. **La consigne** est `src/Topogenia.Assistant/Instructions/practice-notes.md`, à côté des autres pratiques, tirée de
   l'ébauche jouée au lot 0 (son bloc anglais et ses retouches), sous les règles des consignes que lit
   `tests/Topogenia.Interchange.Tests/Pmap/GuideRulesTests.cs` (tous les `.md` du dossier). Trois règles de forme :
   - **un mot des notes, dans toute langue, s'écrit entre accents graves** ; **un exemple de ce qu'une rubrique reçoit
     s'écrit entre « »**. Les exemples entre « » sont ainsi lus par le contrôle des exemples du guide
     (`GuideRulesTests.cs:224-245` : la forme d'une tâche, d'une attente, d'un critère, et les formes refusées du
     glossaire), et les mots des notes, qui portent légitimement le mot de la personne (par exemple `` `困りごと` `` ou
     `` `課題：` ``), ne le sont pas ;
   - aucun bouton, onglet ou volet nommé (`:186-196`) ; aucun mot d'une demande cité dans une seule langue (`:199-208`) ;
     aucune paire de langues seule (`:173-183`) ;
   - aucun champ propre à une autre forme (`tests/Topogenia.Host.Tests/Assistant/ReplySchemaTests.cs:131-149`, une ligne
     de plus) ; aucune version du `.pmap` autre que celle du guide.
   Le fond, pour toute langue : ranger, jamais traduire (écrire dans la langue des notes ; la langue de la fiche sert
   quand les notes ne la disent pas) ; ne rien inventer, ni acteur à une phrase sans sujet, ni étape, ni flèche (un
   contrôle suivi d'un aiguillage donne une ligne de nature `check` au déroulé, et l'aiguillage est dit dans les
   incertitudes) ; jamais un nom de personne, un rôle seulement si les notes ou la carte le donnent (sinon `actor` vide
   et une incertitude), jamais à l'acteur de l'étape l'action d'un tiers sollicité ; laisser la description libre telle
   quelle ; une demi-journée vaut la moitié de `workday_hours` du projet, que porte `<map>`, la conversion dite dans les
   incertitudes ; une attente n'est jamais du temps de travail ; le délai, temps écoulé d'un dossier attentes comprises,
   seulement si les notes le donnent ; les incertitudes dites. `common.md` nomme la forme nouvelle dans la liste des
   formes et son champ, après celui des commentaires.
   La consigne livrée est rejouée sur l'essai du lot 0 (mêmes neuf notes, même juge, même seuil), même si seule sa forme
   a changé, et de nouveau si le double contrôle de ses exemples la change d'un octet : le rejeu qui compte est le
   dernier. Son empreinte, relevée après ce dernier rejeu, est celle qu'inscrit le relevé de la version, la consigne étant
   une pièce rédigée des guides de l'assistant.
8. **La forme `sheet`** est un objet strict, aux champs `actor`, `purpose`, `tools` (texte ou nul), `frequency` (l'un
   des huit codes ou nul), `duration_minutes`, `duration_min_minutes`, `duration_max_minutes` (nombre ou nul),
   `lead_time` (`{value, unit}`, unités `minute`, `hour`, `day`, ou nul), `procedure` (liste de `{text, tool, nature}`),
   `documents`, `pain_points`, `uncertainties` (listes de textes).
   - Dans chaque ligne de `procedure`, **`text` est un texte, `tool` un texte ou nul, `nature` l'un des dix codes de
     `OperationNature` ou nul** : une tâche ordinaire n'a pas de nature, bien des gestes n'ont pas d'outil, et sans le
     nul la sortie structurée forcerait le modèle à en inventer.
   - **Le champ `sheet` est l'objet lui-même quand `sheet` est la seule forme admise, et admet nul à côté d'une autre** :
     `allowed.Count == 1 ? Sheet() : OrNull(Sheet())`, comme `Report()` (`src/Topogenia.Assistant/ReplySchema.cs:97`).
     Le schéma de toutes les formes n'exige donc pas `sheet` dans la réponse d'un autre genre.
   - Les listes de codes (fréquences, natures, unités du délai) sont écrites dans `ReplySchema.cs` et comparées par
     essai aux codes du cœur, comme `FindingKinds`.
   - **Le schéma est, champ pour champ, dans le même ordre et avec les mêmes types** (`number` pour les durées), celui que
     le lot 0 a joué : la mesure qui garde le point porte sur lui.
9. **La lecture de la réponse**, par la couche Application, dans un fichier nouveau
   (`src/Topogenia.Application/Assistant/AssistantSheetNotes.cs`), jamais par le cœur :
   1. un `<` suivi d'une lettre ASCII ou de `!`, `/`, `?` est espacé, puisque c'est ce que la règle des textes refuse :
      **ce seul geste** de la lecture bornée des synthèses (`AssistantSummaries.cs:111`), jamais sa lecture entière, qui
      fait des caractères de contrôle des espaces et coupe le texte (`:110`, `:114-123`). Une rubrique de fiche garde ses
      retours à la ligne et ses tabulations, que la règle des textes admet (`TextRules.cs:62`) ; un `<CSV>`, un `</CSV>`
      ou un `<?>` recopié des notes ne fait pas perdre sa rubrique ;
   2. le déroulé se lit **ligne à ligne** par le lecteur public d'une fiche saisie (`SheetContentReader.Read`,
      `SheetContentReader.cs:56`), chaque ligne seule, 50 lignes gardées au plus. Une ligne écartée est dite avec son
      rang, celui de la ligne dans la réponse, compté depuis 1, et un code existant, aucun nouveau :
      - **une ligne dont le texte, nettoyé par `TextRules.Clean`, est vide : `CHAMP_OBLIGATOIRE`**, qu'elle porte ou non
        un outil ou une nature, vérifié avant d'appeler le lecteur, qui seul l'écarterait sans rien dire (outil et nature
        nuls) ou la refuserait en `VALEUR_INVALIDE` (outil ou nature donnés ; `SheetContentReader.cs:126-131`) ;
      - une ligne refusée par le lecteur : le code de son refus ;
      - une ligne lue quand cinquante sont déjà gardées : `VALEUR_INVALIDE`, le code du lecteur pour plus de cinquante
        lignes (`:134`) ;
   3. puis la fiche entière : un refus qui nomme un champ simple, **quel que soit son code** (`TEXTE_TROP_LONG`,
      `TEXTE_HTML_INTERDIT`, `VALEUR_INVALIDE`), retire ce champ, le dit, et la lecture reprend ;
   4. une rubrique d'un type que la forme n'attend pas (une durée écrite `"15 min"`) est écartée et dite ;
   5. la réponse n'est refusée que si `sheet` manque ou n'est pas un objet, comme celle du rapport ; ses rubriques toutes
      vides ou écartées, elle est lue, et la carte de relecture le dit.
10. **Le contrat de l'hôte**, des propriétés de plus, nulles pour les autres genres : `step` dans les trois corps ;
    `sheet_version` dans la réponse de la consigne et dans le corps du collage ; dans la vue de réponse, `sheet_notes` :
    l'étape (`step_id`, `step_code`, `step_label` : le tour de réponse ne garde pas d'autre visée qu'une traduction),
    `version`, `changed_since_copy`, le `status` de la fiche, `current` (le contenu lu, règles et notes comprises),
    `proposed` (aux noms des champs de `SheetContent`, sans `free_text` ni `rule_ids`), `documents`, `pain_points`,
    `uncertainties`, `dropped_lines` (`rank`, `code` : `CHAMP_OBLIGATOIRE` pour une ligne sans texte, le code du refus
    sinon, `VALEUR_INVALIDE` au-delà de cinquante), `dropped_fields` (`field`, `code`). Aucune route nouvelle, aucun code
    d'erreur nouveau. Le contrat est régénéré (`CONTRACT_WRITE=1` sur `ApiContractTests`, SQLite, puis `npm run api` :
    `openapi.json`, `schema.ts`, `exchanges.ts`), jamais écrit à la main.
11. **La carte de relecture**, dans le volet de l'assistant, sur le modèle de `CommentsReply.tsx` :
    - l'étape visée (code, libellé) en tête ; **une ligne par rubrique** : sa case, sa valeur modifiable, et la valeur
      actuelle quand la rubrique est remplie ; **une rubrique remplie arrive décochée** et n'est remplacée que si la
      personne la coche ;
    - **la durée et ses deux bornes forment une seule ligne**, décochée dès que l'une des trois est remplie : trois
      saisies, prises du triplet proposé et vides là où le modèle n'a rien rendu, le triplet actuel en dessous ; cochée,
      elle remplace le triplet entier. « Appliquer à la fiche » reste inactif tant que le contenu qui serait enregistré
      ne tient pas min ≤ durée ≤ max, par le contrôle du formulaire (`boundOutOfOrder`,
      `web/src/features/sheet/model/draft.ts:101-106`, message `sheet.duration_bounds_order`) ;
    - le déroulé en bloc, puisque la fiche le réécrit en entier ; les documents et les irritants relevés en liste à
      saisir dans la fiche ; les incertitudes ; les lignes et les rubriques écartées, avec leur rang ou leur nom et la
      raison en info-bulle, lue sur le code seul : `CHAMP_OBLIGATOIRE` dit une ligne sans texte, `TEXTE_TROP_LONG` un
      texte trop long, tout autre code une valeur que la fiche refuse (une ligne au-delà de cinquante comprise, que son
      rang montre) ;
    - le rappel : les notes restent dans la fiche, et une fois la fiche validée elles sont lues avec elle, par les
      lecteurs et dans les exports ; une case décochée « Retirer les notes de la fiche », qui, cochée, prévient que ce qui
      n'a pas été rangé est perdu ;
    - une fiche validée : la carte annonce, d'après l'état lu avec la consigne, qu'elle repassera en brouillon ;
    - une fiche changée depuis la copie : la carte le dit avant toute application ; rien à ranger : la carte le dit.
12. **L'application**, par « Appliquer à la fiche » :
    - d'abord la porte d'une fiche (décision 144, point 3) : des écritures de fiche en échec, rien n'est envoyé, et la
      carte dit sous son bouton qu'une saisie de fiche n'est pas enregistrée ; l'étape marquée, le bouton est inactif et
      la carte dit de rouvrir la fiche ;
    - puis les rubriques cochées se fusionnent dans **le contenu lu par l'hôte** (`draftOf` puis `bodyOf`, `draft.ts:58-66`,
      `:79-95`) : les règles citées gardées, les notes **telles que l'hôte les a lues**, sans la coupe de `bodyOf`
      (`:94`), qui retirerait un `U+FEFF` en bord que l'hôte garde ; ou les notes vidées dans le même enregistrement si la
      case est cochée ;
    - l'enregistrement part par `PUT /api/steps/{id}/sheet` **avec la version de la réponse** : un refus de version, rien
      n'est écrit, et la carte le dit ;
    - au succès, le tour est marqué appliqué par `settle(turnId, 'applied')` du magasin du volet, réemployé sans champ
      nouveau, et la carte du processus est relue (`editor.reload()`), comme après l'écriture d'un document de la fiche :
      le résumé que la page calcule n'a pas les bornes de la durée ;
    - « Appliquer à la fiche » est inactif aussi quand rien ne changerait, quand la fiche a changé depuis la copie, et une
      fois le tour appliqué.

## Limites

- **Une étape à la fois**, sur la seule fiche visée.
- **Les documents et les irritants relevés sont montrés à saisir, pas créés** : leur création par l'assistant n'est pas
  faite en 3.6 (plan, IV).
- **La règle des propositions reste ce qu'elle est** : elle n'écrit pas une fiche qui existe. Une ouverture future du cœur
  la rendrait capable de compléter une fiche ; le point est au registre.
- **Le résumé de l'étape sans les bornes de la durée**, à un enregistrement ordinaire de la fiche, reste un défaut de la
  3.5, au registre : l'application le contourne en relisant la carte, sans le corriger.
- **La qualité de ce que le modèle propose** n'est bornée que par la relecture : rien ne s'écrit sans clic, et l'essai
  du lot 0 rejoué sur la consigne livrée en donne la mesure. L'empreinte du schéma `sheet` n'est épinglée qu'après un
  essai réel chez un fournisseur.

## Écarté

- **Appliquer par la route des propositions** : elle n'écrit une fiche que sur une étape qui n'en a pas, et elle est
  dans le cœur, fermé (`ProposalPlan.Sheets.cs:16-21`) ; une étape dont les notes sont saisies a une fiche.
- **Une version retenue par la page** : elle peut être en retard sur celle que l'hôte lit (une fiche restée ouverte
  pendant qu'un autre l'enregistrait, une frappe arrivée pendant l'enregistrement du clic, un réessai après des notes
  ajoutées) ; l'application serait refusée alors que rien n'a changé depuis ce que le modèle a lu.
- **Une version relue à l'application** : elle ferait écrire sans refus sur des notes ajoutées pendant l'appel, que le
  modèle n'a pas lues et que la case « Retirer les notes de la fiche » effacerait.
- **La sélection comme visée** : le tour copié ne la garde pas, elle est relue au collage et au réessai, et la fiche
  peut s'ouvrir sans la changer.
- **Le déroulé lu d'un bloc** : le lecteur efface sans le dire une ligne sans texte, et refuse tout le déroulé pour une
  seule ligne fautive, sans dire laquelle.
- **Laisser au lecteur la ligne sans texte** : sans outil ni nature, elle disparaîtrait en silence ; avec l'un d'eux,
  elle sortirait en `VALEUR_INVALIDE`, et la carte dirait une valeur refusée au lieu d'une ligne sans texte.
- **Le refus de toute la réponse**, pour une rubrique fautive ou pour des rubriques toutes vides (la règle des synthèses
  et des commentaires, `AssistantReplies.cs:102-107`) : une seule valeur hors liste ferait perdre tout ce qui est juste,
  et des notes sans rien à ranger sont une réponse, que la carte dit.
- **La lecture bornée des synthèses reprise entière** : elle fait des caractères de contrôle des espaces et coupe le
  texte ; une rubrique de fiche perdrait ses retours à la ligne.
- **Une route nouvelle, ou un code d'erreur nouveau** : la fiche a sa route, ses droits et sa version ; une seconde
  route d'écriture serait une seconde règle des droits, et les codes existants disent chaque écart.
- **Une fonction du cœur** : le cœur est fermé en 3.6, et ses fonctions publiques suffisent (`SheetRights.CanFill`,
  `SheetQueries.WritableStep`, `SheetContentReader.Read`, `SheetProjection.Of`).
- **Réserver le genre à qui peut proposer**, comme un changement de la carte : le résultat ne va que dans le brouillon
  que la personne peut déjà écrire, par la route de la fiche et sous sa règle.
- **L'étape et la langue de la fiche dans `<map>`** : `<map>` ne porte qu'un document `.pmap` ; le bloc est à côté,
  comme les cartes d'une synthèse et les étapes des commentaires.
- **Les refus de l'accueil avant le droit de la route** : un membre qui n'est pas administrateur recevrait `400` au lieu
  du `403` que la matrice des droits exige.
- **`tool` et `nature` exigés dans chaque ligne, ou `sheet` exigé dans le schéma de toutes les formes** : le modèle
  devrait inventer un outil et une nature à chaque ligne, et toute réponse d'un autre genre devrait porter une fiche.
- **Un identifiant en deux mots** (`sheet_notes`) : l'essai des clés de traduction l'ignorerait sans erreur.
- **Ranger toutes les étapes d'un coup** : une étape à la fois (plan, VIII.3, question 12).

## Conséquences

- **Rien de nouveau n'est rangé** : ni champ, ni table, ni version de format, ni schéma de `schemas/` ; le cœur n'est pas
  ouvert. La consigne est un document embarqué ; la forme `sheet` est une réponse de l'assistant, jamais rangée telle
  quelle. Une 3.5 ouvre tout ce que la 3.6 écrit.
- La seule écriture passe par la route de la fiche, ses droits et sa version ; aucune route de l'assistant n'écrit.
- Ce qui part vers le modèle : rien de plus qu'aujourd'hui que le bloc (le code de l'étape, la langue de sa fiche). Les
  garde-fous de l'assistant sont inchangés : aucun envoi sans connecteur, refus selon la classification, trace de ce qui
  est envoyé.
- Le contrat de l'hôte gagne des propriétés nulles pour les autres genres, qui ne voient aucune différence.
- Le volet compte une forme de plus (« Fiche proposée ») ; ses textes s'écrivent en fragments en français, en anglais et
  en japonais, les quinze autres langues par la tâche de traduction.
- Retirable en entier : sans le lot, la description libre reste ce qu'elle est.
- L'empreinte du schéma `sheet` s'épingle après l'essai réel chez un fournisseur
  (`ReplySchemaTests.cs:151-170`) ; sans lui avant le lot 11, une ligne au registre.

## Vérification

- Tâche 6b.2 : `ReplySchemaTests` (la forme `sheet` dans les théories des schémas, `sheet` nul à côté d'une autre
  forme, une ligne du déroulé qui exige son texte et admet un outil et une nature nuls, les mots du schéma comparés aux
  codes du cœur), `AssistantExchangeConnectorTests` (la consigne commune nomme `sheet`, le bloc suit l'échange,
  attributs échappés, aucun autre genre ne l'a, aucune phrase de proposition), `AssistantNotesInstructionTests` (toute
  suite Han, Hiragana ou Katakana de la consigne est entre accents graves ou entre « », par propriétés d'Unicode ;
  chaque champ de la forme nommé ; la demi-journée), `AssistantRepliesTests` ; `GuideRulesTests` vert sans changement,
  et une forme refusée du glossaire mise entre « » le fait tomber. Le schéma rendu comparé, champ pour champ, à celui
  du lot 0.
- Tâche 6b.3, sur les deux moteurs : les droits (contributeur, animateur, lecteur), l'étape sans contenu, l'étape d'une
  autre carte, les notes vides, les routes de l'accueil, `step` ou `sheet_version` avec un autre genre, le `403` avant le
  corps, la version et le contenu lus avec la consigne, la version exigée au collage, la fiche changée depuis la copie,
  le réessai qui relit ; dans l'Application, la lecture ligne à ligne et ses codes, le champ simple retiré quel que soit
  son code, la balise espacée qui garde ses retours à la ligne, le type inattendu, les rubriques toutes vides, une fiche
  proposée en japonais ou en chinois lue comme une française. Témoins : sans `CanFill`, sans `WritableStep`, sans
  l'exigence de `sheet_version`, les refus de l'accueil placés avant le droit, la garde de la ligne sans texte retirée.
- Tâche 6b.6 : la carte et l'application ; témoins : la version retenue par la page fait tomber l'essai de la fiche
  changée depuis la lecture, la coupe de `bodyOf` celui du `U+FEFF`.
- Tâche 6b.8 : la consigne livrée rejouée sur l'essai du lot 0, au moins 80 % des rubriques justes, au global et sur
  les notes japonaises, aucune lecture nommée fausse.
