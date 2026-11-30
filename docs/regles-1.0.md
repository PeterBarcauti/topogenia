<!-- regles-1.0.md -->
<!-- Ce que Topogenia lit exactement d'un document au format des règles de gestion 1.0 : le contrat de lecture, version 4, champ par champ, avec les cas acceptés et refusés, le schéma des producteurs et la différence avec le référentiel que le projet en garde -->

# Ce que Topogenia lit dans un document de règles (format 1.0)

**Statut : version 4 du 28/11/2026, publiée avec la 3.5.** Elle suit le format des règles de gestion 1.0 et tranche ses
points ouverts. Le schéma JSON qui l'accompagne, pour les producteurs : `schemas/regles-1.0.schema.json` ; un exemple
accepté : `samples/regles-achats.json`. Décisions : ADR 118 (le référentiel des règles), ADR 122 (les caractères
refusés).

**Ce que c'est.** Une règle de gestion est une règle que l'entreprise applique à son travail : « au-delà d'un seuil, un
achat demande trois devis comparés ». Les règles vivent hors de Topogenia, chez une **source** (un service, un outil qui
les tient), qui les publie dans un **document de règles** : un fichier JSON au format 1.0. Topogenia lit ce document,
sans jamais rien écrire vers la source, et en garde une copie, le **référentiel** du projet, que citent les fiches des
étapes. Ce texte est le contrat de lecture : ce que Topogenia lit exactement dans un document de règles, champ par champ.
Il s'adresse à qui produit ces documents.

**Ne pas confondre** le **document de règles**, ce qu'une personne charge (texte simple ou par langue, champs inconnus
ignorés, décrit ici), et le **référentiel**, ce que l'application en garde et écrit dans ses propres fichiers (toujours
par langue, champs connus seulement) : `docs/format-pmap.md`, section 12, et `docs/format-topogenia.md`, section 4.8.

**Changements depuis la version 3 :**

- le fichier fait **5 Mio** au plus (5 242 880 octets), et non plus 1 Mio (section 1) ;
- **la langue affichée se choisit en six étapes** (section 5) ;
- **l'adresse s'écrit en ASCII imprimable seulement**, comme un URI de la RFC 3986 : **`https://` en minuscules**, sans
  barre oblique inverse, **un hôte écrit par une liste blanche**, et **un hôte numérique sous sa forme de quatre
  nombres**, avec ou sans point final, celle que le navigateur ouvrira (section 4) ;
- **onze caractères de plus refusent le document** : les neuf caractères de sens d'écriture à état et deux
  non-caractères (section 4) ;
- le nom du fichier est **nettoyé**, jamais une cause de refus (section 1) ;
- `und` reste le code d'un texte sans langue connue, et sa place dans le choix de la langue affichée est fixée
  (section 5) ;
- **un retour chariot isolé refuse le document** ; suivi d'un saut de ligne, il reste lu avec lui comme un saut de ligne
  (section 4) ;
- des **longueurs maximales** : 16 caractères pour `formatVersion`, 40 pour `generatedAt`, 200 langues par texte
  traduisible (sections 3 et 5) ;
- dans `generatedAt`, **`T` et `Z` s'écrivent en majuscules**, et la date est **gardée telle qu'elle est écrite, avec son
  décalage** (section 3) ;
- la règle de la langue affichée dit aussi **la langue demandée** : comparée sans tenir compte de la casse, et passée
  directement à l'étape 4 quand elle n'a pas la forme d'un code de langue (section 5).

Dans ce texte, `U+202E` désigne un caractère, et `\n` la suite de deux caractères qui écrit un saut de ligne dans un
fichier JSON.

## 1. Comment le document arrive

- Topogenia **ne fait aucun appel réseau** : il n'interroge pas l'adresse de la source. La personne qui en a le droit
  (l'animateur du projet) **charge un fichier** (menu Fichier > Projet > « Charger un fichier de règles… », ou le panneau
  « Règles »). La section « Appel » du format concerne la
  source, pas Topogenia.
