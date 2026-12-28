<!-- PROMPT_croquis_vers_pmap.md -->
<!-- Consigne à donner à une IA avec la photo d'un croquis de processus pour obtenir un fichier .pmap 1.7 -->

# Consigne : d'un croquis de processus à un fichier `.pmap`

Mode d'emploi : joins à une IA la photo du croquis, ce fichier et `PMAP_GUIDE_IA.md`, puis envoie « Applique la
consigne ». Copie la réponse, puis dans l'application : **Ouvrir un fichier .pmap**, colle le contenu (ou enregistre-le
dans un fichier `.pmap`).

---

## Ta mission

Tu reçois la photo d'un croquis de processus, souvent dessiné à la main : des bandes horizontales (les couloirs, un par
acteur), des boîtes (les étapes), des flèches et parfois des notes. Produis le fichier `.pmap` version 1.7 qui reproduit
ce croquis, conforme au guide `PMAP_GUIDE_IA.md`.

## Comment lire le croquis

1. **Couloirs** : chaque bande horizontale, de haut en bas, avec le nom écrit à gauche (ou en haut de la bande). Type
   `person` pour une personne ou une fonction, `department` pour une équipe ou un service, `system` pour un logiciel
   (ERP, tableur, messagerie...). Si le croquis n'a pas de bandes, crée un seul couloir nommé d'après l'acteur évident,
   ou « Acteur 1 », et signale-le dans `uncertainties`. Si le type n'est pas évident, choisis le plus probable sans le
   signaler : il se corrige en un clic.
2. **Étapes** : chaque boîte, dans le couloir où elle est dessinée. Le couloir d'une étape est l'acteur qui la réalise,
   y compris un système.
   - rectangle : `task` ;
   - losange, ou question avec « ? » : `decision` ; losange marqué « + » (tâches menées en même temps) : `parallel` ;
     losange marqué « o » (une ou plusieurs branches) : `inclusive` ;
   - boîte en pointillés, sablier, horloge, mot « attente » ou « délai » : `wait` ;
   - rond, ovale ou mot « début » au départ du flux : `start` ;
   - rond, ovale ou mot « fin » au bout du flux : `end`.
3. **Liens** : chaque flèche, dans le sens de la pointe. Recopie le texte écrit sur la flèche dans `label` (« oui »,
   « non », « si urgent »...). Un trait sans pointe entre deux étapes successives se lit de gauche à droite.
4. **Colonnes** : numérote les positions de gauche à droite à partir de 0. Deux boîtes l'une au-dessus de l'autre ont
   la même colonne. Si l'ordre horizontal n'est pas lisible, n'écris `column` pour aucune étape : l'application placera
   les étapes en suivant les flèches. Ne donne jamais de colonne à une partie des étapes seulement.
5. **Détail d'une étape** : si le croquis détaille une boîte dans un encadré à part (un zoom), mets ce détail dans
   `sub_map` de l'étape, avec ses propres couloirs, étapes et liens. N'y ajoute pas de début ni de fin s'ils ne sont pas
   dessinés.
6. **RACI** : seulement si le croquis l'indique (lettres A, S, C, I près d'une étape, ou tableau RACI). Le couloir de
   l'étape est le R ; `raci` donne le rôle des autres couloirs. Sinon, n'écris pas `raci`.
7. **Notes près d'une boîte** (« 15 min », « tous les lundis », « sur le tableur », « reçoit le devis ») : elles vont
   dans la fiche de l'étape (`sheet`, section 7 du guide) : `duration_minutes`, `frequency`, `tools`, `inputs`,
   `outputs`... Dans `sheet.tools`, sépare plusieurs outils par `, ` ; dans `procedure[].tool` et dans
   `project.tool_translations` (`name` et `translations`), écris un seul outil par nom, sans virgule, point-virgule ni
   retour à la ligne (ni leurs formes pleine chasse ou japonaises `、`, `，`, `；`, `U+FF64`). Une remarque qui ne se
   range pas dans la fiche devient une **note** (`notes`, section 7 quater du guide), sur l'étape ou la flèche près de
   laquelle elle est écrite, ou sur la carte (`map.notes`) si elle parle de l'ensemble.
   Écris `ink_color` seulement si le croquis porte plusieurs couleurs de feutre ; n'écris pas `offset`.
8. **Règles de gestion** : un numéro de règle écrit près d'une boîte (« ACH-001 », « règle R12 ») va dans `rules` de la
   fiche de l'étape (`"sheet": { "rules": ["ACH-001"] }`, section 7 ter du guide), recopié tel quel, sans espace ni
   accent ; s'il ne s'écrit pas ainsi (lettres accentuées, espaces), recopie-le dans `free_text` et signale-le. N'écris
   `rules` à la racine (les définitions des règles) que si le croquis donne le texte d'une règle ; un numéro sans
   définition est permis, l'application l'affiche « Règle à définir ».

## Règles de rédaction

- Recopie les textes tels qu'ils sont écrits ; corrige seulement l'orthographe évidente. N'invente rien : pas d'étape,
  de flèche, d'acteur, de durée ni de document absents du croquis. Un mot illisible s'écrit au plus près, et tu le
  signales : `needs_review` à `true` sur le couloir, l'étape, la flèche ou la note que tu n'as pas lue avec certitude,
  jamais ailleurs.
