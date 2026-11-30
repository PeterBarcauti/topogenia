<!-- 124-ecriture-canonique-des-textes.md -->
<!-- The canonical writing of the strings (3.5, lot 1, P0-F1): a short fixed table of named ranges, a pure text function of the core applied after the writing of the engine, the numbers left to the engine, a frozen version compared without regard to how a character is escaped and never rewritten, what each fingerprint covers -->

# 124 - L'écriture canonique des textes

Statut : acceptée le 28/11/2026 (3.5, lot 1, partie F). Tranche le constat P0-F1 du rendu 1 de l'audit de la 3.5 et sa
vérification. **Le format fait foi** : le dossier du format de la 3.5 (section 3, « L'écriture canonique », section
normative), sa table pour une machine, `canonique/table-echappement.json`, et son vecteur d'essai normatif
(`canonique/vecteur.json` et ses fichiers d'octets attendus) ; ils sont publiés avec le format au lot 3. Cette décision
dit la règle et ses raisons ; elle ne recopie pas la table. S'appuie sur l'ADR 122 (les caractères retirés des textes) ;
l'ADR 120 (les jalons) en dépend.

## Contexte

- Un paquet repose sur une promesse : deux états égaux donnent les mêmes octets, entrée par entrée. La forme figée d'une
  version validée de fiche est comparée à l'octet (dégel, regel, égalité, `ImportedRecords.IsFrozenSheet`). La 3.5
  ajoute l'empreinte du contenu figé d'un jalon, que tout outil doit pouvoir recalculer (ADR 120).
- La 3.4 écrit ses chaînes par l'encodeur du moteur (`Sheets\SheetJson.cs`, `Interchange\Json\CanonicalJson.cs`,
  `Interchange\Pmap\PmapWriter.cs`). La phrase publiée du format (`docs\format-topogenia.md`, ligne 259 : « seuls le
  guillemet, la barre oblique inverse et les caractères de contrôle étant échappés ») est fausse : le moteur échappe
  aussi les espaces autres que l'ordinaire, les séparateurs de ligne et de paragraphe, `U+FEFF`, l'usage privé, tout
  point hors du plan de base, et **tout point du plan de base que sa table Unicode ne connaît pas** (1 432 points sur
  le moteur de la 3.4 ; 22 points du plan de base changent de sort d'une version du moteur à l'autre). L'écriture
  dépend donc de la version du moteur : un autre outil ne peut pas la reproduire, et une mise à jour du moteur
  changerait des octets.
- Le domaine refuse le code `unsafe` et n'admet les types du JSON que dans `Sheets\SheetJson.cs`, par une exception
  nommée type par type. Un encodeur au sens du moteur (une classe dérivée de `JavaScriptEncoder`) a des membres
  abstraits qui prennent des pointeurs.

## Décision

1. **Une table fixe et courte, faite de plages nommées.** Sont échappés, et rien d'autre : le guillemet et la barre
   oblique inverse (formes courtes) ; les caractères de contrôle C0 (forme courte pour `\b`, `\t`, `\n`, `\f`, `\r`,
   forme longue pour les autres) ; la suppression et les contrôles C1 ; les seize espaces d'Unicode autres que l'espace
   ordinaire ; le séparateur de ligne et le séparateur de paragraphe ; l'indicateur d'ordre des octets ; la zone à
   usage privé du plan de base ; tout point hors du plan de base, écrit par ses deux substituts. La forme longue est
   `\u` et les quatre chiffres hexadécimaux du point, lettres en majuscules. **Tout autre point est écrit tel quel**, en
   UTF-8, point non attribué compris. Les bornes exactes des plages et leur compte sont dans la table du dossier du
   format, et seulement là. Raisons : la table ne dépend d'aucune version d'Unicode ni d'aucun moteur, et ne changera
   pas ; pour tout point attribué elle écrit exactement ce que la 3.4 écrit (vérifié sur tout le plan de base par le
   dossier du format) ; un autre outil la suit sans le code de Topogenia (l'essai indépendant du dossier, en Node,
   retrouve les octets du vecteur).
2. **Une fonction de texte pure du cœur.** `src\Topogenia.Domain\Values\CanonicalText.cs` (non publié), dans la couche la plus basse :
   - `Escape(string text)` : le contenu d'une chaîne JSON, sans ses guillemets ;
   - `Normalize(string json)` : un texte JSON dont chaque chaîne, nom de propriété compris, est décodée puis récrite par
     la table ; tout le reste (structure, nombres, blancs) est recopié tel quel ; `FormatException` si une chaîne est mal
     formée ;
   - `IsEscaped(int codePoint)` : la table en prédicat, pour les essais et pour les formats.
   Elle n'emploie que `string`, `char`, `StringBuilder` et `System.Globalization`, déjà permis au domaine : **aucune
   exception d'architecture n'est ajoutée**, aucun code `unsafe`, et `SheetJson.cs` garde son exception telle quelle. La
   règle d'architecture refuse des types, pas le mot JSON. Raison du lieu : le cœur (le gel d'une version) et les
   formats (paquet, `.pmap`) écrivent par la même table, écrite une fois.
