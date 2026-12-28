<!-- 128-formats-3-5.md -->
<!-- The formats of the 3.5 in the code (lot 3): the removal of the dropped characters located by the 2.5 schema in every version written, the canonical writing as a lone surrogate refused before the engine then the engine then Normalize, the frozen content of a milestone kept one document per row and marked on what is kept, the port IFrozenContents and its four members, the assistant kept on 1.5 and 2.4 with its own copies, the guard of milestones.json, the content fingerprint of a package, a written package always readable again -->

# 128 - Les formats de la 3.5 dans le code

Statut : acceptée le 28/11/2026 (3.5, lot 3, tâche T00), écrite avant le code, mise d'accord le même jour avec
l'arbitrage du port des jalons (lots 2 et 3), qui l'emporte pour la forme du port et du contenu rangé. Dit où vivent,
dans le code, les règles que le format arrêté de la 3.5 fixe. Prolonge les ADR 118 (le référentiel des règles), 120 (les jalons), 122 (les
caractères retirés), 124 (l'écriture canonique), 051 et 053 (le paquet et sa montée de version). **Le format fait foi** :
le dossier du format arrêté de la 3.5 (`LISEZMOI.md`, cité ici par section et par ligne ; ses schémas et son vecteur
entrent dans `schemas\` au lot 3). Cette décision ne recopie pas le format ; elle dit quel fichier porte chaque règle,
et pourquoi là.

## Contexte

- Cinq endroits du code de la 3.4 rendraient la 3.5 fausse s'ils restaient tels quels : l'écriture canonique passe par
  l'encodeur relâché du moteur (`Interchange\Json\CanonicalJson.cs:26`) et son commentaire dit le contraire du format
  (`:14-15`) ; l'écrivain du paquet écrit les textes tels qu'il les reçoit (`Packages\PackageWriter.cs:114`) ; les
  constantes de l'assistant suivent les versions courantes (`Assistant\AssistantInstructions.cs:29`, `:32`, et l'essai
  `tests\Topogenia.Host.Tests\Assistant\AssistantExchangeConnectorTests.cs:341`) ; l'export ne rend que des octets
  (`Application\Ports\IPackageExporter.cs:47`) ; les bornes de lecture ne sont connues que du lecteur
  (`Packages\PackageReader.cs:22-25`).
- L'application ne voit jamais le format (`IPackageExporter.cs:37-40`) ; le cœur ne lit pas de JSON hors d'un fichier et
  ne calcule aucune empreinte (ADR 120, point 3).
- Les ports existants ont des doublures dans les essais de l'application (`PackageExportTests.cs:23`,
  `PackageImportTests.cs:24-25`, `PmapExchangeTests.cs:32`, `PreviewCollectionQueryTests.cs:36`) : un membre abstrait
  ajouté à l'un d'eux casserait ces essais.
- Le moteur écrit un demi-substitut isolé sous la forme `\uFFFD` (`tests\Topogenia.Domain.Tests\Values\CanonicalTextEngineTests.cs:29-37` (non publié)) :
  après lui, le défaut ne se voit plus.

## Décision

1. **Le retrait des caractères refusés : localisé par le schéma 2.5, appliqué à toute version écrite et à la
   conversion.**
   - Un **texte vivant** est ce que le schéma `topogenia-package-2.5` décrit par `#/$defs/text`, directement ou par
     `text60` à `text20000` (qui l'emploient par `allOf` ; 11 références directes, vérifié). `SchemaValidator.Locate`
     (T03) rend les places de ces chaînes, propriété obligatoire ou non ; `Json\LiveTexts.cs` (T06, nouveau) leur
     applique `TextRules.Clean` (`Domain\Values\TextRules.cs:34`) puis les contrôles de `TextRules`, et relit une adresse
     de document (`location`, un `text1000`) par `DocumentLocation.Parse` (`Domain\Values\DocumentLocation.cs:47`).
     Texte obligatoire vidé, balise dévoilée, adresse devenue invalide : rien n'est écrit, le champ est nommé
     (`CHAMP_OBLIGATOIRE`, `TEXTE_HTML_INTERDIT`, `ADRESSE_INVALIDE`) ; texte facultatif vidé : la propriété est retirée
     (format 2.5, l. 318-338).
   - Ne sont pas des textes vivants, et ne sont pas touchés : le login, la forme figée d'une version (`versions[].content`,
     chaîne libre du schéma), les textes d'une règle (`ruleLine`, `ruleLongText`), les codes et les langues.
   - **Où** : dans `PackageWriter.Entries`, juste avant `CanonicalJson.Write` (`PackageWriter.cs:114`), **pour toute
     version écrite, de 2.1 à 2.5** (format 2.5, l. 326-330) : les entrées sont les mêmes documents quelle que soit la
     version annoncée, et les définitions 2.5 acceptent les entrées de toute version (le format ne fait qu'ajouter,
     format 4, l. 620-622 et 647-648). Le contenu figé d'un jalon et la description donnée à l'assistant passent par ce
     chemin. À la conversion, `Packages\Package24To25.cs` (T06) applique la même fonction avant la validation contre
     2.5 ; un refus est `PAQUET_INVALIDE`, raison `values`, avec les champs.
   - **Le `.pmap`** : son schéma n'est pas embarqué (`Topogenia.Interchange.csproj:17` n'embarque que
     `*-package-*`) ; `Pmap\PmapWriter.cs` (T13) passe chaque texte vivant par `TextRules.Optional(texte, champ,
     int.MaxValue)`, et une adresse par `DocumentLocation.Parse`, dans toute version écrite (1.2 à 1.6).
   - Raisons : la conversion n'a que du JSON et il lui faut la liste des textes ; tenue à la main, elle serait une
     seconde source du même fait, et le schéma 2.5 est arrêté. Le retrait vaut pour toute version parce qu'un 2.4 écrit
     depuis une base de la 3.4 mise à jour porterait sinon un caractère que la conversion retire à la réouverture. L'ADR
     122 (point 6) ne nommait que 2.5 et 1.6 : l'arbitrage du format, postérieur, l'étend, et cette décision le suit.
2. **L'écriture canonique : un demi-substitut refusé avant le moteur, puis le moteur, puis `CanonicalText.Normalize`.**
   `CanonicalJson.Write` (`CanonicalJson.cs:30-38`, T04) garde le moteur pour la structure, l'ordre des clés et les
   nombres (ADR 124, points 3 et 4) et rend `Normalize` de ce qu'il écrit. Avant le moteur, chaque chaîne de l'arbre
   (nom de propriété compris) est contrôlée : un demi-substitut isolé lève `FormatException`, celle de
   `CanonicalText.Escape` (`Domain\Values\CanonicalText.cs:43-50`). Le commentaire de tête (`CanonicalJson.cs:11-18`)
   est récrit selon la table. `PmapWriter`, qui a son propre écrivain (`PmapWriter.cs:25`, `:32`), rend lui aussi
   `Normalize` de ce qu'il écrit (T13), comme l'ADR 124 le demande ; le format ne soumet pas un `.pmap` à l'écriture
   canonique pour sa lecture (format 3.1, l. 438-439), mais ses octets ne dépendent plus du moteur. Raison du contrôle
   avant le moteur : le moteur remplace le demi-substitut par `\uFFFD`, que `Normalize` lit comme un vrai `U+FFFD` ;
   la consigne 3.05 (aucun demi-substitut écrit, format 3.3, l. 501-502) ne tiendrait pas par `Normalize` seul.
3. **Le contenu rangé document par document, la marque calculée sur ce qui est rangé.** Contrat arrêté par
   l'arbitrage du port des jalons (lot 2, partie D, et lot 3 ; ses sections 1, 2.4 et 3.1), suivi ici.
   - **Le contenu figé** est fait par la même fonction que les entrées de `PackageWriter.Entries`, sans les personnes,
     sans jalon, sans `baselineProject`, avec les commentaires et les voix que l'application donne : il passe donc par
     les points 1 et 2. Ses documents sont, dans l'ordre du format, `project`, `maps`, `sheets`, `documents`,
     `painpoints`, `translations`, puis `rules` seulement avec un référentiel (format 2.3, l. 197-216 ; les six premiers
     sont obligatoires dans le schéma, `$defs/milestoneContent`).
   - **Le contenu rangé est une ligne par document** : le texte exact de l'écriture canonique de son entrée, à la marge,
     fin de ligne finale comprise, écrit une fois à la pose, **jamais récrit** (format 2.3, l. 237-241). Sa version est
     toujours celle du format courant, `PackageFormat.Version` (`"2.5"`), même quand il n'emploie rien de la 2.5
     (l. 194). La façon de le ranger en base (table, colonnes, ordre rendu) est décidée par la partie D du lot 2 ; cette
     décision n'en dit que la forme.
   - **La marque, `IFrozenContents.Mark`**, se calcule sur les textes rangés seuls, **sans lire leur JSON** :
     `ContentMark.Sha256` est le SHA-256 du texte fait, pour chaque document dans l'ordre du format, de la ligne
     `nom.json`, une espace, le SHA-256 des octets UTF-8 du document, LF (format 2.3, l. 223-227) ; `ContentMark.Bytes`
     est la somme de ces octets (l. 243-245), c'est-à-dire exactement ce qui est rangé. Les documents peuvent venir dans
     n'importe quel ordre : `Mark` les range. Un nom inconnu ou répété, un document obligatoire absent, un texte vide ou
     qui ne s'encode pas refusent (`PAQUET_INVALIDE`, raison `hash`, entrée `milestones.json`) ; une version de format
     plus récente que celles du lecteur, `PAQUET_TROP_RECENT`.
   - **À la lecture d'un paquet** (`Packages\PackageBuild.Milestones.cs`, T09) : chaque document de `content` est récrit
     à la marge selon la section 3 du format, sans changer une valeur (les nombres gardent leurs caractères, la forme
     figée d'une version est une chaîne prise telle qu'elle est), seule récriture que le format prévoit
     (l. 227-228) ; sa marque est comparée à `contentSha256`, fausse elle refuse le paquet. Ces octets vérifiés sont
     ceux que l'import range (`RebuiltPackage.MilestoneContents`), et l'en-tête rebâti porte la même marque : un jalon
     importé ressort à l'export suivant avec la même empreinte et les mêmes documents.
   - Fichiers : `Packages\ContentMarks.cs` (T08, nouveau : `Mark` et l'empreinte de contenu d'un paquet),
     `Packages\FrozenContentFormat.cs` (T08 pour `Freeze` et `Mark`, T09 pour `Read` et `Thaw`),
     `Packages\MilestoneEntries.cs` (T08), `Packages\PackageBuild.Milestones.cs` (T09).
   - Raisons : l'empreinte et la taille se vérifient sur ce qui est rangé, à l'octet, sans récriture
     (`Domain\Model\MilestoneRecords.cs:11-13`, `Domain\Milestones\MilestoneRules.cs:12-14` et `:39-40` ; format 3.6,
     l. 584 ; consigne 3.09) : un moteur, une table Unicode ou un `Normalize` plus récents ne peuvent ni fausser une
     empreinte rangée ni changer `ContentBytes`. Un jalon est un paquet dans le paquet (format 2.3, l. 254-256) : aucune
     sérialisation nouvelle. La taille dans l'en-tête permet au cœur de tenir le volume sans lire le contenu
     (`MilestoneRules.cs:40`, `Domain\Projects\ImportedRecords.cs:388`).
   - Ce que devient la remarque de la première version de cette décision sur l'ADR 120 (point 7, « les octets que la
     base range ») : **elle tombe**. Elle ne valait que contre un texte rangé unique, plus long que la somme des
     documents ; rangé document par document, ce que la base range est exactement la somme que le format compte, et le
     point 7 de l'ADR 120 se lit à la lettre. Seule la phrase des conséquences de l'ADR 120 sur la table du contenu
     (`120-jalons-d-un-projet.md:180-181`, « version du format, texte ») est à réviser, par la partie D.
