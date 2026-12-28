<!-- 145-un-exemple-par-langue.md -->
<!-- One sample project per language (3.6, lot 7): a language has its sample when an embedded package carries its code, else it gets the sample of the fallback language of the host, English; one resource per language named by its code in the project of the host, a table of the languages of the samples in the generator instead of a boolean, the Japanese sample KYUKA with English as its second language; revises ADR 088 point 6 and ADR 111 on the code of the sample -->

# 145 - Un exemple par langue

Statut : acceptée le 06/12/2026 au lot 7 de la 3.6 (tâche 7.1), écrite avant le code du lot. Révise l'ADR 088 (point 6)
et l'ADR 111 (le code de l'exemple, point 6). Écrit la règle du plan de la 3.6, gardé hors du dépôt (lignes 1743-1748).

## Contexte

- Deux paquets d'exemple sont embarqués dans l'hôte : `samples/conges.topogenia`, écrit en français (`CONGES`) et
  traduit en anglais en entier, et `samples/leave.topogenia`, le même projet écrit en anglais (`LEAVE`) avec ses
  traductions françaises (ADR 088, point 6). L'hôte choisit entre deux ressources par une comparaison à `fr`
  (`src/Topogenia.Host/Api/Exchange/SampleProjectApi.cs:38`, ressources `Samples/sample-project` et
  `Samples/sample-project-en`, `src/Topogenia.Host/Topogenia.Host.csproj:25-26`) : toute autre langue reçoit `LEAVE`.
- Le générateur des paquets, un essai (`tests/Topogenia.Interchange.Tests/Support/SampleProject.cs`), tient un booléen
  `english` (`:40`, `:73`, `:76`, `:153`, `:156`, `:434`, `:514`) ; son dictionnaire `SampleProjectEnglish.cs` compte
  78 entrées (69 textes et les 9 de la carte makigami), et une clé absente fait tomber l'exemple.
- La 3.6 rend le produit utile aux employés japonais : une interface en japonais doit créer un exemple écrit en
  japonais. Par le booléen, une troisième langue demanderait un second booléen ou une condition par langue.
- L'hôte a déjà une langue de secours, `ErrorMessages.FallbackLanguage` (l'anglais,
  `src/Topogenia.Host/Errors/ErrorMessages.cs:21`) : un fichier embarqué par langue, dont le nom de la ressource porte
  la langue, et l'anglais pour une langue qui n'en a pas (`:56`).
- La langue effective d'une personne est celle de son profil, sinon la première langue configurée du navigateur, lue
  sur le préfixe avant `-` (`ja-JP` lit `ja`), sinon la langue par défaut
  (`src/Topogenia.Domain/Values/LanguageSettings.cs:37` (non publié)).
- Un exemple montré par sa traduction est verrouillé (ADR 083, point 5) et garde ses fiches dans sa langue d'origine :
  la raison même de l'ADR 088, point 6. Un code de projet reste latin ; l'ADR 137 écarte la translittération comme règle.

## Décision

1. **La règle, pour toute langue.** Une langue a son exemple si un paquet embarqué porte son code ; sinon elle reçoit
   l'exemple de la langue de secours de l'hôte, `ErrorMessages.FallbackLanguage`, réemployée telle quelle : un fait,
   une source. Aucune autre langue n'est nommée dans le code de l'hôte.
2. **Dans l'hôte**, sur le modèle des messages d'erreur : la ressource d'un exemple s'appelle
   `Samples/sample-project.<code de langue>` ; la table des exemples est le projet de l'hôte, une ligne par paquet
   (`conges` pour `fr`, `leave` pour `en`, `kyuka` pour `ja`). `SampleProjectApi` cherche la ressource de la langue
   effective de la personne, puis celle de la langue de secours. Ni route, ni réponse, ni droit ne changent.
3. **Dans le générateur**, une langue au lieu du booléen : `SampleProject(bool valueStream = true, string language =
   "fr")`, et une table des langues des exemples, donnée des essais (`SampleProjectLanguages.cs`) : la langue, le code du
   projet, la seconde langue, le dictionnaire. `fr` : `CONGES`, seconde langue `en` ; `en` : `LEAVE`, seconde langue
   `fr` ; `ja` : `KYUKA`, seconde langue `en`. `T` rend un texte dans la langue de l'exemple, `Other` dans sa seconde
   langue ; le français est la clé de chaque dictionnaire. Aucune condition sur une langue.
4. **Le dictionnaire japonais** (`SampleProjectJapanese.cs`) a les 78 clés de l'anglais, dans le même ordre et les deux
   mêmes groupes. Il n'est jamais tapé à la main : il est reporté depuis le texte rendu par le double contrôle.
5. **Le code reste latin** : `KYUKA`, une constante de l'exemple choisie avec lui, comme `CONGES` et `LEAVE`, jamais
   calculée. Un code pris donne le premier code libre de la règle de la corbeille, comme pour les deux autres.
6. **La seconde langue de l'exemple japonais est l'anglais** : ses traductions et le glossaire du projet vont vers
   l'anglais, dont les textes existent déjà. Un lecteur japonais lit l'anglais plus que le français.
7. **Ce qui ne se traduit pas** : le partage fictif et l'adresse `.invalid` de l'exemple japonais sont ceux de l'exemple
   anglais. Le libellé de la photo des indicateurs reprend le texte que l'interface japonaise propose déjà
   (`ui:snapshots.label_placeholder`, sans son « 例： ») : une seule forme existe.
8. **`conges.topogenia` et `leave.topogenia` ne changent pas d'un octet** : la généralisation se prouve sur leurs
   empreintes, avant et après leur réécriture par le générateur.
9. **Le geste** ne change pas : un clic sur « Projet d'exemple ». Comme les modèles d'Office, l'exemple suit la langue
   de l'interface.