3. **Appliquée après l'écriture du moteur.** Le gel d'une version (`SheetJson`) rend `CanonicalText.Normalize` de ce que
   le moteur écrit ; au lot 3, l'écriture d'un paquet et celle d'un `.pmap` font de même (ou écrivent leurs chaînes par
   `Escape`). Toute chaîne étant décodée puis récrite, le résultat ne dépend plus de la table du moteur. La structure,
   la mise en forme et les nombres restent ceux du moteur.
4. **Les nombres restent écrits par le moteur.** La vérification les a trouvés écrits de la même façon sur trois
   versions du moteur ; les écrire à la main ferait une seconde écriture d'un fait que le moteur tient. La règle exacte
   des nombres et ses deux cas à seize chiffres sont dans le vecteur du dossier du format (limite plus bas). Une forme
   figée ne porte que des décimaux, avec les chiffres qu'ils avaient à la validation.
5. **Un demi-substitut isolé n'est pas écrit.** Une chaîne qui en porte un n'est pas un texte : l'écriture la refuse
   (la 3.4 écrivait `�` à sa place). Depuis l'ADR 122, aucun texte saisi n'en porte, et l'écriture d'un fichier
   passe chaque texte vivant par le retrait. **Une seule fonction du cœur le dit** :
   `CanonicalText.HoldsLoneSurrogate(string text)` (`Values\CanonicalText.cs`), la règle même du refus de
   `CanonicalText.Escape` et de `CanonicalText.Normalize` (`FormatException`). **Le gel d'une fiche refuse** avant
   l'encodeur du moteur, qui mettrait `U+FFFD` à sa place sans le dire : `SheetJson.Freeze` rend `VALEUR_INVALIDE`
   sur le champ du texte (`actor`, `purpose`, `tools`, `procedure`, `free_text`, `rules`), comme pour un caractère
   refusé d'un texte saisi, et la validation n'écrit rien (essais `SheetJsonSurrogateTests`,
   `CanonicalTextTests.A_text_holds_a_lone_surrogate_exactly_when_the_writing_refuses_it`). Aucun chemin connu n'y
   mène : la lecture JSON du moteur refuse un demi-substitut isolé, et la règle des textes saisis le retire. Les
   écrivains des formats (lot 3) appellent la même fonction avant d'écrire un paquet ou un `.pmap`.
6. **Une version figée se compare sans tenir compte de l'échappement, et n'est jamais récrite.**
   `SheetJson.IsFrozenFormOf(json, content)` est vrai si `CanonicalText.Normalize(json)` est égal, à l'octet, au gel du
   contenu ; une chaîne mal formée rend faux. `ImportedRecords.IsFrozenSheet` l'appelle à la place de son égalité. Le
   texte reçu **n'est pas récrit** : la version reste rangée comme elle a été écrite. Restent stricts : l'ordre et le nom
   des clés, une clé inconnue, les blancs, la forme d'un nombre. Ne compte plus : la façon d'échapper un caractère.
   Raison : la 3.4 échappait les points non attribués et la 3.5 ne les échappe plus ; sans cette règle, une version figée
   par une 3.4 qui en porte un serait refusée par la 3.5. Elle couvre aussi les points qui changent de sort d'un moteur à
   l'autre, et le `�` qu'une 3.4 écrivait pour un demi-substitut. `SheetJson` reste le seul propriétaire de la forme
   figée.
7. **Ce que porte une empreinte.** Une empreinte porte toujours sur des octets écrits et rangés, jamais sur un texte
   récrit à la lecture ; chaque empreinte dit sur quoi elle porte. Le texte rangé d'une version figée n'étant plus
   forcément canonique, aucune empreinte ne se calcule sur sa forme canonique recalculée. L'empreinte d'une entrée d'un
   paquet porte sur ses octets dans l'archive ; celle du contenu figé d'un jalon, sur les octets de l'écriture canonique
   de chaque document, écrits à la pose (ADR 120), où la forme figée d'une version de fiche est une valeur de chaîne
   gardée telle quelle.

## Écarté

- **Un encodeur du moteur dans le cœur** (une classe dérivée de `JavaScriptEncoder`) : il demande du code `unsafe`, que
  la règle d'architecture refuse, et une exception de plus aux types du JSON ; il ne servirait pas la comparaison d'une
  version figée, qui demande de récrire un texte reçu. Une fonction de texte fait les deux.
- **Garder l'encodeur par défaut du moteur** : les octets dépendraient de la version du moteur, l'empreinte d'un jalon
  ne se recalculerait pas avec un autre outil, et une mise à jour du moteur changerait des fichiers.
