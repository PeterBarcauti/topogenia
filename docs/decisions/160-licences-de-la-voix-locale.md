<!-- 160-licences-de-la-voix-locale.md -->
<!-- The licences of the components of the local voice shipped in the desktop packages (3.6, lot 12): two engines that link crates under MPL-2.0, the libraries of Visual C++ of Microsoft beside them, three voices under Creative Commons, the library of VOICEVOX and its ONNX Runtime under the terms of VOICEVOX; what is an exception to the rule of the permissive licences, the conditions the project owner keeps, why no library of a third party is in git, where the notices are written, how they are checked -->

# 160 - Les licences des composants de la voix locale

Statut : acceptée le 23/12/2026 (3.6, lot 12, tâche 12.7), complétée le même jour pour la bibliothèque VOICEVOX et
selon l'avis juridique et technique du lot 12 (`avis-adr-160.md`). Elle inscrit ce que le cadrage du lot 12 a retenu
(deux moteurs, trois voix, la bibliothèque VOICEVOX livrée pour les voix optionnelles de la vidéo) et ce que la revue
des licences a établi.

## Contexte

- Les paquets du mode Poste (ZIP portable et paquet du Store) livrent la voix locale de la présentation dans leur
  dossier `voice` : deux moteurs (`piper-plus-cli.exe`, `pocket-tts.exe`), quatre bibliothèques Microsoft Visual C++
  14.44 posées à côté d'eux (`vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll`, `msvcp140_1.dll`) et trois
  voix (japonaise, française, anglaise). Ils livrent aussi, dans `voice/voicevox`, la bibliothèque VOICEVOX
  (`voicevox_core.dll` 0.17.1 et `voicevox_onnxruntime.dll` 1.23.2 pour le processeur), qui lit les voix VOICEVOX Nemo
  de l'export vidéo, et dans `licenses` le fichier d'avis de son ONNX Runtime
  (`voicevox_onnxruntime-third-party-notices.html`). Le paquet du mode Serveur n'en livre aucun.
- Les données des voix VOICEVOX Nemo (le modèle `n0.vvm` et le dictionnaire d'Open JTalk) ne sont livrées par aucun
  paquet : la personne les dépose elle-même ; la bibliothèque n'est chargée qu'alors, quand une de ces voix est choisie
  pour une vidéo.
- Ce ne sont ni des paquets NuGet ni des paquets npm : aucun graphe de restauration ne les nomme. Leur liste est la
  table des empreintes de l'hôte (`VoiceFileTable.cs`, `VoicevoxNemoFiles.cs`), que la construction lit
  (`build/voice-files.mjs`).
- La règle des licences permissives (spécification 0.2) est vérifiée par `ThirdPartyNoticesTests` sur les lignes de
  `THIRD-PARTY-NOTICES.md`.

## Décision

1. **Chaque composant de la voix a sa ligne dans `THIRD-PARTY-NOTICES.md`**, écosystème « Voix », usage `livré`,
   dans la section « La voix locale ». `ThirdPartyNoticesTests` lit ces lignes comme celles des autres écosystèmes.
2. **Quatre exceptions à la règle des licences permissives**, comme les ADR 024 et 133 :
   - `piper-plus-cli.exe` et `pocket-tts.exe` : chaque moteur est sous licence MIT ; il lie, sans les modifier, des
     bibliothèques sous MPL-2.0 (4 dans le premier, 18 dans le second, nommées dans les avis avec leurs mentions de
     copyright). La MPL-2.0 est un copyleft par fichier : elle ne s'étend pas au reste du moteur, ni au produit, qui
     appelle les moteurs hors de son processus. Elle demande de dire où trouver le code source de ces bibliothèques :
     les avis le disent (les sources publiques, et l'archive `mpl-2.0-sources.zip` des 18 bibliothèques, publiée avec
     chaque version sur la page des versions du produit), avec le texte de la licence ;
   - `Microsoft.VC143.CRT` : les quatre bibliothèques de Microsoft, livrées telles que Visual Studio 2022 les donne à
     redistribuer (« code distribuable »), sans modification ; les avis citent les clauses qui le permettent ;
   - `voicevox_onnxruntime.dll` : ONNX Runtime de Microsoft (MIT) construit par VOICEVOX (scripts sous MIT), livré sous
     les conditions de VOICEVOX (`VOICEVOX ONNX Runtime 利用規約`), qui ne sont pas une licence de la liste SPDX. Elles
     permettent l'usage commercial et non commercial et la redistribution intégrée à une application (clause 2) ; elles
     demandent de suivre les conditions de la voix, de les faire suivre à qui reçoit l'audio, et un crédit : le dialogue
     de la vidéo affiche le rappel et les conditions de VOICEVOX Nemo, et la vidéo porte le crédit « VOICEVOX Nemo » à
     sa fin. Les avis reproduisent ces conditions, et le fichier d'avis de l'archive est livré dans `licenses`.
3. **`voicevox_core.dll` n'est pas une exception** : sa licence est MIT et BSD-3-Clause (le cœur, `open_jtalk-rs`,
   Open JTalk et MeCab liés en lui). Les six bibliothèques sous MPL-2.0 du `Cargo.lock` de son dépôt ne servent qu'à
   un outil de construction, aux essais de performance ou au programme de téléchargement séparé ; aucune n'est liée
   dans la bibliothèque livrée.
4. **Les trois voix sont sous licences permissives** de la règle (CC-BY-4.0, CC0-1.0) : aucune exception. Les avis
   disent pour chaque fichier sa source, son attribution, et qu'il n'est pas modifié.
