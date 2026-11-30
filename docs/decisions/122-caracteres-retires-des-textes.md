<!-- 122-caracteres-retires-des-textes.md -->
<!-- The characters taken out of every entered text (3.5, lot 1, F-45): nine direction controls with a state, two non-characters and a lone surrogate, taken out by the one rule of entered texts and never refused, the rule of before for the frozen content, what the readers, the converter and the writers of the files do, the limit of a text made of them alone -->

# 122 - Les caractères retirés des textes

Statut : acceptée le 28/11/2026 (3.5, lot 1, partie F). Tranche F-45 (son point m-4 : `U+202E` accepté dans un nom de
projet) et le constat P0-C6 de l'audit de la 3.5, sur la décision prise avec l'audit. Complète la règle des textes
saisis (annexe A 2.18). L'écriture des chaînes dans les fichiers est l'ADR 124 ; les autres corrections du cœur de la
3.5, l'ADR 123.

## Contexte

- La règle unique des textes saisis, `TextRules.Optional` (`src\Topogenia.Domain\Values\TextRules.cs` (non publié)), rogne le texte,
  puis contrôle la longueur, la balise et les caractères de contrôle. Elle ne voit que la catégorie « Cc » : un
  caractère de sens d'écriture à état passe. Collé dans un nom, `U+202E` inverse l'affichage de tout ce qui le suit,
  jusqu'à sa fermeture : le texte affiché n'est plus le texte écrit. Ces caractères arrivent par copier-coller (un
  chemin copié depuis les propriétés d'un fichier commence par `U+202A`).
- Un paquet importé est comparé à la règle, jamais corrigé : un texte vivant doit être égal à ce qu'elle rend
  (`ImportedRecords`). Le lecteur `.pmap` garde ce que la règle rend. Une version validée de fiche est contrôlée par
  dégel, regel et égalité, puis chaque texte par la règle des textes saisis ; elle ne s'écrit qu'une fois et ne se
  récrit jamais (`SheetWorkflow`).
- Des bases, des paquets et des `.pmap` écrits par la 3.4 peuvent porter ces caractères, dans des textes vivants comme
  dans des versions figées.

## Décision

1. **La liste : trois sortes, et elles seules.** Les neuf caractères de sens d'écriture à état (`U+202A` à `U+202E`,
   `U+2066` à `U+2069`) : chacun change l'ordre d'affichage de ce qui le suit. Les deux non-caractères `U+FFFE` et
   `U+FFFF` : Unicode ne les attribuera jamais, ils ne servent qu'à tromper un outil. Tout demi-substitut UTF-16 sans sa
   paire : ce n'est pas du texte Unicode, il ne s'écrit pas en UTF-8. **Sont gardés** les liants `U+200C` et `U+200D`,
   les marques de sens `U+200E` et `U+200F`, et tout le reste : ils sont sans état, et des écritures réelles en ont
   besoin.
2. **Retirés, jamais refusés.** `TextRules.Optional` retire ces caractères, **puis** rogne, puis fait ses contrôles
   d'aujourd'hui dans leur ordre (vide, longueur, balise, contrôle). Retirer plutôt que refuser : la personne ne voit
   pas ces caractères et ne comprendrait pas un message, comme pour les blancs de tête et de fin, déjà rognés sans rien
   dire. Retirer d'abord : le retrait peut découvrir une espace de bord ou vider le texte, une balise coupée en deux
   par l'un d'eux doit être vue, et la longueur se compte sur ce qui est gardé.
3. **Trois membres publics dans `TextRules`, aucun type nouveau.**
   - `Clean(string?)` : le texte sans ces caractères, rogné, nul s'il est vide ; c'est ce que la règle garde avant ses
     contrôles. Les formats l'emploient pour nettoyer un fichier d'avant et pour écrire (points 5 et 6).
   - `CarriesDropped(string)` : vrai si le texte porte l'un d'eux. Il porte sur un texte et non sur un caractère, parce
     qu'un demi-substitut isolé ne se juge qu'avec son voisin. C'est aussi le prédicat qui refuse ces caractères dans un
     texte de règle (ADR 118).
   - `OptionalAsFrozen(string?, string, int)` : la règle telle que les versions 3.0 à 3.4 l'appliquaient, sans le
     retrait. Elle ne sert qu'au contenu figé d'une version validée (point 4).
   Des comparaisons de `char`, `char.IsHighSurrogate` et `char.IsLowSurrogate` suffisent : rien n'est ajouté à la liste
   des types du cadre permis au domaine.
