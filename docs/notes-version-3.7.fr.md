<!-- notes-version-3.7.fr.md -->
<!-- Notes de version de Topogenia 3.7, en français : ce que la version change, les nouveautés, ce qui part vers l'IA, ce qu'il faut savoir avant de mettre à jour et les limites connues ; même plan que notes-version-3.7.en.md et notes-version-3.7.ja.md -->

# Notes de version - Topogenia 3.7

2 janvier 2027

## Ce que la 3.7 change pour vous

En atelier, on parle d'une étape en regardant ce qu'elle manipule : un bon de commande, un écran de logiciel, une
étiquette, la photo d'un poste. La 3.7 place ces images dans un bandeau sous la carte, chacune à l'aplomb de son étape.
Vous cliquez sur une vignette pour la lire en grand à côté de la carte ou de sa fiche, vous la montrez à la demande en
Présentation, et vous pouvez ajouter un cahier « Documents » à la fin du PDF du projet.

Quand une équipe dessine le détail d'une étape au tableau blanc, vous le prenez en photo pour remplir directement la
sous-carte de cette étape, sans repartir d'un nouveau projet. Avant l'envoi, la page signale sur votre poste une photo
trop petite, trop sombre ou floue ; la consigne de lecture reconnaît mieux les repères sur les flèches, les légendes,
les boucles de retour et les notes ; et l'assistant propose la capture dès que vous joignez une image à une création.

Un poste resté en 3.6 continue d'ouvrir un fichier écrit par la 3.7, tant qu'aucune image n'est liée à une étape ou
marquée comme document et que le projet ne dépasse pas 20 images. Dès qu'une image est liée (ou au-delà de 20 images),
la 3.7 écrit un paquet `.topogenia` **2.7**, que la 3.6 refuse proprement sans l'abîmer.

## Les nouveautés

### Le bandeau des documents et les images liées aux étapes

Une image jointe peut maintenant être liée à une étape, ou à un document précis (entrée ou sortie) de la fiche de cette
étape. Seules des images se joignent (PNG, JPEG ou WebP ; aucun fichier PDF ne se joint).

- **Afficher le bandeau** : appuyez sur `D`, ou cliquez sur **Documents** dans le compartiment **Atelier** du ruban. Le
  bandeau reste fixe au bas de la carte (comme de la vue BPMN 2.0) et fait glisser ses cases avec les colonnes : chaque
  vignette reste sous son étape, avec son code aux couleurs du couloir. Quand la place manque, les vignettes forment une
  pile qui indique leur compte et s'ouvre d'un clic. À gauche, sous **Documents**, restent les images de la carte sans
  étape et celles des documents à ranger.
- **Lier une image** : l'animateur choisit **Associer une image…** au menu d'une étape, clique sur le bouton **+** de sa
  case dans le bandeau (affiché tant que la case a la place), dépose un fichier sur l'étape ou sa case, ou, une
  seule étape étant choisie, colle une capture par **Ctrl+V** sur la carte (en dehors de la vue BPMN 2.0, des panneaux ouverts à droite et de la fenêtre de
  lecture). Début, fin et branchements parallèles ou inclusifs n'ont pas de fiche et ne peuvent pas porter d'image ; une
  décision le peut.
- **Lier à un document de la fiche** : par **Lier au document « … »** au menu d'une vignette, pour un document que
  l'étape produit, ou par **Lier une image** sous le document dans la fiche (seul chemin pour un document reçu de
  l'extérieur), l'image est rattachée à ce document. Elle apparaît alors sous chaque étape qui produit ce
  document ou le coche comme entrée utilisée, ainsi que dans leur fiche.
