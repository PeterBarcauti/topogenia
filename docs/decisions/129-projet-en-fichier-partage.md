<!-- 129-projet-en-fichier-partage.md -->
<!-- The project in a shared file (3.5, lot 7, IV.C of the plan): desktop mode only, the browser reads and writes the file and the host receives no path, the link kept by the browser in eight fields, the content hash and the structure version, the order of « Enregistrer » and its table, the conflict, the opening, reload, relink and unlink, the faults of the browser, the flag behind, Ctrl+S, the fallback without the access to the files, the limits; revises the ADR 057, 058 (point 9) and 115 and the requirements B-7-05 and B-2.5-05 -->

# 129 - Le projet en fichier partagé

Statut : acceptée le 28/11/2026 (3.5, lot 7) ; points 5, 9 et 14 révisés le 29/11/2026 après le contre-audit du
lot. Demande du plan de la 3.5 (partie IV.C), vérifiée fait par fait dans le code avant d'être écrite. Révise
l'ADR 057 (§ 5, le stockage du navigateur), l'ADR 058 (point 9, Ctrl+S) et l'ADR 115 (un troisième drapeau), ainsi que les exigences B-7-05 et B-2.5-05 ; les
révisions sont écrites dans ces fichiers par la tâche des documents du lot. S'appuie sur les ADR 011 et 052 (le paquet
et son import), 014 (aucun appel sortant), 044 (le mode Poste), 120 (les jalons), 123 (la classification au
remplacement) et sur l'arbitrage AR-38 (l'aperçu avant tout import).

## Contexte

- Une équipe veut travailler sur un même projet depuis plusieurs postes en mode Poste, sans serveur. Elle a un dossier
  commun : un lecteur réseau, ou une bibliothèque synchronisée dans l'Explorateur par l'outil de synchronisation du
  poste. La 3.4 offre « Exporter » et « Remplacer par un paquet » : deux gestes, un fichier nommé à la main, rien qui
  voie qu'un collègue a enregistré entre-temps.
- L'hôte reçoit déjà un paquet en corps de requête (aperçu, import, remplacement) et rend un export en octets. Une
  liste fermée d'essais d'architecture tient les fichiers de l'hôte qui touchent un chemin.
- L'empreinte des octets d'un paquet change à chaque export (l'heure de l'export est dans le manifeste). Le format 2.5
  définit une empreinte de contenu qui ne dépend pas de l'heure ; le lot 3 l'écrit dans `Topogenia.Interchange`.
- Remplacer un projet par un paquet refait tous ses identifiants, vide l'annulation, revient à la carte racine et met
  l'ancien projet à la corbeille (ADR 052).
- L'interface n'écrit dans le stockage du navigateur que par un module, celui des préférences (ADR 057, B-7-05).
- Ctrl+S montre aujourd'hui une simple notification, « tout est enregistré automatiquement » (ADR 058 point 9,
  B-2.5-05).
- « Quitter » par l'icône près de l'horloge connaît deux drapeaux, `waiting` et `unsaved` (ADR 115) ; le texte
  d'`unsaved` dit que la saisie sera perdue.

## Décision

1. **Mode Poste seulement, dans Chrome et Edge.** Rien de ce qui suit n'est montré ni employé en mode Serveur (le profil
   dit le mode) ni dans un navigateur sans l'accès aux fichiers. Raison : le mode Serveur partage déjà un projet par sa
   base ; l'accès aux fichiers n'existe que dans les navigateurs de Chromium.
