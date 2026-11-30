<!-- 118-referentiel-des-regles.md -->
<!-- The rule set of a project (3.5, lot 1, part A): loaded from a file and never from an address, one header per project and one rule per number, no version and no collection in a record, the texts of the source kept as written under their own rules of characters and lengths, the shown language in six steps, the numbers cited by a sheet outside its completeness, what the assistant never receives, purge, import and bounds -->

# 118 - Le référentiel des règles

Statut : acceptée le 28/11/2026 (3.5, lot 1, partie A), écrite avant le code. Prolonge les ADR 014 (aucun appel réseau
sortant), 015 (espace de projet et `ChangeSet`), 030 (écriture des enregistrements sans version), 064 (la fiche
d'étape) et 078 (le volet de l'assistant) ; fait une exception nommée à l'ADR 026 (point 4). Demande du porteur du
projet du 24/11/2026 : des règles au format des règles de gestion 1.0, chargées par la personne qui en a le droit, par
un menu, sans qu'aucune adresse soit jamais lue ; le même jour, son accord pour ouvrir le cœur fermé
(`src\Topogenia.Domain` (non publié)) à cette nouveauté. Là où le plan de la 3.5 et les décisions prises en réponse à son audit
(28/11/2026) diffèrent, cette décision suit les secondes.

## Contexte

- Une organisation tient ses règles de gestion dans une source qui lui appartient. Chaque règle y a un numéro, un
  titre, un texte, parfois un exemple, un état (proposée, approuvée, retirée), une version, une approbation et une
  adresse. La source sait produire un document JSON au format des règles de gestion 1.0, dont les textes sont donnés
  dans une ou plusieurs langues.
- Une fiche d'étape dit comment le travail se fait. Elle ne pouvait dire quelles règles s'y appliquent qu'en texte
  libre, que rien ne relie à la définition de la règle.
- Topogenia ne fait aucun appel réseau de sa propre initiative (ADR 014) : il ne peut pas interroger la source.
- Le cœur ne connaît aucun texte qu'il ne retouche pas : `TextRules` rogne, refuse une balise et compte en unités
  UTF-16. Le glossaire est une colonne de texte, et une traduction est un champ par type d'objet, que Topogenia
  traduit. Ni l'un ni l'autre n'est un modèle pour des textes qui appartiennent à une source.
- Aucun enregistrement du modèle ne porte de liste. Or l'égalité d'un enregistrement décide de ce que `Commit` écrit et
  de ce qu'une annulation accepte ; et un enregistrement sans version n'est modifié ou retiré que si la ligne relue en
  base est égale (`Equals`) à l'enregistrement chargé, sinon `CONFLIT_VERSION` (`UnversionedCheck`, ADR 030). Une
  liste comparée par référence ferait refuser tout second chargement, tout retrait et la purge du projet.
- Le cœur fermé ne s'ouvre qu'une fois pour la 3.5, au lot 1. Ce qui n'y entre pas à ce lot attendra longtemps : cette
  décision couvre donc aussi ce que les lots suivants demanderont au cœur (assistant, purge, import).

## Décision

1. **Chargé depuis un fichier, jamais depuis une adresse.** Un animateur charge un fichier de règles par un menu.
   L'application n'interroge aucune adresse, pas même celle de la source : la partie « Appel » du format concerne la
   source, pas Topogenia. Le cœur ne lit pas le fichier : un lecteur lui remet un document neutre, `RuleSetDocument`,
   et le cœur ne fait toujours ni entrée ni sortie. L'adresse d'une règle (`url`) est un contenu de l'organisation :
   elle est gardée telle qu'écrite, l'application ne l'appelle jamais, et seul un clic de la personne l'ouvre dans son
   navigateur. `connect-src 'self'` ne change pas. Le chargement est tout ou rien : le moindre défaut refuse tout le
   document, et un document accepté remplace le référentiel du projet, parce que la source fait foi.