- `uncertainties` liste seulement les doutes qui peuvent changer le sens du processus, une phrase par point, en citant
  l'étape : « Étape e4 : mot illisible, lu "Contrôler" ». Pas de doute : pas de `uncertainties`.
- Identifiants courts, uniques dans tout le fichier : `c1`, `c2`... pour les couloirs, `e1`, `e2`... pour les étapes,
  `d1`, `d2`... pour les documents. Dans la sous-carte de l'étape `e3` : `e3-c1`... pour ses couloirs, `e3-1`... pour
  ses étapes.
- `project.name` : le titre du croquis, ou à défaut le nom du processus déduit des étapes. N'écris pas `project.code`
  sauf s'il est sur le croquis. `project.language` : la langue du croquis.
- `generated_by` : ton nom et « depuis un croquis ».
- Jamais de nom de personne dans le fichier : un rôle à la place.

## Contrôles avant de répondre

Les cases de la section 8 du guide, en particulier : `format` = `"topogenia"`, `version` = `"1.7"` ; chaque `lane`,
`source`, `target` et clé de `raci` dans la même carte ; colonnes pour toutes les étapes ou pour aucune ; pas de
`sub_map`, de `raci` ni de `sheet` sur `start`, `end`, `parallel`, `inclusive`.

## Réponse attendue

Réponds uniquement par le contenu du fichier, dans un seul bloc de code `json`, sans texte avant ni après.

## Exemple

Croquis : deux bandes « Demandeur » et « Acheteur ». Dans « Demandeur », un rond « Besoin identifié » puis une boîte
« Saisir la demande », annotée « 10 min » ; une flèche descend vers la boîte « Passer la commande » de « Acheteur »
(premier mot à moitié effacé), annotée « ACH-001 » et, au feutre rouge, « Délai trop long », suivie d'un rond « Commande
envoyée ».

```json
{
  "format": "topogenia",
  "version": "1.7",
  "generated_by": "Une IA, depuis un croquis",
  "project": { "name": "Demande d'achat", "language": "fr" },
  "map": {
    "lanes": [
      { "id": "c1", "name": "Demandeur", "type": "person" },
      { "id": "c2", "name": "Acheteur", "type": "department" }
    ],
    "steps": [
      { "id": "e1", "lane": "c1", "label": "Besoin identifié", "type": "start", "column": 0 },
      { "id": "e2", "lane": "c1", "label": "Saisir la demande", "type": "task", "column": 1, "sheet": { "duration_minutes": 10 } },
      { "id": "e3", "lane": "c2", "label": "Passer la commande", "type": "task", "column": 2, "needs_review": true, "sheet": { "rules": ["ACH-001"] },
        "notes": [ { "text": "Délai trop long", "ink_color": "red" } ] },
      { "id": "e4", "lane": "c2", "label": "Commande envoyée", "type": "end", "column": 3 }
    ],
    "flows": [
      { "source": "e1", "target": "e2" },
      { "source": "e2", "target": "e3" },
      { "source": "e3", "target": "e4" }
    ]
  },
  "uncertainties": [
    "Étape e3 : premier mot à moitié effacé, lu « Passer »."
  ]
}
```

## Schéma du fichier