2. **Le navigateur lit et écrit le fichier ; l'hôte ne reçoit aucun chemin.** Les sélecteurs du système
   (`showOpenFilePicker`, `showSaveFilePicker`) donnent une poignée (`FileSystemFileHandle`) ; le navigateur lit le
   fichier par elle et l'écrit par `createWritable`. L'hôte reçoit des octets et rend des octets, par des routes qui
   existent : **aucune route nouvelle**, la table des routes et la matrice des droits ne changent pas. La phrase, telle
   quelle dans la documentation et sur le site :

   > Par l'interface, l'hôte ne lit ni n'écrit aucun fichier choisi par la personne : les fichiers entrent et sortent
   > par des requêtes. Trois cas existants sortent de cette phrase : le paquet nommé sur la ligne de commande
   > (`--export`, `--import`), l'emplacement du fichier de données donné par `settings.json`, et « Ouvrir le dossier »,
   > qui regarde les attributs d'un chemin saisi dans une carte et le montre par le shell. La 3.5 n'en ajoute aucun : le
   > projet en fichier partagé passe par le navigateur.

   Raison : par l'hôte, il faudrait une quatrième exception à cette phrase, et un processus qui écrit sur un partage
   sans pouvoir demander d'autorisation à la personne. Le navigateur écrit déjà les documents téléchargés, sous les
   règles du poste.
3. **Le lien, gardé par le navigateur.** Une base de données du navigateur à l'origine de l'application (`127.0.0.1`
   et son port), un seul magasin, une ligne par projet relié, rangée par **code de projet** (un code n'est jamais
   réécrit) : `code`, `projectId` (l'identifiant au dernier échange), `handle` (la poignée, que l'hôte ne voit jamais),
   `fileName` (le nom que donne la poignée, jamais un chemin), `contentSha256` (l'empreinte de contenu du dernier
   échange), `structureVersion` (la version de structure du projet au dernier échange), `exchangedAt` (l'heure du
   dernier échange, en temps universel), `stamp` (le tampon du fichier : date de modification et taille). Ces huit
   champs et rien d'autre : aucun login, aucun contenu du projet. Après un rechargement l'identifiant change et le lien
   suit ; un lien dont l'identifiant n'est plus celui du projet de ce code est tenu pour perdu. Un seul module y touche,
   `web\src\features\project\sharing\linkStore.ts` : **seconde et dernière exception** au stockage du navigateur, à côté
   des préférences (révise l'ADR 057 § 5 et B-7-05 ; l'essai qui garde le stockage reste une égalité, sur une liste de
   deux modules). Un stockage qui refuse (navigation privée, données effacées) rend « aucun lien » : le projet est
   entier, « Relier à un fichier… » refait le lien. Le lien se perd quand l'origine change (port, `DataFile`, autre
   édition, autre compte), avec un autre navigateur ou quand les données du site sont effacées ; rien n'est perdu du
   projet. Raison : la poignée ne peut vivre que dans le navigateur, et une migration pour garder le lien en base est
   hors de ce lot.
4. **Comment un changement est su.** « Modifié » : la version de structure du projet (`structure_version` du détail du
   projet, que le lot 2 ajoute) n'est plus celle du lien ; un faux « modifié » est sans gravité. « Le fichier a
   changé » : l'empreinte de contenu du fichier lu n'est plus celle du lien. Elle est **calculée par l'hôte seul**,
   selon la règle du format, et rendue par l'aperçu d'un paquet (`content_sha256`) et, pour un export, par l'en-tête
   `X-Package-Content-Sha256` de la réponse ; deux exports d'un projet inchangé ont la même. « Changé ailleurs » : le
   tampon du fichier relu à l'ouverture du projet ou au retour de la fenêtre, seulement si le navigateur permet déjà de
   lire, n'est plus celui du lien ; un indice pour le bandeau, l'empreinte tranche au geste suivant. Raison : une seule
   source de la règle de l'empreinte ; un lecteur d'archive dans le navigateur serait une dépendance et une seconde
   source.
