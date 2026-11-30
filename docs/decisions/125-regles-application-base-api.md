<!-- 125-regles-application-base-api.md -->
<!-- The rules of the 3.5 in the application, the base and the API (lot 2, part A): the file read as raw bytes under a route limit of 6 MiB above the 5 MiB bound of the document, two stages of refusal in one error body, the name of the file in a header and never in the address, the message of a fault of a rule chosen by its reason with its path always given, the one named exemption of the trailing space for the field who approved a rule, the assistant kept from the frozen contents by a flag of the package options -->

# 125 - Les règles dans l'application, la base et l'API

Statut : acceptée le 28/11/2026 (3.5, lot 2, partie A), écrite avant le code. Prolonge l'ADR 118 (le référentiel des
règles, dont elle ne redit ni ne contredit aucun point) et l'ADR 128 (les formats de la 3.5 dans le code) ; complète
l'ADR 038 (collation binaire des colonnes texte) d'une exemption nommée. Dit comment le fichier de règles passe de
l'octet à la base, quels messages disent ses défauts, et ce que l'assistant ne reçoit jamais. Les tables sont décrites
au `docs\modele-donnees.md` (§ 6.33 et § 6.34). Le contrat de l'API que suit l'interface est à part
(`lots\lot-2\contrat-api-A.md`) ; cette décision n'en recopie pas les routes.

## Contexte

- L'ADR 118 laisse au lot 2 le lecteur du fichier (taille, encodage, JSON strict, clés en double, types), les
  commandes, la base et l'API. Le cœur ne tient aucune borne en octets : le lecteur du fichier tient la taille
  (ADR 118, point 18, dernière ligne du tableau). La borne est celle du contrat des règles, 5 242 880 octets, BOM compris ;
  elle vit une fois, dans le port `RulesDocumentRead.MaxBytes`
  (`src\Topogenia.Application\Ports\IRulesDocumentReader.cs:14-17`), lu par le lecteur et par l'hôte.
- Les routes voisines qui reçoivent un fichier laissent une marge au-dessus de ce que l'application lit : l'ouverture
  d'un `.pmap` borne le contenu à 8 Mio (`src\Topogenia.Application\Exchange\PmapExchange.cs:141`, refus
  `FICHIER_TROP_GROS` à `:152-154`) sous une limite de route de 10 Mio
  (`src\Topogenia.Host\Api\Exchange\PmapApi.cs:34`).
- L'hôte sait vérifier le droit d'une requête avant d'en lire le corps (`QueryRunner.DemandAsync`,
  `src\Topogenia.Application\Queries\QueryRunner.cs:46-53`, appelé ainsi par
  `src\Topogenia.Host\Api\Exchange\PmapInsertionApi.cs:85-92`).
- `ErrorResponses.FileFault` rend le message d'un défaut de fichier par son seul code, avec les seules valeurs que le
  défaut porte (`src\Topogenia.Host\Errors\ErrorResponses.cs:106-107`). Les défauts d'un document de règles portent
  `id`, `reason` et `max`, jamais le chemin, que le défaut garde dans sa propriété `Path`
  (`src\Topogenia.Domain\Rules\RuleSetReading.cs:103-111` (non publié) ; `src\Topogenia.Domain\Errors\FileError.cs:11` (non publié)).
  Un espace réservé sans valeur est rendu vide, sans erreur (`src\Topogenia.Host\Errors\ErrorMessages.cs:59-66`) :
  un message perdrait sa place sans bruit.
- Le convertisseur posé sur toute colonne texte refuse un texte à espace de fin avant l'écriture
  (`src\Topogenia.Persistence\Model\Conversions.cs:137-143`, posé sur toute colonne par `:164-172`), et la garde de
  texte de la base le refuse aussi (`src\Topogenia.Persistence\Model\ModelGuards.cs:251-258`). Le champ « approuvée
  par » d'une règle est un texte de la source, gardé tel qu'écrit, espaces de fin compris (ADR 118, points 5 et 7).