2. **Un en-tête par projet, une règle par numéro.** Deux enregistrements dans `Model\`, sur le modèle de
   `StreamSnapshot` :
   - `RuleSet`, l'en-tête, un par projet : l'instant du chargement (`LoadedAt`, UTC), la personne qui a chargé
     (`LoadedBy`), et trois textes facultatifs : `DefaultLanguage` et `GeneratedAt`, tels que la source les a écrits,
     et `SourceName`, le nom du fichier, jamais un chemin. Sa clé est le projet.
   - `Rule`, une par numéro : `Id`, `Title`, `Text`, `Status` (`RuleStatus` : proposée, approuvée, retirée), et les
     facultatifs `Example`, `SourceVersion`, `ApprovedBy`, `ApprovedOn`, `UpdatedOn`, `Url`. **Sa clé est le projet
     puis le numéro, dans cet ordre** : le contrôle des enregistrements sans version relit par la première colonne de
     la clé, qui doit être un identifiant.

   Un référentiel existe si et seulement s'il a au moins une règle : un document sans règle retire le référentiel.
   L'en-tête n'a pas de version, parce que le format n'en a pas. `SourceVersion` est le nombre que la source donne à
   sa règle ; il n'a aucun rapport avec la version de concurrence. `GeneratedAt` n'est pas une date de l'application :
   c'est un texte de la source, gardé avec son décalage horaire et vérifié sans `DateTimeOffset`, interdit au domaine
   (ADR 008).
3. **Ni l'en-tête ni la règle n'ont de version.** Le chargement et le retrait se contrôlent sur la version du projet,
   qu'ils font avancer (`Touch` du projet), comme le glossaire. Les deux types entrent dans la liste exacte des
   enregistrements sans version, chacun avec sa raison : `RuleSet` est remplacé en entier par un chargement ; `Rule`
   n'est écrite que par le chargement de son référentiel, jamais une à une. Le chargement et le retrait sont des
   réglages du projet : ils n'entrent pas dans l'annulation des cartes.
4. **Aucune collection dans un enregistrement.**
   - Les textes par langue d'une règle sont une structure de valeur, `RuleText`, dont l'égalité est écrite **dans le
     type**, une seule fois : mêmes codes et mêmes textes, entrée par entrée, à l'identique. Elle copie ses entrées à
     la construction, les garde dans un seul ordre (celui de l'étape 6 du point 8), quel que soit l'ordre reçu, et ne
     les rend qu'en lecture.
   - `Rule` et `RuleSet` n'ont aucun `Equals` écrit à la main : un champ ajouté plus tard entre de lui-même dans
     l'égalité du compilateur.
   - Les numéros cités par une fiche sont, dans l'enregistrement `StepSheet`, un texte simple (`RuleIds` : les numéros
     dans l'ordre de la saisie, joints par une virgule). La liste typée vit dans le contenu de la fiche
     (`SheetContent`), qui n'est pas un enregistrement du modèle.

   `RuleText` dans `Rule` est une exception nommée à l'ADR 026, qui garde des types simples dans les enregistrements :
   une table de langues n'a pas de forme simple, et la base lui donne un convertisseur (lot 2).

   **Un état n'a qu'une écriture**, pour que deux enregistrements de même sens soient toujours égaux :

   | État | Seule écriture permise | Jamais |
   |---|---|---|
   | Une règle sans exemple | `Example` vide, la valeur par défaut de la structure | `null`, une table rangée `[]` en base |
   | Une fiche qui ne cite aucune règle | `StepSheet.RuleIds` nul | le texte vide |
   | Un champ facultatif absent (`DefaultLanguage`, `GeneratedAt`, `SourceName`, `ApprovedBy`, `Url`) | `null` | le texte vide |
   | Les langues d'un texte | l'ordre unique de `RuleLanguages.Order` | l'ordre du document |

   Une entrée du journal écrite par une 3.4 ne porte pas de numéros : la propriété prend `null`, qui est bien
   l'écriture de « aucune règle citée ». Elle reste donc égale à la ligne de la base, et son annulation passe.
5. **Les textes sont ceux de la source, gardés tels quels.** Topogenia ne les traduit pas, ne les rogne pas et ne les
   interprète pas : ils s'affichent en texte brut. Ils ne passent jamais par `TextRules`. Ils ont leurs propres règles
   (`RuleTexts`), les mêmes pour le document de règles, le `.pmap` 1.6 et le paquet 2.5. Un texte est une ligne (titre,
   « approuvée par » : 200 au plus) ou un bloc (texte, exemple : 5 000 au plus). Trois contrôles, dans cet ordre ; le
   premier défaut d'un texte est rendu :
   1. un caractère refusé : un demi-substitut isolé ; un caractère de contrôle (`U+0000` à `U+001F`, `U+007F` à
      `U+009F`), `U+2028`, `U+2029` ; les neuf caractères à état (`U+202A` à `U+202E`, `U+2066` à `U+2069`) ; les
      non-caractères `U+FFFE` et `U+FFFF`. Dans un bloc, la tabulation, `\n` et `\r\n` sont permis ; un `\r` seul
      reste refusé ;
   2. la longueur, **en points de code**, sur le texte reçu : un `\r\n` compte deux, un caractère hors du plan de base
      compte un ;
   3. un texte vide ou fait uniquement de blancs. Les blancs sont une liste écrite, identique à celle du schéma publié,
      et non `char.IsWhiteSpace` : l'espace, `U+00A0`, `U+1680`, `U+2000` à `U+200A`, `U+202F`, `U+205F`, `U+3000`,
      `U+FEFF`, plus la tabulation et les sauts de ligne dans un bloc.

   Restent permis : `<`, `>`, `&`, les espaces de tête et de fin, les marques de sens simples (`U+200E`, `U+200F`) et
   les liants (`U+200C`, `U+200D`). Le texte gardé est le texte reçu ; seul `\r\n` est lu `\n`, après la mesure
   (`RuleTexts.Kept`). Cette lecture vaut pour un document de règles ; un paquet porte les textes tels qu'ils sont
   rangés, donc jamais `\r` (format 2.5, entrée `rules.json`), et l'import refuse un texte que la lecture changerait
   (point 17). Les règles sont un format neuf : aucun fichier d'avant n'est à tolérer. La liste des caractères à état et des
   non-caractères n'est pas recopiée : `RuleTexts` appelle le prédicat public de `Values\TextRules.cs`.
6. **Le numéro et le code de langue.**
   - Un numéro : 1 à 40 caractères parmi `A-Z a-z 0-9 . _ -`, des lettres latines sans accent. Il est comparé à
     l'identique (`PRET-001` et `pret-001` sont deux règles) et jamais rogné. Son motif finit par `\z` : en .NET, `$`
     accepterait un saut de ligne final.
   - Un code de langue : `^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*\z`, 35 caractères au plus, gardé tel qu'écrit. Deux codes
     désignent la même langue sans tenir compte de la casse (`pt-BR` et `pt-br`). Deux clés d'un même texte égales
     sans la casse refusent le document.
   - Un texte donné sans langue est rangé sous `defaultLanguage` s'il est donné, sinon sous `und` (« indéterminée »,
     BCP 47). Une source peut aussi écrire `und` elle-même.
7. **L'adresse, les dates, le nom du fichier.**
   - L'adresse d'une règle (`RuleAddress`) : 2 000 points de code au plus ; elle est contrôlée **sur son texte, avant
     le lecteur d'adresses de la plateforme** (`Uri`), parce que celui-ci accepte ce que la règle refuse (un préfixe en
     majuscules, un saut de ligne final, le port 0) ; relue ensuite par lui, elle doit être une adresse absolue du
     schéma `https` avec un hôte. Enfin **l'hôte écrit est celui que le navigateur ouvre** : hors des crochets, l'hôte
     privé de son point final, relu seul par le même lecteur, est rendu tel qu'il est écrit, comparé sans tenir compte de
     la casse ASCII ; et quand sa dernière partie est un nombre pour un navigateur (des chiffres, ou `0x` et des chiffres
     hexadécimaux), il est fait de quatre nombres de 0 à 255. Comme un navigateur, le lecteur réécrit un hôte numérique
     abrégé (`1.2.3` s'ouvre sur `1.2.0.3`, `2130706433` ou `0x7f.1` sur `127.0.0.1`, `192.168.001.001` sur
     `192.168.1.1`) ; suivi d'un point final (`2130706433.`), ou réduit à `0x`, il le lit comme un nom, quand un
     navigateur ouvre `127.0.0.1` ou `0.0.0.0`. Un hôte numérique s'écrit donc sous sa forme de quatre nombres, avec ou
     sans point final, celle que le navigateur ouvrira. Une adresse de version 6 entre crochets ne peut pas imiter un nom,
     et sa forme canonique n'est pas exigée. Une adresse trop longue est rendue par `TEXTE_TROP_LONG` (raison `too_long`, `max`
     2 000), toute autre faute par `ADRESSE_INVALIDE` (raison `address`).
     **Ses caractères : de l'ASCII imprimable seulement** (`U+0021` à `U+007E`), comme un URI de la RFC 3986, sauf les
     neuf signes qu'elle ne permet pas en clair (le guillemet double, `<`, `>`, la barre inverse, `^`, l'accent grave,
     `{`, `|`, `}`), et un `%` toujours suivi de deux chiffres hexadécimaux. Un caractère hors de l'ASCII s'écrit en
     pourcentage, un hôte international sous sa forme `xn--`. L'hôte et le port ne s'écrivent qu'avec les lettres de
     `A` à `Z` et de `a` à `z`, les chiffres, le point, le trait d'union, le trait de soulignement, les deux-points et
     les crochets, sans `@` avant le chemin ; un hôte non vide, entre crochets pour une adresse de version 6, puis au
     plus un port de 1 à 65 535. Cette forme positive remplace trois listes de refus trouvées percées par les
     relectures (les caractères invisibles et l'hôte d'une autre écriture ; un point d'une autre écriture, que le
     lecteur de la plateforme prenait pour un point ; une lettre d'une écriture de droite à gauche dans le chemin,
     que l'affichage peut réordonner) : ce que l'œil lit avant le clic est ce où l'adresse mène. Pour la même
     raison l'écran l'affiche entière, dans un passage isolé écrit de gauche à droite, et ne la décode jamais.
     L'adresse est gardée telle qu'écrite : l'application l'affiche ainsi et ne l'appelle jamais. Le fichier du cœur
     n'écrit aucune adresse, même en commentaire : il emploie les constantes de `Uri`.
   - `approvedOn` et `updatedOn` : exactement `AAAA-MM-JJ`, un vrai jour. `generatedAt` : la forme RFC 3339 du schéma,
     un vrai jour, une heure de 00 à 23, des minutes et des secondes de 00 à 59, puis des décimales de seconde
     permises (un point et au moins un chiffre, sans nombre fixé de chiffres : `RuleDates.IsInstant`, comme le contrat
     `regles-1.0`, section 3, et le motif `(\.[0-9]+)?` de son schéma ; essai
     `RuleReadingDateTests.An_instant_of_the_form_of_the_contract_is_kept_as_written_with_its_offset`, et
     `2026-11-24T08:00:00.Z` refusé), un décalage de 00:00 à 23:59 ; 40
     points de code au plus. Un `generatedAt` trop long est rendu par `TEXTE_TROP_LONG` (`max` 40), toute autre faute
     par `VALEUR_INVALIDE` (raison `date`). Il est gardé tel qu'écrit, décalage compris, jamais converti.
   - Le nom du fichier est nettoyé, il ne refuse jamais un chargement, et c'est le cœur qui porte la règle, une fois,
     quel que soit l'appelant. Ce que le cœur garde : rien, ou un nom de 1 à 255 points de code, sans chemin (ni `\`,
     ni `/`, ni `:`), sans caractère refusé dans une ligne, sans blanc de tête ni de fin. Un nom vide après nettoyage
     n'est pas gardé. Le nettoyage (`RuleTexts.FileName`) garde la dernière partie du nom, retire les caractères
     refusés dans une ligne et `U+FEFF`, rogne les blancs, coupe à 255 points de code sans couper une paire, puis rogne
     de nouveau (tranché le 28/11/2026, voir « Encore ouvert »).
8. **La langue affichée, en six étapes.** Une seule règle, `RuleLanguages.Shown(texte, langue demandée, langue par
   défaut)`, rend l'entrée choisie (son code tel qu'écrit, et son texte), ou rien pour un texte vide. La langue
   demandée est celle de l'interface, ou de la présentation en cours. La langue principale d'un code est ce qui
   précède son premier `-`. **Toute comparaison ignore la casse, et l'ordre est l'ordre ordinal sans tenir compte de
   la casse.**
   1. l'entrée dont le code est la langue demandée ;
   2. l'entrée dont le code est la langue principale de la langue demandée (`pt-BR` trouve `pt`) ;
   3. la première entrée, dans l'ordre de l'étape 6, dont la langue principale est celle de la langue demandée (`pt`
      trouve `pt-BR`, `zh` trouve `zh-Hans` avant `zh-Hant`) ;
   4. si une langue par défaut est donnée : les étapes 1 à 3, appliquées à elle ;
   5. l'entrée `und` ;
   6. la première entrée dans l'ordre ordinal sans tenir compte de la casse.

   Sans langue demandée, ou si elle n'a pas la forme d'un code, on commence à l'étape 4. L'étape 4 est sautée sans
   langue par défaut. Chaque champ choisit pour lui-même : le titre peut venir en anglais et l'exemple en français.
   Le serveur rend ce choix (champ `shown`) ; l'interface ne le refait pas.

   | Demandée | Par défaut | Codes du texte | Rendu | Étape |
   |---|---|---|---|---|
   | `pt` | `en` | `en`, `pt-BR` | `pt-BR` | 3 |
   | `fr` | `pt` | `es`, `pt-BR` | `pt-BR` | 4, par son étape 3 |
   | `en` | aucune | `fr`, `und` | `und` | 5 |
   | `fr` | aucune | `pt-BR`, `pt-ao` | `pt-ao` | 6 (l'ordre brut donnerait `pt-BR`) |

   L'étape 5 donne sa place à `und` : après la langue demandée et la langue par défaut, avant le repli sur l'ordre.
   Une source qui ajoute plus tard `defaultLanguage` fait passer ses textes de `und` à cette langue : ces règles
   paraissent « modifiées » à l'aperçu, et l'aperçu le dit.
9. **`RuleLanguages` est le seul lieu où deux codes de langue de règles se comparent.** `Values\RuleLanguages.cs` est
   inscrit comme second fichier permis du détecteur de la langue d'origine, à côté de `Values\LocalizedText.cs`. Le
   détecteur devient ainsi le gardien de la règle : une comparaison de codes écrite ailleurs fait tomber l'essai
   d'architecture, et un fichier permis qui n'en porterait plus aucune le fait tomber aussi. Les autres fichiers
   appellent `RuleLanguages.Same`, trient par `RuleLanguages.Order` et cherchent les doubles par un ensemble muni de
   ce comparateur.
10. **Lire un document : tous les défauts, puis un contenu vérifié.** `RuleSetReading.Read(projet, document)` vérifie
    le document règle par règle et rassemble **tous** ses défauts ; sans défaut, il rend un contenu vérifié,
    `RuleSetContent`, qui n'a pas de constructeur public : le remplacement et l'aperçu ne reçoivent que ce que la
    lecture a accepté. Le lecteur du fichier tient ce qui relève du fichier (taille, encodage, JSON strict, clés en
    double, types, `formatVersion`) ; tout le reste est ici, une fois, pour le document de règles comme pour le
    `rules` d'un `.pmap`. `null` vaut absent ; une langue à `null` compte comme absente, mais sa clé compte pour le
    double sans la casse. Ordre des défauts : la racine, puis chaque règle dans l'ordre du document, ses champs dans
    l'ordre du contrat, ses langues dans l'ordre reçu ; un défaut par champ et par langue ; un numéro en double est
    signalé à partir de sa seconde occurrence. **Une exception : un texte de plus de 200 langues** rend ce seul défaut
    (`too_many`, `max` 200) et ses langues ne sont pas lues, si bien qu'un code ou un caractère fautif dans l'une d'elles
    n'est pas nommé (`RuleSetReading.ByLanguage` ; essai
    `RuleReadingLanguageTests.A_text_in_200_languages_is_accepted_and_one_in_201_is_refused_with_the_bound`) : une borne
    ne se parcourt pas. Les autres champs de la règle et les autres règles sont lus ; au-delà de 2 000 règles, le défaut
    `rules` et ceux de chaque règle sont rendus ensemble. **Aucun code d'erreur nouveau** : les codes qui existent, plus une
    raison stable.

    | Cause | Code | Raison |
    |---|---|---|
    | Champ obligatoire absent | `CHAMP_OBLIGATOIRE` | `missing` |
    | Texte vide ou blanc ; aucune langue avec un texte | `CHAMP_OBLIGATOIRE` | `blank`, `no_language` |
    | Trop long (avec `max`), une adresse et `generatedAt` compris | `TEXTE_TROP_LONG` | `too_long` |
    | Caractère refusé, saut de ligne dans une ligne | `VALEUR_INVALIDE` | `character` |
    | Forme du numéro ; numéro en double | `VALEUR_INVALIDE` | `shape`, `duplicate` |
    | État inconnu ; version hors de 1 à 2 147 483 647 ; date | `VALEUR_INVALIDE` | `status`, `range`, `date` |
    | Code de langue ; deux codes égaux sans la casse | `LANGUE_INVALIDE` | `language`, `language_duplicate` |
    | Toute autre faute d'une adresse | `ADRESSE_INVALIDE` | `address` |
    | Plus de 2 000 règles, plus de 200 langues dans un texte (avec `max`) | `VALEUR_INVALIDE` | `too_many` |

    Le refus est `FICHIER_INVALIDE`, avec la liste des défauts sous la clé `errors` : pour chacun, son chemin
    (`rules[3].title.fr`), son code, et les valeurs `id`, `reason`, `max`. **Au plus 500 défauts sont rendus, dans
    l'ordre du document, et tous sont comptés** (`count` du refus ; `RuleSetReading.FaultsMax`), comme le lecteur d'un
    `.pmap` : un document fautif de 5 Mio ne fait pas une réponse sans borne (tranché le 28/11/2026 ; écart au contrat
    du format, qui ne le dit pas encore).
11. **Remplacer en place, prévoir, retirer.** `RuleSetRules.Replace(espace, contexte, contenu, nom du fichier)` :
    l'en-tête est modifié en place s'il existe, créé sinon ; chaque règle du contenu est posée sous sa clé (même
    contenu : rien ; contenu différent : modification ; numéro nouveau : création) ; chaque règle dont le numéro n'est
    plus dans le contenu est retirée. L'en-tête est posé à chaque chargement, avec l'instant, la personne et le nom du
    fichier, et le projet est marqué changé (`RuleSetRules.Replace`, `Touch` du projet) : un nouveau chargement du même
    document avance donc la version du projet même quand aucune règle ne change, par son en-tête (essai
    `RuleSetReplaceTests.The_same_document_loaded_again_changes_the_header_only`). Seul un chargement en tout point égal
    (même instant, même personne, même nom, même contenu) n'écrit rien et laisse la version, la marque ne valant que si
    l'opération change un enregistrement (`ProjectWorkspace.Commit` ; essai
    `RuleSetReplaceTests.A_load_moves_the_version_of_the_project_on`). `RuleSetRules.Remove` n'avance la version que
    s'il retire quelque chose (essai `RuleSetReplaceTests.Removing_nothing_changes_nothing`). **Un numéro n'est
    jamais retiré puis recréé dans une même écriture.** L'auteur et l'instant du chargement viennent du contexte de
    l'opération, seul à lire l'horloge ; l'instant peut aussi être remis par l'appelant, pour un fichier qui porte le
    sien. `Replace` rend les nombres de règles ajoutées, modifiées et disparues. Un contenu sans règle revient à
    `RuleSetRules.Remove`, qui retire les règles puis l'en-tête. `RuleSetRules.Preview` n'écrit rien et rend cinq
    listes de numéros : ajoutées, modifiées, disparues, disparues encore citées, et retirées par la source (`retired`)
    encore citées. Il reçoit les numéros cités de son appelant.
12. **Le champ « Règles appliquées » d'une fiche.** Une fiche cite des numéros (`SheetInput.Rules`,
    `SheetContent.RuleIds`), gardés dans l'ordre de la saisie.
    - **Une fonction unique**, `RuleIdList.IsValidList`, dit si une liste est valide : chaque entrée de forme valide,
      aucun numéro deux fois, 50 au plus. Elle a trois appelants et aucune copie : le brouillon saisi, le brouillon
      importé et les versions figées. Un numéro en double ou de forme invalide est refusé (`VALEUR_INVALIDE` sur
      `rules`, avec `max` 50), jamais retiré en silence.
    - **Un numéro cité n'a pas besoin d'exister dans le référentiel** : un numéro connu montre sa définition, un
      numéro inconnu montre « Règle à définir ».
    - **Le statut.** Citer une règle, c'est remplir la fiche : `SheetContent.IsEmpty` compte les numéros. Une fiche
      qui ne cite qu'une règle est créée, elle est un brouillon, et ce brouillon se valide.
    - **La complétude.** Citer une règle n'est pas une rubrique à remplir : `rules` n'entre pas dans les champs
      comptés, la jauge reste sur ses sept éléments (`CountedItems = 7`) et ne bouge pas.
    - Les mêmes numéros enregistrés de nouveau ne changent rien ; un autre ordre est un changement. Une fiche
      enregistrée sans numéro garde `null`, jamais un texte vide. `SheetInput.Rules` absent vaut « aucune règle » et
      efface : chaque appelant le remplit.
13. **Le contenu figé d'une version.** `SheetJson.Freeze` écrit la clé `rules`, une liste de textes, seulement si la
    liste n'est pas vide, **entre `free_text` et `filled_count`** ; `Thaw` la relit, et une clé absente vaut une liste
    vide. La clé n'entre pas dans `filled_count`. Cet ajout ne change donc rien à la forme figée d'une version validée
    par une 3.4 : elle se relit sans changement et reste acceptée à l'import. `StepSheetVersion` ne change pas : les
    numéros vivent dans son contenu figé.
14. **Les citations se lisent par la règle de visibilité des fiches.** `RuleUsage.Of(espace, qui regarde)` rend les
    numéros cités avec les étapes de chacun, et les numéros cités inconnus du référentiel. Une étape compte si elle
    est vivante sur une carte vivante. Ses numéros sont ceux du contenu que la personne peut lire
    (`VisibleSheets.ContentOf`, la règle de visibilité des fiches) : un lecteur n'apprend pas ce qu'un brouillon cite. Aucune suite de fiches
    n'est lue hors des membres déjà inscrits pour cela. Les étapes viennent dans l'ordre des cartes, puis de lecture.
15. **Ce que l'assistant ne reçoit jamais.** Ni le référentiel (l'entrée `rules.json` d'un paquet décrit, le `rules`
    d'un `.pmap` qui lui est donné), ni les numéros cités par les fiches, ni la clé `rules` du contenu figé d'une
    version validée. Pour ce dernier, le cœur offre une méthode publique, `SheetJson.WithoutRules(contenu figé)` :
    1. le texte reçu est exactement sa propre forme figée, à l'échappement près (il ne cite donc aucune règle, et ne
       porte aucune clé, place ni écriture que l'application n'écrit pas) : il est rendu tel quel, à l'octet près ;
    2. tout autre texte qui se dégèle (il cite des règles, ou sa forme est inattendue) est regelé sans ses numéros,
       avec le `filled_count` rangé dans la version ; toute clé qu'il ne lit pas tombe ;
    3. il ne se dégèle pas : le gel du contenu vide est rendu, jamais le texte reçu.

    Précisé le 28/11/2026 (le premier cas disait « se dégèle et ne cite aucune règle ») : un texte de forme inattendue
    ne laisse ainsi jamais passer un numéro vers l'assistant. Conséquence acceptée : une version très ancienne qui porte
    un champ retiré depuis est rendue regelée, pas à l'identique ; ce texte ne sert qu'à l'assistant, jamais à écrire
    un fichier.

    Le résultat ne porte donc jamais un numéro, et il est lui-même une forme figée valide. Les versions ne sont pas
    supprimées : elles sont récrites pour la seule description donnée à l'assistant. Ses consignes restent sur les
    formats sans règles (`.pmap` 1.5, paquet 2.4) : il n'apprend pas à écrire des règles. En retour, une proposition
    de l'assistant ne porte jamais de référentiel, et une proposition appliquée garde les numéros cités des fiches.
16. **La purge.** Avec le projet entier seulement : les règles, puis leur en-tête, et le projet reste le dernier (les
    clés étrangères refusent toute suppression d'un parent avant ses enfants). La purge d'un lot de suppression laisse
    le référentiel. Les numéros cités partent avec leur fiche : ils sont dans son enregistrement.
17. **L'import d'un paquet.** `ImportedRecords.Violations` vérifie l'en-tête et les règles dans le cœur, avant toute
    écriture. Chaque valeur passe par les règles des points 5 à 7, jamais par celles des textes saisis. Les champs
    fautifs sont nommés : `rules.count` (un en-tête sans règle, des règles sans en-tête, plus de 2 000 règles),
    `rules.defaultLanguage`, `rules.generatedAt`, `rules.sourceName`, `rule.id`, `rule.title`, `rule.text`,
    `rule.example`, `rule.status`, `rule.version`, `rule.approvedBy`, `rule.url`. Le cœur est la porte : il nomme aussi
    un en-tête ou une règle d'un autre projet (`rules.project`, `rule.project`) et une date de chargement qui n'est pas
    en temps universel (`rules.loadedAt`), comme `Replace` l'exige. Chaque règle du paquet est récrite en document d'une
    règle et passée par la lecture du point 10 : aucun contrôle n'est écrit une seconde fois. **Une seule chose
    s'ajoute après la lecture** : le titre, le texte et l'exemple qu'elle rend doivent être égaux à ceux du paquet
    (`ImportedRecords.Rules`). Un paquet porte les textes tels qu'ils sont rangés, fins de ligne en `\n` :
    **un retour chariot y est refusé dans un texte de règle**, et les schémas le refusent aussi, celui du paquet 2.5
    (`schemas\topogenia-package-2.5.schema.json`, `ruleLongText`) comme celui du `.pmap` 1.6
    (`schemas\pmap-1.6.schema.json`, `rule_text`) ; seul un document de règles chargé accepte `\r\n`, qu'il lit `\n`
    (point 5). Un texte qui porte `\r\n`, lu
    `\n` dans un document chargé par le menu et rangé ainsi, est donc refusé dans un paquet par `rule.text` (ou
    `rule.example`) : l'import ne récrit rien en silence, parce que l'empreinte d'un contenu dépend du texte exact
    (essai `ImportedRulesTests.The_differences_the_contract_names_are_the_only_ones`). Un chargement n'est jamais refusé pour le nom de
    son fichier, mais un paquet ou un `.pmap` dont le nom n'est pas déjà propre l'est : ce nom a été écrit par
    l'application. Les numéros d'un brouillon importé doivent être exactement ce que l'application écrit (rien, ou
    une liste valide) ; ceux d'une version figée passent par la fonction unique du point 12. Le refus reste
    `PAQUET_INVALIDE`, raison `values`.
18. **Les bornes.**

    | Ce qui est borné | Borne | Tenue par |
    |---|---|---|
    | Règles d'un référentiel | 1 à 2 000 | le cœur (lecture, import) |
    | Numéros cités par une fiche | 50 | le cœur (`RuleIdList.IsValidList`) |
    | Numéro | 1 à 40 caractères | le cœur |
    | Numéros d'une fiche dans son enregistrement | 2 049 caractères ASCII (50 numéros de 40, 49 virgules) | conséquence des deux bornes |
    | Titre, « approuvée par » | 200 points de code | le cœur |
    | Texte, exemple | 5 000 points de code | le cœur |
    | Code de langue | 35 caractères | le cœur |
    | Adresse | 2 000 points de code ; port de 1 à 65 535 | le cœur |
    | `generatedAt` | 40 points de code | le cœur |
    | Langues d'un texte | 200 | le cœur |
    | Défauts rendus par un refus | 500, tous comptés | le cœur |
    | Nom du fichier | 255 points de code, coupé au-delà | le cœur |
    | Version donnée par la source | 1 à 2 147 483 647 | le cœur |
    | Document de règles | 5 Mio | le lecteur du fichier, hors du cœur |
19. **Où va chaque chose.** Les valeurs sont dans `Values\` (`RuleIdList`, `RuleText`, `RuleLanguages`, `RuleTexts`,
    `RuleAddress`, `RuleDates`, et `RuleStatus` parmi les listes fermées), les enregistrements dans `Model\`, les
    opérations dans un dossier neuf, `Rules\` (`RuleSetDocument`, `RuleFault`, `RuleSetReading`, `RuleSetRules`,
    `RuleUsage`). L'ordre des couches l'impose : `Model` ne lit que `Errors` et `Values` ; et `Sheets` doit lire la
    forme d'un numéro sans dépendre de `Rules`, qui lit les fiches pour compter les citations. `Rules` lit `Values`,
    `Model`, `Workspace`, `Sheets` et `Errors` ; `Sheets` et `Trash` ne lisent pas `Rules` ; `Projects` lit `Rules`,
    jamais l'inverse. `RuleTexts`, `RuleAddress` et `RuleDates` restent internes : les essais les atteignent par la
    lecture d'un document et par l'import.

## Écarté

- **Lire les règles à l'adresse de la source.** Ce serait un appel sortant (ADR 014), et le service informatique le
  plus strict ne l'accepterait pas. Décision du porteur du projet : un fichier, chargé par une personne.
- **Ranger les règles comme le glossaire ou comme des traductions.** Le glossaire est un texte de 4 000 caractères ;
  le modèle des traductions porte un champ par type d'objet, pour des textes que Topogenia traduit. Les textes d'une
  règle sont ceux de la source.
- **Une liste ou un dictionnaire dans `Rule` ou dans `StepSheet`.** Un enregistrement compare une collection par
  référence : après une relecture de la base, deux règles identiques seraient différentes, et tout second chargement,
  tout retrait et la purge seraient refusés (`CONFLIT_VERSION`).
- **Un `Equals` écrit à la main sur l'enregistrement.** Il oublierait le prochain champ ajouté. L'égalité est écrite
  dans le type de la valeur, une fois.
- **Une version propre au référentiel ou à chaque règle.** Le référentiel est remplacé en bloc par la source : la
  version du projet suffit à voir deux chargements qui se croisent.
- **Supprimer tout le référentiel puis le recréer à chaque chargement.** Un numéro serait retiré puis recréé sous la
  même clé dans une même écriture. Le remplacement modifie en place.
- **Passer les textes d'une règle par `TextRules`.** Il rogne, refuse `<` et compte en unités UTF-16 : le texte de la
  source serait changé, et le cœur ne dirait pas la même chose que le schéma publié.
- **Tolérer les caractères à état, comme dans les fichiers d'avant.** Les règles sont un format neuf : rien d'ancien
  n'est à relire.
- **La langue affichée en quatre étapes** (exacte, langue principale, langue par défaut, première dans l'ordre). Une
  interface en `pt` ne trouvait jamais un texte `pt-BR` et montrait la langue par défaut ; `und` tombait à une place
  due au hasard de l'alphabet. L'audit l'a montré, et sa séquence en six étapes la remplace.
- **Le tri ordinal brut des codes.** `pt-BR` y passe avant `pt-ao`, alors que les codes se comparent sans la casse.
- **Le choix de la langue refait par l'interface.** Deux implémentations d'une même règle finissent par diverger.
- **N'écrire aucune comparaison de codes** (tout par des dictionnaires à comparateur, que le détecteur ne voit pas),
  plutôt que d'inscrire `RuleLanguages.cs`. Le choix « sans la casse » s'écrirait dans plusieurs fichiers, et rien ne
  le garderait.
- **Interdire `:` dans une adresse.** Le contrat admet un port.
- **Refuser un chargement pour le nom de son fichier.** Le nom n'est qu'affiché : il est nettoyé.
- **`DateTimeOffset` pour `generatedAt`.** Il est interdit au domaine. La date de la source reste un texte.
- **Compter les règles citées dans la complétude.** Citer une règle n'est pas une rubrique ; la jauge de toutes les
  fiches existantes changerait.
- **Exiger qu'un numéro cité existe.** Une fiche s'écrit avant le chargement du référentiel, et un rechargement fait
  disparaître des numéros : « Règle à définir » le montre sans rien refuser.
- **Des codes d'erreur nouveaux.** Un essai de l'hôte exige un message par langue pour chaque code, et ces messages
  ne s'écrivent qu'au lot 2 : un essai resterait rouge entre deux lots. Les codes existants et une raison stable
  suffisent.
- **Donner à l'assistant le contenu figé tel quel, ou supprimer les versions qui citent des règles.** Le premier
  ferait sortir des numéros ; le second perdrait des versions validées.
- **Mettre les formats 1.6 et 2.5 dans les consignes de l'assistant.** Des schémas en plus dans chaque consigne, et
  il apprendrait à écrire des règles.
- **Les valeurs dans `Rules\`**, comme le plan l'écrivait. `Model` ne peut pas lire ce dossier, et `Sheets` et
  `Rules` se liraient l'un l'autre.

## Conséquences

Pour le cœur (lot 1) :

- Un dossier neuf, `Rules\`, six fichiers de valeurs, un fichier d'enregistrements, vingt types publics, et cinq
  membres sur des types existants (`StepSheet.RuleIds`, `SheetInput.Rules`, `SheetContent.RuleIds`,
  `SheetContentReader.RulesKey`, `SheetJson.WithoutRules`). Aucune dépendance, aucun appel sortant, aucun code
  d'erreur nouveau.
- Deux listes des essais d'architecture s'allongent : les enregistrements sans version (`RuleSet`, `Rule`) et les
  fichiers permis du détecteur de la langue d'origine (`Values\RuleLanguages.cs`).
- Tout ce que cette décision demande au cœur doit y être avant son paquet 3.5.0 : aucune de ses parties ne peut être
  reportée après.

Pour le lot 2 (lecture du fichier, commandes, base, API) :

- Le lecteur du fichier tient la taille (5 Mio), l'encodage, le JSON strict et les clés en double, puis remet un
  `RuleSetDocument` et le nom du fichier tel que reçu : le cœur nettoie le nom.
- La table des règles a pour clé le projet puis le numéro, dans cet ordre, et compare le numéro à l'identique sur les
  deux moteurs (collation binaire, ADR 038). `RuleText` se range par un convertisseur dans une colonne de texte en
  JSON : colonne nulle pour un texte vide, jamais `[]`, et les entrées relues passent par le constructeur. Les
  numéros d'une fiche : une colonne ASCII de 2 049 caractères, nulle sans numéro. Un essai de persistance charge,
  recharge le même document, retire et purge, sans `CONFLIT_VERSION`.
- Le chargement et le retrait contrôlent la version du projet et restent hors du journal d'annulation. Leur audit
  porte les nombres rendus par `Replace` et la date du document : jamais un texte de règle, jamais le nom du fichier.
  Un essai relit une entrée de journal d'une 3.4, sans numéros, et l'annule.
- Le référentiel est chargé dans l'espace pour les commandes et les requêtes des règles, la purge du projet entier,
  l'import, l'export et la duplication.
- La description donnée à l'assistant passe chaque contenu figé par `SheetJson.WithoutRules` ; un essai d'isolation
  prend une fiche validée qui cite une règle, retirée ensuite du brouillon.
- La réponse des règles porte `shown`, calculé champ par champ par `RuleLanguages.Shown` avec la langue par défaut de
  l'en-tête. Les appelants qui construisent une saisie de fiche remplissent `Rules`.
- Les messages des refus, dans les dix-huit langues, s'écrivent à ce lot.

Pour le lot 3 (formats) :

- Le lecteur d'un `.pmap` 1.6 remet le même `RuleSetDocument` à la même lecture, puis remplace avec l'instant et le
  nom du fichier ; l'écrivain lit les règles et les entrées de chaque texte dans leur ordre.
- Le paquet 2.5 construit les enregistrements tels quels, et l'import du cœur nomme les champs fautifs. La personne
  qui a chargé est l'importateur dans un paquet sans les personnes, et compte parmi les personnes nommées sinon.
- Le contenu figé ne s'écrit que par `SheetJson.Freeze`. Le format 1.6 ou 2.5 est écrit dès que le projet a un
  référentiel, ou qu'un brouillon ou une version figée cite un numéro ; sinon l'application écrit la plus ancienne
  version qui porte le contenu, et une 3.4 ouvre encore le fichier.
- Le format écrit, à l'identique de cette décision : la place de `rules` dans la forme figée, les caractères refusés,
  l'adresse, la langue affichée en six étapes.

Les écrans (le chargement et son aperçu, la définition d'une règle, le bouton de retrait, l'annexe du PDF) ne sont pas
décidés ici : ils montrent ce que le cœur rend.

## Encore ouvert

Rien. Les deux points que cette décision laissait ouverts quand elle a été écrite sont tranchés le 28/11/2026 :

- **Le nettoyage d'un nom de fichier** suit le contrat et le format : un nom de plus de 255 points de code est coupé
  à 255 (jamais au milieu d'une paire), puis rogné ; `U+FEFF` et les séparateurs de chemin sont retirés (point 7).
  Ce que le cœur garde et ce qu'un fichier accepte restent une seule règle, `RuleTexts.FileName`.
- **Le nombre de défauts rendus par un refus** : 500 au plus, tous comptés (point 10).

Deux points l'étaient déjà, le format repris après l'audit les ayant fixés comme cette décision : les langues d'un
texte s'écrivent dans un fichier dans l'ordre de l'étape 6 (l'ordre ordinal des codes mis en minuscules) ; `U+FEFF`
dans un texte de règle reste un blanc.

## Vérification

Les essais sont écrits avant le code de chaque partie, et vus rouges d'abord ; aucun n'existe quand cette décision est
écrite. Les données sont fictives (un musée : `PRET-001`, « Prêt d'une œuvre »).

- Valeurs : `RuleIdListTests`, `RuleTextTests` (l'égalité, quel que soit l'ordre reçu ; deux règles bâties à part et
  égales), `RuleLanguagesTests` (une étape par essai, et les quatre exemples du tableau).
- Fiche : `SheetRulesTests` (ordre, double refusé, numéro inconnu gardé, brouillon validable, complétude inchangée,
  fiche d'une 3.4 encore annulable), `SheetJsonRulesTests` (la place de la clé, une version d'une 3.4 relue et
  regelée sans changement, le contenu figé sans ses règles).
- Lecture d'un document : les cas du contrat rejoués sur le cœur (`RuleContractCasesTests`), puis textes, langues,
  numéros, défauts, adresses et dates (`RuleReading*Tests`).
- Opérations : `RuleSetReplaceTests`, `RuleSetPreviewTests`, `RuleUsageTests`, `PurgeRulesTests`,
  `ImportedRulesTests`.
- Architecture : la liste des enregistrements sans version, l'ordre des couches, le détecteur de la langue d'origine
  qui trouve sa comparaison dans `RuleLanguages.cs`.
- Témoins de mutation : `Shown` sans son étape 3 puis sans son étape 5, `RuleText.Equals` qui ne compare que les
  codes, la mesure en points de code, la liste des blancs, le contrôle des identifiants d'une adresse et la borne du
  port, le tout ou rien du remplacement, `WithoutRules` qui rendrait le texte reçu.
