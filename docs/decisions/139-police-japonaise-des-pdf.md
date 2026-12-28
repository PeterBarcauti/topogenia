<!-- 139-police-japonaise-des-pdf.md -->
<!-- The Japanese font of the PDF and its chain (3.6, lot 3): Noto Sans JP from a frozen npm package, reduced at the build of the interface by the subsetter of HarfBuzz to the repertoire of Windows-31J, one glyph a character, stable bytes; its package classified as shipped with its licence; the table of the characters each font carries and what becomes of a character outside it; the measured limits -->

# 139 - La police japonaise des PDF et sa chaîne

Statut : acceptée sous condition le 06/12/2026 au lot 0 de la 3.6 (tâche 0.31), écrite avant le code du lot 3 ;
**acceptée le 07/12/2026 pour l'entrée en code (condition tenue par la recherche ; copie à la souris à confirmer avant
la fusion de 3.5)** (réponse A du cadrage du lot 3, gardé hors du dépôt). **La condition** : le passage de
`verifier-edge.py` (mesure M6) dans Edge lui-même, la sélection et la recherche du texte japonais, précède l'entrée en
code du lot 3 ; s'il échoue, le retrait prévu ci-dessous s'applique. La recherche dans Edge a trouvé les sept mots au
nombre attendu le 06/12/2026 : elle tient la condition. La copie par les touches n'a pas pu y être prouvée : la copie
d'une ligne à la souris, sur le PDF d'essai du lot 0, est demandée au porteur du projet avant la fusion de la tâche
3.5, la première qui change un PDF ; si elle échoue, le lot 3 se retire. La police est un composant livré nouveau : le
porteur du projet l'a acceptée le 06/12/2026. Écrit le point B5 du plan de la 3.6, gardé hors du dépôt (lignes
786-853), sur la mesure M6 du lot 0. Prolonge l'ADR 066 (Inter dans le PDF, AR-52), l'ADR 073 (composants tiers et
SBOM), l'ADR 014 (aucun appel sortant) et l'ADR 134 (une propriété d'une langue est une donnée). Le lot 3 peut se
retirer : rien de cette décision n'entre alors au dépôt, et le japonais des PDF reste dessiné en image.
**Révisée le 06/12/2026** après la contre-lecture de conception des décisions 138 et 139 : le statut sous condition et
la lecture du seuil d'un PDF (« Contexte ») ; le greffon sert aussi les essais et le développement, ses modules virtuels
déclarés dans `web/src/globals.d.ts`, la lecture des faces dans `pdfFonts.ts` (point 2) ; l'entrée écrite porte
`"bundled": []` (point 3) ; le dessin 0 et les marques combinantes hors des tables (point 4) ; la recomposition, le
trait d'union conditionnel et la langue de chaque texte (point 5) ; l'essai d'architecture lit les fichiers de police
servis (point 6) ; `loca` reconstruite, non recopiée (« Contexte », « Limites ») ; les caractères courants hors de
Windows-31J (« Limites »).

## Contexte

- Les trois PDF (carte, projet, affiche) écrivent leurs textes en Inter par jsPDF 4.2.1 (ADR 066). Une ligne qu'Inter ne
  porte pas est dessinée en image, sans couche de texte : le japonais ne s'y sélectionne ni ne s'y cherche.
- Ce que jsPDF 4.2.1 sait écrire (relevé par le plan) :
  - les seules polices à contours TrueType (`glyf`), jamais une collection (`jspdf.es.js:22756`) ;
  - les seuls caractères du plan de base, lus dans la sous-table `cmap` de format 4 (`:23219`) ;
  - toute police enregistrée, employée ou non (`:2521-2529`) : ses tables `cmap`, `hmtx`, `hhea`, `maxp`, `post`,
    `name` et `OS/2` recopiées en entier (`:24264-24279`), sa table `glyf` réduite à ses seuls dessins employés
    (`:21896`), sa table `loca` reconstruite en 32 bits sur le nombre de dessins de la police (`:24055-24079`) ;
  - un seul caractère par dessin pour la copie et la recherche : le dernier écrit sur ce dessin (`:21848`).
- Une police japonaise entière recopierait dans chaque PDF de 530 à 890 Ko de tables pour deux graisses (plan,
  ligne 790).
- Trois seuils gardent le lot 3 (plan, lignes 845-847) : le texte japonais se sélectionne et se cherche dans Edge et
  dans un lecteur de la famille MuPDF ; le surpoids d'un PDF ne dépasse pas 1 Mo, quel que soit son nombre de pages ;
  celui du paquet ne dépasse pas 12 Mo. La mesure M6 du lot 0 les tient (chiffres en « Limites »), sauf la recherche
  dans Edge lui-même, que le poste occupé n'a pas permise : MuPDF et PDFium, le moteur du lecteur de Chromium, relisent
  juste les 2 503 pages des PDF d'essai et y trouvent les sept mots cherchés au nombre attendu. La recherche dans Edge lui-même tient
  la condition du statut (voir le statut).
- **Le seuil d'un PDF, arbitré.** Le plan dit : « le surpoids d'un PDF ne dépasse pas 1 Mo, quel que soit son nombre
  de pages » (ligne 846). La mesure montre que le surpoids suit le nombre de dessins distincts que la police japonaise
  écrit, non le nombre de pages : il reste sous 1 Mo jusqu'à environ 2 870 dessins distincts, graisses additionnées ;
  1,24 Mo (1 296 915 octets) pour tout le texte de `ja.json` et les 2 965 kanji du premier niveau de JIS, 4,8 Mo
  (5 017 861 octets) au pire cas, tout le répertoire dans les deux graisses. Le chef d'orchestre lit le seuil à la
  lettre, par nombre de pages : il est tenu, et le lot 3 reste. Cette lecture est soumise au porteur du projet ; lu
  « quel que soit le texte », le seuil ne tient pas, et le lot 3 se retire.
- Le dépôt classe ses composants tiers depuis ce que l'interface construite sert (`web/served-packages.json`, écrit par
  le greffon `servedPackages` de `web/vite.config.ts`) : `build/components.mjs` en tire l'usage (`livré`, `tests`,
  `développement`, `non servi`), `build/third-party-notices.mjs` les notices et leurs textes, `build/sbom.mjs` la
  nomenclature. Inter est `livré` parce que l'interface importe ses fichiers
  (`web/src/features/map/export/pdfFonts.ts`) ; son texte de licence est copié dans les paquets
  (`build/package.mjs:205`, liste des fichiers exigés `:224-225`, gardée par `PublicationRulesTests.cs:207-208`).