- Le fichier : un document JSON, **5 242 880 octets au plus** (5 Mio), encodé en **UTF-8, avec ou sans BOM**. Tout
  autre encodage est refusé. La taille est une limite du lecteur, choisie pour que 2 000 règles détaillées en deux
  langues y tiennent (2 600 octets par règle en moyenne).
- JSON strict (RFC 8259) : pas de commentaire, pas de virgule finale, une seule valeur racine qui est un **objet**.
  **Une clé en double**, à n'importe quel niveau, **refuse le document**. Un échappement qui donne un **demi-substitut
  UTF-16 isolé** (`"\uD800"` sans sa paire) refuse aussi le document.
- Topogenia garde le **nom du fichier** chargé, sans son chemin, pour l'afficher. Ce nom est **nettoyé**, il ne refuse
  jamais le document : les caractères de contrôle, `/`, `\`, `:`, `U+2028`, `U+2029`, `U+FEFF` et les caractères refusés
  de la section 4 en sont retirés, les blancs de tête et de fin rognés, le reste coupé à 255 caractères ; un nom vide
  après nettoyage n'est pas gardé.

## 2. Tout ou rien

Le document est lu en entier avant que rien ne soit écrit. **Le moindre défaut refuse tout le document** ; le refus
nomme chaque défaut trouvé (le numéro de la règle et le champ en cause, ou le chemin JSON). Un document accepté
**remplace** le référentiel du projet (la source fait foi), après un aperçu : règles ajoutées, modifiées, disparues,
retirées encore citées.

## 3. Le document

| Champ | Lu par Topogenia | Accepté | Refusé |
|---|---|---|---|
| `formatVersion` | oui, obligatoire | une chaîne de **16 caractères au plus** dont le premier nombre est `1` : `"1"`, `"1.0"`, `"1.3"`, `"1.0.0"` (forme `^1(\.[0-9]+)*$`) | absent, pas une chaîne ; un autre premier nombre (`"2.0"`, `"10.0"`) : « format non reconnu » ; plus de 16 caractères |
| `defaultLanguage` | oui, facultatif | un code de langue (§ 5), par exemple `fr`, `en`, `pt-BR` ; `null` | une autre forme (`FR`, `fr_FR`) |
| `generatedAt` | oui, facultatif ; **gardé tel qu'il est écrit, avec son décalage** (jamais converti), pour l'affichage | date et heure avec fuseau, dans la forme de RFC 3339, **`T` et `Z` en majuscules seulement** : `AAAA-MM-JJTHH:MM:SS`, décimales de seconde permises, puis `Z` ou `+HH:MM` / `-HH:MM` : `2026-11-24T08:00:00Z`, `2026-11-24T10:00:00.125+02:00` ; 40 caractères au plus ; `null` | sans fuseau, une espace au lieu du `T`, `t` ou `z` en minuscules, plus de 40 caractères, une date ou une heure qui n'existe pas |
| `rules` | oui, obligatoire | une liste de **0 à 2 000** règles | absente, pas une liste, plus de 2 000 entrées |
| tout autre champ | **ignoré**, non gardé | | |

Une liste `rules` vide est acceptée : le chargement vide alors le référentiel (l'aperçu le dit).

Une forme écrite `^...$` se lit avec une **fin de texte stricte** : `"1.0"` suivi d'un saut de ligne n'est pas `"1.0"`.

## 4. Une règle

| Champ | Lu | Accepté | Refusé |
|---|---|---|---|
| `id` | obligatoire | 1 à 40 caractères parmi `A-Z a-z 0-9 . _ -` (forme `^[A-Za-z0-9._-]{1,40}$`) : lettres latines **sans accent** ; **comparé à l'identique** : `ACH-001` et `ach-001` sont deux règles différentes | absent, autre caractère (espace, saut de ligne final, lettre accentuée ou d'une autre écriture compris), plus de 40 ; le même `id` deux fois dans le document |
| `title` | obligatoire | texte traduisible (§ 5), **1 à 200 caractères**, sur une ligne | vide ou blanc, plus de 200, un saut de ligne, une tabulation |
| `text` | obligatoire | texte traduisible, **1 à 5 000 caractères** ; sauts de ligne et tabulations gardés | vide ou blanc, plus de 5 000, un retour chariot isolé |
| `example` | facultatif | texte traduisible, 1 à 5 000 caractères, sauts de ligne et tabulations gardés ; `null` | vide ou blanc (l'omettre plutôt), plus de 5 000, un retour chariot isolé |
| `status` | obligatoire | exactement `proposed`, `approved` ou `retired` (en minuscules) | toute autre valeur (`Approved`, `draft`…) |
| `version` | facultatif | un nombre entier de 1 à 2 147 483 647, écrit `3` de préférence ; `3.0` est lu `3` ; `null` | `0`, négatif, `3.5`, `"3"` (chaîne) |
| `approvedBy` | facultatif | texte simple (non traduisible), 1 à 200 caractères, sur une ligne ; `null` | vide, plus de 200, un saut de ligne, une tabulation |
| `approvedOn` | facultatif | date `AAAA-MM-JJ` d'un vrai jour (`2026-11-25`) ; `null` | autre forme, jour impossible (`2026-02-30`) |
| `updatedOn` | facultatif | même forme que `approvedOn` | idem |
| `url` | facultatif | adresse absolue **en ASCII imprimable seulement** (`U+0021` à `U+007E`), comme un URI de la RFC 3986, 2 000 caractères au plus : **`https://` en minuscules** ; un hôte écrit avec les lettres `A` à `Z` et `a` à `z`, les chiffres, le point, le trait d'union et le trait de soulignement (`https://intranet/regle` ; un nom international sous sa forme `https://xn--muse-dpa.example/…`), ou une adresse IPv6 entre crochets (`https://[2001:db8::7]/…`) ; un hôte numérique (sa dernière partie est un nombre pour un navigateur : des chiffres, ou `0x` et des chiffres hexadécimaux) s'écrit sous sa forme de quatre nombres, avec ou sans point final, celle que le navigateur ouvrira : quatre nombres de 0 à 255 (`https://192.0.2.7/…`) ; un port de 1 à 65 535 (`https://intranet:8443/…`) ; un caractère hors de l'ASCII s'écrit en pourcentage (`https://intranet/R%C3%A8gle`), et une suite en pourcentage est gardée quoi qu'elle désigne (`%2F`, `%00`) ; `null`. L'adresse est gardée et affichée telle qu'elle est écrite, jamais décodée | **tout caractère hors de `U+0021` à `U+007E`**, où qu'il soit : une espace, un contrôle, un caractère invisible, une lettre accentuée ou d'une autre écriture (`https://intranet/Règle`) ; **les neuf signes que la RFC 3986 ne permet pas en clair** : `"`, `<`, `>`, la barre oblique inverse, `^`, `` ` ``, `{`, `\|`, `}` ; **un `%` que ne suivent pas deux chiffres hexadécimaux** (`https://intranet/100%`) ; `http://`, `HTTPS://`, tout autre schéma ; pas d'hôte (`https://:8443/x`) ; dans l'hôte, tout autre caractère (`%`, `!`, `~`…), deux points de suite ou un point en tête ; **un hôte numérique écrit autrement**, avec ou sans point final : `https://1.2.3/r`, que le navigateur ouvre sur `1.2.0.3`, `https://2130706433./r` ou `https://0x7f.1/r`, qu'il ouvre sur `127.0.0.1`, `https://192.168.001.001/r`, `https://0x/r`, `https://intranet.1/r` ; un port hors de 1 à 65 535 ; **des identifiants** (`https://nom@intranet`). Pourquoi : l'œil lit l'adresse avant le clic ; en ASCII, ce qu'il lit est ce qui s'ouvre |
| tout autre champ | **ignoré**, non gardé | | |

