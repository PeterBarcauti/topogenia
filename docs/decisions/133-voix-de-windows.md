<!-- 133-voix-de-windows.md -->
<!-- The voice of a sentence of the presentation read by the synthesis of Windows (3.5, lot 13): the target of Windows for the host and the projects that reference it, the projection of WinRT Microsoft.Windows.SDK.NET shipped, the binding isolated in one class of the desktop mode; the ways set aside, with their measures -->

# 133 - La voix de Windows pour la vidéo de la présentation

Statut : acceptée le 29/11/2026 (3.5, lot 13, tâche V1). Elle tient deux choix :

- celui du porteur du projet : les voix installées sous Windows, et non le service des voix en ligne d'Edge ;
- celui du chef d'orchestre : la projection complète de Microsoft.

## Contexte

- La vidéo de la présentation est muette. La voix de la présentation est la synthèse du navigateur (`speechSynthesis`),
  qui ne rend aucun flux de son à la page.
- Les voix locales que le navigateur propose sont celles de `Windows.Media.SpeechSynthesis`. Vérifié sous Windows 11 :
  Edge liste exactement les six voix de `SpeechSynthesizer.AllVoices` (Hortense, Julie, Paul, David, Mark, Zira). Le nom
  de chacune est sa `Description` WinRT, par exemple « Microsoft Hortense - French (France) ».
- La synthèse rend un WAV : PCM, mono, 16 000 Hz, 16 bits. Pour une phrase de 116 caractères à vitesse 1 :
  304 366 octets, 9,51 s, obtenus en 0,2 s.
- WinRT n'est accessible depuis .NET 10 que par un cadre de cible Windows et sa projection.

## Décision

1. **Le cadre de cible.**
   - `net10.0-windows10.0.19041.0` pour `Topogenia.Host` et pour les trois projets qui le référencent
     (`Topogenia.Host.Tests`, `Topogenia.EndToEnd.Host`, `Topogenia.Architecture.Tests`).
   - Il est écrit une seule fois, dans `Directory.Build.props`, avec `SupportedOSPlatformVersion` 10.0.17763.0 : la
     version minimale que déclare le paquet du Store.
   - Tous les autres projets gardent `net10.0`. Le mode Serveur n'y perd rien : il est « Windows Server seulement »
     (`docs/exploitation-serveur.md`).
2. **La dépendance nouvelle : la projection WinRT `Microsoft.Windows.SDK.NET.Ref` 10.0.19041.57.** Le SDK la restaure
   depuis nuget.org pour ce cadre de cible et copie dans la sortie ses deux assemblages :
   - `Microsoft.Windows.SDK.NET.dll` (24 877 600 octets) ;
   - `WinRT.Runtime.dll` (528 944 octets).

   **Sa licence** est celle du SDK de Windows, celle du « code distribuable ». C'est une exception à la règle des
   licences permissives (spécification 0.2), comme l'ADR 024. Le texte est relevé le 29/11/2026 à l'adresse que nomme
   son paquet, `https://aka.ms/WinSDKLicenseURL` (un RTF, SHA-256
   `dd07eb178e00c6bba4148457fc00ff77cd4887eb521d504186fe59c9ec8bbe62`), et écrit en texte dans
   `build/licences/Windows-SDK.txt`.
3. **L'isolement.**
   - Une seule classe, `src/Topogenia.Host/Speech/WindowsSpeechSynthesis.cs`, derrière le port `ISpeechSynthesis`.
     C'est le seul fichier du code livré qui emploie les espaces de noms de WinRT (`Windows.Foundation`,
     `Windows.Media.SpeechSynthesis`, `Windows.Storage.Streams` pour le flux du WAV), admis pour lui seul par
     `FrameworkRulesTests`.
   - Elle n'est enregistrée qu'en mode Poste (`DesktopServices`), derrière
     `OperatingSystem.IsWindowsVersionAtLeast(10, 0, 16299)` (la vitesse, `SpeakingRate`, date de Windows 10 1709).
   - Le mode Serveur n'enregistre ni la synthèse ni sa porte : la route y répond `503 VOIX_INDISPONIBLE`.
   - **Rien ne sort du poste** : le moteur tourne dans le processus, et le texte lui est donné en texte, jamais en SSML.
