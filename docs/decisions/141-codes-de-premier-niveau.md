<!-- 141-codes-de-premier-niveau.md -->
<!-- The first-level codes of the contract of the errors (3.6, lot 5, F-301): the enumeration of ErrorBody.code holds only the codes a refusal carries as its own, read by reflection from the constants of a closed list of classes held by the host (RefusalCodes), never the codes of the details nor the words that compose a message; the catalogue of the messages unchanged; two guards (a message for each first-level code in every language, every class of codes of the solution ranked first-level or detail); revises ADR 056 section 2; the limit of the closed core; what was set aside -->

# 141 - Les codes de premier niveau du contrat des erreurs

Statut : acceptée le 06/12/2026 au lot 5 de la 3.6 (tâche 5.1, F-301), écrite avant son code et ses essais. Révise
l'ADR 056 (section 2 : le code de `ErrorBody`, « l'un des codes du catalogue des messages »). Écrit la règle du plan de
la 3.6, gardé hors du dépôt (III.K, ligne 2365 ; VI, lignes 3160-3163).

## Contexte

- `ErrorSchemaTransformer` (`src/Topogenia.Host/Json/ErrorSchemaTransformer.cs:24`) énumère, pour `ErrorBody.code`,
  toutes les clés du catalogue anglais des messages : 238 clés. `ApiContractTests` l'exige
  (`tests/Topogenia.Host.Tests/Api/ApiContractTests.cs:52`, `:55`) et exige `PMAP_JSON` (`:57`) ; côté interface,
  `web/src/api/client.test.ts:75` exige que `PMAP_JSON` soit un `ServerErrorCode`.