- Une police réduite à la construction n'est importée par aucun module : sans autre soin, son paquet serait classé
  `non servi`, sans texte de licence ni entrée dans la nomenclature (plan, lignes 837-844).

## Décision

1. **La police : Noto Sans JP 2.004, en Regular et en Bold, du paquet npm `@expo-google-fonts/noto-sans-jp` 0.4.4.**
   - Version exacte parmi les dépendances de l'application (`web/package.json`), intégrité du verrouillage
     `sha512-1vl2U7uYG5JAXGERZaLMXtfOSgyOU4Qhq30OOPrbAHjOu8AW9Pral/qN9Anta9fjd6eVRTijiNqcgy2TowzrDA==`.
   - Fichiers lus : `400Regular/NotoSansJP_400Regular.ttf` (5 731 428 octets) et `700Bold/NotoSansJP_700Bold.ttf`
     (5 726 432 octets), 17 808 dessins chacun.
   - Pourquoi elle :
     - contours TrueType, aucune table `CFF` ;
     - licence OFL 1.1, déjà admise (`ThirdPartyNoticesTests.cs:12-13`) ; le paquet déclare `MIT AND OFL-1.1`, MIT pour
       son code, que rien ne lit ;
     - plongement permis (`fsType` 0) ;
     - les deux signes du yen, `￥` U+FFE5 et `¥` U+00A5, portés en format 4 avec un dessin, dans les deux graisses ;
     - le répertoire utile porté en entier, sauf `≒` (U+2252) ;
     - celle que le plan nomme déjà pour le SVG (B4) ;
     - un paquet npm figé, comme Inter : la même chaîne (verrouillage, notices, SBOM), aucun autre téléchargement.
   - **Son nom réservé.** Le fichier `LICENSE_FONT` du paquet réserve le nom « Source », qu'aucun nom de la police ne
     porte. La forme réduite, version modifiée au sens de la licence, garde donc son nom, Noto Sans JP, sans rien
     renommer. Précisé le 20/12/2026 : la vérification du nom réservé porte sur les enregistrements qui nomment la
     police (clause 3 de la licence) ; l'avis de droits et la marque, enregistrements 0 et 7, qui citent ce nom, sont
     gardés (clause 2 pour l'avis de droits, la FAQ de la licence, § 3.7, pour la marque).
   - Seuls ses deux fichiers de police sont lus, et à la construction seulement. Aucun code du paquet (`index.js`,
     `useFonts.js`) n'est importé ni servi ; ses sept autres graisses ne partent jamais.
2. **La réduction, à la construction de l'interface.**
   - **L'outil** : le module WebAssembly `dist/harfbuzz-subset.wasm` du paquet npm `harfbuzzjs` 1.6.4 (MIT), la
     bibliothèque de réduction de HarfBuzz, en version exacte parmi les dépendances de développement de l'interface.
     Node l'instancie sans aucune importation : il ne peut ni lire un fichier, ni appeler le réseau, ni lancer un
     programme. Aucun script du système (ADR 076). Le module mesuré a l'empreinte SHA-256
     `62415fe6bad92ef16f3e5d2dbed6c66a4adec7f5a59c6d27084811c92cce1ba5`.
   - **Où il vit** : un module de `web/scripts/` (son nom est fixé par le lot 3), ses essais à côté, que la
     configuration des essais lit déjà (`scripts/**/*.test.ts`). `web/vite.config.ts` le charge comme greffon **sans
     `apply: 'build'`** : il sert aussi Vitest et le serveur de développement, comme le module virtuel de C2 (plan
     III.C), pour que les essais des PDF et `npm run dev` lisent la table et les deux faces. Seule l'écriture de
     `web/served-packages.json` reste à la construction : c'est le greffon `servedPackages`, qui porte déjà
     `apply: 'build'` (`web/vite.config.ts:33-36`). `npm run build` reste `tsc -b && vite build` (`web/package.json:9`,
     gardé par `PublicationRulesTests.cs:201`). Rien de l'outil n'est dans `web/src` ni n'entre dans l'application.
   - **Ses modules virtuels** : la table des caractères portés (point 4) et les adresses des deux faces réduites sont
     des modules virtuels que le greffon sert. Leurs identifiants sont déclarés dans `web/src/globals.d.ts`, gardé au
     dépôt : `tsc -b` passe avant `vite build` (`build/package.mjs:334-335`) et ne connaît aucun greffon ; sans cette
     déclaration, il refuse l'import (`TS2307`).
   - **Le répertoire : 7 575 points de code, calculés et jamais écrits.** L'ASCII, le Latin-1, les katakana de
     demi-chasse, et chaque caractère que donne le décodage de Windows-31J (`TextDecoder('shift_jis')`) d'un code de
     deux octets, zone utilisateur exclue : JIS X 0208 et les extensions de NEC et d'IBM, qui portent les variantes des
     noms propres. S'y ajoutent les trois formes que JIS X 0208 range autrement que Windows-31J : U+301C, U+2016,
     U+2212 (un texte venu d'un autre système les garde). La construction s'arrête si l'un des deux signes du yen
     manque. Aucun caractère japonais n'est écrit dans l'outil.
   - **Ce que la réduction garde.**
     - Les tables que jsPDF lit : `OS/2`, `cmap`, `glyf`, `head`, `hhea`, `hmtx`, `loca`, `maxp`, `name`, `post`.
     - Elle retire celles qu'il ne lit pas, qui servent à la mise en forme ou à l'écriture verticale (`GSUB`, `GPOS`,
       `GDEF`, `BASE`, `STAT`, `vhea`, `vmtx`, `VORG`, `gasp`, `DSIG`), et les instructions de rendu.
     - Elle garde les noms 0 à 7, 13 et 14 : droits, famille, style, identifiant, nom complet, version, nom PostScript,
       marque, licence et son adresse.
   - **Un caractère, un dessin.** Après la réduction, l'outil donne à chaque caractère son propre dessin : un caractère
     qui partageait le dessin d'un autre en reçoit une copie. Trois copies par graisse, environ 11 Ko : U+00A0 de
     l'espace, U+00AD du trait d'union, `～` (U+FF5E) de `〜` (U+301C). Sans cela, jsPDF rend à la copie le dernier
     caractère écrit sur le dessin : « 3～6 » de l'interface japonaise se relisait « 3〜6 ». L'outil récrit les tables
     qui en dépendent et une seule sous-table `cmap`, de format 4.
   - **Des octets stables.** Deux passages donnent les mêmes octets, dans un processus comme d'un processus à l'autre.
     Repères de la mesure (même répertoire, même dédoublement) : 2 325 004 et 2 320 848 octets, 7 575 dessins chacune,
     SHA-256 `31837760f07193ff7c99696e7ce1331c8b09d8a82d2d2a108214d2af1bc7f6f8` (Regular) et
     `7dbbc7deaed82b52d5820428f4461e4d957648439dc5574a68b8efc2d4a8f9d6` (Bold). Le nom d'un fichier servi porte
     l'empreinte de son contenu : une construction sans changement le garde.
   - **Ce que la construction rend** : les deux faces réduites, fichiers de l'interface construite, servis par l'hôte
     avec ses fichiers statiques, et la table des caractères portés (point 4). Sous Vitest et en développement, le
     greffon sert les mêmes octets. Aucun fichier produit n'est écrit dans `web/src` ni gardé au dépôt ; seule la
     déclaration des modules virtuels l'est (`web/src/globals.d.ts`).
   - **Ce qui ne part jamais dans un paquet** : les faces entières et les sept autres graisses, le code du paquet de la
     police, `harfbuzzjs` et son module, l'outil lui-même.
   - **La lecture dans l'application** : comme les faces d'Inter, dans `web/src/features/map/export/pdfFonts.ts`, le
     seul fichier du PDF parmi les trois de `web/src` qui appellent `fetch` (la liste de
     `web/src/test/outgoingCalls.test.ts:69` ne change pas), à l'adresse de l'application (`connect-src 'self'`,
     ADR 014), seulement pour un PDF qui en a besoin (point 5).
3. **Le classement « livré ».**
   - **L'inscription.** La configuration de construction de l'interface tient la liste des polices réduites : pour
     chacune, son paquet, les fichiers lus et sa raison (servie réduite au répertoire du PDF, ADR 139). Le greffon
     `servedPackages` écrit chaque paquet de cette liste dans `web/served-packages.json`, avec sa raison et
     **`"bundled": []`** : aucun fichier groupé n'est servi tel quel, comme pour les 31 entrées d'aujourd'hui.
     `build/components.mjs:169-170` et `build/licence-texts.mjs:63-64` parcourent `item.bundled` de chaque entrée sans
     garde : une entrée sans ce champ arrêterait les notices et la SBOM (`TypeError`). `build/components.mjs`,
     `build/third-party-notices.mjs`, `build/licence-texts.mjs` et `build/sbom.mjs` traitent alors le paquet comme tout
     paquet servi, sans autre changement : `livré`.
   - **Les notices.** `THIRD-PARTY-NOTICES.md`, régénéré par `node build/third-party-notices.mjs`, porte la ligne
     `@expo-google-fonts/noto-sans-jp` 0.4.4, `MIT AND OFL-1.1`, `livré`. Sa section des textes porte les deux fichiers
     de licence du paquet, `LICENSE` et `LICENSE_FONT`, que `build/licence-texts.mjs` prend d'office. La phrase
     d'en-tête qui nomme Inter et Lucide (`build/third-party-notices.mjs:44-45`) nomme aussi Noto Sans JP, servie sous
     une forme réduite.
   - **Les paquets.** `LICENSE_FONT` est copié dans le dossier `licenses` de chaque paquet, sous le nom
     `NotoSansJP-OFL-1.1.txt`, à côté d'`Inter-OFL-1.1.md` (`build/package.mjs:205`), et entre dans la liste des
     fichiers exigés (`:224-225`). La police réduite garde aussi son avis de droits (nom 0) et sa licence (noms 13 et
     14).
   - **La nomenclature.** La SBOM nomme le paquet comme tout paquet servi, à la version et à l'empreinte du
     verrouillage ; `build/sbom.mjs` s'arrête déjà sur un composant `livré` qu'elle oublierait (`:198-203`).
   - **`harfbuzzjs`** reste `développement` : une dépendance de développement qu'aucun module servi n'importe.
   - **Ce que la licence demande** : chaque copie livrée porte l'avis de droits et le texte de la licence (clause 2) ;
     la police ne se vend pas seule (clause 1) ; la forme réduite reste sous OFL (clause 5) et ne porte pas le nom
     réservé (clause 3). Les PDF produits n'y sont pas soumis (préambule de la licence).
4. **La table des caractères portés.**
   - **Sa règle, la même pour Inter et pour la police japonaise, est écrite par la décision 148** (point 4), qui la
     pose au lot 2 pour la garde d'Inter : la présente décision l'applique à la police japonaise. Ce qui suit en garde
     les raisons et les relevés.
   - **Pourquoi cette règle.** La règle « un dessin non nul » du plan (lignes 818-820), seule, écarterait U+0020, U+00A0
     et U+3000, dont le dessin est vide dans les deux polices : toute ligne qui porte une espace serait dessinée.
     Relevé sur Inter 3.19.0 : 2 474 caractères en format 4, dans chaque graisse, dont 18 au dessin vide (15 espaces,
     et U+034F, U+200B, U+FEFF) ; tous restent dans sa table, sauf les marques combinantes, et une ligne que la 3.5
     écrit sans marque combinante reste écrite comme aujourd'hui (plan, ligne 817). La police japonaise réduite en
     porte 7 574 dans chaque graisse : 7 571 dessinés et les trois espaces.
   - **Le dessin 0.** jsPDF note 0 pour un caractère qu'un segment de la sous-table couvre sans le porter
     (`jspdf.es.js:23273-23287`) et coupe la ligne à un dessin 0 (`:21853-21855`) ; le dessin 0 (`.notdef`) d'Inter a
     cinq contours, celui de la police réduite aucun. Une table relue comme jsPDF lit, sans `glyphId > 0`, y ferait
     entrer de tels caractères.
   - **Les marques combinantes.** jsPDF ne pose pas une marque sur sa base (il ne lit aucune table `GPOS`), et une
     grappe ne se coupe pas entre deux polices : `東` suivi de U+0332 couperait la grappe entre la police japonaise et
     Inter. Inter porte 197 marques en format 4 (de U+0300 à U+FE2D), la police japonaise réduite aucune ; U+3099 et
     U+309A, les marques des kana voisés, ne sont dans aucune. Une marque qui reste après la recomposition (point 5)
     fait donc dessiner sa ligne.
   - **Sa production** : à la construction, par le même greffon et du même passage que les faces qu'elle décrit, en
     relisant les octets produits comme jsPDF les lit. Jamais écrite à la main, jamais gardée au dépôt. Une table par
     police, commune à ses deux graisses : la construction s'arrête si les deux graisses ne portent pas les mêmes
     caractères.
   - **Où elle vit** : dans un module virtuel que le greffon sert (point 2, déclaré dans `web/src/globals.d.ts`), chargé
     par `import()` au début d'un export de PDF, jamais avec l'application (comme les bibliothèques des exports,
     B-0-04). Celle de la police japonaise rejoint celle d'Inter,
     que le lot 2 y met. Elle s'écrit en plages : environ 59 Ko pour la police japonaise, 20 Ko compressés.
   - **Un caractère hors de toute table** fait dessiner sa ligne entière en image : jamais une case vide, jamais un
     caractère retiré en silence (la garde du lot 2, plan, lignes 811-817). Ainsi :
     - `≒` (U+2252), du répertoire mais absent de la police d'origine comme d'Inter ;
     - tout caractère hors du plan de base, que jsPDF effacerait ;
     - tout caractère hors du répertoire : un idéogramme que Windows-31J ne porte pas, le coréen, la zone utilisateur ;
     - une marque combinante qui reste après la recomposition (point 5).
5. **Ce que le lot 3 en fait** (plan B5 et VI).
   - **Le texte que l'export reçoit** est recomposé et privé du trait d'union conditionnel U+00AD dès le lot 2, à
     l'entrée de l'écriture et de la mesure du PDF, par la décision 148 (point 4) : le balayage du lot 3 le reçoit
     ainsi, et un kana voisé saisi décomposé (`か` suivi de U+3099) retrouve sa forme composée, que la table porte.
   - **Le choix de la police, ligne par ligne.**
     - Inter si elle porte la ligne entière : la ligne est écrite comme en 3.5, à l'octet près.
     - Sinon la police japonaise, si elle la porte entière.
     - Sinon des tronçons, chacun dans la police qui le porte. Un caractère commun aux deux prend la police du premier
       caractère qui le suit et qu'une seule porte ; en fin de ligne, celle du tronçon en cours.
     - Sinon la ligne est dessinée en image.
   - **La langue avant la couverture.** La façon d'écrire une langue dans un PDF est une propriété de la langue
     (ADR 134), sous `locale` ; le lot 3 en fixe le nom et les valeurs. Un texte d'une langue qui déclare le dessin (le
     chinois en 3.6) est dessiné, même si la police japonaise porte tous ses caractères. Une langue sans fichier reçoit
     le repli de l'ADR 134 : le dessin. **La propriété s'évalue texte par texte**, selon la langue de chaque texte
     rendu (`Write` reçoit la langue du texte, plan B8), jamais une fois pour le document : un PDF qui porte du
     japonais et du chinois écrit le japonais en texte et dessine le chinois.
   - **Le chargement.** Un balayage des textes à écrire, par la table, ouvre l'export. La police japonaise n'est lue et
     enregistrée que si un texte la demande : un PDF sans caractère japonais ne la lit pas, ne la porte pas et garde son
     poids de la 3.5.
   - **La mesure et la coupe** passent par le même découpage en tronçons que l'écriture. La coupe d'une cellule se fait
     par grappes. Une ligne à plusieurs tronçons alignée à droite se pose depuis sa largeur totale (plan, lignes
     797-808).
   - **Les fichiers** :
     - le module de réduction et ses essais (`web/scripts/`) ;
     - le greffon et la liste des polices réduites (`web/vite.config.ts`) ;
     - la déclaration des modules virtuels (`web/src/globals.d.ts`) ;
     - la lecture des deux faces réduites (`web/src/features/map/export/pdfFonts.ts`) ;
     - `web/package.json` et son verrouillage : deux paquets de plus ;
     - `web/served-packages.json` et `THIRD-PARTY-NOTICES.md`, régénérés ;
     - `build/package.mjs` (la licence copiée et exigée) et `build/third-party-notices.mjs` (la phrase d'en-tête) ;
     - le code des PDF.
6. **Les essais qui la gardent** (lot 3).
   - **Ceux de l'outil**, dans `web/scripts/` :
     - deux passages, mêmes octets, et l'empreinte SHA-256 des deux faces figée : elle ne change qu'avec l'outil, le
       paquet ou le répertoire, et ce changement s'écrit ;
     - le répertoire de 7 575 caractères, les deux signes du yen en format 4 avec un dessin ;
     - aucun dessin partagé par deux caractères, une seule sous-table `cmap`, de format 4 ;
     - aucun nom réservé dans les noms de la police, les noms réservés étant lus dans `LICENSE_FONT`, jamais écrits ;
     - la table égale à la relecture des faces produites.
   - **Un essai de l'interface**, sur le modèle de `web/src/test/testOnlyPackages.test.ts` : aucun fichier de `web/src`
     n'importe `harfbuzzjs` ni le paquet de la police ; `harfbuzzjs` reste une dépendance de développement, le paquet
     de la police une dépendance de l'application.
   - **Un essai d'architecture nouveau**, dans `ThirdPartyNoticesTests` : il énumère les fichiers de police réellement
     présents sous `src/Topogenia.Host/wwwroot/` (`.ttf`, `.otf`, `.woff`, `.woff2`) et vérifie que chacun vient d'un
     paquet classé `livré` dans `THIRD-PARTY-NOTICES.md`, avec son texte de licence dans la section des textes et son
     entrée dans la nomenclature ; un fichier qu'il ne rattache à aucun tel paquet le fait tomber. Il ne vérifie pas la
     configuration contre elle-même. `wwwroot` est une sortie de la construction, hors du dépôt (`.gitignore:15`) :
     l'essai lit l'interface construite, comme `FrameworkRulesTests.cs:318-322`, et se passe après `npm run build`.
     Un témoin de mutation le prouve : l'inscription retirée, l'essai tombe. Les essais d'aujourd'hui tiennent le
     reste : un paquet servi est une dépendance de l'application et `livré` (`ThirdPartyNoticesTests.cs:89-131`), un
     composant livré a son texte de licence (`:138-157`).
   - **`PublicationRulesTests.cs:207-208`** reçoit le fichier de licence de la police : une ligne de plus (plan VI).
   - **Les essais des PDF** (plan VI) :
     - le texte d'un PDF japonais, extrait ;
     - un PDF français qui porte un nom japonais ;
     - `≥ 3 日` et une ligne qui mêle français et japonais, écrites en texte, tronçons comptés ;
     - une ligne chinoise restée en image dans un PDF japonais ;
     - le poids d'un PDF sans caractère japonais, inchangé.
     MuPDF rend une occurrence à cheval sur deux tronçons en deux rectangles côte à côte : l'essai qui compte les
     occurrences les réunit.
   - **En essai réel** : la sélection et la recherche dans deux lecteurs du marché, dont Edge.

## Limites (mesurées au lot 0)

- **Le surpoids d'un PDF ne dépend pas de son nombre de pages** : pour le même texte, 229 717 octets à 1 page et
  229 753 à 500 pages. Le seuil « 1 Mo, quel que soit son nombre de pages », lu à la lettre par le chef d'orchestre,
  est tenu ; cette lecture est soumise au porteur du projet (« Contexte »).
- **Il croît avec le nombre de caractères distincts que la police japonaise écrit.**
  - Une part fixe d'environ 96 000 octets par graisse enregistrée (les tables `cmap`, `hmtx` et `name` recopiées, et
    `loca` reconstruite en 32 bits : 30 304 octets pour les 7 576 entrées de 7 575 dessins), environ 187 000 pour les
    deux, dès qu'un texte japonais est écrit.
  - Puis environ 300 octets par dessin employé et par graisse. Les chiffres et les lettres latines d'une ligne écrite
    par la police japonaise comptent parmi ces dessins.
- **Limite écrite : un texte de plus d'environ 2 870 caractères distincts, graisses additionnées, dépasse 1 Mo de
  surpoids** ; 4,8 Mo au pire (5 017 861 octets : tout le répertoire, dans les deux graisses). Repères : tout le texte
  de l'interface japonaise sur 500 pages, 482 589 octets ; le même texte avec les 2 965 kanji du premier niveau de JIS,
  1 296 915 octets.
- **Le paquet grossit de 2 803 359 octets compressés** (2,67 Mo ; seuil 12 Mo), compressés par la tâche `ZipDirectory`
  de la chaîne : les deux faces (1 384 970 et 1 398 608 octets) et la table (19 781).
  - Comme Inter, les faces partent sans copie compressée : dans le paquet de la 3.5.0, seuls les fichiers `.js`,
    `.css` et `.svg` en reçoivent.
  - Le paquet du Store n'a pas été construit : environ 2,7 Mo aussi, Inter s'y compressant à 3 % près du ZIP.
  - Le lot 3 pèse les vrais paquets.
- **La recherche dans Edge** a été vérifiée dans Edge lui-même le 06/12/2026 ; la copie d'une ligne à la souris reste
  à confirmer avant la fusion de la tâche 3.5 (voir le statut).
- **Inter garde ses 16 dessins partagés** : une ligne qu'Inter écrit reste celle de la 3.5, à l'octet près, avec la
  même limite à la copie qu'en 3.5.
- **Des caractères japonais courants hors de Windows-31J font dessiner leur ligne** : `㋿` (U+32FF, le signe de l'ère
  Reiwa, quand `㍻` et les signes des ères précédentes sont portés), des kanji ajoutés en 2010 à la liste officielle des
  kanji d'usage courant (`剝`, `頰`, `瘦`, `吞`, `麵`, `麴`, `醬`, `鷗`), les numéros cerclés au-delà de 20 (`㉑` à
  `㊿`, quand `①` à `⑳` sont portés). Aucun n'est dans la police réduite ni dans Inter : la ligne reste lisible, non
  sélectionnable.
