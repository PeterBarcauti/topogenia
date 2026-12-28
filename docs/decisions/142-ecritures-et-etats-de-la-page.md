<!-- 142-ecritures-et-etats-de-la-page.md -->
<!-- What the page writes for the person and what it reads again of the host (3.6, lot 5, F-299 and F-304): every write of the person in the profile is a pending write, waited for by Quit, the tab closed and the icon near the clock, the last project opened remembered excepted (amendment 1); a state read of the host that decides a gesture is read again when it may have changed (a write of its settings in the page, the page back to the front, the refusal that belies it, the start of an exchange toward another destination), never by a timer, the last read asked kept; a request refused as IA_INDISPONIBLE goes by copy and paste, the prompt of the same request copied in place of the waiting turn, a short line saying why, without a loop, the line of the place of the data saying the copy and paste at once; what is set aside -->

# 142 - Les écritures et les états de la page

Statut : acceptée le 06/12/2026 au lot 5 de la 3.6 (tâche 5.2), écrite avant le code des tâches 5.2 (points 2 et 3)
et 5.3 (point 1). Ferme les fiches F-299 et F-304 du registre (`docs/a-peaufiner.md` (non publié)). Prolonge la décision 115 (ce
qu'attendent « Quitter », la fermeture de l'onglet et l'icône près de l'horloge). Révise la décision 098 : le lieu des
données qu'elle fait dire par famille et par fournisseur, le volet de l'assistant le disait tel qu'il l'avait lu à son
ouverture (l'état du volet, lu par `GET /api/maps/{id}/assistant`, décision 078, point 1) ; il suit désormais un
changement de fournisseur. **Amendée le 19/12/2026 en fin de lot** (« Amendements », 1) : le dernier projet ouvert
(`rememberProject`) sort du point 1.

## Contexte

- Les deux fiches ont une même cause : la page tient un état de l'hôte sans suivre ses changements.
- **F-299.** La fin de la visite guidée (« Terminer », « Passer ») écrit `first_visit_done` par le magasin du profil
  (`web/src/app/profile/profileStore.ts`, `change`, appelé par `web/src/features/tour/GuidedTour.tsx`), hors de toute
  file suivie. « Quitter » (`web/src/app/quit.ts`, `sendPendingWrites()`), la fermeture de l'onglet (`beforeunload` du
  shell sur `writesWaiting()`, `web/src/app/Shell.tsx`) et l'icône près de l'horloge (décision 115) ne l'attendent pas :
  un onglet fermé dans l'instant peut la perdre, et la visite revient. Les autres écritures du profil, la langue
  (`changeLanguage`) et le dernier projet ouvert (`rememberProject`), sont dans le même cas.
- Les files suivies sont celles de `web/src/shared/state/pendingWrites.ts` (`trackWrites` : `unsaved`, `flush`,
  `subscribe`) : la saisie d'une fiche, ses documents, l'état d'un irritant choisi au plan d'actions
  (`web/src/features/map/plan/planStatus.ts`, une file de promesses suivie tant que la page vit).
- **F-304.** Le volet de l'assistant lit l'état de l'IA (`loadStatus` : mode modèle ou copier-coller, destination,
  classification permise) quand il s'ouvre et quand la carte se vide ou se remplit (`AssistantPanel.tsx`), jamais
  après. Les paramètres de l'IA changés pendant que la carte est ouverte (un modèle, puis « Aucun ») : le volet dit
  encore « Envoyé à … », envoie au modèle, et l'hôte refuse avant le flux par `IA_INDISPONIBLE` (décision 078, point 1),
  dit en rouge avec « Réessayer », qui rejoue le même refus ; seule une relecture de la page (F5) rétablit le volet.
  D'un fournisseur à un autre, changé dans un autre onglet ou par un autre administrateur (mode Serveur), le volet
  annonce l'ancien alors que la demande part au nouveau ; la règle des classifications reste tenue par l'hôte.
- Il n'existe aucun canal de l'hôte vers la page (décision 115, contexte). Le fichier partagé suit déjà la page sans
  lui : il relit « modifié » après une écriture de la page entendue par `onWritten` (`web/src/api/request.ts`) et quand
  la fenêtre reprend la main (`focus`), et se désabonne quand il cesse de suivre
  (`web/src/features/project/sharing/useSharing.ts`, `followPage`).
- La consigne du copier-coller ne dépend pas du mode : l'hôte la rend pour tout connecteur, avec les mêmes contrôles
  que l'échange hormis le connecteur (`CopyPromptAsync`, `src/Topogenia.Application/Assistant/AssistantExchanges.cs`).