4. **Le contenu figé garde la règle d'avant.** `ImportedRecords.IsFrozenSheet` contrôle les textes d'une version validée
   par `OptionalAsFrozen` : une version figée qui porte l'un des neuf caractères à état ou des deux non-caractères est
   gardée telle quelle, jamais refusée, jamais récrite (essais `ImportedFrozenSheetTests`,
   `A_frozen_text_that_carries_one_is_kept_as_it_is` et `A_version_that_carries_a_direction_control_is_kept`). Une
   version validée ne se récrit pas ; seules les versions héritées peuvent en porter, la 3.5 ne pouvant plus en créer.
   **Le demi-substitut isolé fait exception : une version figée qui en porte un est refusée**, comme le dit l'ADR 124
   (point 6). Avant ses textes, `IsFrozenSheet` demande `SheetJson.IsFrozenFormOf`, qui passe le texte reçu par
   `CanonicalText.Normalize` ; celle-ci refuse un demi-substitut sans sa paire, et la comparaison rend faux
   (`SheetJson.IsCanonicalForm`). Le paquet est refusé par le nom du champ, `sheet.versions.content` (essai
   `ImportedFrozenSheetTests.A_version_that_holds_a_lone_surrogate_is_refused_by_its_field`). Aucune version écrite par
   l'application n'en porte, ni donc aucune base : à sa place, l'écrivain de la 3.4 mettait l'échappement de `U+FFFD`
   (essai `CanonicalTextEngineTests`), que la 3.5 garde (essai
   `ImportedFrozenSheetTests.A_version_in_which_the_3_4_wrote_a_surrogate_without_its_pair_is_kept`) ; la 3.5 retire le
   demi-substitut des textes saisis (`TextRules`), et `SheetJson.Freeze` le refuse avant d'écrire
   (`CanonicalText.HoldsLoneSurrogate`, ADR 124, point 5). Le cas ne vient que d'un paquet écrit ou
   retouché à la main.
5. **Les textes vivants d'un paquet restent comparés à la règle nouvelle.** Un paquet dont un texte vivant porte l'un de
   ces caractères est refusé par le contrôle du cœur, avec le nom du champ, comme aujourd'hui un texte non rogné. Le
   cœur ne connaît pas la version du fichier : la tolérance d'un fichier d'avant est l'affaire du convertisseur et des
   lecteurs, avant que le cœur le voie.

   | Situation | Règle |
   |---|---|
   | Une saisie dans l'application | les caractères sont retirés (point 2) |
   | Un `.pmap` 1.5 ou antérieur | toujours lu ; son lecteur passe chaque texte par la règle et garde ce qu'elle rend, donc les retire |
   | Un paquet 2.4 ou antérieur | toujours lu ; la conversion vers 2.5 passe chaque texte vivant par `Clean`, avant la validation contre le schéma 2.5 ; les versions figées traversent sans être touchées |
   | Un `.pmap` 1.6 | refusé s'il en porte un, par `CarriesDropped`, avant l'appel de la règle (sinon le lecteur nettoierait en silence) |
   | Un paquet 2.5 | refusé s'il en porte un dans un texte vivant (le contrôle du cœur) |
   | La forme figée d'une version validée, dans un paquet de toute version | gardée telle quelle, sauf un demi-substitut isolé, qui la refuse (point 4) |
   | Un document de règles 1.0 | refusé : les textes d'une règle sont ceux de la source et ne sont jamais nettoyés (ADR 118) |

   Un **texte vivant** est tout texte d'un fichier sauf la forme figée d'une version validée ; le contenu d'un jalon
   (ADR 120) est fait de textes vivants. Raison du partage : un fichier d'avant n'est jamais refusé pour un caractère que
   la 3.5 refuse (règle 1 de compatibilité du format) ; un fichier 2.5 ou 1.6 n'a aucune raison d'en porter, et un
   écrivain qui en écrit un doit être vu, pas corrigé en silence.
6. **L'écriture d'un paquet 2.5 et d'un `.pmap` 1.6 passe chaque texte vivant par `TextRules.Clean`** (lot 3), contenu
   d'un jalon compris. Sans cela le point 5 se retournerait contre une base de la 3.4 mise à jour : ses textes vivants
   peuvent porter l'un de ces caractères tant qu'ils n'ont pas été ressaisis, la 3.5 les écrirait tels quels, et
   refuserait à la relecture le paquet qu'elle vient d'écrire. L'état cible, qui exporte puis importe en mémoire,
   tomberait sur un projet ancien, le fichier partagé avec lui, et un jalon posé ne se corrigerait plus. Avec ce retrait,
   une base de la 3.4 mise à jour n'écrit jamais un fichier que la 3.5 refuserait.
7. **Deux textes se comparent après le retrait.** La comparaison de deux états d'un projet (ADR 121) compare deux textes
   après `TextRules.Clean`, des deux côtés. Sans cela un projet ancien comparé à son propre contenu figé montrerait un
   texte « modifié » alors que rien n'a changé à l'écran. Le texte rendu dans le résultat est celui de chaque côté, tel
   quel.