- **Montrer sous plusieurs étapes** : **Aussi à une autre étape…** affiche la même image sous une seconde
  étape sans dupliquer ses octets dans le projet. **Ctrl+Z** défait chaque geste (pour un envoi de plusieurs fichiers
  d'un coup, **Ctrl+Z** les retire un par un).
- **Jusqu'à 60 images par projet** : un projet porte désormais 60 images actives (contre 20 en 3.6), toujours dans la
  limite globale de 60 Mo, jalons et suppressions en conservation compris.
- **Vignettes légères en cache** : la page fabrique sur votre poste une vignette (520 pixels et 64 Ko au plus,
  sans lieu, date ni appareil) gardée en cache dans la base du projet. L'image d'origine reste intacte pour la lecture et
  les exports ; les vignettes ne voyagent pas dans les paquets `.topogenia` et se refont à l'ouverture du bandeau.

### La fenêtre de lecture

Cliquer sur une vignette (dans le bandeau, dans une fiche d'étape ou dans le panneau **Reliquat** après la dissociation
d'un sous-processus) ouvre le document en grand à côté de la carte, sans jamais recouvrir un panneau ouvert à droite.

- La fenêtre se déplace par son en-tête, se redimensionne par ses bords, change de côté (**Changer de côté**), zoome
  (boutons de zoom, **Page entière**, molette, double-clic pour toute la largeur) et passe en **Plein écran**.
- Tant qu'elle est ouverte, un simple clic sur une autre étape affiche aussitôt les images de cette étape (ou propose
  **Associer une image…** à l'animateur si l'étape n'en a pas encore), sans détourner la lecture lors d'un `Maj+clic` ou
  `Ctrl+clic` de sélection multiple. `Échap` referme un seul élément à la fois.

### Le cahier « Documents » du PDF et le document au Présentateur

- **Dans le PDF du projet** : **Tout le projet en PDF…** (menu Fichier) ouvre la boîte **Exporter le projet en PDF**,
  qui propose la case **Avec les documents** (décochée
  à chaque ouverture pour éviter d'alourdir le fichier sans demande). Avant **Créer le PDF**, la cocher ajoute en fin de
  dossier un cahier **Documents** : une page par image distincte des étapes puis de la carte, ramenée au besoin à
  2 400 pixels de grand côté, avec le nom des étapes et des documents associés (ou la mention **Image de la carte** /
  **Image d'un document à ranger**). Les autres exports (PNG, SVG, affiche, PowerPoint, Excel, Markdown, vidéo, BPMN 2.0)
  ne changent pas.
- **En mode Présentation** : quand l'étape présentée porte une ou plusieurs images, le bouton **Document de l'étape** (ou
  la touche `I`) l'affiche par-dessus la carte et met la lecture automatique en pause. S'il y en a plusieurs, `←` et `→`
  les parcourent (Début et Fin vont au premier et au dernier). `I`, `Échap`, reprendre la lecture ou ouvrir le commentaire ou la voix referme le
  document.

### Détailler une étape depuis la photo d'un tableau

En cours d'atelier, on dessine souvent au tableau le détail d'une étape déjà posée sur la carte. L'animateur sélectionne
cette étape et clique sur **Détailler depuis une photo** dans le ruban, à gauche de **Présenter** (ou clique dessus
depuis la sous-carte déjà ouverte, sans sélection), avec 1 à 4 photos du même tableau (JPEG, PNG ou WebP).

- **Droits et modes** : disponible pour l'animateur en mode Poste comme en mode Serveur. L'envoi direct à une IA
  configurée qui lit les images n'est ouvert que si les paramètres de l'IA admettent la classification du projet
  (photos réduites sur le poste à 2 048 pixels au plus, sans nom de fichier, lieu, date ni appareil ; rien ne part avant
  **Envoyer**). Sinon, ou sans IA configurée, **Copier la consigne de capture d'un tableau** permet de passer par copier-coller
  sans aucun appel réseau depuis Topogenia.
- **Rapprochement des couloirs et aperçu** : avant d'écrire (**Remplir le détail** ou **Remplacer le détail**), la boîte
  indique combien d'éléments ont été lus, quels couloirs reprennent un couloir de la carte de l'étape et quels nouveaux
  couloirs seront créés, toujours avec la marque « à vérifier ». Si l'étape avait
  déjà un détail non vide, l'aperçu rappelle ce qui sera remplacé.
- **Conserver les photos et annuler** : par l'envoi direct, la case **Garder la photo avec le détail** (ou **Garder les
  photos avec le détail**), cochée d'origine, joint les clichés à la nouvelle sous-carte ; décochez-la pour ne rien
  garder. Par copier-coller, aucune photo n'est gardée. Dès la validation, Topogenia ouvre le détail rempli pour
  relecture ; pour tout annuler d'un coup (et rétablir l'ancien détail s'il y en avait un), remontez sur la carte de
  l'étape (`Alt+Haut`) puis appuyez sur **Ctrl+Z**.

### L'avertissement de qualité d'une photo et la consigne de lecture renforcée

- **Vérification immédiate sur le poste** : dès que vous choisissez une photo pour l'envoi direct (pour créer un projet
  ou pour détailler une étape), la page mesure sur le poste sa taille (grand côté sous 1 200 pixels), sa clarté et sa
  netteté. Rien n'est envoyé pour cette mesure : si une photo risque d'être mal lue, un avis indique laquelle reprendre
  avant d'envoyer, tout en vous laissant libre de cliquer sur **Envoyer** telle quelle.
- **Consigne de capture version 7** : la consigne envoyée au modèle (et copiée par **Copier la consigne de capture d'un
  tableau**) lit plus fidèlement les signes portés par les flèches (numéros cerclés `①②`, lettres isolées), les
  légendes qui expliquent ces numéros cerclés, les boucles de retour tracées le long des bords du tableau et les notes
  écrites hors des cases.

### L'assistant propose la capture photo et distingue un refus de compte

- **Depuis le volet Assistant** : lorsqu'une personne autorisée à créer un projet joint une image à une demande de
  création (depuis **Décrire avec l'IA** à l'accueil, sur une carte encore vide, ou avec l'intention **Créer** choisie
  sur une carte existante), une ligne propose aussitôt **Ouvrir la capture d'un tableau**, sans interroger l'IA ; la capture
  reprend les images déjà choisies quand l'IA configurée lit les images. Si vous envoyez plutôt la demande dans l'assistant, une consigne dédiée lit tous les
  textes de la photo à raison d'une étape par case et reporte les mots douteux ou sans place dans les points à vérifier
  de la proposition.
- **Refus du compte chez le fournisseur d'IA** : lorsqu'un fournisseur reconnaît la clé et le modèle mais refuse l'accès
  au compte lui-même (compte non vérifié ou suspendu, accès au modèle non ouvert chez le fournisseur, moyen de paiement
  refusé), Topogenia affiche désormais un message distinct de ceux de la clé, du modèle inconnu ou du quota dépassé,
  avec la phrase du fournisseur juste en dessous.

### Aussi dans la 3.7

- **Compartiment « Atelier » dans le ruban** : le bouton **Notes** (qui masque les notes sur votre écran) passe
  d'**Affichage** au nouveau compartiment **Atelier**, à côté de **Documents** (`D`) ; il est toujours affiché, grisé
  sur une carte sans note, et reçoit la touche `N`.
- **Pastille « À vérifier » sur une étape** : la pastille se place au coin supérieur droit de l'étape pour ne jamais
  recouvrir l'alerte `!` de tracé (une étape isolée, par exemple) au coin supérieur gauche.
- **Coupure des lignes en japonais** : l'interface coupe les lignes japonaises aux frontières des groupes de mots
  plutôt qu'au milieu d'un mot, dans Edge et les navigateurs basés sur Chromium.
- **Matrice RACI / ACI** : sur une carte passée en mode **ACI**, un rôle **S** (Support) hérité peut être retiré depuis
  le panneau RACI.

## Ce qui part vers l'IA

L'assistant est éteint tant que l'administrateur ne l'a pas configuré, et rien ne part sans un clic. L'administrateur
choisit aussi les classifications de projet admises : pour un projet d'une autre classification, l'assistant refuse
toute demande, copier-coller compris ; seule la lecture d'une photo de tableau reste possible par copier-coller, sans
envoi par Topogenia.

| Vous demandez | Ce qui part |
|---|---|
| Une réponse de l'assistant | Votre demande, les fichiers que vous y joignez, le contenu du projet et la carte ouverte |
| Une traduction par lots | Les textes à traduire, notes d'atelier comprises, et le glossaire du projet |
| La lecture d'une photo de tableau (nouveau projet ou détail d'une étape) | La consigne et les photos réduites à 2 048 px au plus (sans nom, lieu, date ni appareil) ; pour le détail d'une étape, les photos sont jointes à la sous-carte sauf si vous décochez **Garder la photo avec le détail** |

Les images jointes à une carte ou liées aux étapes, leurs vignettes, les jalons et les comptes des membres ne partent
jamais d'eux-mêmes. Les noms écrits dans le projet partent avec une demande à l'assistant ou une traduction par lots : le
volet le rappelle avant l'envoi.

## Avant de mettre à jour

- **Vos projets restent.** Au premier lancement, la 3.7 fait une sauvegarde automatique de vos données avant de mettre
  la base à jour. Rien n'est retiré, l'historique de **Ctrl+Z** compris. En mode Serveur, l'administrateur lance la mise à jour par
  `--migrate`.
- **La 3.6 (comme la 3.5) n'ouvre plus une base mise à jour en 3.7.** Elle le signale aussitôt sans toucher à vos
  projets.

### Échanger avec un poste resté en 3.6 (ou en 3.5)

Le format `.pmap` reste **1.7** : comme il ne transporte aucune image, un poste en 3.6 l'ouvre sans changement.

Le nouveau format de paquet `.topogenia` est **2.7**. La 3.7 ne l'emploie que lorsque le paquet porte réellement une
nouveauté de la 3.7 :

- au moins une image exportée est liée à une étape (ou à un document) ou porte le genre « document » ;
- le projet exporté compte plus de 20 images ;
- ou un jalon exporté avait été figé avec l'un de ces éléments (jalon en format 2.7).

Tant qu'aucun de ces cas n'est présent, la 3.7 écrit un paquet **2.6** identique à celui de la 3.6 (ou **2.5** et
antérieurs si le projet n'utilise rien des 3.6 et 3.7) : un poste en 3.6 l'ouvre directement.

Devant un paquet **2.7**, la 3.6 refuse l'ouverture en demandant de mettre l'application à jour, **sans abîmer le
paquet**. Pour qu'un projet redevienne ouvrable en 3.6, il ne doit plus compter plus de 20 images, ni image liée, ni image
du genre « document », ni jalon figé en 2.7. Pour un poste resté en 3.5, l'option **Compatible 3.5** reste disponible à l'export (sans notes ni
images).

## Limites connues

- **Documents liés aux étapes** : seules des images (PNG, JPEG, WebP) se joignent ; aucun fichier PDF ou bureautique ne
  se joint. Une même image montrée sous deux étapes compte pour deux dans les 60 images du projet (mais une seule fois
  dans les 60 Mo). Les vignettes du bandeau ne voyagent pas dans un paquet `.topogenia` : sur le poste qui ouvre un
  paquet reçu, elles se recalculent à la première ouverture du bandeau par un animateur (jusque-là, un lecteur voit les
  images entières réduites par son navigateur, ce qui est seulement plus lourd à charger sur de grandes photos).
- **Cahier « Documents » du PDF et Présentateur** : dans le PDF du projet, une page de document nomme au plus 12 étapes
  et 4 documents associés (suivis de « … » au-delà) et ramène l'image à 2 400 pixels de grand côté. En Présentation, le
  bouton **Document de l'étape** n'est pas proposé dans la vue « Avant et après », reste grisé sur une scène sans étape
  (vue d'ensemble, synthèse finale), et ces images ne s'ajoutent ni à la vidéo MP4 ni aux diapositives PowerPoint.
- **Photo jointe à « Créer » dans l'assistant** : contrairement à la capture de tableau qui crée des notes sur la carte,
  une proposition « Créer » de l'assistant ne pose aucune note de carte, et ses points à vérifier s'effacent dès qu'on
  réinitialise la conversation du volet (reportez-les à la main avant de fermer). Sur une carte qui compte déjà des
  étapes, la ligne **Ouvrir la capture d'un tableau** ne s'affiche que lorsque l'intention **Créer** est sélectionnée.
- **Avertissement de qualité d'une photo** : le contrôle local mesure la taille, la clarté et la netteté d'ensemble ;
  un reflet local ou une écriture serrée peut tromper la lecture sans déclencher d'avis. Relisez toujours l'aperçu avant de valider.
- **Comparaison** : les images liées aux étapes (comme les notes, les images de carte et les marques **À vérifier**)
  n'entrent ni dans **Comparer** ni dans « Avant et après ».
- **Coupure des lignes en japonais** : la coupure par groupes de mots n'est active que dans les navigateurs basés sur
  Chromium.
- **Voix locales, PDF, traductions et textes japonais** : les limites décrites pour la 3.6 demeurent (voix locales en
  mode Poste uniquement sur processeur `AVX2`, caractères absents des polices livrées dessinés en image dans les PDF,
  noms d'outils traduits hors lots dans une fiche de la langue du projet ou par Excel, recherche de l'aide sans découpage de mots japonais, et
  textes japonais écrits et contrôlés par des IA sans relecture par une personne de langue maternelle ; signalements :
  https://github.com/PeterBarcauti/topogenia/issues).