- **Une ligne recomposée ou qui garde une marque combinante change.** Une ligne saisie décomposée s'écrit recomposée :
  ses octets et son texte copié prennent la forme composée. Une ligne qui garde une marque combinante après la
  recomposition (un caractère suivi du soulignement U+0332) est dessinée, même en Inter seule, là où la 3.5 l'écrivait
  avec la marque mal posée. Un trait d'union conditionnel n'est plus écrit, là où la 3.5 l'écrivait en tiret. Une
  ligne déjà composée, sans marque ni trait d'union conditionnel, s'écrit comme en 3.5.
- **Un nom chinois saisi dans un texte déclaré français ou japonais ne se distingue pas** : il est écrit avec les
  dessins japonais s'ils le portent (plan, lignes 826-827).
- **Le dessin de la carte reste une image** (plan, lignes 835-836) ; jsPDF n'écrit pas à la verticale.

## Écarté

- **La police entière** : 530 à 890 Ko de tables recopiées dans chaque PDF pour deux graisses, de la moitié à presque
  tout le seuil.
- **Les polices du poste** : le navigateur ne les lit pas sans une permission, Yu Gothic et Meiryo sont des
  collections que jsPDF refuse, et le PDF changerait d'un poste à l'autre (plan, lignes 851-853).
- **Une police à contours CFF** : jsPDF ne lit que les contours TrueType.
- **La police réduite gardée au dépôt** : une seconde source du même fait que le paquet figé, à tenir égale par un
  essai, et 4,6 Mo de binaire de plus dans l'historique à chaque changement du répertoire.