4. **La route.** `POST /api/maps/{id}/speech` (`{ text, voice, rate }`), selon le contrat 3.1 du cadrage du lot 13
   révisé :
   - `200` en `audio/wav` avec `X-Speech-Duration-Ms` ;
   - `404 VOIX_INTROUVABLE` pour une voix non installée ;
   - `503 VOIX_INDISPONIBLE` en mode Serveur, ou quand la synthèse échoue ou dépasse sa borne (30 secondes plus
     45 millisecondes par caractère du texte, 120 secondes au plus, depuis le lot 12 de la 3.6) ;
   - les droits sont ceux de la lecture des commentaires de présentation.

## Voies écartées

| Voie | Pour | Contre |
|---|---|---|
| Service des voix en ligne d'Edge (comme l'outil libre `edge-tts`) | les voix « Natural » | écarté par le porteur : non documenté, le texte sort du poste |
| SAPI (`System.Speech`) | pas de cadre de cible Windows | ne voit que trois voix « Desktop », pas celles du navigateur ; un paquet de plus |
| Projection réduite générée par CsWinRT (`Microsoft.Windows.CsWinRT` 2.2.0, essayée) | sur `net10.0`, sans cadre de cible Windows ; ne livrerait que `WinRT.Runtime.dll` (0,5 Mo) et le code généré | voir ci-dessous |
| Interopérabilité écrite à la main | environ 0 Mo | environ 300 lignes de code natif ajoutées aux listes exactes des essais d'architecture, une relecture de sécurité |

La projection réduite a deux défauts :

- **la fermeture des dépendances se fait type par type** : le flux de la synthèse tire `TimedMetadataTrack`
  (`Windows.Media.Core`, `Playback`), les flux tirent `Windows.Storage` et `Windows.System`, et des espaces de noms
  entiers tirent presque tout le SDK ;
- **le code généré est non sûr** (`AllowUnsafeBlocks`, pointeurs de fonction, `ComWrappers`) : il faudrait une
  exception aux règles du code natif, à tenir à chaque version du SDK.

L'interopérabilité à la main passerait par `RoActivateInstance`, les chaînes de WinRT, les interfaces COM de la synthèse
et `CreateStreamOverRandomAccessStream`.

Ces deux dernières voies feraient gagner environ 6 Mo compressés, au prix de code non sûr et d'une exception aux règles.
La projection complète est la voie standard de Microsoft, la plus sûre et la plus simple à maintenir.

## Conséquences

- **Le poids.**

  | Livrable | Ajout |
  |---|---|
  | `Topogenia.exe` (mode Poste : exécutable unique, autonome, ni réduit ni compressé) | 25,4 Mo décompressés |
  | ZIP et MSIX | 6,6 Mo compressés (Deflate 9), environ 9 % |
  | Dossier du mode Serveur | deux fichiers de plus |

- **La construction et les composants.**
  - `build/package.mjs` lit le cadre de cible de l'hôte par MSBuild : c'est le dossier `obj/Release/<cible>/win-x64` du
    `deps.json` du mode Poste.
  - `build/components.mjs` lit les paquets du SDK que la cible restaure (`downloadDependencies`) et dont la construction
    copie les assemblages.
  - `THIRD-PARTY-NOTICES.md` porte la projection comme composant livré, avec son texte de licence. La SBOM la nomme depuis
    le `deps.json` (paquet d'exécution).
  - Les fichiers de verrouillage des quatre projets prennent la clé du nouveau cadre de cible.
- **Les obligations de la licence du SDK pour le code distribuable, à connaître du porteur du projet** (le produit est
  sous Apache-2.0) :
  - afficher sa mention de copyright ;
  - faire accepter par les distributeurs et les utilisateurs des conditions qui le protègent au moins autant ;
  - ne le soumettre à aucune licence exclue (copyleft) ;
  - ne le distribuer que pour Windows.
- **Les essais.**
  - `Topogenia.Host.Tests.Speech` emploie une fausse synthèse, et `WindowsSpeechTests` la vraie : Hortense, en-tête du
    WAV, durée, vitesse ; ces essais sont sautés sans Hortense ou avant Windows 10 1709.
  - `ConfigurationRulesTests` vérifie le cadre de cible des quatre projets et le plancher du Store.
  - `FrameworkRulesTests` vérifie que les espaces de noms de WinRT ne servent que dans la liaison.
  - `ThirdPartyNoticesTests` tient l'exception de licence.

## Vérification

- `node build/third-party-notices.mjs --check`
- `dotnet test tests/Topogenia.Host.Tests --filter "FullyQualifiedName~Topogenia.Host.Tests.Speech"`
- `dotnet test tests/Topogenia.Architecture.Tests`