- Le paquet décrit pour l'assistant passe par `PackageExporter.Describe`
  (`src\Topogenia.Interchange\Packages\PackageExporter.cs:34-42`). Avant le lot 3, le paquet n'écrit ni `rules.json`
  ni les numéros d'un brouillon (`src\Topogenia.Interchange\Packages\ContentEntries.cs:62-108`) : la seule fuite
  possible est le contenu figé d'une version validée, écrit tel quel ligne 98.

## Décision

1. **Le fichier arrive en octets bruts, sous une limite de route de 6 Mio.**
   - La route qui reçoit le fichier (`application/octet-stream`) vérifie d'abord le droit de la requête, sans rien lire
     du corps (`QueryRunner.DemandAsync`), puis lit les octets. Jamais un texte ni une enveloppe JSON : l'encodage doit
     être jugé sur les octets du fichier, et une enveloppe grossirait le corps.
   - **La borne du document est 5 242 880 octets exacts**, mesurés sur les octets reçus, BOM compris, par le lecteur.
   - **La limite de corps de la route est 6 291 456 octets (6 Mio)**, la borne plus 1 Mio : le corps est sans
     échappement, une marge d'un Mio suffit. Un document de 5 242 881 octets passe la limite de la route et est refusé
     **par le lecteur** : `FICHIER_TROP_GROS` (400, `max` 5), jamais un 413. Au-delà de 6 Mio : 413 `REQUETE_TROP_GROSSE`
     (`max` 6, `unit` `MB`) avant toute lecture. Une limite en Mio entiers garde le message « 6 Mo »
     (`src\Topogenia.Host\Security\BodySizeLimit.cs:54-58`).
   - Un document de règles jusqu'à la borne n'est donc jamais refusé avant le cœur, par la route ni par le lecteur.
2. **Deux étages de refus, un seul corps d'erreur.**
   - Premier étage : les défauts qui tiennent au fichier, trouvés par le lecteur et tous rassemblés en un passage :
     encodage, JSON strict, clé en double, demi-substitut échappé, racine, `formatVersion` (16 caractères au plus),
     types des valeurs. Alors le cœur n'est pas appelé. Le lecteur garde au plus 500 défauts et les compte tous, comme
     le cœur (ADR 118, point 10), par une constante qui lui est propre.
   - Second étage : sans défaut du fichier, les défauts du contenu, rendus par le cœur (`RuleSetReading.Read`).
   - Les deux sont `FICHIER_INVALIDE` (400) avec `count` (le nombre de défauts, tous comptés) et `errors` (la liste,
     dans l'ordre trouvé) : le second étage pose déjà ces deux clés (`src\Topogenia.Domain\Rules\RuleSetReading.cs:92-100` (non publié)),
     le premier les pose de même.
   - Les sept codes du lecteur (`REGLES_ENCODAGE`, `REGLES_JSON`, `REGLES_CLE_DOUBLE`, `REGLES_TEXTE`, `REGLES_RACINE`,
     `REGLES_FORMAT`, `REGLES_TYPE`) vivent dans `Interchange\Rules\RuleFileErrors.cs`, comme `CollectionErrors` : un
     code neuf ne peut pas entrer dans `ErrorCodes`, qui est dans le cœur fermé. L'essai des messages exige un message
     par constante et aucune clé sans constante (`tests\Topogenia.Host.Tests\Errors\ErrorMessagesTests.cs:22-26`,
     `:35-38`).
   - Pourquoi deux étages : un champ du mauvais type n'a pas de valeur à remettre au cœur, et le remettre nul
     fabriquerait un faux « valeur absente ». Le format d'abord, comme le paquet (`PackageReader.EnsureFormat`,
     `src\Topogenia.Interchange\Packages\PackageReader.cs:220`), puis le contenu ; le même corps d'erreur pour l'écran.
   - Le lecteur ne change aucun texte : les textes sont remis tels qu'écrits, et c'est le cœur qui lit un `\r\n`
     comme un `\n` après la mesure (ADR 118, point 5).