5. **Aucune bibliothèque de tiers dans le dépôt des sources.** Les licences de Microsoft et de VOICEVOX permettent de
   distribuer ces bibliothèques dans l'application construite, pas de les publier une à une dans un arbre de sources
   public sous Apache-2.0. Comme les moteurs et les voix, les quatre bibliothèques Visual C++ et les deux fichiers de
   la bibliothèque VOICEVOX sont donnés à la construction dans le dossier `--voice` de `build/package.mjs` (`engines/`,
   `voicevox/`, `licenses/`, `packs/`), et contrôlés par leur taille et leur empreinte SHA-256 avant d'entrer dans un
   paquet. Le fichier `NOTICE` à la racine dit que les composants tiers de la voix restent sous leurs licences et
   conditions, jamais sous la licence Apache-2.0 du produit.
6. **Les avis et les textes des licences** sont dans `build/voice/NOTICES.md`, en anglais, tels que la revue des
   licences les a établis (seconde version ; la bibliothèque VOICEVOX en partie 1.7, les données du pack, non livrées,
   en partie 2) ; `build/third-party-notices.mjs` les écrit à la fin de `THIRD-PARTY-NOTICES.md`. Les avis de copyright
   et les textes des licences des 713 bibliothèques Rust liées dans `pocket-tts.exe`, `piper-plus-cli.exe` et
   `voicevox_core.dll`, établis par la revue depuis les trois `Cargo.lock` et leurs sources vérifiées, sont livrés dans
   `licenses/voice-rust-crates-notices.txt` des paquets Poste et Store : donnés à la construction dans `licenses/` du
   dossier `--voice`, contrôlés par leur empreinte (`VoiceFileTable.PackageNotices`), jamais dans git.
7. **L'inventaire des composants** (`sbom.cdx.json`) des modes Poste et Store nomme ces composants avec l'empreinte
   SHA-256 de chacun de leurs fichiers ; celui du mode Serveur n'en nomme aucun.

## Conditions à tenir par le porteur du projet

Pour les quatre bibliothèques Visual C++ (licence de Visual Studio 2022, § 4 « Distributable Code », et `REDIST.txt`),
comme l'ADR 133 pour le SDK Windows :

1. détenir une licence de Visual Studio 2022 valide qui donne le droit de redistribuer ce code (l'édition Community
   dans ses seuils d'éligibilité, sinon Professional ou Enterprise) ;
2. livrer les bibliothèques « retail » telles que Microsoft les signe, sans modification ni nouvelle signature, et
   aucune bibliothèque de débogage (garanti par la table des empreintes et par `build/package.mjs`, qui ne signe que
   l'exécutable de l'hôte et le paquet du Store) ;
3. ne les distribuer qu'au sein de l'application construite pour Windows, qui y ajoute une fonction principale ;
4. faire accepter aux utilisateurs des conditions qui protègent ce code au moins autant que la licence de Visual
   Studio (exclusion de garantie, limitation de responsabilité, aucune licence libre sur ces bibliothèques), et ne les
   soumettre à aucune licence exclue ni à la licence Apache-2.0 du produit ;
5. garder la mention de copyright de Microsoft et les conditions applicables dans `NOTICE` et `THIRD-PARTY-NOTICES.md`.

Pour les bibliothèques sous MPL-2.0 : joindre à chaque version publiée, sur la page des versions du produit, l'archive
`mpl-2.0-sources.zip` des 18 archives `.crate` non modifiées, vérifiées par leur empreinte contre les `Cargo.lock` des
deux moteurs (établie par la revue : 462 675 octets, SHA-256
`770ba1d1f65f46e77ddb7a4554a83e0dee054dd1289993a8c53d2e8fd24b4dec`). Elle n'entre ni dans git ni dans un paquet.

## Écarté

| Voie | Pour | Contre |
|---|---|---|
| Un fichier d'avis à part, livré seulement dans les paquets du mode Poste | Rien de la voix dans le paquet Serveur | Deux fichiers à tenir, et le dépôt public n'aurait pas les avis à sa racine ; le fichier commun dit déjà ce qui n'est jamais livré |
| Des lignes hors de la règle (un autre tableau, que l'essai ne lit pas) | Aucune exception à écrire | La règle ne verrait pas ces composants |
| Garder les bibliothèques Visual C++ dans `build/voice` du dépôt | La construction les trouve sans dossier donné | Leur licence ne permet pas de les publier hors de l'application construite |
| Laisser la bibliothèque VOICEVOX à déposer avec le pack | Rien de VOICEVOX dans les paquets | La personne devrait trouver et poser deux bibliothèques natives elle-même ; la clause 2 des conditions permet de les intégrer |

## Limites

- Le fichier `voice-rust-crates-notices.txt` est établi par la revue, hors de la construction : une nouvelle version
  d'un moteur ou de la bibliothèque VOICEVOX demande de le refaire, et son empreinte dans `VoiceFileTable.cs`.
- L'archive `mpl-2.0-sources.zip` n'est pas fabriquée par la construction : elle est un geste de publication.

## Vérification

- `ThirdPartyNoticesTests` : la règle sur les lignes « Voix », les quatre exceptions, le fichier égal à celui du
  générateur.
- `build/voice-components.test.mjs` : chaque fichier des tables de l'hôte appartient à un composant, chaque
  composant a sa ligne, son entrée et ses parties dans les avis ; les données du pack VOICEVOX Nemo dites non livrées
  et dans aucune ligne ; rien dans le mode Serveur ; l'inventaire des modes Poste et Store porte les empreintes.
- `build/voice-files.test.mjs` : aucune bibliothèque ni aucun exécutable de tiers suivi par git ; la voix entière,
  bibliothèque VOICEVOX et avis compris, dans les paquets du mode Poste et rien dans le paquet Serveur.