- Le catalogue porte trois sortes de clés (`tests/Topogenia.Host.Tests/Errors/ErrorMessagesTests.cs:52-63`) :
  - les **codes de premier niveau**, ceux qu'un refus (`DomainException`) porte comme le sien et que `ErrorBody.code`
    rend (`src/Topogenia.Host/Errors/ErrorResponses.cs:77`) ;
  - les **sous-codes**, rangés dans `details` : les fautes d'un `.pmap` (`FileErrorCodes`, `PMAP_*`), d'une collection
    (`CollectionErrors`), du fichier d'un document de règles (`RuleFileErrors`, `REGLES_*`), et les raisons des fautes
    de son contenu (`RuleFaultReasons`, clés `REGLE_*` par `RuleFaultMessages.KeyOf`) ;
  - les **mots d'un refus**, qui composent un message sans jamais être un code : `PackageReasonWords`, `FieldWords`,
    `DocumentWords`, `AddressWords` (`src/Topogenia.Host/Errors/RefusalWords.cs`), `TimeWords` (« quelqu'un » compris)
    et `SizeWords.RequestTooLargeKilobytes` (`ErrorResponses.cs`).
- F-301 (audit complet de la 3.5, CYB-71-R1) : le contrat annonce au client des codes que l'hôte n'émet jamais comme
  code. `ServerErrorCode` les accepte, et un module de l'interface pourrait comparer `ApiError.code` à un sous-code sans
  que `tsc` le refuse. Aucun module livré ne le fait aujourd'hui : les sous-codes des essais sont lus dans
  `details.errors`.

## Décision

1. **Le contrat n'énumère que les codes de premier niveau.** Un code est de premier niveau quand un refus le porte comme
   le sien. Un code qui ne paraît que dans `details`, ou une clé qui ne sert qu'à composer un message, n'est pas énuméré.
2. **Une seule liste, dans l'hôte** : `src/Topogenia.Host/Errors/RefusalCodes.cs`. Elle nomme les classes de premier
   niveau et lit leurs constantes de texte par réflexion (`RefusalCodes.FirstLevel`, sans doublon, dans l'ordre
   ordinal) : `ErrorCodes` (le cœur, pris entier), `AssistantErrors`, `DocumentFolderErrors`, `MilestoneErrors`,
   `ProjectCodeErrors`, `SpeechErrors`, `PmapInsertionErrors`. Un code ajouté à l'une de ces classes entre au contrat
   sans autre ligne.
3. **`ErrorSchemaTransformer` énumère cette liste, et rien d'autre** ; il ne lit plus le catalogue. Le schéma garde sa
   forme : `{code, message, details}`, les trois requis.
4. **Le catalogue ne change pas** : il garde ses sous-codes et ses mots, qu'exige toujours
   `ErrorMessagesTests.cs:52-67`. Le message d'un refus, d'une faute ou d'un mot se compose comme avant.
5. **Deux gardes, des essais de l'hôte** (`tests/Topogenia.Host.Tests/Errors/RefusalCodesTests.cs`) :
   - chaque code de premier niveau a son message dans chaque langue de l'hôte ;
   - chaque classe de codes de la solution est rangée : une classe statique d'un projet de `src` dont le nom finit par
     `Errors` ou `ErrorCodes` et qui porte une constante de texte est soit de premier niveau (la liste de
     `RefusalCodes`), soit de détail (la liste de l'essai : `FileErrorCodes`, `CollectionErrors`, `RuleFileErrors`),
     jamais les deux. Une classe nouvelle non rangée fait tomber l'essai : un code nouveau ne sort pas du contrat sans
     qu'on le voie.
6. **L'essai du contrat** (`ApiContractTests`, sur les deux bases) : l'énumération servie égale `RefusalCodes.FirstLevel` ;
   elle contient `INTROUVABLE`, `IA_INDISPONIBLE` et `PROJET_CODES_CORBEILLE_EPUISES` ; elle ne contient aucun sous-code
   (`PMAP_JSON`, `REGLES_JSON`, `COLLECTION_TROP_DE_PROCESSUS`, les raisons `REGLE_*`) ni aucun mot d'un refus.
7. **Côté interface**, `ServerErrorCode = ErrorBody['code']` (`web/src/api/errors.ts:10`) se resserre de lui-même au
   contrat régénéré : `PMAP_JSON` et `NOM_CHAMP_LABEL` n'en sont plus, `CONFLIT_VERSION` en reste
   (`web/src/api/client.test.ts`). Un sous-code se lit dans `details`, comme un texte.

Le geste connu : les contrats publics de refus (Problem Details, RFC 9457) donnent au premier niveau le seul type du
refus et rangent les fautes détaillées dans le corps ; aucun n'énumère comme des codes les textes internes qui composent
un message.

## Écarté

- **Le catalogue entier**, l'état d'avant : il mêle aux codes des sous-codes et des mots, que le client prend pour des
  codes de refus.
- **Une liste des codes écrite à la main** : un code nouveau d'une classe de premier niveau l'oublierait. La liste des
  classes, lue par réflexion, ne l'oublie pas, et la garde des classes rangées couvre une classe nouvelle.
- **Découper `ErrorCodes`** en codes de refus et codes de détail : le cœur est fermé en 3.6.
- **Reconnaître un sous-code par un préfixe de son nom** (`PMAP_`, `REGLES_`, `NOM_CHAMP_`) : une convention de nom n'est
  pas une règle ; `COLLECTION_TROP_DE_PROCESSUS` n'a pas de préfixe, `REGLE_` et `REGLES_` se suivent, et un code de
  premier niveau pourrait en prendre un.
- **Deux catalogues**, les codes d'un côté, les sous-codes et les mots de l'autre : un second fichier dans chacune des
  dix-huit langues, et deux sources pour les messages d'un même refus.

## Conséquences

- L'énumération de `ErrorBody.code` passe de 238 à 95 codes (73 du cœur, 22 hors du cœur). Le contrat
  (`web/src/api/generated/openapi.json`, `schema.ts`) est régénéré ; `exchanges.ts` ne change pas.
- **Limite** : `ErrorCodes` est pris entier, si bien qu'un code du cœur qui ne sert qu'en détail reste énuméré : les
  fautes d'une ligne de la barre de commandes rangées sous `COMMANDE_ERREURS` (`COMMANDE_SYNTAXE`, `COMMANDE_VIDE`),
  celles d'une ligne d'un classeur de traductions rangées sous `TRADUCTIONS_INVALIDES`. Les séparer demande d'ouvrir le
  cœur ; la limite est dite ici et à la clôture de F-301, sans inscription nouvelle au registre.
- Un module de l'interface qui comparerait `ApiError.code` à un sous-code ou à un mot ne compile plus.
- Une classe de codes nouvelle se range en une ligne : dans `RefusalCodes` si un refus porte ses codes, dans la liste
  de détail de `RefusalCodesTests` sinon.
- Le contrat de l'API lie la page et l'hôte d'une même version ; il n'est pas un format de fichier. Aucun `.topogenia`,
  `.pmap`, `.pmaps` ni schéma de `schemas/` ne change ; le cœur, la base et le format ne changent pas.

## Vérification

- `dotnet test tests/Topogenia.Host.Tests --filter "FullyQualifiedName~ApiContractTests|FullyQualifiedName~Host.Tests.Errors"`
  (les deux moteurs).
- Dans `web/` : `npx tsc -b` (les types de `client.test.ts`), `npx vitest run src/api`.