5. **« Enregistrer » (Ctrl+S d'un projet relié), dans cet ordre** ; une étape qui échoue arrête tout et ne change ni le
   fichier ni le lien :
   1. l'autorisation d'écrire sur la poignée, demandée **en premier**, tant que la touche est un geste récent de la
      personne ;
   2. le verrou entre onglets (`navigator.locks`, au nom du code, sans attente) ; pris : « déjà en cours dans un autre
      onglet » ;
   3. le lien relu (un autre onglet a pu enregistrer) ;
   4. les écritures en attente envoyées ; un formulaire non validé ne part pas, l'enregistrement continue et le dit ;
   5. le fichier lu (contenu et tampon), puis son aperçu demandé, sans les membres : son empreinte. Un fichier d'un
      autre code, ou qui porte des langues écartées (point 12), arrête avant la décision : ni écriture ni rechargement
      proposé, et « Enregistrer sous… » quand le projet a changé ;
   6. la décision, d'après `local` (la version de structure n'est plus celle du lien) et `fichier` (l'empreinte n'est
      plus celle du lien) :

      | `local` | `fichier` | Issue |
      |---|---|---|
      | non | non | rien à enregistrer (aucun export, aucun audit) |
      | oui | non | écrire |
      | non | oui | le fichier a changé, le projet non : proposer de recharger |
      | oui | oui | le conflit, rien n'est écrit |

   7. pour écrire : l'export sans les personnes et avec les jalons ; une empreinte égale à celle du lien n'écrit rien ;
      sinon le tampon relu juste avant l'écriture (différent de celui de la lecture : le conflit), l'écriture par la
      poignée, puis le lien retient l'empreinte de l'export, la version de structure lue, l'heure et le nouveau tampon.

   Chaque export écrit son événement d'audit, comme tout export. Raison : le geste du document bureautique dans un
   dossier partagé (Ctrl+S au même endroit, jamais d'écrasement en silence) ; le tampon relu réduit la course entre la
   lecture et l'écriture à quelques millisecondes, sans la rendre nulle.
6. **Les trois issues du conflit**, Annuler ayant le focus d'abord : « Enregistrer sous… » (le sélecteur propose un
   autre nom, `CODE_Nom-court.topogenia` ; l'export y est écrit, le lien suit le nouveau fichier), « Recharger la version
   du fichier », Annuler. Jamais de fusion. Raison : un conflit est vu à l'enregistrement, et la personne garde son
   travail par l'une ou l'autre voie.
7. **« Ouvrir un projet partagé… »** : le sélecteur d'abord, puis la lecture et l'aperçu (sans les membres), puis la
   première issue qui tient, dans cet ordre : des langues écartées, le refus ; un code libre, l'aperçu puis l'import
   (jamais de `code` envoyé) et le lien ; un projet relié à ce fichier (jugé par `isSameEntry`, jamais par un nom ni un
   chemin) et la même empreinte, il s'ouvre sans rien écrire ; relié à ce fichier, empreinte différente, projet
   inchangé, le rechargement ; relié à ce fichier, les deux changés, le conflit ; un projet de ce code non relié, ou
   relié à un autre fichier, « Relier et remplacer par le fichier » ou Annuler ; un code à la corbeille, le restaurer
   ou l'effacer d'abord. **Jamais de code réécrit** : un autre code réécrirait les codes lisibles dans le fichier de
   tous. Le rechargement et « Relier » refusent donc un fichier qui porte un autre code que le projet.
8. **Recharger, c'est remplacer après l'aperçu.** Le fichier lu est montré par l'aperçu du paquet, qui dit en plus que
   la version actuelle part à la corbeille (restaurable 30 jours), le retour à la carte principale, l'annulation qui
   repart de zéro, les autres onglets du projet à rouvrir, ce que le fichier ne porte pas (point 10) et la
   classification qui en résulte. Le bouton envoie **les mêmes octets** que l'aperçu, avec la version du projet en
   `If-Match`, puis va à la carte racine du nouveau projet ; le lien retient le nouvel identifiant, l'empreinte de
   l'aperçu, la version de structure lue après le remplacement, l'heure et le tampon de la lecture. Un fichier écrit
   entre la lecture et le remplacement est vu au Ctrl+S suivant, jamais perdu. Raison : les ADR 011 et 052 et
   l'arbitrage AR-38 sont tenus tels quels, aucun chemin d'import nouveau.
9. **Relier et délier.** « Relier à un fichier… » (projet non relié) compare le projet au fichier par leurs
   empreintes ; celle du projet demande un export, donc un événement d'audit, accepté pour un geste rare. Dans cet
   ordre : des langues écartées, le refus, d'abord (point 12) ; un autre code, refusé ; même contenu, relié sans rien
   écrire ; différents, les trois issues du conflit, dont le rechargement, qui refuse lui aussi tant que l'aperçu
   annonce une langue écartée. « Délier du fichier » (projet
   relié) n'efface que le lien. Raison : sans « Délier », un projet relié à un fichier disparu le resterait et Ctrl+S
   échouerait à chaque fois. Jamais d'écrasement du fichier sans le dialogue du système.
10. **Sans les personnes, avec les jalons.** « Enregistrer » exporte toujours sans les personnes ; recharger et ouvrir
    gardent toujours les membres du poste (`with_members=false`). Le fichier d'une équipe ne porte ainsi aucun login.
    Ce qu'il ne garde pas est dit dans l'aide et dans l'aperçu du rechargement : l'auteur de chaque création devient la
    personne qui recharge, l'acteur d'un couloir et l'assigné d'une étape sont retirés, les commentaires de
    présentation et les voix prennent l'auteur et l'heure du rechargement. Les jalons sont toujours dans le fichier
    (ADR 120) : une 3.4 ne l'ouvre plus dès qu'un jalon est posé, et l'aide le dit.
11. **La classification** : au remplacement, la plus stricte des deux, règle du cœur pour tout remplacement
    (ADR 123) ; l'aperçu du rechargement la montre. Un rechargement ne baisse jamais la classification ; pour la baisser
    dans le fichier de tous, chacun la baisse chez lui.
12. **Le refus des langues.** Aucun lien ne se fait, et aucun projet relié ne se recharge, tant que l'aperçu annonce une
    langue que l'installation ne configure pas (`ignored_languages` : chacune une fois, en ordre ordinal ; une
    traduction dans la langue d'origine de son objet n'en est pas une) ; le message nomme les langues à ajouter aux
    réglages. Raison : ces textes seraient perdus, puis effacés du fichier de tous à l'enregistrement suivant.
    « Remplacer par un paquet », sans lien, reste possible.