## Écarté

- **Le refus à la saisie** (version 1 du cadrage de cette partie) : la personne recevrait un message sur un caractère
  qu'elle ne voit pas ; appliqué à un fichier d'avant, il refuserait un projet entier pour un caractère invisible, contre
  la règle 1 de compatibilité. Le retrait fait la même protection sans message.
- **Refuser une version figée qui en porte un** : une version validée ne se récrit pas, et l'import d'un projet ancien
  tomberait sans recours.
- **Nettoyer la base par une migration** : le retrait à l'écriture (point 6) suffit à ce qu'aucun fichier ne soit
  refusé ; une migration récrirait des textes sans geste de la personne et sans trace dans l'historique, sur deux
  moteurs de base, et écrirait la règle une seconde fois, en SQL, à côté de `TextRules`. Un texte de la base est
  nettoyé quand il est ressaisi.
- **Nettoyer en silence un `.pmap` 1.6 ou un paquet 2.5** : un écrivain fautif ne serait jamais vu.
- **Retirer aussi les liants, les marques de sens et les autres caractères de mise en forme sans état** : ils sont
  légitimes, et les retirer changerait l'écriture de textes réels.
- **Un prédicat sur un caractère** (`IsDirectionControl`, version 1) : un demi-substitut isolé ne se juge qu'avec son
  voisin.

## Limites

- **Un texte obligatoire fait seulement de ces caractères** (valide en 3.4) devient vide : à la saisie, il est refusé
  `CHAMP_OBLIGATOIRE` ; à l'écriture d'un fichier, le retrait le vide et le fichier est refusé avec le nom du champ.
  Cas d'école, accepté ; inscrit au registre (`docs\a-peaufiner.md` (non publié), F-45).
- Un texte entré en 3.4 reste en base tel quel tant qu'il n'est pas ressaisi : l'écran le montre comme avant ; seuls
  les fichiers écrits par la 3.5 sont propres.
- Le login n'est pas soumis à ce retrait : ce n'est pas un texte saisi, et le nettoyer changerait une identité.
  `PmapCollectionReader` et `Values\Login.cs` gardent leur propre contrôle (`char.IsControl`) : hors de F-45, à décider
  au lot 3.

## Conséquences

- **Lot 1 (cœur).** `TextRules` (la règle et ses trois membres) ; `ImportedRecords.IsFrozenSheet` et sa classe des
  fautes. Trois membres publics ajoutés, aucun retiré, aucun code d'erreur nouveau. La couverture (A-2.18) et le registre
  (F-45) sont mis à jour à la clôture du lot.
- **Lot 2 (application, base).** Rien à écrire pour la base : aucune migration de nettoyage, aucun message nouveau.
- **Lot 3 (formats).** Quatre règles : (1) le convertisseur 2.4 vers 2.5 et la lecture d'un `.pmap` 1.5 ou avant passent
  chaque texte vivant par `TextRules.Clean` ; (2) un `.pmap` 1.6 qui en porte un est refusé par
  `TextRules.CarriesDropped` avant l'appel de la règle, un paquet 2.5 l'étant déjà par le contrôle du cœur ; (3) le
  contenu figé d'une version validée traverse sans être touché ; (4) **l'écriture d'un 2.5 et d'un 1.6 passe chaque
  texte vivant par `TextRules.Clean`** (point 6).
- **Lot 10 (interface, manuel).** L'import d'un tableau et celui d'un Mermaid retirent les mêmes caractères, pour que le
  texte montré avant l'envoi soit celui qui sera gardé ; le manuel le dit en une phrase ; les notes de version aussi.
- Aucune dépendance, aucun appel sortant.

## Vérification

Essais du domaine (`Coverage\TextRulesTests.cs`, `Projects\ImportedFrozenSheetTests.cs`) : les neuf caractères à état
retirés (théorie) ; les deux non-caractères et un demi-substitut sans sa paire retirés ; une paire de substituts gardée ;
les liants et les marques de sens gardés ; le texte rogné de nouveau après le retrait ; un texte fait d'eux seuls vide
(facultatif : nul ; obligatoire : `CHAMP_OBLIGATOIRE`) ; une balise cachée par l'un d'eux toujours refusée ; la longueur
comptée après le retrait ; `Clean` et `CarriesDropped` d'accord avec la règle ; un texte vivant importé qui en porte un,
faute de son champ ; un texte figé qui en porte un, gardé tel quel ; une version validée qui porte un caractère à état,
gardée. Témoin de mutation sur le retrait. Les règles du lot 3 ont leurs essais dans ce lot.
