// ErrorMessagesTests.cs
// Every error code has a message in each language of the interface, with the same placeholders, filled from the details (spec 3.6); the eighteen languages and the words of a time (ADR 083); a refused package told by its reason and a field by its label (ERGO-04); the documents a refusal names told by their name and the code of their step (lot 14 K5), after the rule of the address (lot 14 K7); an insertion refused for a file of a stricter project (lot 14 K7).

using Topogenia.Application;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Projects;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Snapshots;
using Topogenia.Domain.Summaries;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Host.Api.Documents;
using Topogenia.Host.Errors;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Rules;

namespace Topogenia.Host.Tests.Errors;

public sealed class ErrorMessagesTests
{
    private static readonly ErrorMessages Messages = ErrorMessages.Embedded();

    public static TheoryData<string> Languages() => [.. Messages.Languages.Order(StringComparer.Ordinal)];

    [Fact]
    public void The_messages_of_the_eighteen_languages_of_the_interface_are_embedded() =>
        Assert.Equal(["cs", "de", "el", "en", "es", "fr", "hu", "it", "ja", "nl", "pl", "pt", "ro", "ru", "sv", "tr", "uk", "zh"],
            Messages.Languages.Order(StringComparer.Ordinal));

    [Theory]
    [MemberData(nameof(Languages))]
    public void Every_error_code_has_a_message_and_no_message_is_left_without_a_code(string language) =>
        Assert.Equal(Coded.Order(StringComparer.Ordinal), Messages.Of(language).Keys.Order(StringComparer.Ordinal));

    /// <summary>
    /// The codes of the refusals (<see cref="ErrorCodes"/>), the codes of the faults of a `.pmap` file
    /// (<see cref="FileErrorCodes"/>, the details of FICHIER_INVALIDE), the refusals of the assistant
    /// (<see cref="Application.Assistant.AssistantErrors"/>, 3.0) and those of the folder of a document
    /// (<see cref="DocumentFolderErrors"/>, ADR 104) and the fault of a template collection that a `.pmap` does not have
    /// (<see cref="CollectionErrors"/>, ADR 114), the unreadable content of a milestone (<see cref="MilestoneErrors"/>,
    /// ADR 127), the unreadable image of an attachment and the one that carries more than its picture (<see cref="AttachmentErrors"/>, ADR 162), the faults of the file of a document of rules (<see cref="RuleFileErrors"/>) and the reasons of the faults
    /// of its content (<see cref="RuleFaultReasons"/>, by <see cref="RuleFaultMessages.KeyOf"/>, ADR 125): each has its
    /// message (A-3-72), and the insertion of a file of a stricter project (<see cref="PmapInsertionErrors"/>, lot 14 K7). Beside
    /// them, the words of a refusal (ERGO-04): the codes of the trash used up
    /// (<see cref="ProjectCodeErrors"/>), the sentences of the reasons of a refused package and the labels of the fields.
    /// </summary>
    private static IEnumerable<string> Coded =>
        Constants(typeof(ErrorCodes)).Concat(Constants(typeof(FileErrorCodes))).Concat(Constants(typeof(Application.Assistant.AssistantErrors)))
            .Concat(Constants(typeof(DocumentFolderErrors))).Concat(Constants(typeof(CollectionErrors))).Concat(Constants(typeof(MilestoneErrors))).Concat(TimeWords.Keys)
            .Append(SizeWords.RequestTooLargeKilobytes)
            .Concat(Constants(typeof(RuleFileErrors))).Concat(Constants(typeof(RuleFaultReasons)).Select(RuleFaultMessages.KeyOf))
            .Concat(Constants(typeof(ProjectCodeErrors))).Concat(PackageReasonWords.Keys).Concat(FieldWords.Keys)
            // The sentences that name the documents of a refusal and say what a web address may not carry (audit CYB-02, lot 14 K5).
            .Concat(DocumentWords.Keys).Concat(AddressWords.Keys)
            // The number of a line before the message of that line, written by each language (« L3 : », « L3: », « 3 行目： »).
            .Append(ErrorResponses.LinePrefix)
            // The refusals of the voice of a sentence of the presentation (3.5, lot 13).
            .Concat(Constants(typeof(Host.Api.Presentation.SpeechErrors)))
            // The insertion of a file that names a project stricter than the project open (lot 14 K7, CONF-01).
            .Concat(Constants(typeof(PmapInsertionErrors)))
            // The image of a live attachment that the base no longer reads, the image to join that carries more than its picture (3.6, lot 13, ADR 162).
            .Concat(Constants(typeof(AttachmentErrors)));