3. **Le nom du fichier arrive dans l'en-tête `X-File-Name`, jamais dans l'adresse.**
   - La valeur est encodée en pourcentage (UTF-8, `encodeURIComponent`). Absente, trop longue (plus de 2 048
     caractères encodés) ou mal formée (décodée, elle porte un demi-substitut isolé) : pas de nom. Le lecteur ne nettoie
     rien : il remet le nom tel que reçu, et le cœur le nettoie (`RuleTexts.FileName`,
     `src\Topogenia.Domain\Values\RuleTexts.cs:69-85` (non publié)) ; un nom ne refuse jamais un chargement (ADR 118, point 7).
   - Pourquoi : le nom est un contenu de l'organisation, et l'adresse est écrite par les journaux d'IIS ; les routes
     voisines mettent déjà ce qui est à elles dans le corps, jamais dans l'adresse
     (`src\Topogenia.Host\Endpoints\ProjectEndpoints.cs:34-37`, `:60-63`). Un en-tête n'est pas journalisé :
     `HostServices.AddLogging` ne garde que les erreurs (`src\Topogenia.Host\Composition\HostServices.cs:91-96`).
     L'hôte ne règle pas le décodage des en-têtes (aucun `RequestHeaderEncodingSelector` dans `src\`), et la
     plateforme refuse un octet hors ASCII dans une valeur d'en-tête (non rejoué ici) : d'où le pourcentage.
   - Constat de l'auditeur (contre-audit 076, P0-1), vérifié : le client de l'interface ne peut pas envoyer cet
     en-tête aujourd'hui. `RequestParts` n'a ni en-tête libre (`web\src\api\request.ts:14-22`) et `headersOf` ne pose
     que les en-têtes du client (`:48-55`) ; et un `fetch` hors de `api/request.ts` fait tomber l'essai des appels
     sortants (`web\src\test\outgoingCalls.test.ts:23`, `:68-69`). **Le geste de l'interface passe donc par le client
     de l'API** (`body` binaire, `exchange.body === 'binary'`, `request.ts:51` et `:59`) **avec un champ `headers` ajouté
     à `RequestParts`**, en un seul endroit, coordonné avec l'autre tâche qui touche ce fichier ; l'exemple
     `fetch(url, { body: file })` du contrat est faux sur ce point. Cette décision ne change ni l'en-tête ni l'adresse.
