<!-- 146-langue-partielle-de-la-galerie.md -->
<!-- A partial language of the template gallery (3.6, lot 7): French and English kept on every domain, any other language declared by a domain whole or not at all, served only when a domain declares it, no empty page nor collection, no hreflang nor button towards a missing page, its texts as lines of the table of the languages of the tool; a template of another language keeps the name, identifiers, structure and English project code of its French template, a gap of structure only on a reference of its practice, written in its sheet and compared by the validator; extends ADR 114 -->

# 146 - La langue partielle de la galerie

Statut : acceptée le 06/12/2026 au lot 7 de la 3.6 (tâche 7.1), écrite avant le code du lot. Prolonge l'ADR 114 (la
collection de modèles et la galerie du site). Écrit la règle du plan de la 3.6, gardé hors du dépôt (lignes 1749-1812).

## Contexte

- La galerie du site offre seize domaines, chacun ses modèles en français et en anglais (un `.fr.pmap` et un `.en.pmap`
  par processus, 32 modèles) et une collection par domaine et par langue (ADR 114, point 8).
- L'outil qui la fabrique (`outils/galerie.cjs`, dans la source du site, hors de ce dépôt) et ses essais supposent
  chaque langue sur chaque domaine (plan, lignes 1719-1729) : il exige le français et l'anglais partout, et son pied de
  page écrit « Versions » en dur. Ses langues sont une table en tête du fichier, `LANGS` : une langue de plus y est une
  ligne (plan, lignes 2281-2283).
- Le validateur des modèles est écrit pour deux langues ; le parcours qui ouvre chaque modèle publié dans l'hôte réel
  (`web/scripts/galerie/galerie.ts:18`) lit deux langues écrites.
- La 3.6 ajoute six modèles japonais (achats, finance, commandes clients, service client, qualité, ressources
  humaines), non seize : le japonais est une langue partielle de la galerie.
- Le format le permet déjà : un `.pmap` 1.5 porte sa langue, quel qu'en soit le code, et l'enveloppe d'une collection
  n'en porte aucune (ADR 114, point 1) ; un modèle japonais s'ouvre dès la 3.3, sa collection dès la 3.4.
- Le porteur du projet ne lit pas le japonais : il valide un modèle sur une fiche en français.

## Décision

1. **Le français et l'anglais restent exigés sur chaque domaine**, comme en 3.4.
2. **Une autre langue se déclare par domaine, en entier ou pas du tout** : son nom du domaine (`names.<langue>`), sa
   collection (`collection.<langue>`) et ses modèles `.<langue>.pmap`, les trois ou aucun. Ses modèles portent les noms
   des modèles français, nom pour nom.
3. **Une langue de la table n'est servie que si un domaine au moins la déclare** ; sans elle, la galerie se fabrique
   comme en 3.5.0. Une langue déclarée par un domaine sans sa ligne dans la table arrête la fabrication.
4. **Aucune page vide** : ni dossier ni collection vide. L'accueil d'une langue partielle liste ses seuls domaines et
   mène à l'accueil anglais, la langue du `x-default`.
5. **Aucun lien mort** : un `hreflang` seulement vers une page qui existe ; sur un domaine qui ne l'a pas, le bouton
   d'une langue partielle mène à l'accueil de cette langue. Le mode d'emploi, quand son fichier existe, a l'entrée de
   chaque langue servie.
6. **Les textes d'une langue sont des lignes de la table**, jamais du code : deux clés nouvelles dans la ligne qui en a
   besoin, le libellé des versions du pied de page et, pour une langue partielle, le lien vers l'accueil anglais. Les
   fonctions de construction reçoivent la table en paramètre (`LANGS` par défaut) : l'essai prouve la règle sur deux
   langues partielles, le japonais et une seconde qu'il déclare. Les adresses du pied de page d'une langue s'écrivent
   comme celles de l'anglais, sous le dossier de la langue.
7. **Le parcours de la galerie** lit les langues dans les données des domaines (les clés de `names`), non dans une liste
   écrite : le français et l'anglais sur chaque domaine, en échec sur un dossier absent ; une autre langue sur les
   domaines qui la déclarent.