## Écarté

- **Un second booléen, ou une condition par langue**, dans le générateur ou dans l'hôte : chaque langue de plus
  demanderait du code, quand une propriété d'une langue est une donnée (ADR 134).
- **Une table des exemples écrite dans le code de l'hôte** : un second endroit à tenir d'accord avec le projet de
  l'hôte ; le nom de la ressource porte la langue, comme pour les messages.
- **L'exemple anglais montré par sa traduction japonaise** : la carte serait verrouillée (ADR 083, point 5) et les
  fiches resteraient en anglais, le défaut que l'ADR 088 (point 6) a corrigé pour l'anglais.
- **Le français comme seconde langue de tout exemple** : un lecteur japonais lit l'anglais plus que le français, et les
  textes anglais existent déjà ; le français demanderait de tenir une seconde traduction.
- **Un code translittéré calculé** depuis le nom : l'ADR 137 l'écarte comme règle (les kanji demandent un dictionnaire
  des lectures) ; un code d'exemple est une constante choisie avec lui.
- **Le français comme repli d'une langue sans exemple** : l'hôte a une seule langue de secours, l'anglais, et l'ADR 088
  donne déjà l'exemple anglais à toute interface qui n'est pas en français.

## Conséquences

- Le français garde `CONGES` ; l'anglais et toute langue sans exemple propre gardent `LEAVE` : rien ne change pour eux.
  Le japonais reçoit `KYUKA`, la même carte, traduite en entier en anglais.
- Un troisième paquet, `samples/kyuka.topogenia`, paquet 2.5 comme les deux autres : son `sourceLanguage` vaut `ja`, que
  le schéma 2.5 accepte, et la 3.5 configure le japonais par défaut (ADR 083) : elle l'ouvre. Ni le cœur, ni la base,
  ni le format ne changent.
- Une langue de plus a son exemple par un paquet, une ligne de la table du générateur, une ligne du projet de l'hôte et
  son dictionnaire contrôlé : aucun code.
- Tout ce qu'un lot ajoute à l'exemple s'ajoute aux trois paquets ; `samples/README.md` décrit les trois.

## Vérification

- Échange : chaque dictionnaire tient exactement les textes français de l'exemple ; aucun texte d'un dictionnaire n'est
  laissé tel qu'une autre langue l'écrit, ses adresses mises à part (liste close) ; un exemple ni écrit ni traduit en
  français n'a aucun texte français ; les traductions d'un exemple sont dans sa seule seconde langue ; les essais des
  exemples sur trois lignes (langue, code et seconde langue lus dans la table) ; chaque paquet de `samples/` lu,
  converti et valide.
- Hôte : les paquets embarqués sont les fichiers de `samples/` ; chacun est écrit dans la langue que sa ressource
  nomme ; une interface en japonais reçoit `KYUKA` avec ses traductions anglaises ; un navigateur `ja-JP` sans langue
  de profil aussi ; `de` et `zh` reçoivent l'exemple anglais ; une interface en français et la langue par défaut gardent
  l'exemple français ; l'essai anglais d'aujourd'hui reste.
- Les empreintes de `conges.topogenia` et `leave.topogenia` égales avant et après leur réécriture ; aucun code de
  langue dans `SampleProjectApi.cs`.

## Révision (24/12/2026, 3.6, lot 13) : les contenus de l'exemple traduits aussi

- **Le constat.** Depuis la 3.6, la description du projet, les fiches, leurs opérations, les documents, les irritants,
  leur action et les noms d'outils se traduisent (ADR 161). Faits avant, les trois exemples se lisaient dans leur seconde
  langue à 100 % pour les cartes et à 0 % pour les fiches.
- **La règle.** Un exemple est traduit en entier dans sa seconde langue, ses contenus compris. Les paires ne changent
  pas : du français vers l'anglais, de l'anglais vers le français, du japonais vers l'anglais. La troisième langue reste
  sans traduction, pour qui veut essayer la traduction par lots sur l'exemple.
- **Dans le générateur**, `SampleProject.WithContentsTranslated()` (`Support/SampleProject.Contents.cs`), une option des
  seuls exemples livrés, comme leur jalon (ADR 156, point 15) : `SampleMilestone` l'applique à l'état présent et à
  l'état d'avant. `SampleProject` seul reste ce que portent les formats d'avant la 2.6, pour les essais qui les
  prouvent. Chaque enregistrement donne ses textes et le dictionnaire leur traduction : aucun texte nouveau, et un texte
  ajouté à l'exemple est traduit avec les autres. Les deux noms d'outils cités entrent dans la liste du projet ; la
  version 2 de la fiche `E004`, dont le brouillon a changé depuis, porte ses deux traductions déposées, celles qu'un
  lecteur lit.
- **Le format.** Les trois paquets et leur jalon sont en 2.6. « Paquet 2.5 [...] elle l'ouvre », dans les conséquences,
  ne vaut plus : une 3.5 n'ouvre pas ces trois fichiers, elle a les siens. L'identité à l'octet du point 8 prouvait la
  généralisation du lot 7 ; elle ne lie pas les lots suivants.
- **Vérification.** Échange, `SampleTranslationTests`, sur les fichiers livrés, l'état présent et celui du jalon : aucun
  texte traduisible sans sa traduction, reliquat de la remontée compris, et chaque champ traduisible sauf la note, que
  l'exemple n'a pas ; cartes et fiches lues à 100 % par chaque rôle, rien « à revoir » ; la seconde langue devient la
  langue d'origine puis rend les textes ; un texte traduit partout de la même façon. Hôte, `SampleProjectRoutesTests` :
  chaque exemple créé par sa route ne laisse aucun texte à traduire dans sa seconde langue, qui peut devenir sa langue
  d'origine.