    private static IEnumerable<string> Constants(Type codes) => codes.GetFields()
        .Where(field => field.IsLiteral && field.FieldType == typeof(string))
        .Select(field => (string)field.GetRawConstantValue()!);

    [Theory]
    [MemberData(nameof(Languages))]
    public void No_message_is_empty_nor_names_the_product(string language) =>
        Assert.All(Messages.Of(language), pair =>
        {
            Assert.False(string.IsNullOrWhiteSpace(pair.Value), pair.Key);
            Assert.DoesNotContain(ProductIdentity.Name, pair.Value, StringComparison.OrdinalIgnoreCase);
        });

    [Theory]
    [MemberData(nameof(Languages))]
    public void Each_code_has_the_same_placeholders_in_every_language(string language) =>
        Assert.All(Coded, code => Assert.Equal(
            ErrorMessages.PlaceholdersOf(Messages.Of("fr")[code]).Order(StringComparer.Ordinal),
            ErrorMessages.PlaceholdersOf(Messages.Of(language)[code]).Order(StringComparer.Ordinal)));

    [Fact]
    public void The_placeholders_take_the_values_of_the_details_in_the_invariant_culture()
    {
        var details = new Dictionary<string, object?> { ["field"] = "name", ["max"] = 150 };
        Assert.Equal("Le champ name dépasse 150 caractères.", Messages.Format(ErrorCodes.TextTooLong, "fr", details));
        Assert.Equal("The field name exceeds 150 characters.", Messages.Format(ErrorCodes.TextTooLong, "en", details));
        Assert.Equal("Le fichier dépasse 2.5 Mo.", Messages.Format(ErrorCodes.FileTooLarge, "fr", new Dictionary<string, object?> { ["max"] = 2.5m }));
    }

    [Fact]
    public void A_placeholder_without_its_detail_is_removed()
    {
        Assert.Equal("Le champ est obligatoire.", Messages.Format(ErrorCodes.RequiredField, "fr", null));
        Assert.Equal("The project code is already in use.", Messages.Format(ErrorCodes.ProjectCodeTaken, "en", new Dictionary<string, object?>()));
    }

    [Fact]
    public void An_unknown_code_gets_the_message_of_the_internal_error() =>
        Assert.Equal(Messages.Of("fr")[ErrorCodes.InternalError], Messages.Format("CODE_INCONNU", "fr", null));

    [Fact]
    public void A_language_without_messages_gets_the_english_ones() =>
        Assert.Equal(Messages.Format(ErrorCodes.NotFound, "en", null), Messages.Format(ErrorCodes.NotFound, "eo", null));

    private static readonly ErrorResponses Responses = new(Messages);

    private static ErrorBody Body(DomainException refusal, string language) =>
        Responses.BodyOf(refusal, language, new DateTime(2026, 11, 29, 9, 0, 0, DateTimeKind.Utc), _ => null);