**Valeur `null`** : pour un champ facultatif, `null` vaut absent (accepté), à la racine comme dans une règle ; pour un
champ obligatoire, `null` refuse le document. Le format demande d'omettre un champ sans valeur : c'est la forme à
préférer.

**Caractères** : aucun caractère de contrôle n'est accepté (`U+0000` à `U+001F`, `U+007F`, `U+0080` à `U+009F`), ni les
séparateurs de ligne et de paragraphe `U+2028` et `U+2029`, ni un demi-substitut isolé ; seules exceptions, dans `text` et
`example` : le saut de ligne (`\n`, et `\r\n`, lu comme `\n`) et la tabulation. **Un retour chariot isolé**, que ne
suit pas un saut de ligne, **refuse le document** ; Topogenia ne garde jamais de retour chariot : il range la paire comme un
seul saut de ligne. Les espaces en tête et en fin sont
gardés tels quels ; seul un texte fait uniquement de blancs (espaces, espaces insécables, espace idéographique…) est
refusé. `<`, `>` et `&` sont des caractères ordinaires (§ 6).

**Caractères refusés (version 4)** : dans un texte, dans `approvedBy` et dans une adresse, refusent aussi le document

- les **neuf caractères de sens d'écriture à état** : `U+202A`, `U+202B`, `U+202C`, `U+202D`, `U+202E`, `U+2066`,
  `U+2067`, `U+2068`, `U+2069`. Chacun change l'ordre d'affichage de ce qui le suit : le texte affiché ne serait plus le
  texte écrit ;
