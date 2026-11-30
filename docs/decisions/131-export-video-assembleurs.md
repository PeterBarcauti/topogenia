<!-- 131-export-video-assembleurs.md -->
<!-- Presentation video export (3.5, lot 8): WebCodecs 24 fps silent video with burned-in subtitles, permanent classification and companion WebVTT; container assembly isolated behind `createVideoMuxer` with two handwritten zero-dependency assemblers (`Mp4Muxer` and `WebmMuxer`) returning chunk lists without concatenation, proven frame-exact by ffmpeg/ffprobe up to 30 minutes -->

# 131 - L'export vidéo de la présentation et ses deux assembleurs

Statut : acceptée le 29/11/2026 (3.5, lot 8). Prolonge les ADR 014 (aucun appel réseau sortant), 066 (les exports de la
carte, classification imprimée sur chaque export), 073 (SBOM et maîtrise des composants tiers), 097 (le mode
présentateur) et 099 (les commentaires de présentation des étapes et des flèches). Exigence S-4.1-08 : permettre à tout
membre d'enregistrer le récit d'une carte sous la forme d'une vidéo lisible hors de l'application, sans son, avec ses
sous-titres et sa mention de classification.

## Décision

1. **Un film muet à cadence fixe, fidèle à la scène et lisible partout.** L'export produit dans le navigateur, sans
   aucun appel serveur ni service externe (ADR 014), une vidéo muette à 24 images par seconde en 1920 × 1080 (2,5 Mbit/s
   nominaux) ou 1280 × 720 (1,5 Mbit/s nominaux), accompagnée d'un fichier de sous-titres WebVTT (`.vtt`) portant les
   mêmes répliques horodatées et la mention de classification en bloc `NOTE`. Les sous-titres sont toujours incrustés
   dans l'image dès qu'une phrase est dite, même si les sous-titres étaient masqués à l'écran. La mention de
   classification du projet est lue avant la première image et dessinée en haut à droite sur chaque image composée (un
   échec de lecture du projet interrompt l'export plutôt que d'omettre la mention). Toutes les couleurs sont lues une
   seule fois au départ dans les jetons CSS de `tokens.css`, sans littéral de couleur en dehors de la charte.
2. **Une interface unique devant l'assemblage des conteneurs.** Le pipeline d'encodage (`videoExporter.ts`) ne connaît
   que le contrat `VideoMuxer` (`open`, `addSample`, `finalize`) et l'unique point d'instanciation `createVideoMuxer`
   (`videoCodecs.ts`). La négociation interroge `VideoEncoder.isConfigSupported` pour choisir H.264 (`avc1`, format AVC
   préfixé par longueur) dans un conteneur MP4 par défaut (matériel puis logiciel), ou bascule explicitement vers VP9 /
   VP8 dans un conteneur WebM avec avertissement préalable lorsque H.264 n'est pas disponible sur le poste. Sans
   `VideoEncoder`, l'entrée du menu est désactivée avec explication et la boîte refuse proprement.