- **La réduction dans le navigateur, au texte de chaque document** : elle livrerait les faces entières et l'outil.
- **Le réglage `putOnlyUsedFonts` de jsPDF**, comme seul moyen de ne pas porter la police : il la fait lire quand même,
  et il change les PDF français et anglais en retirant aussi les polices standard (plan, lignes 832-834).
- **Corriger jsPDF pour qu'il rende plusieurs caractères par dessin** : un changement dans une dépendance, perdu à sa
  mise à jour. L'outil donne à la place un dessin à chaque caractère.
- **La règle « un dessin non nul » seule** : toute ligne qui porte une espace serait dessinée.
- **Le greffon réservé à `vite build`** (`apply: 'build'`) : ni les essais ni le serveur de développement ne
  liraient la table et les faces.
- **Les marques combinantes dans les tables** : jsPDF ne les pose pas sur leur base, et une grappe se couperait entre
  deux polices.
- **Une ligne à part dans `build/components.mjs`** pour classer le paquet : une seconde liste de ce que l'interface
  sert, qui le garderait `livré` le jour où la construction ne servirait plus la police.
- **Le choix de la police par des plages de caractères ou par la langue de la sortie** : un nom japonais dans un PDF
  français resterait une image (plan, lignes 791-792).
- **Renommer la police réduite** : le nom réservé n'y est pas, et un autre nom cacherait son origine.