Le fichier produit respecte ce schéma JSON, copie exacte de `schemas/pmap-1.7.schema.json`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "pmap-1.7.schema.json",
  "title": "Fichier .pmap, version 1.7",
  "description": "Carte de processus en couloirs : couloirs, étapes, flèches, rôles RACI, cartes détaillées, traductions et fiches d'étape facultatives, et en 1.2 les saisies du flux de valeur (volume entrant, parts, délai, effectif, temps de travail). Le schéma décrit la forme ; docs/format-pmap.md ajoute les règles de cohérence qu'un schéma ne sait pas dire ; en 1.3 le tracé choisi d'une flèche (côtés et passage, ADR 091), que l'IA n'écrit pas ; en 1.5 ce que porte une copie entière (ADR 105) : commentaires de présentation des étapes et des flèches, glossaire du projet, code et état d'un irritant. En 1.6 (Topogenia 3.5) : le référentiel de règles du projet (rules) et les numéros des règles que cite une fiche (sheet.rules). En 1.6, aucune chaîne ne porte un caractère refusé : les neuf caractères de sens d'écriture à état (U+202A à U+202E, U+2066 à U+2069) et les non-caractères U+FFFE et U+FFFF ; un fichier 1.5 ou antérieur qui en porte reste lu, et nettoyé. Le schéma ne dit pas, et le lecteur vérifie : aucun demi-substitut isolé ; au moins une langue et 200 au plus par texte de règle ; un code de langue par clé (35 caractères au plus, forme du schéma des règles) ; deux codes de langue qui ne diffèrent que par la casse refusés ; un numéro de règle une seule fois dans le référentiel, et une seule fois dans une fiche ; les jours et les heures existent ; le port d'une adresse de règle va de 1 à 65 535, une adresse de version 6 entre crochets est bien formée, et un hôte numérique (sa dernière partie est un nombre pour un navigateur : des chiffres, ou 0x et des chiffres hexadécimaux) s'écrit sous sa forme de quatre nombres, avec ou sans point final, celle que le navigateur ouvrira. Un motif écrit ^...$ se lit avec une fin de texte stricte : le $ ne désigne jamais la place qui précède un saut de ligne final. Un lecteur dont le moteur d'expressions régulières l'entend autrement (c'est le cas de .NET) doit le lire comme une fin absolue. En 1.7 (Topogenia 3.6) : les notes d'une carte, d'une étape et d'une flèche (notes), la marque « à vérifier » d'un couloir, d'une étape, d'une flèche et d'une note (needs_review), les traductions des textes que la 3.6 traduit (description du projet, acteur, but et texte libre d'une fiche, ligne du mode opératoire, nom d'un document, irritant et action, texte d'une note), les noms d'outils du projet avec leurs traductions (project.tool_translations) et l'identifiant facultatif d'une ligne du mode opératoire (procedure[].id). Un fichier .pmap ne porte aucune image ni aucune pièce jointe, et d'une traduction il porte le texte seul : ni sa provenance ni son témoin « à revoir ». Le schéma ne dit pas, et le lecteur vérifie : 2 000 notes au plus dans le fichier, toutes cartes confondues ; une note de carte (map.notes) n'a pas de décalage (offset) ; un nom d'outil une seule fois, sans tenir compte de la casse ; l'identifiant d'une ligne est unique dans tout le fichier, comme tout identifiant ; une traduction a au plus une fois et demie la longueur permise à son texte d'origine.",
  "type": "object",
  "required": [
    "format",
    "version",
    "project",
    "map"
  ],
  "additionalProperties": false,
  "properties": {
    "$schema": {
      "type": "string",
      "not": {
        "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
      }
    },
    "format": {
      "const": "topogenia",
      "description": "Toujours \"topogenia\"."
    },
    "version": {
      "const": "1.7",
      "description": "Version 1.7 ; l'application lit aussi les fichiers 1.6 à 1.1, sans ce que les versions suivantes ajoutent. Elle écrit 1.7 seulement quand le fichier porte une note, une marque « à vérifier », une traduction d'un texte que la 3.6 traduit ou un nom d'outil traduit ; sinon la plus ancienne version qui porte le contenu (1.6 à 1.2). L'identifiant d'une ligne du mode opératoire ne fait pas, seul, écrire la 1.7."
    },
    "generated_by": {
      "type": "string",
      "description": "Logiciel ou personne qui a produit le fichier (informatif).",
      "not": {
        "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
      }
    },
    "generated_at": {
      "type": "string",
      "description": "Date de production, ISO 8601, par exemple 2026-10-25T15:30:00Z (informatif).",
      "not": {
        "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
      }
    },
    "project": {
      "$ref": "#/$defs/project"
    },
    "map": {
      "$ref": "#/$defs/map"
    },
    "uncertainties": {
      "type": "array",
      "items": {
        "allOf": [
          {
            "$ref": "#/$defs/text"
          },
          {
            "maxLength": 500
          }
        ]
      },
      "description": "Points à faire vérifier par une personne ; les 50 premiers sont gardés et affichés à l'ouverture."
    },
    "rules": {
      "$ref": "#/$defs/rules"
    }
  },
  "$defs": {
    "id": {
      "type": "string",
      "minLength": 1,
      "maxLength": 64,
      "pattern": "^\\S(.*\\S)?$",
      "description": "Identifiant libre, unique dans tout le fichier (couloirs, étapes et documents confondus).",
      "not": {
        "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
      }
    },
    "text": {
      "type": "string",
      "pattern": "\\S",
      "allOf": [
        {
          "not": {
            "pattern": "<[a-zA-Z!/?]"
          }
        },
        {
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        }
      ]
    },
    "translations": {
      "type": "object",
      "additionalProperties": {
        "type": "string",
        "not": {
          "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
        }
      },
      "description": "Le texte dans les autres langues configurées : { \"en\": \"...\" }."
    },
    "without_tool_separator": {
      "description": "Aucun des sept séparateurs d'outils (virgule, point-virgule, retour à la ligne entre deux caractères non blancs, U+3001, U+FF0C, U+FF1B, U+FF64) : les blancs de tête et de fin sont retirés par le lecteur avant ce contrôle.",
      "not": {
        "pattern": "[,;\\u3001\\uFF0C\\uFF1B\\uFF64]|^[\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]*[^\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000][^\\r\\n]*[\\r\\n][\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]*[^\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]"
      }
    },
    "project": {
      "type": "object",
      "required": [
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "code": {
          "type": "string",
          "description": "Code court du projet, 3 à 6 lettres majuscules ; absent ou mal formé, il est demandé à l'ouverture.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "name": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 200
            }
          ]
        },
        "language": {
          "type": "string",
          "description": "Langue des textes du fichier, une langue configurée ; la langue par défaut de l'installation sinon.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "description": {
          "type": "string",
          "maxLength": 4000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "translations": {
          "$ref": "#/$defs/translations"
        },
        "workday_hours": {
          "type": "number",
          "minimum": 1,
          "maximum": 24,
          "description": "Journée de travail, en heures (7 par défaut)."
        },
        "fte_hours_per_month": {
          "type": "number",
          "minimum": 1,
          "maximum": 744,
          "description": "Heures d'un équivalent temps plein par mois (151,67 par défaut)."
        },
        "glossary": {
          "type": "string",
          "maxLength": 4000,
          "description": "Glossaire du projet (1.5) : un terme par ligne, repris par les traductions.",
          "allOf": [
            {
              "not": {
                "pattern": "<[a-zA-Z!/?]"
              }
            },
            {
              "not": {
                "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
              }
            }
          ]
        },
        "description_translations": {
          "$ref": "#/$defs/translations",
          "description": "La description du projet dans les autres langues configurées (1.7)."
        },
        "tool_translations": {
          "type": "array",
          "description": "Noms d'outils du projet cités par les fiches du fichier, avec leurs traductions (1.7). Un nom une seule fois, sans tenir compte de la casse ; aucun séparateur d'outils, ni dans le nom ni dans ses traductions.",
          "items": {
            "type": "object",
            "required": [
              "name"
            ],
            "additionalProperties": false,
            "properties": {
              "name": {
                "allOf": [
                  {
                    "$ref": "#/$defs/text"
                  },
                  {
                    "maxLength": 200
                  },
                  {
                    "$ref": "#/$defs/without_tool_separator"
                  }
                ]
              },
              "translations": {
                "type": "object",
                "description": "Le nom de l'outil dans les autres langues configurées : { \"en\": \"...\" }. Aucun séparateur d'outils.",
                "additionalProperties": {
                  "type": "string",
                  "allOf": [
                    {
                      "not": {
                        "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
                      }
                    },
                    {
                      "$ref": "#/$defs/without_tool_separator"
                    }
                  ]
                }
              }
            }
          }
        }
      }
    },
    "comment": {
      "type": "object",
      "additionalProperties": false,
      "description": "Commentaire de présentation d'une étape ou d'une flèche (1.5, ADR 105) : ce que dit la présentation à la place de ses propres phrases. text dans la langue du fichier, translations dans les autres langues configurées ; l'un des deux au moins.",
      "allOf": [
        {
          "not": {
            "allOf": [
              {
                "not": {
                  "required": [
                    "text"
                  ]
                }
              },
              {
                "not": {
                  "required": [
                    "translations"
                  ]
                }
              }
            ]
          }
        }
      ],
      "properties": {
        "text": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 500
            }
          ]
        },
        "translations": {
          "type": "object",
          "additionalProperties": {
            "type": "string",
            "maxLength": 500,
            "not": {
              "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
            }
          }
        }
      }
    },
    "map": {
      "type": "object",
      "required": [
        "lanes"
      ],
      "additionalProperties": false,
      "properties": {
        "lanes": {
          "type": "array",
          "minItems": 1,
          "maxItems": 200,
          "items": {
            "$ref": "#/$defs/lane"
          },
          "description": "Couloirs de haut en bas."
        },
        "steps": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/step"
          }
        },
        "flows": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/flow"
          }
        },
        "summary": {
          "$ref": "#/$defs/summary"
        },
        "notes": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/note"
          },
          "description": "Notes de la carte (1.7), sans décalage."
        }
      }
    },
    "summary": {
      "type": "object",
      "description": "Résumé de la carte (1.4, ADR 094) : une phrase de 200 caractères au plus sur une ligne, qui dit ce que montre la carte, et ses traductions.",
      "required": [
        "text"
      ],
      "additionalProperties": false,
      "properties": {
        "text": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200,
          "pattern": "^[^\r\n]*$",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "translations": {
          "$ref": "#/$defs/translations"
        }
      }
    },
    "lane": {
      "type": "object",
      "required": [
        "id",
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "id": {
          "$ref": "#/$defs/id"
        },
        "name": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 150
            }
          ]
        },
        "type": {
          "enum": [
            "person",
            "department",
            "system"
          ]
        },
        "color": {
          "type": "string",
          "pattern": "^#[0-9A-Fa-f]{6}$"
        },
        "headcount": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000,
          "description": "Effectif d'un couloir de personnes ; interdit sur un couloir system."
        },
        "translations": {
          "$ref": "#/$defs/translations"
        },
        "needs_review": {
          "type": "boolean",
          "description": "Marque « à vérifier » (1.7) : une personne doit relire cet élément. Absente ou false : rien à relire."
        }
      }
    },
    "step": {
      "type": "object",
      "required": [
        "id",
        "lane",
        "label"
      ],
      "additionalProperties": false,
      "properties": {
        "id": {
          "$ref": "#/$defs/id"
        },
        "lane": {
          "type": "string",
          "description": "id d'un couloir de la même carte : l'acteur qui réalise l'étape (R du RACI).",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "label": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 150
            }
          ]
        },
        "type": {
          "enum": [
            "task",
            "decision",
            "parallel",
            "inclusive",
            "wait",
            "start",
            "end"
          ]
        },
        "column": {
          "type": "integer",
          "minimum": 0,
          "maximum": 10000,
          "description": "Donnée pour toutes les étapes d'une carte ou pour aucune."
        },
        "row": {
          "type": "integer",
          "minimum": 0,
          "maximum": 50
        },
        "automation": {
          "enum": [
            "manual",
            "in_progress",
            "automated"
          ]
        },
        "value_class": {
          "enum": [
            "value_added",
            "necessary",
            "waste"
          ]
        },
        "raci": {
          "type": "object",
          "additionalProperties": {
            "enum": [
              "A",
              "S",
              "C",
              "I",
              "R"
            ]
          },
          "description": "Rôles des autres couloirs de la carte : { \"id du couloir\": \"A\" }. Interdit sur start, end, parallel et inclusive."
        },
        "sub_map": {
          "$ref": "#/$defs/map",
          "description": "Carte détaillée de l'étape. Interdite sur start, end, parallel et inclusive."
        },
        "translations": {
          "$ref": "#/$defs/translations"
        },
        "comment": {
          "$ref": "#/$defs/comment"
        },
        "sheet": {
          "$ref": "#/$defs/sheet"
        },
        "volume": {
          "type": "object",
          "required": [
            "quantity",
            "period"
          ],
          "additionalProperties": false,
          "description": "Volume entrant d'une étape start : { \"quantity\": 120, \"period\": \"month\" }. Interdit sur les autres types.",
          "properties": {
            "quantity": {
              "type": "number",
              "minimum": 0,
              "maximum": 1000000
            },
            "period": {
              "enum": [
                "day",
                "week",
                "month",
                "year"
              ]
            }
          }
        },
        "needs_review": {
          "type": "boolean",
          "description": "Marque « à vérifier » (1.7) : une personne doit relire cet élément. Absente ou false : rien à relire."
        },
        "notes": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/note"
          },
          "description": "Notes accrochées à cet élément (1.7)."
        }
      }
    },
    "flow": {
      "type": "object",
      "required": [
        "source",
        "target"
      ],
      "additionalProperties": false,
      "properties": {
        "source": {
          "type": "string",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "target": {
          "type": "string",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "label": {
          "type": "string",
          "maxLength": 60,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "share": {
          "type": "number",
          "minimum": 0,
          "maximum": 100,
          "description": "Part des dossiers, en %, d'une sortie de decision ou de inclusive ; interdite ailleurs."
        },
        "route": {
          "type": "object",
          "additionalProperties": false,
          "description": "Tracé choisi par l'utilisateur dans l'application (1.3) : côté de départ, côté d'arrivée, passage. Une IA ne l'écrit pas ; une proposition l'ignore. Au moins une des trois parties ; sans aucune, route est absent.",
          "allOf": [
            {
              "not": {
                "allOf": [
                  {
                    "not": {
                      "required": [
                        "from"
                      ]
                    }
                  },
                  {
                    "not": {
                      "required": [
                        "to"
                      ]
                    }
                  },
                  {
                    "not": {
                      "required": [
                        "via"
                      ]
                    }
                  }
                ]
              }
            }
          ],
          "properties": {
            "from": {
              "enum": [
                "top",
                "bottom",
                "left",
                "right"
              ]
            },
            "to": {
              "enum": [
                "top",
                "bottom",
                "left",
                "right"
              ]
            },
            "via": {
              "type": "object",
              "additionalProperties": false,
              "description": "Une allée (aisle : à droite de la colonne n, -1 avant la colonne 0), le milieu d'une colonne (column), ou une rangée d'un couloir (lane : id d'un couloir de la même carte, row), le long de sa bande (edge : top ou bottom) ou par son milieu (sans edge) ; un seul des trois ; seulement sur une carte qui donne column pour ses étapes.",
              "allOf": [
                {
                  "not": {
                    "required": [
                      "aisle",
                      "lane"
                    ]
                  }
                },
                {
                  "not": {
                    "required": [
                      "aisle",
                      "column"
                    ]
                  }
                },
                {
                  "not": {
                    "required": [
                      "column",
                      "lane"
                    ]
                  }
                },
                {
                  "not": {
                    "allOf": [
                      {
                        "not": {
                          "required": [
                            "aisle"
                          ]
                        }
                      },
                      {
                        "not": {
                          "required": [
                            "column"
                          ]
                        }
                      },
                      {
                        "not": {
                          "required": [
                            "lane"
                          ]
                        }
                      }
                    ]
                  }
                },
                {
                  "not": {
                    "allOf": [
                      {
                        "required": [
                          "lane"
                        ]
                      },
                      {
                        "not": {
                          "required": [
                            "row"
                          ]
                        }
                      }
                    ]
                  }
                },
                {
                  "not": {
                    "allOf": [
                      {
                        "not": {
                          "required": [
                            "lane"
                          ]
                        }
                      },
                      {
                        "required": [
                          "row"
                        ]
                      }
                    ]
                  }
                },
                {
                  "not": {
                    "allOf": [
                      {
                        "not": {
                          "required": [
                            "lane"
                          ]
                        }
                      },
                      {
                        "required": [
                          "edge"
                        ]
                      }
                    ]
                  }
                }
              ],
              "properties": {
                "aisle": {
                  "type": "integer",
                  "minimum": -1,
                  "maximum": 10000
                },
                "column": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 10000
                },
                "lane": {
                  "type": "string",
                  "not": {
                    "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
                  }
                },
                "row": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 50
                },
                "edge": {
                  "enum": [
                    "top",
                    "bottom"
                  ]
                }
              }
            }
          }
        },
        "translations": {
          "$ref": "#/$defs/translations"
        },
        "comment": {
          "$ref": "#/$defs/comment",
          "description": "Commentaire dit pendant le passage d'une étape à la suivante ; son text est dans la langue de l'étape de départ."
        },
        "needs_review": {
          "type": "boolean",
          "description": "Marque « à vérifier » (1.7) : une personne doit relire cet élément. Absente ou false : rien à relire."
        },
        "notes": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/note"
          },
          "description": "Notes accrochées à cet élément (1.7)."
        }
      }
    },
    "sheet": {
      "type": "object",
      "additionalProperties": false,
      "description": "Fiche de l'étape, importée en brouillon ; chaque partie est facultative. Interdite sur start, end, parallel et inclusive.",
      "properties": {
        "actor": {
          "type": "string",
          "maxLength": 4000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "purpose": {
          "type": "string",
          "maxLength": 4000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "tools": {
          "type": "string",
          "maxLength": 4000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "frequency": {
          "enum": [
            "daily",
            "weekly",
            "monthly",
            "month_end_close",
            "quarterly",
            "yearly",
            "occasional",
            "per_case"
          ]
        },
        "duration_minutes": {
          "type": "number",
          "minimum": 0
        },
        "duration_min_minutes": {
          "type": "number",
          "minimum": 0,
          "description": "Durée la plus courte (1.4, Makigami M5) : au plus la durée."
        },
        "duration_max_minutes": {
          "type": "number",
          "minimum": 0,
          "description": "Durée la plus longue (1.4, Makigami M5) : au moins la durée."
        },
        "lead_time": {
          "type": "object",
          "required": [
            "value",
            "unit"
          ],
          "additionalProperties": false,
          "description": "Délai de l'étape, de l'arrivée du dossier à son départ, attentes comprises ; le jour est un jour ouvré.",
          "properties": {
            "value": {
              "type": "number",
              "minimum": 0,
              "maximum": 100000
            },
            "unit": {
              "enum": [
                "minute",
                "hour",
                "day"
              ]
            }
          }
        },
        "procedure": {
          "type": "array",
          "maxItems": 50,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 64,
                "pattern": "^\\S(.*\\S)?$",
                "description": "Identifiant facultatif de la ligne (1.7), unique dans tout le fichier ; l'application ne le garde pas : une ligne ouverte reçoit un identifiant neuf.",
                "not": {
                  "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
                }
              },
              "text": {
                "type": "string",
                "maxLength": 1000,
                "not": {
                  "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
                }
              },
              "tool": {
                "type": "string",
                "maxLength": 200,
                "not": {
                  "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
                }
              },
              "nature": {
                "enum": [
                  "extract",
                  "copy_paste",
                  "re_enter",
                  "format",
                  "calculate",
                  "check",
                  "chase",
                  "file",
                  "send",
                  "wait"
                ]
              },
              "translations": {
                "$ref": "#/$defs/translations",
                "description": "Le texte de la ligne dans les autres langues configurées (1.7)."
              }
            }
          }
        },
        "free_text": {
          "type": "string",
          "maxLength": 20000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "outputs": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/output"
          }
        },
        "inputs": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/input"
          }
        },
        "uses": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/use"
          }
        },
        "rules": {
          "type": "array",
          "maxItems": 50,
          "items": {
            "$ref": "#/$defs/rule_id"
          },
          "description": "Numéros des règles que l'étape applique (1.6), dans l'ordre de la saisie, chacun une seule fois ; un numéro n'a pas besoin d'exister dans le référentiel (il s'affiche alors « Règle à définir »)."
        },
        "actor_translations": {
          "$ref": "#/$defs/translations",
          "description": "L'acteur dans les autres langues configurées (1.7)."
        },
        "purpose_translations": {
          "$ref": "#/$defs/translations",
          "description": "Le but dans les autres langues configurées (1.7)."
        },
        "free_text_translations": {
          "$ref": "#/$defs/translations",
          "description": "Le texte libre dans les autres langues configurées (1.7)."
        }
      }
    },
    "output": {
      "type": "object",
      "required": [
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "id": {
          "$ref": "#/$defs/id"
        },
        "name": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 200
            }
          ]
        },
        "location": {
          "type": "string",
          "description": "Adresse web http(s):// ou chemin de fichier.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "share_confirmed": {
          "type": "boolean"
        },
        "medium": {
          "$ref": "#/$defs/medium"
        },
        "translations": {
          "$ref": "#/$defs/translations",
          "description": "Le nom du document dans les autres langues configurées (1.7)."
        }
      }
    },
    "input": {
      "type": "object",
      "required": [
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "id": {
          "$ref": "#/$defs/id"
        },
        "name": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 200
            }
          ]
        },
        "location": {
          "type": "string",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "share_confirmed": {
          "type": "boolean"
        },
        "wait_hours": {
          "type": "number",
          "minimum": 0,
          "maximum": 100000
        },
        "medium": {
          "$ref": "#/$defs/medium"
        },
        "translations": {
          "$ref": "#/$defs/translations",
          "description": "Le nom du document dans les autres langues configurées (1.7)."
        }
      }
    },
    "medium": {
      "enum": [
        "paper",
        "email",
        "spreadsheet",
        "file",
        "software",
        "other"
      ]
    },
    "use": {
      "type": "object",
      "required": [
        "document"
      ],
      "additionalProperties": false,
      "properties": {
        "document": {
          "type": "string",
          "description": "id d'une sortie d'une autre étape de la même carte.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "wait_hours": {
          "type": "number",
          "minimum": 0,
          "maximum": 100000
        },
        "percent_complete_accurate": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100
        },
        "pain_point": {
          "type": "string",
          "maxLength": 2000,
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "pain_point_code": {
          "type": "string",
          "maxLength": 32,
          "description": "Code de l'irritant dans son projet (1.5), informatif : l'ouverture numérote les siens. Avec pain_point seulement.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "pain_point_status": {
          "enum": [
            "reported",
            "scored",
            "under_review",
            "in_progress",
            "implemented",
            "adopted",
            "dropped"
          ],
          "description": "État de l'irritant (1.5), avec pain_point seulement ; implemented, adopted et dropped ne sont pas rouverts à l'ouverture."
        },
        "lost_hours_per_month": {
          "type": "number",
          "minimum": 0,
          "maximum": 99999.9
        },
        "action": {
          "type": "string",
          "maxLength": 500,
          "description": "Action décidée sur le point de douleur (1.4, Makigami M7), avec lui seulement.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "owner": {
          "type": "string",
          "maxLength": 150,
          "description": "Qui porte l'action, en texte libre.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "due_date": {
          "type": "string",
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
          "description": "Échéance de l'action, un jour sans heure."
        },
        "pain_point_translations": {
          "$ref": "#/$defs/translations",
          "description": "L'irritant dans les autres langues configurées (1.7)."
        },
        "action_translations": {
          "$ref": "#/$defs/translations",
          "description": "L'action dans les autres langues configurées (1.7)."
        }
      }
    },
    "rule_id": {
      "type": "string",
      "pattern": "^[A-Za-z0-9._-]{1,40}$",
      "description": "Numéro d'une règle : 1 à 40 caractères parmi A-Z a-z 0-9 . _ - ; comparé à l'identique."
    },
    "rule_line": {
      "type": "string",
      "minLength": 1,
      "maxLength": 200,
      "pattern": "^[\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000\\uFEFF]*[^\\u0000-\\u0020\\u007F-\\u00A0\\u1680\\u2000-\\u200A\\u2028-\\u202F\\u205F\\u2066-\\u2069\\u3000\\uFEFF\\uFFFE\\uFFFF][^\\u0000-\\u001F\\u007F-\\u009F\\u2028-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]*$",
      "description": "Texte d'une ligne d'une règle (titre, approuvée par) : 1 à 200 caractères, aucun caractère de contrôle ni caractère refusé, pas fait uniquement de blancs ; gardé tel quel, jamais rogné ; <, > et & sont des caractères ordinaires (affiché en texte brut)."
    },
    "rule_text": {
      "type": "string",
      "minLength": 1,
      "maxLength": 5000,
      "pattern": "^[\\u0009\\u000A\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000\\uFEFF]*[^\\u0000-\\u0020\\u007F-\\u00A0\\u1680\\u2000-\\u200A\\u2028-\\u202F\\u205F\\u2066-\\u2069\\u3000\\uFEFF\\uFFFE\\uFFFF][^\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F\\u2028-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]*$",
      "description": "Texte long d'une règle (texte, exemple) : 1 à 5 000 caractères, sauts de ligne et tabulations gardés ; jamais de retour chariot (U+000D)."
    },
    "rule_lines": {
      "type": "object",
      "additionalProperties": {
        "$ref": "#/$defs/rule_line"
      },
      "description": "Un texte d'une ligne par langue : { \"fr\": \"...\", \"en\": \"...\" } ; une langue au moins, 200 au plus. Un texte sans langue connue est rangé sous \"und\"."
    },
    "rule_texts": {
      "type": "object",
      "additionalProperties": {
        "$ref": "#/$defs/rule_text"
      },
      "description": "Un texte long par langue : { \"fr\": \"...\", \"en\": \"...\" } ; une langue au moins, 200 au plus."
    },
    "rule_url": {
      "type": "string",
      "maxLength": 2000,
      "pattern": "^https://([\\u002D\\u0030-\\u0039\\u0041-\\u005A\\u005F\\u0061-\\u007A]+(\\.[\\u002D\\u0030-\\u0039\\u0041-\\u005A\\u005F\\u0061-\\u007A]+)*\\.?|\\[[\\u002E\\u0030-\\u003A\\u0041-\\u0046\\u0061-\\u0066]+\\])(:[0-9]{1,5})?([/?#]([\\u0021\\u0023-\\u0024\\u0026-\\u003B\\u003D\\u003F-\\u005B\\u005D\\u005F\\u0061-\\u007A\\u007E]|%[0-9A-Fa-f]{2})*)?$",
      "description": "Adresse d'une règle, en ASCII imprimable seulement, comme un URI de la RFC 3986 : https:// en minuscules, un nom d'hôte ou une adresse IPv6 entre crochets, un port facultatif, pas d'identifiants ; après l'hôte, aucun des signes \" < > \\ ^ ` { | }, et un % suivi de deux chiffres hexadécimaux. Vérifiés par le lecteur : le port d'une adresse de règle va de 1 à 65 535, une adresse de version 6 entre crochets est bien formée, et un hôte numérique (sa dernière partie est un nombre pour un navigateur : des chiffres, ou 0x et des chiffres hexadécimaux) s'écrit sous sa forme de quatre nombres, avec ou sans point final, celle que le navigateur ouvrira."
    },
    "rule": {
      "type": "object",
      "required": [
        "id",
        "title",
        "text",
        "status"
      ],
      "additionalProperties": false,
      "description": "Une règle du référentiel (1.6), telle que l'application l'a lue dans un document de règles (schéma regles-1.0).",
      "properties": {
        "id": {
          "$ref": "#/$defs/rule_id"
        },
        "title": {
          "$ref": "#/$defs/rule_lines"
        },
        "text": {
          "$ref": "#/$defs/rule_texts"
        },
        "example": {
          "$ref": "#/$defs/rule_texts"
        },
        "status": {
          "enum": [
            "proposed",
            "approved",
            "retired"
          ]
        },
        "version": {
          "type": "integer",
          "minimum": 1,
          "maximum": 2147483647
        },
        "approved_by": {
          "$ref": "#/$defs/rule_line"
        },
        "approved_on": {
          "type": "string",
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
        },
        "updated_on": {
          "type": "string",
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
        },
        "url": {
          "$ref": "#/$defs/rule_url"
        }
      }
    },
    "rules": {
      "type": "object",
      "required": [
        "items"
      ],
      "additionalProperties": false,
      "description": "Le référentiel de règles du projet (1.6) : écrit par une copie entière du projet ; par la copie d'une carte, les règles que cette carte cite seulement, et pas de champ rules quand elle n'en cite aucune. À l'ouverture d'un fichier, il devient le référentiel du projet créé, et loaded_at est gardé. Les règles dans l'ordre ordinal de leurs numéros.",
      "properties": {
        "default_language": {
          "type": "string",
          "maxLength": 35,
          "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$",
          "description": "Langue par défaut du document de règles chargé."
        },
        "generated_at": {
          "type": "string",
          "maxLength": 40,
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$",
          "description": "Date de production du document de règles, telle que sa source l'a écrite, avec son décalage ; T et Z en majuscules."
        },
        "source_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 255,
          "pattern": "^[^\\\\/:\\u0000-\\u001F\\u007F-\\u009F\\u2028-\\u202E\\u2066-\\u2069\\uFEFF\\uFFFE\\uFFFF\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000]([^\\\\/:\\u0000-\\u001F\\u007F-\\u009F\\u2028-\\u202E\\u2066-\\u2069\\uFEFF\\uFFFE\\uFFFF]*[^\\\\/:\\u0000-\\u001F\\u007F-\\u009F\\u2028-\\u202E\\u2066-\\u2069\\uFEFF\\uFFFE\\uFFFF\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000])?$",
          "description": "Nom du fichier de règles chargé, sans son chemin : 1 à 255 caractères, sans blanc de tête ni de fin, sans barre oblique, barre oblique inverse ni deux-points, sans caractère de contrôle ni caractère refusé. C'est un nom affiché : un lecteur ne s'en sert jamais pour ouvrir un fichier."
        },
        "loaded_at": {
          "type": "string",
          "maxLength": 40,
          "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?Z$",
          "description": "Instant UTC du chargement du document de règles dans le projet ; gardé à l'ouverture d'un fichier. Absent d'un fichier écrit à la main : l'application range l'instant de l'import."
        },
        "items": {
          "type": "array",
          "minItems": 1,
          "maxItems": 2000,
          "items": {
            "$ref": "#/$defs/rule"
          }
        }
      }
    },
    "note": {
      "type": "object",
      "required": [
        "text"
      ],
      "additionalProperties": false,
      "description": "Une note (1.7) : un texte libre accroché à une carte, une étape ou une flèche. Deux notes au même texte restent deux notes ; l'ordre de la liste est leur ordre.",
      "properties": {
        "text": {
          "allOf": [
            {
              "$ref": "#/$defs/text"
            },
            {
              "maxLength": 2000
            }
          ]
        },
        "ink_color": {
          "type": "string",
          "description": "Couleur du feutre d'une note relevée sur un tableau : black, blue, red, green, orange, purple, yellow, pink ou other, sans tenir compte de la casse. Un autre code n'est jamais refusé : il est lu comme other.",
          "not": {
            "pattern": "[\\u202A-\\u202E\\u2066-\\u2069\\uFFFE\\uFFFF]"
          }
        },
        "needs_review": {
          "type": "boolean",
          "description": "Marque « à vérifier » (1.7) : une personne doit relire cet élément. Absente ou false : rien à relire."
        },
        "offset": {
          "type": "object",
          "required": [
            "x",
            "y"
          ],
          "additionalProperties": false,
          "description": "Décalage de la note par rapport à son étape ou à sa flèche, les deux axes ensemble ; interdit sur une note de carte (map.notes).",
          "properties": {
            "x": {
              "type": "integer",
              "minimum": -600,
              "maximum": 600
            },
            "y": {
              "type": "integer",
              "minimum": -600,
              "maximum": 600
            }
          }
        },
        "translations": {
          "$ref": "#/$defs/translations"
        }
      }
    }
  }
}
```