- Le geste connu : un éditeur en ligne (Google Docs, Office pour le web) retient l'onglet tant qu'un enregistrement est
  en cours ; les bibliothèques de données des pages (SWR, TanStack Query) relisent une donnée après une écriture et au
  retour sur la page, jamais par un minuteur que rien ne demande.

## Décision

1. **Toute écriture du profil est une écriture en attente (F-299).** Le magasin du profil tient la file de ses
   écritures, comme le plan d'actions tient la sienne : `unsaved()` (une écriture partie et pas encore répondue),
   `flush()` (les attend toutes), `subscribe()` (prévient quand `unsaved()` peut avoir changé). `ProfileProvider.tsx` la
   confie à `pendingWrites` (`trackWrites`) tant que l'application est montée. Toutes les écritures du profil y passent :
   `change` (la fin de la visite, la langue), `changeLanguage`, `rememberProject`. « Quitter », la fermeture de l'onglet
   et l'icône près de l'horloge les attendent donc comme la saisie d'une fiche (décision 115). Une écriture refusée
   cesse d'être suivie à sa réponse, comme dans les autres files : rien ne la renvoie. La visite guidée ne change pas :
   la règle tient au magasin, et une écriture du profil ajoutée plus tard la suit sans code de plus. La visite rejouée
   depuis le menu Aide n'écrit rien et ne laisse donc rien en attente. **Amendement 1** : `rememberProject` n'y passe
   plus ; il n'est pas une écriture de la personne.
2. **Un état lu de l'hôte qui décide d'un geste se relit quand il peut avoir changé (F-304).** L'état de l'IA du volet
   de la carte est relu par `loadStatus`, sans rien effacer du fil, dans quatre cas :
   - (a) une écriture réussie de la page sur les paramètres de l'IA : une route du contrat `/api/admin/assistant`, ou
     qui commence par `/api/admin/assistant/`, entendue par `onWritten` ;
   - (b) le retour sur la page (`focus` de la fenêtre), pour un changement fait dans un autre onglet ;
   - (c) le refus qui le dément, `IA_INDISPONIBLE` (point 3) ;
   - (d) le départ d'un échange (sa ligne `started`) qui annonce un autre lieu des données que celui lu : un autre
     connecteur, un autre modèle, une autre région ou une autre classification. Une ligne sans destination, ou qui dit
     la même, ne relit rien ; la portée et le nom de la carte n'entrent pas dans la comparaison.
   Le volet suit (a) et (b) tant qu'il est monté, et s'en désabonne à son démontage, comme le fichier partagé ; fermé
   puis rouvert, il relit l'état à son ouverture, comme avant. Jamais par une interrogation à intervalle. Deux lectures
   qui se croisent : seule la dernière demandée est gardée, une réponse plus ancienne arrivée après elle est laissée.
   Une lecture qui échoue garde l'état d'avant et dit son erreur, comme à l'ouverture.
3. **Un refus `IA_INDISPONIBLE` d'une demande la fait passer en copier-coller.** Le magasin du volet
   (`assistantStore.ts`) passe en mode copier-coller, relit l'état s'il a une carte, puis demande la consigne de cette
   même demande (`copyPrompt` : la même pratique, le même texte, la même sélection, les mêmes fichiers, le même but) et
   la copie ; la carte du copier-coller prend la place du tour d'attente. Une phrase courte dit pourquoi, au-dessus de
   cette carte : `assistant.panel.switched_to_copy` (« Plus aucune IA n'est appelée : cette demande passe en
   copier-coller. »). Aucune boucle : un refus de la consigne elle-même est dit comme aujourd'hui, en échec avec
   « Réessayer », sans nouvel essai de la page. La règle vit dans le magasin : elle vaut aussi pour le dialogue
   « Décrire un processus » de l'accueil, sans carte (`DescribeDialog.tsx`), où `loadStatus` ne lit rien. La ligne « où
   partent les données » de ce dialogue, lue des paramètres à son ouverture, suit le mode du magasin : dès le passage,
   elle dit le copier-coller, sans réouverture. Les demandes suivantes partent en copier-coller tant qu'une relecture ne
   dit pas qu'un modèle est de nouveau appelé.

## Écarté

- **Relire l'état avant chaque demande** : un aller-retour de plus par demande, et la course demeure entre la lecture
  et l'envoi ; le refus de l'hôte reste la seule vérité au moment de l'envoi, d'où le point 3.