- les **non-caractères** `U+FFFE` et `U+FFFF`.

Sont **gardés**, dans un texte et dans `approvedBy` : les marques de sens `U+200E` et `U+200F`, les liants `U+200C` et
`U+200D` ; **pas dans une adresse**, qui s'écrit en ASCII imprimable seulement (tableau ci-dessus). Topogenia ne nettoie jamais
le texte d'une règle (la source fait foi) : il refuse, et le refus nomme la règle et le champ, pour que la source corrige.

**Longueurs** : en caractères Unicode (points de code), pas en octets ni en unités UTF-16 (un caractère hors du plan
de base, comme `𠮷`, compte un), et **sur le texte tel qu'il est écrit dans le document** : un `\r\n` compte deux
caractères. C'est ce que vérifie le schéma ; un producteur qui écrit ses fins de ligne en `\n` a toute la place.

## 5. Les textes traduisibles (`title`, `text`, `example`)

- Soit **une chaîne** : un seul texte, dans la langue `defaultLanguage` si elle est donnée ; sinon Topogenia le garde sous le code
  `und` (« indéterminée », prévu par BCP 47).
- Soit **un objet** dont chaque clé est un code de langue et chaque valeur une chaîne qui respecte les bornes du champ,
  ou `null` (la langue compte alors comme absente : utile à un export par colonnes qui n'a pas encore la traduction) ;
  il faut **au moins une langue avec un texte**, et **200 langues au plus**. Une chaîne vide n'est pas une langue absente : elle refuse le document.
  Un objet peut porter lui-même la clé `und`.
- **Codes de langue** : la langue en **minuscules**, deux ou trois lettres (`fr`, `pt`, `zh`), suivie ou non de parties
  séparées par `-` de 2 à 8 lettres ou chiffres, en majuscules ou minuscules (`pt-BR`, `zh-Hant`) ; forme
  `^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$`, **35 caractères au plus** (la longueur que RFC 5646, 4.4.1, demande de savoir traiter).
  `FR`, `fr_FR` sont refusés. Toutes les langues sont acceptées, pas seulement `fr`,
  `en`, `es`, `pt`, `pl`, `tr`, ni seulement les 18 langues d'interface de Topogenia.
- **Comparaison et tri des codes : sans tenir compte de la casse**, partout. `pt-BR` et `pt-br` désignent la même
  langue : deux clés d'un même objet qui ne diffèrent que par la casse refusent le document. **L'ordre des codes** est
  l'**ordre ordinal sans tenir compte de la casse**, celui de leurs caractères mis en minuscules : `pt-ao` passe avant `pt-BR`. La casse d'origine d'un code est
  gardée à l'écriture ; seuls la comparaison et le tri l'ignorent. **La langue principale** d'un code est ce qui précède
  son premier trait d'union : `pt` pour `pt-BR`.

**La langue affichée.** Pour une langue demandée (celle de l'interface, ou celle de la présentation en cours), Topogenia
prend le premier texte que trouve cette suite de six étapes :

1. la clé égale à **la langue demandée** (`pt-BR` pour `pt-BR`) ;
2. la clé égale à **la langue principale de la demandée** (`pt` pour `pt-BR`) ;
3. **la première clé qui a la même langue principale que la demandée**, première dans l'ordre des codes (`pt-BR` pour
   `pt` ; `zh-Hans` avant `zh-Hant` pour `zh`) ;
4. **les étapes 1 à 3 appliquées à `defaultLanguage`** ; cette étape est sautée quand le document n'en donne pas ;
5. la clé **`und`** ;
6. **la première clé dans l'ordre des codes**.

**La langue demandée.** Elle est comparée aux clés **sans tenir compte de la casse** : une demande `FR` trouve la clé `fr`,
une demande `PT-br` la clé `pt-BR`. **Une demande qui n'a pas la forme d'un code de langue** (`pt_BR`, `pt-`) n'a ni clé
égale ni langue principale : elle **passe directement à l'étape 4**. C'est le seul cas où les étapes 1 à 3 sont sautées.
**L'étape 5 est la clé `und` exacte** : cette clé-là, sans le repli par langue principale des étapes 2 et 3. Une clé
`und-Latn` n'est donc pas prise à l'étape 5 ; elle peut l'être à la sixième.

Chaque champ choisit pour lui-même (le titre peut venir en anglais, l'exemple en français). L'ordre des codes, et non
l'ordre du document, départage : un export de Topogenia ne garde pas l'ordre du document. **Renseigner `defaultLanguage`**
évite de dépendre des deux dernières étapes.

Quatre exemples, où la règle de la version 3 (exacte, langue principale, langue par défaut, première par ordre) donnait
une autre réponse ou n'en fixait pas :

| Langue demandée | Document | Version 3 | Version 4 |
|---|---|---|---|
| `pt` | `defaultLanguage: "en"`, titre `{ "en", "pt-BR" }` | `en` (repli sur la langue par défaut) | **`pt-BR`** (étape 3) |
| `fr` | `defaultLanguage: "pt"`, titre `{ "es", "pt-BR" }` | `es` (`pt` introuvable, premier par ordre) | **`pt-BR`** (étape 4 : la langue par défaut, par son étape 3) |
| `en` | pas de `defaultLanguage`, texte `{ "fr", "und" }` | `fr` (premier par ordre) | **`und`** (étape 5) |
| `fr` | pas de `defaultLanguage`, titre `{ "pt-BR", "pt-ao" }` | `pt-BR` ou `pt-ao`, selon que l'ordre tient compte de la casse | **`pt-ao`** (étape 6, ordre ordinal sans tenir compte de la casse) |

## 6. Ce que Topogenia en fait

- **Affichage en texte brut**, toujours : jamais interprété comme HTML ou Markdown, jamais exécuté ; un `<b>` s'affiche
  `<b>`, `Montant < 5 000 EUR` s'affiche tel quel.
- La fiche d'une étape cite des **numéros** (`id`). Un numéro présent dans le référentiel montre, au clic : le titre, le
  texte, l'exemple, l'état (« proposée », « approuvée », « retirée »), la version, approuvée par et le, modifiée le, et la
  date du chargement. Un numéro absent montre « Règle à définir ».
- `url` n'est **jamais ouverte toute seule** : elle s'affiche dans la définition et ne s'ouvre, dans le navigateur de la
  personne, que par un clic sur ce lien. Topogenia la relit avec un vrai lecteur d'adresses avant de l'afficher comme
  lien, et l'affiche telle qu'elle est écrite, sans la décoder.
- Topogenia **n'écrit rien vers la source** et ne transmet pas le référentiel à l'assistant IA, ni les numéros que
  citent les fiches.
- Le référentiel voyage avec le projet (`.pmap` 1.6, `.topogenia` 2.5) : `docs/format-pmap.md`, section 12, et
  `docs/format-topogenia.md`, section 4.8. Ce qui change avec la 3.5 pour qui produit ou lit ces fichiers :
  `docs/nouveautes-3.5-formats.md`.

## 7. Un exemple accepté

(Un document voisin, à deux règles, dont l'une donne ses textes sans langue : `samples/regles-achats.json`.)

```json
{
  "formatVersion": "1.0",
  "defaultLanguage": "fr",
  "generatedAt": "2026-11-24T08:00:00Z",
  "rules": [
    {
      "id": "ACH-001",
      "title": { "fr": "Trois devis au-delà d'un seuil", "en": "Three quotes above a threshold" },
      "text": { "fr": "Tout achat au-delà du seuil fixé par la direction demande trois devis comparés.", "en": null },
      "example": "Seuil de 5 000 EUR : un achat de 7 200 EUR demande trois devis.",
      "status": "approved",
      "version": 2,
      "approvedBy": "Direction des achats",
      "approvedOn": "2026-11-25",
      "updatedOn": "2026-11-25",
      "url": "https://example.com/rules?rule=ACH-001",
      "owner": "ignoré par Topogenia"
    }
  ]
}
```

Acceptés aussi : `"defaultLanguage": null`, `"version": 2.0` (lu 2), `"text": "Montant < 5 000 EUR\tpar commande"`,
`"url": "https://intranet/regles/ACH-001"`, `"url": "https://intranet:8443/regles/ACH-001"`, un titre
`{ "und": "Titre sans langue connue" }`, `"generatedAt": "2026-11-24T10:00:00.125+02:00"` (gardé tel quel, avec son décalage),
un texte dont les lignes finissent par un retour chariot suivi d'un saut de ligne.

## 8. Exemples refusés (un défaut suffit)

- `"formatVersion": "2.0"` : format non reconnu.
- Deux règles `"id": "ACH-001"` : numéro en double.
- `"id": "ACH 001"` : espace interdit ; `"id": "Achat-é"` : lettre accentuée ; `"id": "ACH-001\n"` : saut de ligne final.
- `"status": "Approved"` : valeur inconnue (majuscule).
- `"version": "2"` : une chaîne au lieu d'un entier ; `"version": 2.5` : pas un entier.
- `"approvedOn": "25/11/2026"` : forme de date ; `"generatedAt": "2026-11-24T08:00:00"` : sans fuseau ;
  `"generatedAt": "2026-11-24t08:00:00z"` : `T` et `Z` s'écrivent en majuscules.
- `"url": "http://intranet/regle"` : seul `https://` est accepté ; `"url": "HTTPS://intranet/regle"` : le schéma de
  l'adresse s'écrit en minuscules ; `"url": "https://nom:secret@intranet/regle"` : identifiants dans l'adresse ;
  `"url": "https://intranet\\regle"` : barre oblique inverse ; `"url": "https://:8443/regle"` : pas d'hôte ;
  `"url": "https://intranet:99999/regle"` : port impossible ; une adresse qui porte `U+200B` (espace sans chasse),
  `U+200F` (marque de direction), `U+0430` (un a cyrillique) ou une lettre hébraïque, dans l'hôte comme dans le chemin :
  hors de l'ASCII ; `"url": "https://intranet/Règle"` : à écrire `https://intranet/R%C3%A8gle` ;
  `"url": "https://intranet/100%"` : `%` sans ses deux chiffres ; `"url": "https://intranet/a|b"` : signe que la RFC 3986
  ne permet pas en clair ; `"url": "https://ex%D0%B0mple.com/r"` : `%` dans l'hôte ; `"url": "https://1.2.3/r"` : hôte
  numérique abrégé, que le navigateur ouvre sur `1.2.0.3` ; `"url": "https://2130706433./r"` : ouvert sur `127.0.0.1`.
- `"title": ""`, `"title": {}` ou `"title": { "fr": null }` : vide.
- `"title": "Un\tDeux"` : tabulation dans un titre ; un titre qui contient `U+2028` ; un texte qui contient un retour
  chariot que ne suit pas un saut de ligne.
- un texte, un titre ou une adresse qui contient `U+202E` ou un autre des neuf caractères à état, `U+FFFE` ou `U+FFFF`.
- `"defaultLanguage": "FR"` : code de langue en majuscules ; un titre `{ "pt-BR": "…", "pt-br": "…" }` : deux codes
  égaux à la casse près.
- un `formatVersion` de plus de 16 caractères, un `generatedAt` de plus de 40, un titre en 201 langues.
- un fichier de plus de 5 Mio, ou encodé en Windows-1252.