3. **Deux assembleurs écrits à la main, sans bibliothèque tierce.** Derrière `createVideoMuxer`, deux assembleurs courts
   et autonomes produisent les conteneurs sans ajouter aucun paquet à `package.json` ni à la SBOM (ADR 073) :
   - `Mp4Muxer` (`mp4Muxer.ts`) écrit un fichier ISO BMFF à démarrage immédiat (`ftyp`, `moov` avant `mdat`, base de
     temps 90 000 Hz, configuration `avcC` exigée de l'encodeur, espace de couleur `colr` `nclx` lu de
     `decoderConfig.colorSpace` avec repli BT.709, tables `stts` compactée, `ctts` signée si l'ordre d'affichage diffère
     de l'ordre de décodage, `stss`, `stsc`, `stsz` et décalages exacts `stco` ou `co64`).
   - `WebmMuxer` (`webmMuxer.ts`) écrit un flux EBML WebM v4 (`Info` en millisecondes, `Tracks` `V_VP9` ou `V_VP8`,
     `SeekHead` en tête du `Segment` annonçant `Info`, `Tracks` et `Cues` pour un saut direct sans lecture linéaire,
     groupes `Cluster` ouverts sur chaque image clé et bornés sous 30 s pour que les décalages `SimpleBlock` tiennent en
     16 bits signés, et index `Cues` complet).
4. **Assemblage final en liste de morceaux, sans recopie globale.** `finalize()` rend la liste ordonnée des morceaux
   binaires (`Uint8Array<ArrayBuffer>[]` : boîtes d'en-tête puis échantillons encodés) passée directement au
   constructeur de `Blob`, et vide aussitôt la liste interne des échantillons. Aucun tableau géant de la taille du
   fichier n'est alloué à la fin de l'export.
5. **Bornes de durée, de texte et de mémoire vive.**
   - Plafond de durée : la durée estimée est calculée à l'ouverture de la boîte et à chaque changement d'un réglage
     (sans boucle de rendu) ; au-delà de 30 minutes (43 200 images), le bouton d'export est désactivé et `videoExporter`
     refuse avant d'encoder la première image.
   - Bornage des textes : les descriptions d'irritants sont tronquées proprement à 240 caractères (`truncatePainText`)
     pour le script vidéo afin qu'une note longue ne fige pas un arrêt pendant plusieurs minutes ; dans le `.vtt`, `-->`
     est remplacé et `&` ainsi que `<` sont échappés (`&amp;`, `&lt;`) pour qu'aucun libellé métier ne soit mangé comme
     balise WebVTT.
   - Mémoire de rendu bornée : une seule `ImageBitmap` de scène vit à la fois (côté plafonné à 8 192 px, fermée au
     changement de scène et en bloc `finally`), chaque `VideoFrame` est fermée immédiatement après `encode()` en bloc
     `finally`, les images identiques sur un arrêt fixe ne sont pas redessinées (`redrawKey`), et la boucle attend dès
     que `encodeQueueSize > 5`.

## Écarté

- **Une bibliothèque tierce d'assemblage MP4 ou WebM (`mp4-muxer`, `webm-muxer`, `mediabunny`)** : ajoute un composant
  tiers servi dans le navigateur à qualifier, suivre et déclarer dans la SBOM (ADR 073), alors que le sous-ensemble
  strictement requis (une piste vidéo muette à cadence fixe, sans audio ni pistes multiples) tient en moins de 300 lignes
  par conteneur derrière `createVideoMuxer`.
- **`MediaRecorder`** : cadence variable, pas de maîtrise image par image de l'horloge ni des images clés, débit et
  conteneur variables selon le navigateur, et durée réelle imposée à l'attente de l'utilisateur.
- **Un encodage côté serveur (`ffmpeg` sur l'hôte)** : alourdit la distribution binaire, ouvre une surface d'exécution
  sur le serveur et contredit le principe d'une présentation purement côté interface (ADR 097).

## Conséquences

- Aucune dépendance ajoutée à `package.json`, `served-packages.json`, `THIRD-PARTY-NOTICES.md` ni à la SBOM.
- Si un besoin futur (piste audio des voix enregistrées, nouveau codec) dépassait ce sous-ensemble, seul
  `createVideoMuxer` changerait derrière l'interface `VideoMuxer`, sans toucher au calcul du récit, au compositeur
  2D ni à la boîte de dialogue.
- Sur les postes dépourvus de H.264 dans WebCodecs, l'utilisateur est prévenu avant le lancement que le fichier sera
  produit en `.webm`.

## Vérification

- Décodage réel en relecture sur flux encodés par `ffmpeg` (H.264 High en MP4 et VP9 en WebM) relus par `ffprobe` et
  décodés avec `ffmpeg -xerror` : 240 images sur 240 décodées à l'identique de la source (empreintes MD5 identiques),
  cadence exacte 24/1, images clés aux bonnes secondes, et validité prouvée jusqu'au plafond de 30 minutes (43 200
  images, 1 800,000 s, saut direct à 1 500 s).
- Essais unitaires et d'intégration (`videoMuxers.test.ts`, `videoTimeline.test.ts`, `VideoExport.test.tsx`) : lecture
  récursive complète des boîtes MP4 et des éléments EBML WebM (`SeekHead` et `Cues` compris), échappement WebVTT sur
  textes hostiles (`<`, `&`, `-->`), régulation de la file d'encodage, fermeture systématique de `VideoFrame` et
  d'`ImageBitmap` y compris sur erreur ou annulation, absence de boucle de calcul de la durée estimée, respect du plafond
  de 30 minutes et présence de la classification sur chaque image dessinée.