- **Un minuteur qui relit l'état** : des lectures sans cause, et un retard quand même.
- **Un message poussé par l'hôte** : aucun canal de l'hôte vers la page (décision 115, « Écarté »).
- **Garder l'erreur rouge avec « Réessayer »** : « Réessayer » rejoue le même refus, et la personne ne sait pas que le
  copier-coller l'attend.
- **Suivre la seule fin de la visite** (F-299) : une règle par écriture ; la langue et le dernier projet ouvert ont la
  même cause.
- **Comparer toute la destination au départ d'un échange**, portée et nom de la carte compris : une traduction
  demandée depuis une carte détaillée part sur la carte racine, et chacune relirait l'état sans cause.

## Conséquences

- Interface seule : aucune route, aucun droit, aucun message de l'hôte ne change ; ni le cœur, ni la base, ni le
  format. Un texte d'interface nouveau, `assistant.panel.switched_to_copy`, écrit en français, en anglais et en
  japonais avec la tâche 5.2 ; les quinze autres langues par la tâche de traduction du lot.
- Le volet monté lit l'état une fois de plus à chaque retour sur la page et après chaque écriture réussie sur les
  paramètres de l'IA, le test de la connexion compris (`POST /api/admin/assistant/test`) : une lecture, sans effet sur
  le fil.
- Le manuel dit le passage en copier-coller et le volet qui suit les paramètres (« Le mode Copier-coller », « Les
  paramètres de l'IA »), en français et en anglais.

## Vérification

- Tâche 5.2 : `web/src/features/assistant/panel/assistantStatus.test.tsx`, vu rouge avant le code : l'état relu à
  l'enregistrement des paramètres dans la page, d'un modèle à « Aucun » puis de « Aucun » à un modèle ; au retour sur
  la page, et rien après la fermeture du volet ; `IA_INDISPONIBLE` passé en copier-coller, la consigne de la même
  demande copiée, la phrase dite, aucun échec, la demande suivante en copier-coller ; un refus de la consigne dit en
  échec, jamais rejoué ; un départ vers un autre lieu des données relu, un départ vers le même non ; le dialogue sans
  carte. `DescribeDialog.test.tsx` gagne un essai, vu rouge avant le code : après un passage en copier-coller, la
  ligne du dialogue dit le copier-coller, et plus « Envoyé à », sans réouverture. `AssistantPanel.test.tsx`,
  `Composer.test.tsx`, les essais d'avant de `DescribeDialog.test.tsx` et
  `web/src/features/assistant/AssistantSettings.test.tsx` restent verts sans retouche.
- Tâche 5.3 : `web/src/app/profile/profileStore.test.ts`, `web/src/features/tour/GuidedTourWrites.test.tsx` ;
  `GuidedTour.test.tsx`, `web/src/app/quit.test.tsx`, `web/src/app/desktopWrites.test.tsx` et
  `web/src/shared/state/pendingWrites.test.ts` restent verts sans retouche.

## Amendements

1. **19/12/2026, fin de lot de la 3.6, sur la contre-lecture des parcours (décidé côté utilisateur par le chef
   d'orchestre)** : le dernier projet ouvert n'est pas une écriture en attente.
   - **La règle** : `rememberProject` (`PUT /api/me/last-project`, AR-49) part toujours à l'ouverture d'une carte,
     comme avant, et son échec reste avalé ; mais il ne passe plus par la file du profil. `writesWaiting()` reste faux
     pendant sa requête, rien n'est déclaré à l'hôte (décision 115), et la fermeture de l'onglet (`beforeunload`)
     ne le retient pas.
   - **Pourquoi** : ce n'est pas une écriture de la personne. Elle part seule, à la simple lecture d'une carte. Qui a
     seulement ouvert une carte ne doit jamais être retenu ni questionné à la fermeture : sur un réseau lent en mode
     Serveur, la boîte du navigateur paraîtrait sans aucune frappe, et en mode Bureau l'icône près de l'horloge
     attendrait. La fin de la visite et la langue restent suivies : ce sont des gestes de la personne.
   - **Ce qui est accepté** : une fermeture pendant la requête peut perdre la mémoire du dernier projet. L'accueil met
     alors en avant le projet qu'il connaissait ; rien de ce que la personne a écrit n'est perdu.
   - **Essai** : `web/src/app/profile/profileStore.test.ts`, « the project opened remembered is no write of the person:
     in flight, nothing waits and nothing is declared to the host », vu rouge avec la file d'avant ; l'essai qui
     affirmait le contraire (« a write of the profile waits as a pending write [...] ») est récrit sur la fin de la
     visite et la langue seules. Le parcours `web/e2e/quit.spec.ts` repasse inchangé : rien n'est déclaré à
     l'ouverture d'une carte.
