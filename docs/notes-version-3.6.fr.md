<!-- notes-version-3.6.fr.md -->
<!-- Notes de version de Topogenia 3.6, en français : ce que la version change, les nouveautés, ce qu'il faut savoir avant de mettre à jour et les limites connues ; même plan que notes-version-3.6.en.md et notes-version-3.6.ja.md -->

# Notes de version - Topogenia 3.6

29 décembre 2026

## Ce que la 3.6 change pour vous

La 3.6 aide à mener un atelier, puis à le partager avec des équipes qui ne parlent pas la même langue. Vous posez des
notes sur la carte et vous y joignez la photo du tableau, ou vous partez de cette photo pour créer le projet. Vous
traduisez ensuite les fiches comme la carte : la présentation, la vidéo et les exports sortent dans la langue montrée.
Et vous faites lire la présentation à voix haute, sans connexion.

L'aide et le manuel existent maintenant en japonais, et les textes japonais de l'interface ont été revus. L'interface
parle toujours **18 langues**. Trois voix locales sont livrées avec le mode Poste : française, anglaise et japonaise.

Un poste resté en 3.5 continue d'ouvrir un fichier écrit par la 3.6, tant que ce fichier ne porte rien de propre à la
3.6. Sinon, la 3.5 le refuse sans l'abîmer ; elle ouvre une copie exportée avec **Compatible 3.5**.

## Les nouveautés

### Les notes d'atelier

Une note garde une question ou une remarque avant qu'on sache où la ranger. Elle se pose sur une étape, sur une flèche
ou sur toute la carte (`Alt+N`, ou **Ajouter une note…**). Une note compte 2 000 caractères au plus ; une carte en
reçoit 500, un projet 2 000.

- **L'animateur** crée, modifie, déplace et supprime toutes les notes, les accroche ailleurs (**Rattacher à…**) et les
  verse dans la fiche de leur étape (**Ranger dans la fiche**). **Ctrl+Z** défait ces gestes. Dans la fiche,
  **Ranger dans les rubriques (IA)…** demande ensuite à l'assistant une répartition de ce texte.
- **Le contributeur** crée, modifie et supprime ses propres notes. Ses gestes ne passent pas par **Ctrl+Z** : supprimer
  une note est définitif, après confirmation.
- Si l'animateur annule la création d'une étape, d'une flèche ou d'une carte détaillée où un contributeur a posé une
  note depuis, la note n'est pas perdue. Elle passe en haut de la carte avec la marque **À vérifier**.
- **Quand vous copiez le projet, toutes les notes suivent** : en le dupliquant, ou en ouvrant une proposition de
  l'assistant en nouveau projet. La note d'un élément qui n'est pas repris passe alors en haut de la carte, avec la
  marque **À vérifier**.
- **Quand vous appliquez une proposition à la carte ouverte**, les notes d'une étape ou d'une flèche qu'elle supprime
  partent avec cet élément, et **Ctrl+Z** les ramène. Les autres restent.
- **Dans les documents** : les notes suivent la carte dans les images, l'affiche, le PDF, les diapositives et la vidéo.
  Elles ont leur onglet dans Excel et leur section dans Markdown, pour la carte ouverte seulement, et deviennent des
  annotations dans BPMN 2.0. La case **Masquer les notes** les retire du fichier exporté. Elles ne sont jamais lues à
  voix haute, ni écrites dans les sous-titres de la vidéo. Les petites cartes de la feuille de synthèse ne les montrent
  pas.
- **À l'écran**, le bouton **Notes** les masque pour vous seul.

### La marque « À vérifier »

Elle signale à tous un couloir, une étape, une flèche ou une note à relire, et le haut de la carte en donne le compte.
Corriger le texte la retire. Si le texte est juste, **Marquer comme vérifié** la lève : partout pour l'animateur, sur ses
propres notes pour le contributeur. **Tout marquer comme vérifié**, réservé à l'animateur, lève en une fois celles qui
restent. Elle n'est dessinée dans aucun document exporté : au moment d'exporter, l'animateur lit seulement combien
d'éléments restent à vérifier.