13. **Les fautes du navigateur**, fermées, chacune sans rien écrire, le lien gardé, le projet entier : `not_found`
    (fichier déplacé, supprimé, dossier injoignable), `busy` (fichier tenu par un autre programme), `unreadable`
    (fichier à la demande pas encore là, lecture interrompue), `denied` (autorisation refusée), `blocked` (stratégie du
    poste, emplacement interdit), `full` (disque plein), `changed` (le tampon a changé avant l'écriture : le conflit).
    Un paquet refusé par l'aperçu (fichier tronqué, à moitié synchronisé, écrit par une version plus récente) donne le
    message de l'hôte et « rien n'a été écrit » : le contrôle complet du paquet sert de garde. Un sélecteur annulé n'est
    pas une faute.
14. **Le drapeau `behind`** (révise l'ADR 115). Tant qu'un projet relié est « modifié », l'onglet le déclare à l'hôte,
    à part de `waiting` et d'`unsaved` (`POST /api/desktop/writes`, `behind` absent lu faux, mêmes bornes d'onglets).
    Dans la page, le drapeau porte le code du projet (`trackFileBehind(code)`, `behindProjects()`), et il n'est levé
    que par un enregistrement, un rechargement, « Délier » ou la fermeture de l'onglet : jamais par un simple retour à
    l'accueil. L'icône le demande par sa question à elle, `ICONE_QUITTER_FICHIER`, seulement quand rien d'autre
    n'attend, Non par défaut ; « Quitter » du menu du compte nomme le projet : le projet {code} n'est pas enregistré
    dans son fichier partagé, le travail reste ici, le fichier sera en retard. Raison : réemployer `unsaved` dirait
    « sa saisie sera perdue », faux ; un drapeau anonyme ne pourrait pas nommer le projet, et un drapeau levé au retour
    à l'accueil laisserait quitter sans prévenir.
15. **Ctrl+S** (révise l'ADR 058 point 9, et B-2.5-05 pour un projet relié). Projet ouvert, relié, en mode Poste, accès
    aux fichiers présent : « Enregistrer ». Sinon, la notification de la 3.4, inchangée. Un Ctrl+S pendant un
    enregistrement ou sous un dialogue du lot est ignoré. L'aide-mémoire prend un libellé nouveau.
16. **Le repli.** Sans l'accès aux fichiers (Firefox, ou un navigateur qui ne l'offre pas), le groupe « Fichier
    partagé » et le bouton de l'accueil ne sont pas montrés : un chemin ordinaire, pas une erreur. Une stratégie du
    poste qui le bloque se dit comme son absence : « L'accès aux fichiers est bloqué sur ce poste ; utilisez Exporter et
    Remplacer par un paquet. » Les gestes de la 3.4 restent partout.
17. **Deux onglets** : le lien relu avant chaque enregistrement et le verrou entre onglets interdisent deux
    enregistrements en même temps ; après un rechargement, les autres onglets du projet sont morts (identifiants neufs)
    et l'aperçu le dit.
18. **La taille** : aucune borne côté navigateur (pas de seconde source de la borne) ; l'écriture d'un paquet refuse,
    par son code d'erreur, un paquet que la lecture refuserait pour une raison de borne (demandé au lot 3).
19. **Le contrat de l'interface** : `web\src\features\project\sharing\model.ts` pose les types et les trois ports
    (l'accès aux fichiers, le lien, l'API) contre lesquels toutes les tâches du lot codent, chacune par une seule
    implémentation ; `fileSystemAccess.d.ts` déclare ce que la bibliothèque DOM de TypeScript ne porte pas (les deux
    sélecteurs, facultatifs, et l'autorisation d'une poignée), sans dépendance de types.

## Limites

Ce qu'un service informatique strict objecterait, écrit dans l'aide et sur la page pour les services informatiques
(lot 11) :

- aucun signalement « ouvert par un collègue » : un fichier de verrou dans le dossier porterait un nom de personne ;
- un conflit n'est vu qu'à l'enregistrement ; deux enregistrements presque simultanés sur deux postes sont tranchés par
  l'outil de synchronisation (il garde une copie à part) ou par le serveur de fichiers (le dernier écrit l'emporte) ;