8. **Un modèle d'une autre langue** garde le nom de fichier, les identifiants et la structure de son modèle français.
   Un écart de structure n'est admis que sur une référence publique de la pratique de cette langue qui le demande : il
   est écrit dans la fiche du modèle, ligne par ligne, et le validateur compare (un écart absent de la table de la
   fiche, ou une ligne de la table sans écart, est une faute). Son code de projet est celui du modèle anglais : un code
   reste latin, aucune translittération à inventer ni à valider.
9. **Le validateur passe à plusieurs langues par des règles de famille**, sans cas d'une langue : un nom
   `<processus>.<langue>.pmap` pour tout code de langue ; la paire français-anglais tenue comme en 3.4, une autre langue
   appariée au français par le nom ; sa structure comparée au français (point 8) ; une décision close par le point
   d'interrogation de son écriture (`?` ou `？`) ; aucun signe de demi-chasse qui touche un kana ou un idéogramme (R2 de
   l'ADR 140) ; aucun accent français dans un fichier d'une autre langue que le français ; les textes communs (début de
   la description, deux premiers points à vérifier) lus dans une donnée, une entrée par langue ; `KYUKA` (ADR 145)
   parmi les codes réservés, l'unicité des codes tenue par langue.
10. **Les règles du guide de la galerie ne changent pas** : aucun nombre, aucun éditeur, des rôles et jamais des
    personnes, trois à douze points à vérifier dont les deux premiers fixés. Un modèle d'une autre langue s'appuie sur
    deux références publiques au moins, de deux éditeurs distincts, citées dans sa fiche.
11. **Le geste**, celui de la plupart des sites traduits en partie : une page absente dans une langue mène à la version
    anglaise, jamais à une page vide.

## Écarté

- **Seize modèles japonais d'un coup** : chacun demande ses références, le double contrôle de son écriture et de son
  fond, et la validation de sa fiche ; six domaines servis sans page vide valent mieux que seize écrits à la hâte.
- **Un modèle japonais sans pendant français** : sa structure ne se compare plus, et le porteur du projet ne peut le
  juger que sur une fiche en français.
- **La même structure que le français partout** : la pratique propre (circuit d'approbation, réception contrôlée,
  clôture mensuelle et paiement) resterait aux seuls textes ; l'écart est admis, mais borné à une référence, écrit et
  comparé.
- **Un code romanisé par modèle**, comme `KYUKA` pour l'exemple : six codes de plus à choisir et à valider, sur une
  translittération que l'ADR 137 écarte comme règle.
- **Une page ou une collection vide** : elle trompe la personne qui la suit comme le moteur de recherche.
- **Un `hreflang` vers une page absente** : un lien mort, déclaré à tous les moteurs de recherche.
- **Le japonais écrit dans le code des outils** (une condition, une liste de langues écrite) : une langue de plus
  demanderait du code (ADR 134) ; elle est une ligne de la table et une déclaration par domaine.

## Conséquences

- Rien ne change pour le français et l'anglais : leurs fichiers fabriqués restent identiques à l'octet.
- Le parcours ouvre 16 + 16 + 6 = 38 modèles dans l'hôte réel, comptes lus sur le site.
- Ni le produit, ni le format, ni la base ne changent : l'outil du site et le validateur sont hors du produit. Une
  installation sans le japonais configuré refuse un modèle japonais seul (`PMAP_LANGUE`, ADR 114) ; la page du domaine
  offre ses collections française et anglaise.
- Les pages d'une langue partielle ne se fabriquent et ne se publient qu'avec l'accueil de cette langue sur le site,
  pour qu'aucun bouton ne mène à une page absente ; ses adresses du pied de page sont confirmées alors.
- Un modèle d'une autre langue n'entre ni dans le manuel ni en ligne avant le double contrôle et la validation de sa
  fiche par le porteur du projet.

## Vérification

- Outil du site, dans ses essais : la règle sur deux langues partielles ; le français et l'anglais identiques à l'octet ;
  une table sans domaine qui déclare une langue rend la galerie de la 3.5.0 ; une langue déclarée sans sa ligne arrête
  la fabrication ; une déclaration incomplète est refusée ; ni page ni collection vide ; aucun `hreflang` ni bouton vers
  une page absente.
- Validateur : chaque règle de famille sur un exemple fautif et un exemple juste, dont un écart de structure absent de
  la fiche et une ligne de la fiche sans écart.
- Limite : un nombre écrit en idéogrammes (`三日`) n'est pas repéré par script ; il est laissé au double contrôle.