4. **Le message d'un défaut de règle est choisi par sa raison, et le chemin est toujours donné.**
   - La clé est `REGLE_` suivie de la raison en majuscules (`REGLE_TOO_LONG`), avec `{path}`, `{id}` et `{max}`. La
     liste des raisons est celle du cœur (`RuleFaultReasons`, `src\Topogenia.Domain\Rules\RuleFault.cs:32-75` (non publié)), lue par
     réflexion dans l'essai, jamais recopiée. Le code du défaut dans le corps (`TEXTE_TROP_LONG`...) reste celui du
     cœur.
   - Pourquoi : le message d'un code seul ne dirait ni la raison ni la place (« La valeur du champ n'est pas valide »),
     et celui de `ADRESSE_INVALIDE` parle de chemins de fichiers et de `http(s)://`
     (`src\Topogenia.Host\Errors\messages.fr.json:58`), faux pour une règle. Le cœur n'a aucun code neuf (ADR 118,
     « Écarté »), et un code ne peut pas entrer dans `ErrorCodes`.
   - Seuls les défauts d'un document de règles portent `reason` parmi les défauts de fichier : les autres `reason`
     du code appartiennent à `PAQUET_INVALIDE` (`src\Topogenia.Domain\Projects\ImportedRecords.cs:232` (non publié),
     `src\Topogenia.Application\Exchange\ImportPreparation.cs:84-86`, `src\Topogenia.Interchange\Packages\PackageReader.cs:98`). Le choix par raison ne change donc aucun message de
     `.pmap`. Un défaut dont la raison n'a pas de clé garde le message de son code.
   - Constat de l'auditeur (contre-audit 076, P0-2), vérifié : le chemin n'est pas dans les valeurs du défaut
     (`RuleSetReading.cs:103-111`) et `FileFault` ne passe que ces valeurs (`ErrorResponses.cs:106-107`) : sans
     correction, tout `{path}` serait rendu vide. **`FileFault` pose donc toujours `path` dans les valeurs du message**,
     pour le message d'une raison comme pour celui d'un code seul (`REGLES_TYPE`, qui n'a pas de raison), sur les deux
     étages. Les deux étages posent aussi `count` dans le corps du refus (point 2).
5. **Une exemption nommée de l'espace de fin, pour `project_rule.approved_by` seulement.**
   - Une seule liste, `StoredTexts.TrailingSpaceKept` (`Conversions.cs`), ensemble de couples (type, propriété) qui ne
     contient que `(Rule, ApprovedBy)`, avec sa raison en commentaire. Elle est lue par **deux** endroits : le
     convertisseur des textes (`StoredTexts.Apply`, `Conversions.cs:164-172`, qui donne à ces colonnes un convertisseur
     refusant le caractère nul et gardant l'espace de fin) et la garde de texte (`ModelGuards.TextGuard`,
     `ModelGuards.cs:251-258`, qui n'ajoute pas `NoTrailingSpace` à ces colonnes).
   - Pourquoi deux : la garde seule ne suffit pas, le convertisseur posé sur toute colonne texte refuse lui aussi
     l'espace de fin avant l'écriture (`Conversions.cs:137-143`) ; sans l'exemption dans les deux, l'écriture d'une
     règle approuvée par « Conservation » suivi d'une espace lèverait `ArgumentException`.
   - Pourquoi sans risque : `approved_by` n'est ni indexé, ni comparé par la base, ni cherché ; l'écart de SQL Server
     sur les espaces de fin (ADR 038) ne le touche pas. La garde de cette colonne ne porte que la longueur.
   - Aucune autre colonne n'est exemptée. Une colonne de plus est une décision de plus, avec sa raison.
6. **L'assistant ne reçoit jamais un numéro de règle : un drapeau des options du paquet.**
   - `PackageOptions.WithoutRules`, faux par défaut, posé par `PackageExporter.Describe` seulement : sous ce drapeau,
     chaque contenu figé d'une version est écrit par `SheetJson.WithoutRules`
     (`src\Topogenia.Domain\Sheets\SheetJson.cs:86` (non publié), ADR 118 point 15) au lieu de l'être tel quel
     (`ContentEntries.cs:98`). Un paquet exporté pour une personne ne pose pas le drapeau.
   - Le lot 3 lit **ce même drapeau** pour ne pas écrire `rules.json` ni les numéros du brouillon, et ne pose aucun
     second drapeau : un drapeau, une source, pour les deux lots.
   - Pourquoi un drapeau et non un second chemin : ce qui est donné à l'assistant est une description faite par le
     même écrivain que l'export, retirée de ce qu'il ne doit pas lire ; deux écrivains finissent par diverger.

## Écarté

- **Lire le fichier en texte ou dans une enveloppe JSON.** L'encodage ne se jugerait plus sur les octets, et une
  enveloppe grossirait le corps et obligerait une limite plus haute.
- **Une limite de route égale à la borne.** Un document de 5 242 881 octets recevrait un 413 sans le détail du
  fichier ; la marge d'un Mio le fait refuser par le lecteur, avec la borne dite en Mio.
- **Le nom du fichier dans l'adresse ou dans le corps.** L'adresse est journalisée ; le corps est le fichier lui-même.
- **Un code d'erreur par raison** : le cœur est fermé et l'essai des messages exigerait une clé par code
  (ADR 118, « Écarté ») ; une clé de message par raison suffit.
- **Une garde sans l'exemption dans le convertisseur** : l'écriture lèverait avant la base.
- **Exempter toutes les colonnes d'un texte de la source** : les textes de règles sont rangés en JSON, qui ne finit
  jamais par un espace ; seul « approuvée par » est un texte brut.
- **Filtrer les numéros dans la lecture de l'assistant** (hors de l'écrivain du paquet) : un second chemin de lecture
  à garder en accord avec le premier.

## Conséquences

- Pour le lot 2 : un lecteur (`Interchange\Rules\RulesDocumentReader.cs`) derrière le port existant, sept codes et
  leurs 21 messages (14 par raison, 7 de format) dans les dix-huit langues, `ErrorResponses.FileFault` corrigé (point 4),
  les deux endroits de l'exemption (point 5), le drapeau du paquet (point 6) et son essai pour les trois rôles. Aucune
  migration écrite par les agents ; aucune dépendance ; aucun appel sortant (`connect-src 'self'` inchangé).
- Pour l'interface (lot 4) : le geste de chargement envoie les octets bruts par le client de l'API, avec
  `X-File-Name` (point 3), et lit les deux étages sous un même corps `FICHIER_INVALIDE`, `errors[].path` et
  `errors[].message` toujours renseignés.
- Pour le lot 3 : le drapeau `WithoutRules` (point 6). La forme JSON des textes d'une règle en base
  (`Application\Rules\RuleTextJson.cs`, colonnes `title`, `text`, `example`) est une forme de base, pas un format : le
  lot 3 ne la reprend ni pour le `.pmap` 1.6 ni pour `rules.json`. Les trois colonnes sont non nulles : **`example` non
  nul, `[]` quand il n'y en a pas** (EF Core 10 ne range une structure non nulle dans une colonne nulle que par une API
  interne), la même forme que le journal des opérations.