- chaque rechargement laisse une copie du projet à la corbeille 30 jours ;
- un fichier temporaire du navigateur peut paraître un instant dans le dossier pendant l'écriture ;
- un aperçu à chaque Ctrl+S reconstruit le projet à l'essai : son coût est mesuré dans le lot sur un projet d'environ
  5 000 étapes ; au-delà de 2 s, le choix entre l'accepter et une option « empreinte seule » de la route d'aperçu (une
  option, pas une route) est repris avant la livraison ;
- rien n'est promis publiquement avant l'essai réel (lecteur réseau, dossier synchronisé, fichier à la demande) ; ce qui
  n'y passe pas est retiré du site.

## Écarté

- **L'hôte qui lit et écrit le fichier par son chemin** : une exception de plus à la phrase des chemins, et une écriture
  sur un partage sans autorisation de la personne.
- **Un lecteur d'archive dans le navigateur** pour calculer l'empreinte : une dépendance et une seconde source de la
  règle du format.
- **Une bibliothèque de types pour l'accès aux fichiers ou un double de la base du navigateur en paquet** : des
  dépendances ; des déclarations et un double minimal écrits dans le dépôt suffisent.
- **Un fichier de verrou dans le dossier** : il porterait un nom de personne.
- **SharePoint, Microsoft Graph, un service de synchronisation** : un appel sortant (ADR 014).
- **Un service worker ou une synchronisation en arrière-plan** : tout part d'un geste de la personne.
- **Une coquille WebView2** qui garderait la poignée hors de l'origine : un programme de plus (ADR 010).
- **Le lien gardé en base** : une migration, hors de ce lot.
- **Réécrire le code du projet à l'ouverture** : il réécrirait les codes lisibles dans le fichier de tous.
- **Réemployer `unsaved`** pour un fichier en retard : il dirait une chose fausse.