4. **Le port `IFrozenContents`, quatre membres.** `src\Topogenia.Application\Ports\IFrozenContents.cs` (T01, nouveau),
   au contrat de l'arbitrage (section 2.1), qui fait foi pour sa forme exacte :
   - `FrozenContent(string FormatVersion, IReadOnlyList<PackageText> Documents)`, **sans marque** ; un document est un
     `PackageText` (le chemin de l'entrée et son texte, `IPackageExporter.cs:34-35`) ;
   - `Freeze(FreezeRequest)` : l'espace de travail, les commentaires et les voix, jamais un login ni une heure d'export ;
     rend les documents du point 3 ; ne lit aucun en-tête de jalon et ne tient aucune borne (le cœur le fait) ;
   - `Mark(FrozenContent)` : la marque du point 3, sans lire de JSON ;
   - `Read(FrozenContent, ContentMark)` : la marque d'abord, avant toute lecture du JSON ; puis chaque document lu comme
     l'entrée de sa version (JSON strict avant `Normalize`, consigne 3.07), converti en mémoire s'il est plus ancien
     (format 2.3, l. 237-241), tout login refusé (raison `login`), la langue d'origine jamais contrôlée ; rend un paquet
     lu (`IReadPackage`) que `IPackageImporter` rebâtit comme un import, pour « ouvrir ce jalon en nouveau projet » ;
   - `Thaw(FrozenContent, ContentMark, OperationContext)` : `Read`, puis la reconstruction en mémoire sous des
     identifiants neufs, rien d'écrit ; rend `ThawedContent` (l'espace de travail, les commentaires, les voix), pour
     comparer.
   Les contenus voyagent sous un seul nom, `MilestoneContents`, dictionnaire de l'identifiant d'un en-tête vers son
   `FrozenContent` : dans `PackageRequest` (nul = sans jalons) et dans `RebuiltPackage` (vide par défaut).
   L'implémentation est `Packages\FrozenContentFormat.cs` ; son inscription dans
   `src\Topogenia.Host\Composition\HostServices.cs` est de la partie D du lot 2. Raisons : seul Interchange lit et écrit
   le format, et le cœur ne sait pas calculer une marque ; `Mark` est un membre du port pour que l'application vérifie ce
   qu'elle a rangé avant de l'exporter et pose un jalon avec la marque de ce qui sera rangé ; `Thaw` ne rebâtit jamais un
   contenu non vérifié contre sa marque ; un port neuf plutôt que des membres abstraits sur les ports existants et leurs
   doublures ; ailleurs, des membres facultatifs seulement (propriétés `init`, membres d'interface à valeur par défaut :
   `PackageCounts.Rules` et `.Milestones`, `IPmapDocument.RuleCount`, `IReadPackage.ContentSha256`,
   `IPackageExporter.WriteWithFingerprint`).