- La borne de 5 242 880 octets n'est écrite qu'une fois dans le code (`RulesDocumentRead.MaxBytes`) et une fois, en
  Mio, dans la limite de la route (6 Mio) ; les essais prennent les deux de ces constantes.

## Vérification

Essais écrits avec le code de chaque tâche, données fictives d'un musée :

- Lecteur : un document de 5 242 880 octets lu et de 5 242 881 refusé (`FICHIER_TROP_GROS`, `max` 5) ; un corps de
  plus de 6 Mio refusé en 413 avant toute lecture ; UTF-8 avec et sans BOM ; JSON strict ; clé en double ; demi-substitut
  échappé ; racine ; `formatVersion` de 16 caractères ; types ; un refus du premier étage rassemble tous ses défauts ;
  le cœur n'est pas appelé.
- Hôte : le droit est vérifié avant la lecture du corps (un lecteur reçoit son refus sans qu'un octet soit lu) ; un
  nom absent, trop long, mal formé ou hors ASCII ; `RuleFaultMessagesTests` : une clé par raison du cœur (par
  réflexion), un `{path}` rendu pour chaque raison **et** pour `REGLES_TYPE`, `count` sur les deux étages.
- Base : une règle `approved_by` à espace de fin écrite et relue à l'identique, sur les deux moteurs ; la garde de
  texte et le convertisseur refusent encore l'espace de fin partout ailleurs.
- Assistant : une version validée qui cite une règle, retirée ensuite du brouillon, passe par `Describe` sans le
  numéro, pour les trois rôles ; un paquet d'export, sans le drapeau, la garde telle quelle.
- Témoins de mutation : la limite de route à la borne (le 413 remplace le refus du lecteur), `path` retiré des valeurs de
  `FileFault`, l'exemption retirée du convertisseur puis de la garde, le drapeau retiré de `Describe`.