## Conséquences

- Interface : un dossier nouveau, `web\src\features\project\sharing\` ; un second module qui touche au stockage du
  navigateur (`linkStore.ts`) ; `api\request.ts` gagne une fonction qui rend le contenu et les en-têtes d'une réponse
  fichier, et reste le seul module qui appelle le réseau ; six commandes du menu Fichier dans un groupe à la fin ; le
  bouton de l'accueil ; le bandeau dans la barre de l'éditeur, jamais sur le schéma.
- Hôte : l'aperçu gagne `content_sha256` et `ignored_languages`, l'export l'en-tête `X-Package-Content-Sha256` ; le
  corps de `POST /api/desktop/writes` gagne `behind` ; une question de l'icône dans les dix-huit fichiers de messages du
  démarrage. Aucune route, aucun code d'erreur, aucune migration, aucun fichier du cœur fermé, aucune dépendance, aucun
  appel sortant (`connect-src 'self'` inchangé) ; la liste fermée des fichiers qui touchent un chemin ne change pas.
- Révisions, écrites dans leurs fichiers par la tâche des documents : ADR 057 § 5 et B-7-05 (deux modules touchent au
  stockage du navigateur, liste exacte) ; ADR 058 point 9 et B-2.5-05 (Ctrl+S enregistre un projet relié) ; ADR 115
  (le drapeau `behind` et `ICONE_QUITTER_FICHIER`).
- Documents : `docs\exploitation-poste.md` (un projet dans un dossier partagé), `docs\securite.md` (la phrase du point
  2 ; la base du navigateur n'est pas une donnée de session), `docs\couverture.md` (non publié), le manuel en français et en
  anglais.

## Vérification

Essais écrits avec le code de chaque tâche du lot :

- Interface : `fileAccess.test.ts` (sélecteur annulé, tampon relu avant d'écrire sans ouvrir d'écriture, chaque erreur
  du navigateur nommée par une faute) ; `linkStore.test.ts` (une ligne par code, seuls les huit champs écrits, un
  stockage qui refuse ne lève rien) et `preferences.test.ts` (la liste exacte des deux modules) ; `decisions.test.ts`
  (les tables des points 5, 7 et 9) ; `save.test.ts` et `open.test.ts` (l'ordre du point 5, rien d'écrit en conflit,
  le refus des langues, jamais un autre code) ; `SharingDialogs.test.tsx`, `SharingStatus.test.tsx`,
  `pendingWrites.test.ts` ; `sharingApi.test.ts` et `request.test.ts` ; `App.test.tsx` (Ctrl+S enregistre un projet
  relié ; l'essai de B-2.5-05 reste vert sans retouche) ; `test\outgoingCalls.test.ts` vert sans retouche.
- Hôte : `SharedFileRoutesTests` (l'empreinte de l'aperçu et de l'en-tête de l'export, égale pour deux exports d'un
  projet inchangé, les langues écartées), sur les deux moteurs ; `DesktopWritesRoutesTests` et `DesktopWindowedTests`
  (le drapeau `behind` et la question de l'icône) ; `RouteTableTests` et `RightsMatrixTests` verts sans retouche.
- Témoins de mutation : le tampon relu avant l'écriture, la liste des champs du lien, « rien n'est écrit en conflit »,
  le refus des langues, la question de l'icône, le relevé des langues de l'hôte.
- Parcours `web\e2e\shared-file.spec.ts`, sélecteurs remplacés dans le parcours par des poignées du système de fichiers
  privé de l'origine, sans crochet d'essai dans le code livré ; puis l'essai réel par le porteur du projet.