5. **L'assistant reste en `.pmap` 1.5 et en paquet 2.4, sur ses propres copies des documents.**
   `AssistantInstructions.PackageVersion` et `PmapVersion` (`AssistantInstructions.cs:29`, `:32`, T15) valent
   `PackageFormat.VersionWithoutRules` (`"2.4"`, T05) et `PmapFormat.VersionWithoutRules` (`"1.5"`, T11).
   `FormatFiles` (`:38-42`) nomme les copies `src\Topogenia.Assistant\Formats\format-pmap-1.5.md`,
   `format-topogenia-2.4.md` et `PMAP_GUIDE_IA-1.5.md`, faites par T02 sur les documents tels qu'ils sont, avant que
   D1, D2 et D5 les passent en 1.6 et 2.5, et embarquées par `Topogenia.Assistant.csproj` (qui embarque aujourd'hui
   `docs\format-*.md` et `schemas\*.schema.json`, `:10`) ; T15 corrige dans la copie 1.5 la phrase fausse de
   `docs\format-pmap.md:239`. Les schémas `pmap-1.5` et `topogenia-package-2.4` restent dans `schemas\` (chaque
   version garde son schéma, format 4, règle 5). `PackageExporter.Describe` (`PackageExporter.cs:34-42`, T15) retire
   `rules.json`, `milestones.json` et `sheets[].rules`, et passe chaque forme figée par `SheetJson.WithoutRules`
   (`Domain\Sheets\SheetJson.cs:86`) ; le `.pmap` donné à l'assistant ne porte ni `rules` ni `sheet.rules` (T12). Les
   deux essais de l'hôte qui comparent ces constantes aux versions (`AssistantExchangeConnectorTests.cs:337-363`)
   comparent à `VersionWithoutRules` (T15). Raisons : aucun numéro de règle ne part chez un fournisseur, l'assistant
   n'apprend pas à écrire des règles et ses consignes ne grossissent pas (format 5, l. 665-669 ; ADR 118, point 15) ;
   l'assistant lit la documentation de la version qu'il écrit, et les documents publics changent de version.
6. **La garde de `milestones.json`.** L'entrée qui dépasserait la borne d'une entrée du lecteur
   (`PackageLimits.Default.Entry`, 200 × 1 048 576 octets, `PackageReader.cs:24`) n'est pas écrite :
   `FICHIER_TROP_GROS` (`Domain\Errors\ErrorCodes.cs:64`), `max` 200, en Mio comme ailleurs
   (`Application\Exchange\PmapExchange.cs:153`). Le cœur borne la somme des contenus à 104 857 600 octets, mais
   l'entrée est plus grosse que cette somme (son contenu y est décalé plus profond ; rapport de 1,29 mesuré sur
   l'exemple, format 2.3, l. 247-249, plus grand pour une structure profonde) : sans garde, un projet dans ses bornes
   pourrait écrire un paquet que la 3.5 refuserait. La garde est celle du point 8, sans constante à elle ; elle est
   écrite par T08 et essayée avec des limites réduites
   (`A_milestones_entry_beyond_the_reader_limit_is_not_written`).
7. **L'empreinte de contenu d'un paquet.** Définie par le format (2.4, l. 283-288) : le SHA-256 du texte fait, pour
   chaque entrée du manifeste dans son ordre, de la ligne `chemin`, une espace, `sha256` de l'entrée, LF ; lue dans le
   manifeste tel qu'il est dans le fichier, avant toute conversion ; indépendante de `exportedAt`.
   - **Où elle est calculée** : une seule fonction, dans `Packages\ContentMarks.cs` (T08), sur les octets de
     `manifest.json` tels qu'ils sont dans l'archive. Le lecteur les a avant toute conversion ; l'écrivain a les siens
     (`PackageWriter.cs:49`), ceux qu'il met dans l'archive, sans rouvrir le fichier.
   - **Qui la rend** : le paquet lu, par `IReadPackage.ContentSha256` (membre à valeur par défaut, la doublure
     `PackageImportTests.cs:24-25` n'est pas touchée ; le paquet lu d'Interchange le remplit, et un contenu de jalon lu
     par `IFrozenContents.Read` la laisse nulle : ce n'est pas un fichier) ; et le paquet qu'on vient d'écrire, sans
     second export ni seconde lecture, par la forme que T01 a retenue : `WrittenPackage(Content, ContentSha256)`, rendu
     par `IPackageExporter.WriteWithFingerprint`, membre à valeur par défaut, jamais un membre abstrait de plus.
   - Le cadrage (2.3) la nommait `PackageFingerprint.Of(byte[] paquet)` : les réponses du chef d'orchestre la placent
     dans `ContentMarks.cs`, et cette décision les suit.
   - Raisons : le projet en fichier partagé (lot 7) compare un fichier au dernier échange sans dépendre de l'heure d'un
     export ; une seule fonction pour la lecture et l'écriture, qui ne peuvent donc pas diverger. Elle ne se confond ni
     avec le `sha256` d'une entrée ni avec `contentSha256` d'un jalon (format 3.6, l. 589-593).
8. **Un paquet écrit est toujours relisible.** L'écriture refuse, par son code d'erreur, ce que la lecture refuserait
   pour une raison de borne. Quatre choses le tiennent :
   - **la version** : `PackageWriter.VersionOf` (`PackageWriter.cs:72-90`, T05) écrit 2.5 dès que `rules.json` ou
     `milestones.json` est écrite, qu'une fiche porte `rules` ou qu'une version figée cite une règle ; un 2.4 ne porte
     donc jamais une entrée que sa version refuse ;
   - **le retrait** (point 1) : aucun caractère refusé, aucun texte obligatoire vide ;
   - **les bornes du lecteur**, lues dans `PackageLimits.Default` (une seule source : 10 entrées après T05, le
     manifeste 1 Mio, une entrée 200 Mio, le tout 500 Mio décompressé) : avant de rendre les octets,
     `PackageWriter.Write` (`PackageWriter.cs:44-62`) contrôle chaque entrée et leur somme, et refuse
     `FICHIER_TROP_GROS` avec `max`, la borne dépassée en Mio (200 ou 500). Le nombre d'entrées (9 au plus, plus le
     manifeste) et la taille du manifeste (neuf lignes) sont tenus par construction ;
   - **les jalons** : un contenu de `PackageRequest.MilestoneContents` dont `Mark` diffère de l'empreinte et de la
     taille de son en-tête n'est jamais écrit (`InvalidOperationException`, une faute de l'appelant ; l'application l'a
     déjà vérifié et refusé avant, arbitrage du port, section 2.4) : un `milestones.json` dont la relecture tomberait sur
     la raison `hash` n'existe pas.
   Fichiers : `Packages\PackageWriter.cs`, méthode `Write` seule (T08 ; T05 et T06 touchent `VersionOf` et `Entries`,
   d'autres parties du fichier), et `Packages\MilestoneEntries.cs` pour les jalons (T08). **Le `.pmap` suit la même
   règle** : `PmapWriter` (T13) refuse, par son code d'erreur (`FICHIER_TROP_GROS`), un fichier que la lecture refuserait
   pour sa taille (`Application\Exchange\PmapExchange.cs:141`, 8 × 1 048 576 caractères), borne lue à cette seule
   source. La preuve aux bornes est de T17. Raison : un fichier que l'application refuse de relire est le pire cas d'un
   format (un jalon perdu, un fichier partagé bloqué), et une borne écrite deux fois finirait par diverger.

## Écarté

- **La liste des textes vivants écrite à la main** : une seconde source du fait que le schéma 2.5 tient.
- **Le retrait en 2.5 et en 1.6 seulement** (premier libellé de l'ADR 122, point 6) : un 2.4 écrit depuis une base
  ancienne porterait un caractère que la conversion retire, et pourrait être refusé par l'application qui l'a écrit.
- **Compter sur `Normalize` pour refuser un demi-substitut** : le moteur l'a déjà remplacé par `\uFFFD`.
- **Un seul texte rangé pour le contenu d'un jalon** (l'objet `content`, première version de cette décision) : ses
  documents y sont décalés d'un niveau, donc ses octets ne sont pas ceux de l'empreinte ; chaque vérification demanderait
  de relire le JSON et de récrire chaque document, le texte récrit à la lecture que le format refuse (3.6, l. 584).
- **La marque dans `FrozenContent`** : l'application ne pourrait pas vérifier ce qu'elle a rangé sans un second type.
- **Les constantes de l'assistant égales aux versions courantes, ou les documents publics donnés à l'assistant** : il
  recevrait les schémas 1.6 et 2.5 et apprendrait à écrire des règles (P0-S1).
- **L'empreinte de contenu sur les octets du fichier** : elle changerait à chaque export, par `exportedAt`.
- **Un second export ou une seconde lecture pour l'empreinte d'un paquet écrit** : du temps, et deux chemins qui
  pourraient rendre deux valeurs.
- **Une garde par entrée, avec ses propres constantes** : deux sources des bornes du lecteur.
- **Des membres abstraits ajoutés aux ports existants** : les doublures des essais de l'application tomberaient.

## Limites

- Le rapport entre `milestones.json` et la somme des contenus n'est mesuré que sur l'exemple ; T17 le mesure sur le
  projet d'exemple enrichi.

## Conséquences

| Tâche | Ce que cette décision lui donne |
|---|---|
| T01 | `IFrozenContents` (quatre membres), `FreezeRequest`, `FrozenContent`, `ThawedContent`, `MilestoneContents` ; membres facultatifs ; `WrittenPackage` |
| T03 | `SchemaValidator.Locate` |
| T04 | `CanonicalJson.Write` : contrôle du demi-substitut, moteur, `Normalize` ; commentaire de tête |
| T05 | `VersionWithoutRules` du paquet ; `VersionOf` ; 10 entrées dans `PackageLimits.Default` |
| T06 | `LiveTexts` à l'écriture de toute version et dans `Package24To25` ; l'adresse relue |
| T08 | `ContentMarks` (`Mark` et empreinte de paquet) ; `Freeze` ; `MilestoneEntries` depuis `MilestoneContents` ; la garde de `PackageWriter.Write` |
| T09 | `Read` (la marque avant le JSON), `Thaw`, `RebuiltPackage.MilestoneContents` vérifiés ; `IReadPackage.ContentSha256` rempli |
| T11, T13 | `VersionWithoutRules` du `.pmap` ; retrait, adresse, `Normalize` et garde de taille dans `PmapWriter` |
| T15 | constantes, copies et `Describe` de l'assistant ; les deux essais de l'hôte |
| T17 | aller-retour, bornes, empreintes |
| D2 | le format écrit la marque, l'empreinte de contenu et la garde dans `docs\format-topogenia.md` |

Aucune dépendance, aucun appel sortant, aucune migration, aucun code d'erreur nouveau ; le cœur n'est pas touché.

## Vérification

Les essais sont ceux du cadrage du lot 3, écrits d'abord et vus rouges, et en plus ceux que cette décision demande :

- T04 : `A_lone_surrogate_is_never_written` donne à `CanonicalJson.Write` un arbre dont une chaîne, puis un nom de
  propriété, porte un demi-substitut isolé (pas un texte JSON : le moteur l'aurait déjà remplacé).
- T06 : une adresse de document réduite par le retrait à une adresse invalide refuse l'écriture et nomme le champ.
- T08 : ceux de l'arbitrage du port (section 4), dont `The_documents_of_a_freeze_are_the_entries_of_an_export_without_people`,
  `The_mark_reads_no_json`, `The_mark_does_not_depend_on_the_order_of_the_documents`,
  `A_content_that_does_not_match_its_header_is_never_written` ; et deux exports d'un projet inchangé ont la même
  empreinte de contenu et des octets différents.
- T09 : ceux de l'arbitrage, dont `A_kept_content_that_does_not_match_its_mark_is_refused_before_its_json_is_read` et
  `A_milestone_imported_goes_out_again_with_the_same_hash_and_the_same_documents`.
- T13 : un `.pmap` écrit échappe ses chaînes selon la table (`U+00A0` écrit `\u00A0`, un point non attribué tel quel) ;
  un `.pmap` au-delà de la borne de lecture n'est pas écrit (limite réduite).
- T15 : `Describe_carries_no_rule_text_number_nor_milestone` ; les deux essais de l'hôte verts sur `VersionWithoutRules`.
- T17 : un paquet aux bornes est relu ; un paquet 2.4 et le même converti ont la même empreinte de contenu.
- Témoins de mutation : l'appel de `LiveTexts` retiré de l'écriture (T06), le contrôle du demi-substitut retiré (T04),
  la garde de `Write` retirée (T08).

## Révision (3.6, lot 13, ADR 161, 162 et 163)

- **Formats courants.** Le paquet `.topogenia` est en 2.6, avec son schéma et son maillon de conversion depuis la 2.5 ;
  le `.pmap` est en 1.7. Chacun n'est écrit que si le contenu l'exige ; sinon le fichier reste dans une version que la
  3.5 lit.
- **Point 1.** Les textes à nettoyer sont localisés par le schéma 2.6, pour toute version écrite.
- **Point 3.** La version d'un contenu figé n'est plus toujours celle du format courant : c'est la plus ancienne, à partir
  de la 2.5, qui le porte.
- **Point 5.** Inchangé : l'assistant garde sa documentation du `.pmap` 1.5 et du paquet 2.4.
