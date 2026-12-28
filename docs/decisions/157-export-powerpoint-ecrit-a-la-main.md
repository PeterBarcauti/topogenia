<!-- 157-export-powerpoint-ecrit-a-la-main.md -->
<!-- The PowerPoint export written by hand (3.6, lot 10): the practice of the market (one image per framed view, no notes, no classification); the .pptx package written part by part as the assemblers of the video, on the model measured at lot 0 (16:9, notes and their master, two layouts, a theme, the core and app properties); the four known causes of a repair held by the writing (notes linked both ways, elements in the order of the schema, whole coordinates, only the characters XML admits); fflate loaded on demand and used by zipSync alone (no worker under the content security policy), every entry dated 1 January 1980, the same bytes twice; the product as creator, no date nor account; one rule for a family of writings: the language and region of each run and end of paragraph by Intl.Locale without a table, the theme giving a font to each East Asian script from a data file and no run naming a font, no native text cut by the product; the classification twice and the refusals; the limits, what is set aside -->

# 157 - L'export en PowerPoint écrit à la main

Statut : acceptée le 20/12/2026 au lot 10 de la 3.6 (tâche 10.1), écrite avant le code du lot (la tâche d'export, étape
10.2) ; retirée avec le lot s'il se retire (cadrage du lot, § 2.1). Écrit la règle du plan de la 3.6, gardé hors du dépôt
(III.I, lignes 2124-2250), sur le cadrage du lot 10 corrigé par ses contre-lectures et sur les mesures M13 (le paquet
écrit à la main s'ouvre dans PowerPoint) et M21 (la pratique du marché) du lot 0 (`lots/lot-0/mesures/`, gardé hors du
dépôt). Prolonge les décisions 014 (aucun appel réseau sortant), 066 (les exports de la carte, la classification imprimée
sur chacun), 073 (la SBOM et les composants tiers) et 131 (l'export vidéo et ses assembleurs écrits à la main). Suit les
décisions 134 (une propriété d'une langue est une donnée), 147 (une seule règle de coupe des lignes) et 148 (chaque texte
garde sa langue dans les sorties). La décision 158 dit ce que porte chaque diapositive ; celle-ci dit le paquet qui les
porte.

## Contexte

- **La notion.** Un fichier `.pptx` est un paquet : une archive ZIP de parties XML et d'images, chacune nommée dans les
  types de contenu et reliée aux autres par des relations. PowerPoint propose de réparer un paquet dont une partie, un
  lien ou un élément n'est pas à sa place. Une personne qui présente sa carte en réunion attend une diapositive par
  étape, qu'elle modifie et reprend dans le modèle de son entreprise.
- **La pratique du marché**, lue au lot 0 (M21), puis à la contre-lecture du cadrage par l'auditeur (question C) :
  - **Visio Plan 2** (« Slide Snippets ») : une diapositive par vue cadrée à la main ; la carte en image ; un titre saisi
    sous chaque vue ; aucune note ; aucune classification. Le dessin n'est modifiable que par un objet Visio collé ;
  - **Lucidchart** (« Presentation Builder ») : une diapositive par cadre posé sur le canevas ; notes et commentaires
    exclus de l'export ; aucune classification. L'image statique, non modifiable dans PowerPoint, vient d'une réponse lue
    au lot 0 sur l'espace communautaire de l'éditeur ; son aide officielle ne dit pas ce que porte la diapositive ;
  - **Signavio, Bizagi, Blueworks et draw.io** : pas d'export en PowerPoint (PDF, PNG ou SVG ; draw.io aussi VSDX, HTML,
    XML et JSON, d'après la liste de ses exports dans le code source que l'éditeur publie, lue par l'auditeur) ;
  - **Miro** : non documenté ; son centre d'aide officiel refuse la lecture directe (HTTP 403), et aucune autre source
    n'est retenue.
  Le lot en garde **une image par vue cadrée**, comme les deux outils qui exportent, et non des formes natives qui
  casseraient la mise en page de la carte. Il ajoute ce que le plan demande : le cadrage d'office par arrêt du parcours
  (`tourOf`), le texte de l'arrêt en zone native modifiable et en notes, « Avant et après » en tableau natif, la
  classification deux fois (décision 158).
- **Le lot 0 a tranché : l'export reste dans la 3.6** (M13). Le fichier écrit à la main par `ecrire-pptx.mjs` s'ouvre
  dans PowerPoint sans réparation, la mention de classification se voit sur chaque diapositive, le texte se modifie, et
  la langue déclarée garde au japonais ses formes et sa coupe. Les quatre causes de réparation connues sont au vert ; le
  contrôleur `controler-pptx.mjs` et le validateur officiel les rejouent. Ce que M13 n'a pas mesuré est dit aux
  « Limites ».
- **fflate 0.8.3 est déjà livré** depuis la 3.5, comme dépendance de jsPDF (`THIRD-PARTY-NOTICES.md`), et servi
  (`web/served-packages.json`) ; c'est une dépendance de développement de `web/package.json`, importée par les essais et
  par deux parcours. Ses fonctions asynchrones lancent un Worker par une adresse `blob:`, que la règle de sécurité du
  contenu refuse (`src/Topogenia.Host/Security/SecurityHeaders.cs:24` : `script-src 'self'`, `connect-src 'self'`,
  aucun `worker-src`) ; ses fonctions synchrones n'en lancent aucun.
- **JSZip** est livré à l'intérieur d'exceljs, sans import propre.

## Décision

1. **Une règle pour une famille d'écritures, jamais pour une langue.** Aucune ligne de code de l'export ne nomme le
   japonais, une écriture d'une langue ou un code de langue (décision 134 ; `web/src/test/languages.test.ts`). Le texte
   japonais d'une diapositive n'est qu'un cas de quatre règles générales : la langue d'une portion (point 6), la police
   d'une famille d'écritures (point 7) et la coupe d'une ligne (point 8), écrites ici, et le zéro d'un écart, écrit dans
   la décision 158 (point 9).
2. **Un paquet écrit à la main, partie par partie**, comme les assembleurs de la vidéo (décision 131), sur le modèle
   mesuré au lot 0 et repris élément pour élément : les types de contenu, les relations, la présentation, le masque, deux
   dispositions (titre ; titre seul), le thème, le masque des notes et son thème, les diapositives, les pages de notes,
   les images, les propriétés `core` et `app`. Format 16:9, `12192000` × `6858000` EMU (l'EMU est l'unité de longueur
   du format, toujours un nombre entier). L'écriture est rangée dans
   `web/src/features/map/pptx/` : `pptxXml.ts` (caractères admis, échappement, entiers en EMU, langue d'une portion,
   portions et fins de paragraphe, zones de texte, images, tableaux), `pptxParts.ts` (les types du modèle des
   diapositives et les parties fixes), `themeFonts.json` (point 7) et `pptxPackage.ts` (`writePptx`, les refus,
   l'archive). Elle reçoit un modèle de diapositives déjà bâti (décision 158) et ne lit ni la carte ni l'hôte.
3. **Les quatre causes de réparation connues, tenues par l'écriture :**
   - **les notes et leur masque** : chaque page de notes est liée au masque des notes et à sa diapositive, qui la désigne
     en retour ;
   - **l'ordre des éléments** d'un corps de texte, d'un paragraphe et d'une portion est celui du schéma ;
   - **des coordonnées entières** : l'écriture refuse une position ou une taille qui n'est pas un nombre entier d'EMU ;
   - **les caractères que XML admet** : sont retirés U+0000 à U+0008, U+000C, U+000E à U+001F, U+FFFE, U+FFFF et une
     moitié de paire seule ; la tabulation verticale (U+000B) devient un saut de ligne ; `&`, `<`, `>` et `"` sont
     échappés, comme au lot 0.
4. **fflate, chargé à la demande, par sa seule fonction `zipSync`.** `await import('fflate')`, comme exceljs, jsPDF et
   html-to-image. Le XML est compressé, les PNG rangés tels quels (niveau 0), l'heure de chaque entrée fixée au
   1er janvier 1980 : l'écriture est reproductible à l'octet près, deux écritures du même modèle donnent les mêmes
   octets. Aucune autre fonction de fflate n'est prise : `zipSync` ne lance aucun Worker, et la règle de sécurité du
   contenu reste telle quelle.
5. **Le créateur est le produit, rien de la personne.** `dc:creator` et `cp:lastModifiedBy` portent le nom du produit
   (« Topogenia ») ; `dc:title` porte le titre de la carte ; le paquet n'écrit aucune date, aucun compte, aucun nom de
   poste.
6. **La langue d'une portion.** Toute portion de texte natif et toute fin de paragraphe portent `lang`, tiré du code de
   langue par `new Intl.Locale(code).maximize()` et gardé en langue et région, sans l'écriture, comme le lot 0 l'a
   mesuré. Aucune table de langues. Une portion sans langue arrête l'écriture (point 9). Exemples, rejoués dans Node :
   `ja` donne `ja-JP`, `zh` donne `zh-CN`, `fr` donne `fr-FR` (`maximize` rend `ja-Jpan-JP`, `zh-Hans-CN`, `fr-Latn-FR`,
   dont l'écriture est retirée). La langue que porte chaque texte d'une diapositive est dite par la décision 158.
7. **La police d'une famille d'écritures.** Le thème du fichier donne une police à chaque écriture d'Asie orientale que le
   format connaît (`Jpan`, `Hans`, `Hant`, `Hang`) ; PowerPoint la prend selon la langue de la portion. Aucun texte ne
   nomme une police : une portion ou une fin de paragraphe ne renvoie qu'au thème (`+mn-ea`, `+mj-ea`), et la police
   d'Asie orientale du thème reste vide avant la table de ses écritures, comme au lot 0. La table est la même pour tout
   fichier, jamais choisie par la langue de la carte : un fichier peut porter plusieurs de ces écritures (par exemple du
   japonais et du chinois). Les noms des polices sont ceux que le thème par défaut de PowerPoint écrit lui-même, dans
   leur graphie propre, mesurés au lot 0, rangés dans un fichier de données, `themeFonts.json`, lu par `pptxParts.ts`
   (comme `lineBreak.classes.json`, décision 147), aucun nom vide ; leur graphie exacte passe le double contrôle (un signe
   faux, et PowerPoint ne trouve pas la police, sans le dire).
8. **La coupe d'une ligne.** Topogenia ne coupe aucun texte natif : PowerPoint le coupe selon la langue déclarée (mesuré
   au lot 0). Dans l'image d'un arrêt, la coupe des noms est celle du dessin de la vidéo (décision 147).
9. **La classification deux fois, et les refus.** Chaque diapositive porte la classification du projet deux fois, en texte
   natif et dans une image (où et comment : décision 158, point 4). L'écriture refuse une classification vide ou faite de
   blancs, et une portion sans langue : elle s'arrête avec son erreur, sans paquet.

## Limites

- **Ce que M13 n'a pas mesuré** : son image n'était pas celle de `drawVideoFrame` ; la copie d'une diapositive à pastille
  dans un autre modèle n'a pas été vérifiée, ni avec certitude l'ouverture d'un fichier de quarante arrêts
  (10 304 360 octets). Le lot les rejoue à l'ouverture dans PowerPoint (tâche 10.10).
- **Un seul logiciel de présentation** : l'ouverture n'est essayée que dans PowerPoint, aucun autre n'étant installé au
  lot 0 (au registre, proposé).

## Écarté

- **Une bibliothèque tierce de PowerPoint** : un paquet livré nouveau, que la 3.6 n'ajoute pas (décision 073).
- **L'hôte qui écrirait le fichier** : le contrat grandirait, et l'image se dessine dans le navigateur.
- **JSZip** : livré à l'intérieur d'exceljs, mais sans import propre.
- **Les fonctions asynchrones de fflate** : elles lancent un Worker, que la règle de sécurité du contenu refuse.
- **Un modèle d'entreprise repris** : la personne copie les diapositives dans le sien (plan, l. 2185).
- **Des images SVG** : PowerPoint les veut doublées d'un PNG, et la vidéo dessine déjà sur un canevas.
- **La carte en formes PowerPoint natives** : elles casseraient la mise en page de la carte, et le marché ne le fait pas
  non plus (« Contexte »).
- **Les noms anglais des polices du thème** : non mesurés au lot 0 (question B du cadrage).

## Conséquences

- **Rien du cœur, de la base, du format ni de l'hôte** : aucune route, aucun contrat, aucune table. Le `.pptx` est un
  format nouveau écrit par Topogenia, mais une sortie jamais relue, comme le PDF, le classeur et la vidéo : « une 3.5
  ouvre tout ce qu'une 3.6 écrit » ne le concerne pas, et aucun `docs/format-*.md` ne s'écrit pour lui (question F du
  cadrage) ; cette décision le décrit.
- **fflate passe aux dépendances du produit**, à la version exacte 0.8.3, parce que le code livré l'importe lui-même
  (plan, l. 2151-2152) ; ce n'est pas une dépendance livrée nouvelle. Le chef d'orchestre seul l'y passe (tâche 10.0) :
  la phrase « livrée et importée aussi par les essais » de `THIRD-PARTY-NOTICES.md` disparaît, sa ligne reste `livré`,
  et la SBOM se régénère à la construction du paquet.
- **La règle de sécurité du contenu ne change pas**, et l'export n'appelle pas le réseau (décision 014).
- **`docs/securite.md`** dit la classification « imprimée sur les exports PDF, PNG, Excel et PowerPoint (AR-127,
  AR-133) » (tâche 10.8).
- **L'ouverture réelle dans PowerPoint** se rejoue à chaque série complète (plan, partie VI).
- **Retirable** : un retrait annule les fusions du lot, 10.0 comprise (fflate revient aux dépendances de développement).

## Vérification

- Depuis `web/`, par `npx vitest run` (étape 10.2) :
  - `pptxXml.test.ts` : les caractères que XML admet gardés, la tabulation verticale changée en saut de ligne, les autres
    retirés, une moitié de paire seule comprise ; l'échappement dans un texte et dans un attribut ; le refus d'une
    coordonnée ou d'une taille qui n'est pas un nombre entier d'EMU ; la langue et la région d'un code, jamais son
    écriture, pour les quatre écritures du thème ; `lang` sur chaque portion et chaque fin de paragraphe ; l'ordre des
    éléments selon le schéma ;
  - `pptxParts.test.ts` : chaque partie nommée dans les types de contenu, chaque relation résolue ; le masque des notes
    avec son thème, chaque page de notes liée à sa diapositive et en retour ; une police pour chaque écriture du thème, la
    même pour tout fichier ; la police d'Asie orientale du thème vide avant ses écritures, aucune portion ni fin de
    paragraphe qui nomme une police ; le produit créateur et dernier auteur, sans date ni compte ;
  - `pptxPackage.test.ts` : l'arrêt sans classification, ou sur une classification de blancs, et sur une portion sans
    langue, sans paquet ; le XML compressé et les PNG rangés tels quels ; les mêmes octets deux fois, chaque entrée datée
    du 1er janvier 1980 ; rien de fflate que `zipSync` ; un paquet relu sans erreur par le lecteur strict des essais.
- Le lecteur des essais, `web/src/test/pptx.ts` (`unzipSync` et `DOMParser` en XML strict), reprend chaque contrôle de
  `controler-pptx.mjs`, mis en regard un à un dans le compte rendu de l'étape.
- `web/src/features/map/export/sources.test.ts` : fflate n'est jamais importé avec l'application, seulement par
  `await import` dans `pptxPackage.ts`.
- Témoins de mutation : la garde des entiers retirée, l'essai des coordonnées tombe ; le filtre des caractères retiré,
  l'essai des caractères tombe ; `lang` retiré d'une fin de paragraphe, l'essai des langues tombe ; la classification
  vide acceptée, l'essai du refus tombe ; l'heure des entrées laissée à l'horloge, l'essai des deux écritures tombe.
- À l'ouverture (tâche 10.10) : le contrôleur du lot 0 et le validateur officiel sur deux fichiers écrits par le produit
  (la carte d'exemple en français, la même montrée en japonais sous une interface française) ; l'ouverture dans
  PowerPoint sans proposition de réparation ; la copie dans une présentation nouvelle relue
  (`controler-pptx.mjs --copie`) ; les images enregistrées lues par le contrôleur d'images.