## Conséquences

- Le japonais d'un PDF devient du texte : il se sélectionne, se copie et se cherche ; un nom japonais dans un PDF
  français aussi ; `￥` et `¥` d'une somme restent du texte.
- Deux paquets npm de plus : un livré (la police, sous une forme réduite), un de développement (l'outil). Aucune
  exception de licence.
- Rien ne change pour un PDF sans caractère japonais : son poids et ses octets restent ceux de la 3.5, sauf une ligne
  saisie décomposée, qui porte un trait d'union conditionnel ou qui garde une marque combinante (« Limites »).
- Ni le cœur, ni la base, ni le format ne changent. Aucun appel sortant : la police et la table sont des fichiers de
  l'application.
- Le dossier `licenses` des paquets compte un fichier de plus.

## Vérification

- Contre-lecture du 06/12 : les affirmations sur le code rejouées dans la branche principale (`web/package.json`,
  `web/vite.config.ts`, `web/src/globals.d.ts`, `outgoingCalls.test.ts`, `PublicationRulesTests.cs`,
  `build/components.mjs`, `build/licence-texts.mjs`, `jspdf.es.js`), et les caractères portés relus dans Inter et dans
  les faces réduites de la mesure M6, par des scripts en lecture seule gardés avec les pièces du lot 0.
- Au lot 3, depuis `web/` : `npx tsc -b` (les modules virtuels déclarés), `npx vitest run scripts/` (l'outil) et
  l'essai des paquets de la construction.
- `node build/third-party-notices.mjs --check` ; les essais d'architecture `ThirdPartyNoticesTests` et
  `PublicationRulesTests`.
- Les essais des PDF de la partie VI du plan ; l'essai réel dans deux lecteurs du marché, dont Edge.

**Précisée par la décision 154** (20/12/2026, 3.6, lot 3) : le point 5 s'y lit pour une liste de polices réduites (la propriété `locale.pdf_fonts`, de repli `none` : Inter seule, le reste dessiné ; le choix de la police par écriture, une candidate qui porte la ligne entière ne l'écrivant plus seule et un caractère commun prenant, caractère par caractère, la police du caractère d'une autre écriture qui le suit si elle le porte ; le balayage, la lecture et l'enregistrement des faces en tête de l'export, graisse par graisse ; la mesure, la coupe et l'alignement par tronçons), et les noms que le point 2 laissait au lot 3 y sont fixés (`web/scripts/fontSubset.ts`, `web/scripts/fontGlyphSplit.ts`, `REDUCED_FONTS`, `virtual:pdf-fonts`).