### Les images jointes

Une image jointe garde avec la carte la photo du tableau ou le schéma d'où elle vient. L'animateur la joint par
**Fichier > Projet > Images jointes…**, en PNG, JPEG ou WebP ; tous les membres peuvent la voir.

- Avant l'envoi, la page redessine l'image pour en retirer le lieu, la date et l'appareil. Votre fichier d'origine ne
  change pas.
- Une image pèse 10 Mo au plus une fois jointe. Au-delà de 16 384 pixels de côté, elle est ramenée à cette taille ;
  au-delà de 32 768 pixels, de 100 millions de pixels ou de 40 Mo, elle est refusée.
- Un projet porte 20 images jointes et 60 Mo en tout, jalons compris. Une image retirée compte encore dans les 60 Mo
  jusqu'à la fin de la période de conservation des suppressions, et plus longtemps si un jalon la garde.
- Un paquet `.topogenia` (accepté jusqu'à 120 Mo), un fichier partagé, un jalon et un état cible gardent les images. Un
  fichier `.pmap` et la copie faite par **Dupliquer le projet…** ne les emportent pas.

### Un projet depuis la photo d'un tableau

Après un atelier, le tableau blanc porte déjà le processus. Sur l'accueil, **Photo d'un tableau…** en tire un projet, à
partir de 1 à 4 photos nettes du même tableau (aussi par **Ouvrir un fichier… > Depuis la photo d'un tableau…**). En
mode Serveur, seul l'administrateur crée un projet, donc lui seul voit ce bouton.

- **Avec une IA configurée qui lit les images** : vous choisissez les photos (JPEG, PNG ou WebP). La page les réduit à
  2 048 pixels au plus et les réécrit sans nom de fichier, lieu, date ni appareil. Rien ne part avant **Envoyer**.
- **Par copier-coller** : vous copiez la consigne, vous la donnez avec vos photos à l'IA autorisée chez vous, puis vous
  collez sa réponse. Topogenia n'envoie alors rien.
- Prenez la photo de face, nette et bien éclairée : des mots flous se lisent mal ou pas du tout.
- Une photo prise en HEIC est refusée : exportez-la en JPEG, ou faites-en une capture d'écran.
- Un tableau qui ne décrit pas un processus devient des notes, sans étape inventée.

L'IA peut mal lire une écriture. Relisez les textes avant **Créer le projet**, même si aucun point n'est signalé.

### Les fiches se traduisent

Jusqu'ici, seule la carte se traduisait. La description du projet, les fiches et leurs opérations, les documents, les
irritants et leurs actions, les notes et les noms d'outils se traduisent maintenant aussi. Changez la **Langue du
processus** : la carte, les fiches, les notes et le plan d'actions suivent, ainsi que les règles de gestion quand leur
fichier donne cette langue. Un texte pas encore traduit reste dans sa langue ; dans une fiche, sur une note ou dans le
plan d'actions, le code de cette langue l'accompagne.

- **La présentation et la vidéo** montrent, sous-titrent et disent les contenus dans la langue montrée, « Avant et
  après » compris. Seule la voix suit la langue réelle de chaque phrase.
- **Les exports** suivent aussi la langue montrée : diapositives PowerPoint, PDF, feuille de synthèse, Excel, Markdown
  et BPMN 2.0. La marque **À revoir** d'une traduction et le code de langue n'y sont pas écrits.
- **Rien à saisir deux fois** : tant que l'acteur d'une fiche est le nom de son couloir, il en suit les changements et
  les traductions. Un nom d'outil se traduit une fois pour tout le projet.
- **Quand l'original change**, sa traduction automatique est effacée. Une traduction saisie à la main est gardée, avec
  la marque **À revoir**. Si elle convient toujours, **Confirmer la traduction** lève la marque.
- **Le classeur Excel** de la boîte **Traduire le projet** (bouton **Traductions**) porte les cartes, les fiches et les
  notes. Une traduction à revoir, rapportée telle quelle, est confirmée.
- **Une traduction peut être plus longue que l'original** : une fois et demie la longueur permise, pour ces nouveaux
  textes.
- **Un fichier `.pmap` écrit dans une autre langue** s'insère avec ses fiches. Ses textes gardent leur langue ; ses
  outils prennent leur nom dans la langue du projet quand le fichier le donne.

### Traduire par lots avec l'assistant

Un projet entier est trop long pour une seule demande. La boîte **Traduire le projet** le découpe en lots, et chaque lot
terminé est enregistré aussitôt.

- **Arrêter** laisse finir le lot en cours et garde tout ce qui est enregistré. **Reprendre** continue avec ce qui
  reste, tant que l'onglet est ouvert. Si vous l'avez fermé, relancez la traduction : les lots enregistrés sont gardés.
- Une seule traduction par lots tourne à la fois sur un projet, quelle que soit la langue.
- Une traduction saisie à la main n'est pas remplacée, tant qu'elle n'est pas marquée **À revoir**.
- Une très longue traduction s'arrête d'elle-même après 500 appels à l'IA ou deux heures. Relancez-la pour continuer.
- Sans IA configurée, la même traduction se fait par copier-coller, lot après lot.

### Une voix locale, sans connexion

En mode Poste, la présentation et la vidéo se lisent à voix haute avec les voix livrées, en français, en anglais ou en
japonais. Il n'y a rien à télécharger, et aucun texte lu ne quitte l'ordinateur. Il faut un processeur qui dispose
d'AVX2.

- La vitesse se règle sans changer la hauteur de la voix.
- La voix suit la langue de chaque phrase. Si l'ordinateur n'a pas de voix pour cette langue, le sous-titre reste
  affiché avec le repère « Cette phrase n'est pas lue. » Une phrase qui mêle deux langues n'est pas lue non plus.
- Pour une vidéo avec la voix, la fenêtre dit où en est la préparation : « Préparation de la voix : 12 sur 40 ».
- **VOICEVOX Nemo, pour les vidéos en japonais** : ce pack de voix est facultatif et n'est pas livré avec le produit.
  Vous le déposez vous-même. Il ne sert qu'à la vidéo, qui se termine alors par trois secondes de générique. Gardez la
  mention « VOICEVOX Nemo » si vous recoupez la fin ou si vous réutilisez le son seul.

### Aussi dans la 3.6

- **La présentation en diapositives PowerPoint** (**Fichier > Exporter la carte > Diapositives PowerPoint…**) : une
  diapositive par arrêt du récit, l'image de l'étape à gauche, ses phrases à droite et dans les notes de l'orateur.
  « Avant et après » s'y ajoute pour un état cible, et un bilan termine le fichier. Les textes et le tableau se modifient
  dans PowerPoint.
- **La feuille de synthèse** (**Fichier > Projet > Feuille de synthèse…**) résume une amélioration en une page PDF, en A3
  ou A4 paysage : état des lieux, causes, mesures, effet et suite. Elle compare la carte à l'état d'origine d'un état
  cible, à un jalon ou à une photo des indicateurs. Sans état d'avant, elle s'arrête aux mesures et présente une
  proposition d'amélioration. L'effet en argent et le cartouche à signer sont facultatifs. Un nouveau chapitre de l'aide
  et du manuel, « Conduire une amélioration », donne la démarche.
- **Le classeur Excel de la carte** porte un onglet « Carte », avec l'image de la carte.
- **Travailler en japonais** : les PDF écrivent le japonais en texte, qui se cherche et se copie. Avec **Saisie par
  conversion**, dans le ruban, le nom de l'étape choisie se tape dès la première lettre avec une méthode de saisie. Un
  tableur est reconnu aussi par les noms usuels de ses colonnes en japonais. Un fichier texte en Shift_JIS se lit
  d'office quand l'interface est en japonais ; sinon, choisissez son codage.
- **Les trois projets d'exemple** du mode Poste, `CONGES`, `LEAVE` et le nouveau `KYUKA`, en japonais, sont traduits en
  entier dans une seconde langue, jalon « Avant l'atelier » compris.
- **Correction : copier un projet pendant qu'on le modifie.** En 3.5, en mode Serveur, dupliquer un projet, créer un état
  cible, actualiser sa référence ou ouvrir une proposition depuis sa carte pendant qu'une autre personne modifiait le
  projet d'origine pouvait donner un résultat incomplet, sans message d'erreur : une flèche manquante, par exemple. Un
  jalon supprimé pendant qu'on l'ouvrait pouvait être dit illisible à tort. Dans les deux modes, une copie `.pmap` pouvait
  porter des commentaires de présentation plus récents que sa carte. La 3.6 lit le projet dans un seul état, sans faire
  attendre ceux qui y travaillent. Les copies déjà faites ne changent pas : en cas de doute, refaites-les.
- **Correction : appliquer une proposition de l'assistant à la carte ouverte.** En 3.5, les rôles RACI de la proposition
  n'étaient pas repris, et l'aperçu ne le disait pas. Une installation réglée sur A, C et I, le réglage par défaut,
  refusait même une proposition qui portait un S. Enfin, une proposition qui faisait descendre deux étapes reliées dans
  un niveau nouveau, en retirant ou en remplaçant la flèche entre elles, était refusée à tort : « La carte a changé
  entre-temps ». Une étape descendue d'un niveau pouvait aussi perdre ses rôles. La 3.6 accepte les lettres A, S, C et
  I, pose les rôles avec le reste, en une opération que **Ctrl+Z** défait, et applique ces changements de niveau.
  L'aperçu signale par « RACI » les étapes gardées dont les rôles changent, dit quand une étape supprimée emporte sa
  fiche ou ses notes, et annonce un refus avant **Appliquer**. Un rôle que la proposition ne remplace pas reste en
  place.
- **Correction : ouvrir une proposition de l'assistant en nouveau projet.** En 3.5, ce que la réponse de l'IA ne
  répétait pas pouvait manquer dans le nouveau projet : la carte détaillée d'une étape gardée (quand la proposition ne
  change pas les niveaux), ses rôles RACI, l'état de ses irritants, ses règles citées, le glossaire, les commentaires de
  présentation. La 3.6 les reprend de la carte d'origine. Les projets déjà ouverts ainsi ne changent pas ; leur projet
  d'origine n'a rien perdu.
- **Correction : traductions, annulation et copie.** En 3.5, quand un texte avait été retraduit après un geste,
  **Ctrl+Z** refusait d'annuler ce geste et vidait l'historique d'annulation. En 3.6, le geste s'annule ; une traduction
  saisie à la main reste, marquée **À revoir**. Une étape copiée ou dupliquée dans son projet garde les traductions de
  son nom, qu'elle perdait en 3.5.
- **Correction : langues d'un paquet.** En 3.5, importer un paquet, ou remplacer un projet par un paquet, laissait de
  côté sans le dire les traductions dans une langue non configurée dans l'installation. En 3.6, l'aperçu nomme ces
  langues avant le clic.
- **Correction : fermer la fenêtre pendant l'envoi d'un fichier.** En 3.5, fermer **Ouvrir un fichier…** ou **Insérer un
  fichier…** pendant l'envoi ne l'arrêtait pas, et un refus passait alors sans message. En 3.6, la fenêtre reste ouverte
  jusqu'à la réponse.

## Ce qui part vers l'IA

L'assistant est éteint tant que l'administrateur ne l'a pas configuré, et rien ne part sans un clic. L'administrateur
choisit aussi les classifications de projet admises : pour un projet d'une autre classification, l'assistant refuse toute
demande, copier-coller compris.

| Vous demandez | Ce qui part |
|---|---|
| Une réponse de l'assistant | Votre demande, les fichiers que vous y joignez, le contenu du projet et la carte ouverte, sans les notes d'atelier ni les marques « À vérifier » |
| Une traduction par lots | Les textes à traduire, notes d'atelier comprises, et le glossaire du projet |
| La lecture d'une photo de tableau | La consigne et les photos réduites, que Topogenia ne garde pas |

Les images jointes à une carte, les jalons et les comptes des membres ne partent jamais. Les notes d'atelier ne partent
que pour être traduites. Les noms écrits dans le projet, eux, partent avec le reste : le volet le rappelle avant l'envoi.

Une seule autre fonction peut faire sortir du texte : en présentation, une voix en ligne du navigateur. Elle est éteinte
par défaut, choisie par la personne qui présente, et réservée aux projets dont la classification l'autorise.

## Avant de mettre à jour

- **Vos projets restent.** Au premier lancement, la 3.6 fait une sauvegarde de vos données, puis les met à jour. Seul
  l'historique de **Ctrl+Z** est vidé. En mode Serveur, l'administrateur lance la mise à jour par `--migrate`.
- **La 3.5 n'ouvre plus ces données ensuite.** Elle le dit sans toucher à vos projets. Un outil de sauvegarde peut
  pourtant voir le fichier comme modifié.
- **Le téléchargement du mode Poste est plus gros** : il contient les voix.

### Échanger avec un poste resté en 3.5

Les nouveaux formats sont `.pmap` **1.7** et `.topogenia` **2.6**. La 3.6 ne les emploie que si le fichier porte
réellement quelque chose de neuf. Par exemple, une image jointe fait passer le paquet en 2.6, mais pas le `.pmap`, qui
ne porte pas d'image. Sinon, elle écrit les formats 1.6 et 2.5, que la 3.5 ouvre.

Devant un fichier plus récent, la 3.5 refuse sans rien modifier :

- pour un `.pmap`, elle dit que la version 1.7 n'est pas prise en charge ;
- pour un paquet sans note ni image, elle demande de mettre l'application à jour ;
- pour un paquet avec des notes ou des images, elle dit qu'il ne contient pas les fichiers attendus. **Le paquet n'est
  pas abîmé.**

Pour donner un projet à ce poste, cochez **Compatible 3.5** à l'export. La fenêtre donne la liste de ce qui ne sera pas
dans le fichier.

## Limites connues

- **Voix** : pas de voix locale en mode Serveur, ni sans AVX2. En présentation, un texte très long peut demander jusqu'à
  deux minutes avant le premier son. Pour une vidéo avec VOICEVOX Nemo, une très longue phrase peut prendre plusieurs
  minutes, dix au plus, et environ 1,9 Go de mémoire. Pour une autre langue que le français, l'anglais ou le japonais, il
  faut une voix installée dans Windows ou, en présentation, une voix en ligne que vous choisissez. Ajouter un clavier
  n'installe aucune voix. La voix peut lire approximativement, ou passer sous silence, certains codes, symboles et
  abréviations. La phrase écrite se lit dans les sous-titres ; pendant la présentation, la touche **C** les affiche.
- **Notes et marque « À vérifier »** : une carte de 100 étapes devient difficile à lire vers 100 à 150 notes. Rangez-les
  dans les fiches, ou masquez-les. **Grouper en sous-processus** et **Dissocier le sous-processus** retirent la marque
  **À vérifier** des flèches qui relient ce sous-processus au reste de la carte : relisez-les avant.
- **Image SVG** : avec **Inclure une copie modifiable**, le fichier garde toutes les notes dans cette copie, même si
  l'image les masque. La copie ne porte pas les marques **À revoir** des traductions.
- **PDF** : le japonais s'y écrit en texte, qui se cherche et se copie. Le chinois, et une ligne qui porte un caractère
  absent des polices livrées (certains kanji ajoutés en 2010, les signes ≒ et ㋿, un numéro cerclé au-delà de 20, un
  emoji), sont dessinés en image : ils se lisent et s'impriment, mais ne se cherchent pas. Un nom chinois saisi dans un
  texte français ou japonais prend les formes japonaises de ses caractères, quand la police les a.
- **Poids d'un PDF japonais** : la police, réduite aux caractères employés, ajoute de 0,1 à 1,3 Mo dans la plupart des
  cas. Elle dépasse 1 Mo vers 2 870 caractères différents, normal et gras additionnés, et peut atteindre 4,8 Mo.
- **Images jointes** : une image de plus de 16 384 pixels de côté est réduite sans message. Une proposition de
  l'assistant ouverte en nouveau projet ne reprend pas les images : elles restent dans le projet d'origine. La copie
  modifiable d'une image SVG ne les garde pas non plus.
- **Noms d'outils** : la traduction par lots ne les prend pas. Traduisez-les dans une fiche, ou par le classeur Excel.
  Une fiche écrite dans une autre langue que celle du projet ne permet pas de les traduire. En mode Serveur, si un
  projet 3.5 écrivait un même outil sous deux graphies rares (comme `ß` et `ẞ`, ou une marque katakana d'allongement en
  pleine chasse et en demi-chasse), l'outil peut apparaître en double après la mise à jour. Uniformiser la graphie ne
  suffit pas : retirez l'outil de toutes les fiches qui le citent, attendez la mention « Enregistré » en haut de la
  fiche, puis saisissez-le de nouveau sous une seule graphie (si une étape supprimée le citait encore, attendez la fin
  de la période de conservation des suppressions). Ses traductions sont à refaire.
- **Textes qui restent dans leur langue** : la demande de précision d'une fiche ; la description d'un projet à
  l'accueil ; le nom d'une étape d'une autre carte dans la bulle de son code, et celui d'une étape d'une carte détaillée
  dans **Flux de valeur** ; les documents et les irritants d'un cadre « Reliquat » ; un irritant détaché de toute étape,
  dans la feuille de synthèse et le rapport raconté. Dans la bulle des documents d'une flèche, un nom non traduit
  s'affiche sans dire sa langue.
- **Traduire le projet** : le nombre de textes à traduire écrit au-dessus d'une carte ne compte que les couloirs, les
  étapes, les flèches et les notes de cette carte ; le compte du projet entier est dans **Traduire le projet**. Un outil
  cité par la seule fiche d'une étape supprimée y compte encore, jusqu'à la fin de la période de conservation des
  suppressions, et peut empêcher de changer la langue d'origine : traduisez-le par le classeur Excel. Si la langue
  d'origine change pendant une traduction par lots, les textes restants ne sont pas écrits : relancez-la. Si **Ctrl+Z**
  annule la première traduction d'un couloir dans une langue, une fiche remplie entre-temps avec ce couloir pour acteur
  garde cette traduction, jusqu'à ce que le couloir soit de nouveau traduit.
- **Traductions d'une copie** : dans un projet dupliqué, ou ouvert depuis un `.pmap` ou une proposition, toutes les
  traductions comptent comme saisies à la main ; **Refaire aussi les traductions automatiques et celles à revoir** ne
  les refait donc plus. Un état cible, une copie ou un jalon ouvert sous un autre nom ne garde pas les traductions de
  l'ancien nom. Quand vous insérez un `.pmap`, un outil déjà traduit dans le projet garde sa traduction.
- **Traduction par copier-coller** : un lot compte 60 textes et 8 000 caractères au plus. Un grand projet demande donc
  beaucoup de lots, et du temps.
- **Commentaires de présentation** : un commentaire sans texte dans la langue montrée n'est pas lu ; l'étape dit alors
  ses phrases ordinaires. Un commentaire reste avec sa flèche quand vous l'inversez ou la raccordez ailleurs :
  relisez-le. Il est perdu quand une étape est insérée sur la flèche, ou quand une proposition de l'assistant coupe la
  flèche.
- **Propositions de l'assistant** : appliquée à la carte ouverte, une proposition ne remplace pas une fiche déjà remplie
  et ne vide aucune saisie (rôle RACI, effectif, volume entrant, part des dossiers, valeur pour le client). Faites ces
  changements à la main.
- **Comparaison** : les notes, les images jointes et les marques n'entrent ni dans **Comparer** ni dans « Avant et
  après ». Le volet **Différences** nomme les éléments dans leur langue d'origine. Entre deux états de langues d'origine
  différentes, les textes traduits ne sont pas comparés, et le volet dit combien.
- **Rapport raconté par l'assistant** : les diagrammes, les tableaux des étapes et la table des irritants suivent la
  langue montrée. Les paragraphes écrits par l'IA gardent la langue dans laquelle le rapport a été demandé.
- **Notes rangées dans les rubriques d'une fiche** : l'assistant traite une étape à la fois. Les documents et les
  irritants cités dans une note se saisissent à la main dans la fiche.
- **Feuille de synthèse** : un irritant supprimé ou réécrit depuis le jalon y reste dans sa langue d'origine, comme ceux
  d'un jalon posé avant un changement de langue d'origine. Un irritant qui n'est plus attaché à aucune étape, et qui est
  resté ouvert, ne peut plus être fermé ; la feuille le marque « détaché ». Si la journée de travail du projet a changé
  depuis le jalon, les délais en jours des deux colonnes sont écrits avec la journée actuelle : un délai peut paraître
  changé sans l'avoir été. Les diapositives font de même.
- **Diapositives PowerPoint** : une phrase écrite par Topogenia est déclarée dans la langue montrée, même quand elle
  cite un nom non traduit. Depuis une carte détaillée, « Avant et après » porte sur tout le projet. Un irritant de plus
  de 240 caractères y est abrégé. L'affichage n'a pas été vérifié dans LibreOffice Impress.
- **Image SVG en japonais** : elle a été vérifiée dans Word et PowerPoint de Microsoft 365, avec le japonais comme
  langue d'édition. Pour Office 2016 ou 2019, ou une autre langue d'édition, prenez plutôt l'image PNG.
- **Coupe des lignes** : elle peut différer un peu entre l'écran et un fichier exporté, par exemple après le trait
  d'union d'un code ou devant « … ». Dans la vue BPMN, un titre vertical qui mêle japonais et lettres latines se lit
  dans deux sens.
- **Ouverture d'un tableur** : les noms usuels de colonnes ne sont reconnus qu'en français, en anglais et en japonais.
  Dans une autre langue, chinois compris, seuls les noms de colonnes de l'application le sont. Ouvert par le menu
  **Fichier** d'une carte, un tableur ne garde que les lettres RACI réglées dans l'installation, A, C et I par défaut ;
  chaque rôle S laissé de côté est signalé après la création. Ouvert depuis l'accueil, il garde A, S, C et I.
- **Versions validées** : seule la dernière version validée d'une fiche se consulte.
- **Anciens fichiers** : dans un `.pmap` 1.6 ou un paquet 2.5, deux opérations au texte et à l'outil identiques peuvent
  échanger leurs traductions si on les a déplacées.
- **Textes japonais** : l'interface, l'aide et le manuel en japonais ont été écrits et contrôlés par des IA, sans
  relecture par une personne de langue maternelle. Signalez une tournure fautive sur le dépôt public :
  https://github.com/PeterBarcauti/topogenia/issues
- **Saisie du japonais** : elle a été mesurée avec la méthode de saisie de Windows, dans Edge. Une autre méthode de
  saisie, Firefox, macOS, Linux, le chinois, le coréen et l'écran tactile n'ont été vérifiés que par simulation.
- **Aide et manuel** : la recherche de l'aide ne découpe pas les mots japonais ; cherchez un mot tel qu'il est écrit
  dans la page. Les captures montrent le mode Poste.