    private static ErrorBody Package(string language, string? reason, string? entry = null)
    {
        var details = new Dictionary<string, object?>();
        if (reason is not null)
            details["reason"] = reason;
        if (entry is not null)
            details["entry"] = entry;
        return Body(new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, details), language);
    }

    /// <summary>
    /// The reasons of PAQUET_INVALIDE: the eight of the reader of a package (ERGO-04), and those of a reference, of a frozen
    /// content, of the values, of the structure and of an image (format 2.6), unreadable or carrying more than its picture.
    /// </summary>
    private static readonly string[] PackageReasons =
        ["size", "hash", "archive", "entries", "path", "json", "schema", "format", "reference", "content", "login", "values", "structure", "image", "metadata"];

    public static TheoryData<string, string> ReasonsInFrenchAndEnglish()
    {
        var data = new TheoryData<string, string>();
        foreach (var reason in PackageReasons)
        {
            data.Add(reason, "fr");
            data.Add(reason, "en");
        }
        return data;
    }

    /// <summary>ERGO-04, essai 1: a reason is told in a sentence of its own, never by its code between brackets.</summary>
    [Theory]
    [MemberData(nameof(ReasonsInFrenchAndEnglish))]
    public void Each_reason_of_a_refused_package_is_told_in_a_sentence_of_its_own_without_its_code(string reason, string language)
    {
        var told = Package(language, reason).Message;
        Assert.DoesNotContain($"({reason})", told, StringComparison.Ordinal);
        Assert.NotEqual(Package(language, "other").Message, told);
    }

    [Theory]
    [InlineData("fr")]
    [InlineData("en")]
    public void The_reasons_of_a_refused_package_are_told_apart(string language) =>
        Assert.Equal(PackageReasons.Length, PackageReasons.Select(reason => Package(language, reason).Message).Distinct(StringComparer.Ordinal).Count());

    [Theory]
    [InlineData("fr", "Le paquet est trop gros (120 Mo au plus pour le fichier reçu), ou un de ses fichiers n'a pas la taille annoncée : rien n'a été importé.")]
    [InlineData("en", "The package is too large (120 MB at most for the file received), or one of its files does not have the size it announces: nothing was imported.")]
    public void A_package_too_large_is_told_with_the_limit_of_the_file_received(string language, string expected) =>
        Assert.Equal(expected, Package(language, "size").Message);

    /// <summary>The file of the package at fault is named when the refusal knows it; the values stay as they are for the interface.</summary>
    [Theory]
    [InlineData("fr", "Le paquet ne contient pas les fichiers attendus (un fichier en trop, manquant ou en double) : rien n'a été importé. Fichier en cause : rules.json.")]
    [InlineData("en", "The package does not hold the files expected (a file too many, missing or twice): nothing was imported. File at fault: rules.json.")]
    public void The_file_at_fault_in_a_refused_package_is_named(string language, string expected)
    {
        var body = Package(language, "entries", "rules.json");
        Assert.Equal(expected, body.Message);
        Assert.Equal([("entry", (object?)"rules.json"), ("reason", "entries")], body.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => (pair.Key, pair.Value)));
    }

    [Theory]
    [InlineData("fr", "Le paquet est invalide, incomplet ou abîmé : l'opération a été annulée.")]
    [InlineData("en", "The package is invalid, incomplete or damaged: the operation was cancelled.")]
    public void A_reason_without_a_sentence_is_told_by_the_sentence_of_the_code_alone(string language, string expected)
    {
        Assert.Equal(expected, Package(language, "other").Message);
        Assert.Equal(expected, Package(language, null).Message);
    }

    /// <summary>ERGO-04, essai 2: the field is told by its label, and the refusal of a tag says how to write the word.</summary>
    [Theory]
    [InlineData("fr", "Le champ « Finalité » ne peut pas contenir de balises HTML : un signe < suivi d'une lettre, de !, de / ou de ? est refusé. Écrire le mot entre parenthèses ou entre guillemets.")]
    [InlineData("en", "The field “Purpose” cannot contain HTML tags: a < sign followed by a letter, !, / or ? is refused. Write the word in parentheses or quotation marks.")]
    public void A_tag_in_a_field_is_told_by_the_label_of_the_field_and_how_to_write_the_word(string language, string expected)
    {
        var body = Body(DomainException.Invalid(ErrorCodes.HtmlForbidden, SheetContentReader.PurposeKey), language);
        Assert.Equal(expected, body.Message);
        Assert.Equal(SheetContentReader.PurposeKey, body.Details["field"]);
    }

    [Theory]
    [InlineData("fr", "Le classeur compte plus de 100000 lignes : le découper en plusieurs classeurs, à importer l'un après l'autre.")]
    [InlineData("en", "The workbook has more than 100000 rows: split it into several workbooks, to import one after the other.")]
    public void A_workbook_beyond_its_rows_is_told_with_its_limit(string language, string expected)
    {
        var body = Body(DomainException.InvalidValue("rows"), language);
        Assert.Equal(expected, body.Message);
        Assert.Equal(["field"], body.Details.Keys);
    }

    /// <summary>The fields a person types or chooses in a sheet, a map, a project, a document, a milestone or the settings.</summary>
    public static TheoryData<string> TypedFields() =>
    [
        SheetContentReader.ActorKey, SheetContentReader.PurposeKey, SheetContentReader.ToolsKey, SheetContentReader.FrequencyKey,
        SheetContentReader.DurationKey, SheetContentReader.DurationMinKey, SheetContentReader.DurationMaxKey, SheetContentReader.LeadTimeKey,
        SheetContentReader.ProcedureKey, SheetContentReader.FreeTextKey, SheetContentReader.RulesKey,
        DocumentRules.NameField, DocumentRules.LocationField, DocumentRules.WaitHoursField, DocumentRules.MediumField, DocumentRules.PercentField,
        DocumentRules.PainPointField, DocumentRules.LostHoursField, DocumentRules.ActionField, DocumentRules.OwnerField, DocumentRules.DueDateField,
        MilestoneRules.NameField, MilestoneRules.NoteField, SnapshotRules.LabelField, MapSummaryRules.TextField, MapSummaryRules.ModelField,
        TranslationRules.TranslationsField, IncomingVolume.Field, CaseShare.Field, Headcount.Field, WorkTime.WorkdayField, WorkTime.FteField,
        "description", "shared_folder", "sharing_group_label", "translation_glossary", "display_name", "region", "aws_profile", "resource",
    ];

    [Theory]
    [MemberData(nameof(TypedFields))]
    public void Every_field_a_person_types_is_told_by_its_label_in_french_and_in_english(string field)
    {
        foreach (var (language, quote) in new[] { ("fr", "« "), ("en", "“") })
        {
            foreach (var code in new[] { ErrorCodes.RequiredField, ErrorCodes.TextTooLong, ErrorCodes.HtmlForbidden, ErrorCodes.InvalidValue })
            {
                var told = Body(DomainException.Invalid(code, field, 10), language).Message;
                Assert.Contains(quote, told, StringComparison.Ordinal);
                Assert.DoesNotContain($" {field} ", told, StringComparison.Ordinal);
            }
        }
    }

    /// <summary>A refused package whose details name documents (lot 14 K5), each by its name and the code of its step.</summary>
    private static ErrorBody Named(string language, params (string Name, string Step)[] documents) =>
        Body(new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, new Dictionary<string, object?>
        {
            ["reason"] = "values",
            ["fields"] = new[] { "document.location" },
            [RefusedDocuments.Key] = documents.Select(document => RefusedDocuments.Named(document.Name, document.Step)).ToList(),
        }), language);

    /// <summary>
    /// Audit CYB-02, lot 14 K5: the document a refusal names is told after its sentence, by its name and the code of its
    /// step; the details keep it for the interface. Before it, what a web address may not carry (lot 14 K7).
    /// </summary>
    [Theory]
    [InlineData("fr", "Des valeurs du paquet sont refusées (texte trop long, balise HTML, valeur hors de sa liste) : rien n'a été importé.",
        "Document en cause : « Formulaire », étape CONGES-E002.")]
    [InlineData("en", "Some values of the package are refused (text too long, HTML tag, value outside its list): nothing was imported.",
        "Document at fault: “Formulaire”, step CONGES-E002.")]
    public void The_document_a_refusal_names_is_told_with_the_code_of_its_step(string language, string sentence, string told)
    {
        var body = Named(language, ("Formulaire", "CONGES-E002"));

        Assert.Equal($"{sentence} {Messages.Of(language)[AddressWords.Rule]} {told}", body.Message);
        var named = Assert.Single(Assert.IsAssignableFrom<IEnumerable<IReadOnlyDictionary<string, object?>>>(body.Details[RefusedDocuments.Key]));
        Assert.Equal(("Formulaire", "CONGES-E002"), (named["name"] as string, named["step"] as string));
    }

    /// <summary>
    /// Audit CYB-02, lot 14 K5: a refused address says, after the sentence of ADRESSE_INVALIDE, what a web address may not
    /// carry, in the terms of the rule of the core; then the document it names.
    /// </summary>
    [Theory]
    [InlineData("fr", "Une adresse web ne peut porter ni partie « nom@ » avant le site, ni barre oblique inverse ; le nom du site s'écrit en lettres a à z sans accent, chiffres, points, traits d'union ou tirets bas, et s'il finit par un nombre, en quatre nombres de 0 à 255 sans zéro en tête.",
        "Document en cause : « Formulaire », étape CONGES-E002.")]
    [InlineData("en", "A web address can carry neither a “name@” part before the site nor a backslash; the name of the site is written in letters a to z without accents, digits, dots, hyphens or underscores, and when it ends in a number, as four numbers from 0 to 255 without a leading zero.",
        "Document at fault: “Formulaire”, step CONGES-E002.")]
    public void A_refused_address_says_what_a_web_address_may_not_carry(string language, string rule, string named)
    {
        var alone = Body(DomainException.Invalid(ErrorCodes.InvalidAddress, "document.location"), language).Message;
        var withDocument = Body(RefusedDocuments.With(DomainException.Invalid(ErrorCodes.InvalidAddress, "document.location"),
            [RefusedDocuments.Named("Formulaire", "CONGES-E002")]), language).Message;

        Assert.Equal($"{Messages.Of(language)[ErrorCodes.InvalidAddress]} {rule}", alone);
        Assert.Equal($"{alone} {named}", withDocument);
    }

    /// <summary>
    /// Lot 14 K7 (second reading of K5): the documents a refusal names are those whose address is refused
    /// (<see cref="RefusedDocuments"/>), so every refusal that names one says what a web address may not carry before it, the
    /// refused package as the milestone that no longer reads; a refused package that names no document does not say it.
    /// </summary>
    [Theory]
    [InlineData("fr")]
    [InlineData("en")]
    public void Every_refusal_that_names_a_document_says_what_a_web_address_may_not_carry_and_one_that_names_none_does_not(string language)
    {
        var rule = Messages.Of(language)[AddressWords.Rule];
        var document = RefusedDocuments.Named("Formulaire", "CONGES-E002");
        var milestone = Body(DomainException.Conflict(MilestoneErrors.Unreadable,
            new Dictionary<string, object?> { ["milestone"] = Guid.NewGuid(), [RefusedDocuments.Key] = new[] { document } }), language).Message;
        var structure = Body(new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid,
            new Dictionary<string, object?> { ["reason"] = "values", ["fields"] = new[] { "step.label" } }), language).Message;

        Assert.Equal($"{Messages.Format(MilestoneErrors.Unreadable, language, null)} {rule} {Messages.Format(DocumentWords.DocumentAtFault, language, document)}", milestone);
        Assert.DoesNotContain(rule, structure, StringComparison.Ordinal);
    }

    /// <summary>
    /// Lot 14 K7, CONF-01 path 3: an insertion refused because its file names a project stricter than the project open names
    /// that project by its code, never by its level, and says the two ways out.
    /// </summary>
    [Theory]
    [InlineData("fr", "Ce fichier vient du projet CONGES, classé plus strictement que ce projet : l'insérer ferait descendre son contenu de niveau. Ouvrez-le plutôt comme un nouveau projet (« Ouvrir un fichier… »), ou relevez d'abord la classification de ce projet au moins à celle de CONGES (« Propriétés du projet… »).")]
    [InlineData("en", "This file comes from project CONGES, classified more strictly than this project: inserting it would lower the level of its content. Open it as a new project instead (“Open a file…”), or first raise the classification of this project to at least that of CONGES (“Project properties…”).")]
    public void An_insertion_refused_for_a_stricter_project_names_it_and_says_what_to_do(string language, string expected) =>
        Assert.Equal(expected, Body(new DomainException(PmapInsertionErrors.StricterProject, RefusalKind.Forbidden,
            new Dictionary<string, object?> { ["project_code"] = "CONGES" }), language).Message);

    /// <summary>Beyond three documents, the message names the first three and counts the others; a message stays short.</summary>
    [Fact]
    public void Beyond_three_documents_the_message_counts_the_others()
    {
        var told = Named("fr", ("A", "CONGES-E001"), ("B", "CONGES-E002"), ("C", "CONGES-E003"), ("D", "CONGES-E004"), ("E", "CONGES-E005")).Message;

        Assert.EndsWith("Document en cause : « A », étape CONGES-E001. Document en cause : « B », étape CONGES-E002. Document en cause : « C », étape CONGES-E003. "
            + "Autres documents en cause : 2.", told, StringComparison.Ordinal);
        Assert.DoesNotContain("« D »", told, StringComparison.Ordinal);
    }

    /// <summary>
    /// The sentences of a refusal follow one another as the language writes them: no space after the Japanese full stop,
    /// a space in every other language (the rule of the interface, key `assembly.sentences`).
    /// </summary>
    [Fact]
    public void The_sentences_of_a_refusal_are_joined_as_the_language_writes_them()
    {
        var japanese = Named("ja", ("A", "KYUKA-E001"), ("B", "KYUKA-E002")).Message;

        Assert.DoesNotContain("。 ", japanese, StringComparison.Ordinal);
        Assert.EndsWith("。該当文書：「A」（ステップ KYUKA-E001）。該当文書：「B」（ステップ KYUKA-E002）。", japanese, StringComparison.Ordinal);
        Assert.Contains(". Document en cause", Named("fr", ("A", "CONGES-E001")).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_field_without_a_label_keeps_its_name() =>
        Assert.Equal("La valeur du champ first_visit_done n'est pas valide.", Body(DomainException.InvalidValue("first_visit_done"), "fr").Message);

    /// <summary>ERGO-04, essai 3: the codes of the trash used up are not a code already taken; the message says what to do.</summary>
    [Theory]
    [InlineData("fr", "Plus aucun code libre pour CONGES : les codes de remplacement, qui commencent par CONG, sont tous pris, le plus souvent par d'anciens projets de la corbeille. En supprimer définitivement quelques-uns, puis réessayer.")]
    [InlineData("en", "No free code is left for CONGES: the replacement codes, which start with CONG, are all taken, most often by old projects in the recycle bin. Delete some of them permanently, then try again.")]
    public void The_codes_of_the_trash_used_up_are_told_with_what_to_do(string language, string expected)
    {
        var refusal = DomainException.Conflict("PROJET_CODES_CORBEILLE_EPUISES", new Dictionary<string, object?> { ["code"] = "CONGES", ["prefix"] = "CONG" });
        Assert.Equal(expected, Body(refusal, language).Message);
    }
}