- **La table longue**, qui reproduirait la 3.4 point pour point avec ses 1 432 points non attribués : elle fige la
  table de caractères d'un moteur dans le format, change d'une version d'Unicode à l'autre (un caractère attribué plus
  tard resterait échappé), et un autre outil ne la suivrait qu'avec cette liste. Elle n'apporte rien à la lecture : un
  point échappé et le même point écrit tel quel sont deux écritures du même texte. Son seul avantage, ne jamais changer
  les octets d'un fichier de la 3.4, ne vaut pas une règle qui dépend d'un moteur.
- **Écrire les nombres par la fonction** : une seconde écriture d'un fait que le moteur tient, pour quatre valeurs que
  rien n'emploie.
- **Ranger la forme canonique d'une version figée reçue** : une version validée ne se récrit pas, et son empreinte
  changerait.
- **Comparer les contenus dégelés plutôt que les textes** : la forme figée est une règle du format ; un blanc ajouté,
  des clés dans un autre ordre ou un nombre sous une autre forme doivent continuer de faire refuser la version.

## Limites

- **Le point non attribué et une 3.4.** Une 3.4 compare la forme figée à l'octet, échappements compris : elle refuse un
  paquet écrit par la 3.5 dont une version de fiche, **validée sous la 3.5**, porte un point que la 3.4 échappait (un
  point non attribué, ou un caractère qu'une version d'Unicode postérieure à la 16.0 attribue), et avec elle tout le
  paquet, même sans règle ni jalon. C'est la seule exception connue à « une 3.4 ouvre tout fichier qui n'emploie rien
  de la 3.5 » ; elle est écrite dans le dossier du format. Rare et sans remède dans le format : c'est le prix de la
  table courte, accepté.
- Un fichier qui porte un tel point change d'octets, une fois, la première fois que la 3.5 le récrit, puis reste stable.
- **Les nombres laissés au moteur.** Pour 2^-25 et 2^-958 et leurs opposés, le moteur écrit seize chiffres qui, relus,
  donnent la valeur voisine. La 3.5 écrit ce que la 3.4 écrit : pour ces quatre valeurs elle s'écarte de la règle exacte
  du dossier du format, et leur écriture changerait si le moteur était corrigé. Aucun fichier n'en dépend aujourd'hui,
  un indicateur d'une photo n'ayant aucune raison de valoir l'une d'elles.
- Les versions figées par une 3.0 à 3.3 qui aurait tourné sur un moteur 8 ou 9 sont acceptées par la comparaison du
  point 6 ; ce cas n'est pas essayé.

## Conséquences

- **Lot 1 (cœur).** `Values\CanonicalText.cs`, ses essais, dont la comparaison de la table à l'encodeur du moteur sur
  tout le plan de base (un point attribué qui diffère arrête la tâche : la table est alors à revoir avec le format) ; `SheetJson` (le gel canonique,
  `IsFrozenFormOf`) ; `ImportedRecords.IsFrozenSheet`. La partie des règles (ADR 118) ajoute sa clé au gel et garde
  l'appel à `Normalize` en fin de gel. Surface publique : quatre membres ajoutés, aucun retiré.
- **Lot 2.** Rien : ni migration, ni contrat d'API.
- **Lot 3 (formats).** L'écriture d'un paquet et celle d'un `.pmap` passent par la fonction ; la phrase fausse du
  format (`docs\format-topogenia.md`, ligne 259) est remplacée par la table ; le vecteur normatif est rejoué contre les
  deux écritures et contre le gel ; la forme des nombres réels d'une photo est écrite dans le format ; chaque empreinte
  y dit sur quoi elle porte. Le contrôle des entiers du validateur de schémas, qui accepte `1e-30` comme entier, est
  corrigé.
- Aucune dépendance, aucun appel sortant, aucune exception d'architecture.

## Vérification

Essais du domaine (`Values\CanonicalTextTests.cs`, `Values\CanonicalTextEngineTests.cs`) : chaque plage nommée échappée
sous sa forme écrite, formes courtes comprises ; un point hors du plan de base écrit par sa paire en majuscules ; tout
autre caractère écrit tel quel (lettres accentuées, `<`, `>`, `&`, un point non attribué, les caractères à état) ; un
texte JSON qui garde tout sauf l'écriture de ses chaînes, noms de propriété compris ; un texte normalisé deux fois
identique ; une chaîne coupée refusée ; le vecteur normatif reproduit à l'octet ; la table comparée à l'encodeur du
moteur sur tout le plan de base (chaque écart dit avec sa catégorie, aucun sur un point attribué) et hors du plan de
base (aucun écart). `Sheets\SheetJsonTests.cs` et `Projects\ImportedFrozenSheetTests.cs` : une version figée par la 3.4
avec une espace insécable, ou avec un point non attribué échappé, gardée ; une version altérée pour de bon refusée
(clé inconnue, clés dans un autre ordre, blanc ajouté, nombre sous une autre forme, texte non rogné) ; le gel écrit la
forme canonique ; le texte figé reçu jamais récrit. `DependencyRulesTests` vert sans retouche de la liste permise.
