// RefusalWords.cs
// The words a refusal is told with beside its code: the reason of a refused package and the field of a refused text, in the words of the trade (ERGO-04); the documents a refusal names (lot 14 K5), after the rule of the address (lot 14 K7).

using Topogenia.Application.Exchange;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Translations;
using Topogenia.Interchange.Packages;

namespace Topogenia.Host.Errors;

/// <summary>
/// The message of a refusal, chosen by its values where its code alone would show an identifier of the code (ERGO-04):
/// PAQUET_INVALIDE is told by its reason, with the bound of the file received and the file of the package at fault; a
/// refusal on a field (CHAMP_OBLIGATOIRE, TEXTE_TROP_LONG, TEXTE_HTML_INTERDIT, VALEUR_INVALIDE) names the field by its
/// label, a field without a label keeping its name; VALEUR_INVALIDE on the rows of a workbook says their bound; the
/// documents a refusal names follow its sentence (<see cref="DocumentWords"/>, lot 14 K5), after the sentence of what a web
/// address may not carry, which every refusal of an address and every refusal that names documents says
/// (<see cref="AddressWords"/>, lot 14 K5 and K7). The values of the body stay as they are: the interface reads the field
/// and the reason.
/// </summary>
public static class RefusalWords
{
    /// <summary>The message of a refusal of <paramref name="code"/> with <paramref name="details"/>, in a language.</summary>
    public static string Told(ErrorMessages messages, string code, string language, IReadOnlyDictionary<string, object?>? details)
    {
        ArgumentNullException.ThrowIfNull(messages);
        var templates = messages.Of(language);
        var values = details is null ? new Dictionary<string, object?>(StringComparer.Ordinal) : new Dictionary<string, object?>(details, StringComparer.Ordinal);
        var told = code == ErrorCodes.InvalidPackage ? Package(messages, templates, language, values) : Sentence(messages, templates, code, language, values);
        // What a web address may not carry, after the sentence of a refused address (audit CYB-02, lot 14 K5), and of every
        // refusal that names documents: it names only those whose address is refused (`RefusedDocuments`, lot 14 K7).
        if (code == ErrorCodes.InvalidAddress || DocumentWords.Names(values))
            told = Sentences.Joined(language, told, messages.Format(AddressWords.Rule, language, values));
        return DocumentWords.Appended(messages, language, told, values);
    }

    /// <summary>The sentence of a refusal by its code, a field named by its label, the rows of a workbook by their bound.</summary>
    private static string Sentence(ErrorMessages messages, IReadOnlyDictionary<string, string> templates, string code, string language, Dictionary<string, object?> values)
    {
        var key = code;
        if (FieldWords.Codes.Contains(code) && values.GetValueOrDefault(FieldWords.FieldKey) is string field)
        {
            if (code == ErrorCodes.InvalidValue && field == FieldWords.Rows)
            {
                key = FieldWords.TooManyRows;
                values["max"] = TranslationImport.MaxRows;
            }
            else if (templates.TryGetValue(FieldWords.KeyOf(field), out var label))
                values[FieldWords.FieldKey] = label;
        }
        return messages.Format(key, language, values);
    }

    /// <summary>The sentence of the reason (that of the code alone for a reason without one), then the file at fault when known.</summary>
    private static string Package(ErrorMessages messages, IReadOnlyDictionary<string, string> templates, string language, Dictionary<string, object?> values)
    {
        var key = values.GetValueOrDefault(PackageReasonWords.ReasonKey) is string reason && reason.Length > 0
            && templates.ContainsKey(PackageReasonWords.KeyOf(reason)) ? PackageReasonWords.KeyOf(reason) : ErrorCodes.InvalidPackage;
        values.TryAdd("max", PackageLimits.DefaultArchive / (1024 * 1024));
        var told = messages.Format(key, language, values);
        return values.GetValueOrDefault(PackageReasonWords.EntryKey) is string entry && entry.Length > 0
            ? Sentences.Joined(language, told, messages.Format(PackageReasonWords.EntryAtFault, language, values))
            : told;
    }
}

/// <summary>
/// The sentences of the reasons of PAQUET_INVALIDE in the message files, beside the codes: <c>PAQUET_INVALIDE_</c>
/// followed by the reason in capitals, and the sentence that names the file of the package at fault.
/// </summary>
public static class PackageReasonWords
{
    public const string Prefix = "PAQUET_INVALIDE_";

    public const string EntryAtFault = "PAQUET_FICHIER_EN_CAUSE";

    public const string ReasonKey = "reason";

    public const string EntryKey = "entry";

    /// <summary>
    /// The reasons the formats and the application give: the eight of the reader of a package (size, hash, archive,
    /// entries, path, json, schema, format), the reference to nothing, the frozen content that does not read or names an
    /// account, the values and the structure that the core refuses, the content of an attachment that is not the image its
    /// header says (format 2.6), and the image that carries more than its picture. The writer of a package gives the same ones for a content the store lost or damaged.
    /// </summary>
    public static readonly IReadOnlyList<string> Reasons =
        ["size", "hash", "archive", "entries", "path", "json", "schema", "format", "reference", "content", "login", "values", "structure", "image", "metadata"];

    public static string KeyOf(string reason)
    {
        ArgumentException.ThrowIfNullOrEmpty(reason);
        return Prefix + reason.ToUpperInvariant();
    }

    /// <summary>Every key of the sentences, which each message file holds next to the codes.</summary>
    public static IEnumerable<string> Keys => Reasons.Select(KeyOf).Append(EntryAtFault);
}

/// <summary>
/// The sentence that says what a web address may not carry (audit CYB-02, lot 14 K5), in the message files beside the
/// codes: told after the sentence of ADRESSE_INVALIDE, and of every refusal that names documents, since it names only those
/// whose address is refused (a package, a milestone, lot 14 K7), in the terms of the rule of the core
/// (<c>RuleAddress.IsDocumentAddress</c>): no part before an at sign, no backslash, a host of the letters a to z, digits,
/// dots, hyphens and underscores, four numbers of 0 to 255 when it ends in a number. It promises nothing of the port.
/// </summary>
public static class AddressWords
{
    public const string Rule = "ADRESSE_INVALIDE_REGLE";

    /// <summary>Every key of the sentence, which each message file holds next to the codes.</summary>
    public static IEnumerable<string> Keys => [Rule];
}

/// <summary>
/// The sentences that name the documents of a refusal (audit CYB-02, lot 14 K5), in the message files beside the codes:
/// one per document of the detail <c>documents</c> (<see cref="RefusedDocuments"/>), with its name and the code of its
/// step, the first <see cref="Named"/> only, then the count of the others; told after the sentence of the refusal.
/// </summary>
public static class DocumentWords
{
    public const string DocumentAtFault = "DOCUMENT_EN_CAUSE";

    public const string OthersAtFault = "DOCUMENTS_EN_CAUSE_AUTRES";

    /// <summary>The documents a message names, so that it stays short; the details keep every one.</summary>
    public const int Named = 3;

    /// <summary>Every key of the sentences, which each message file holds next to the codes.</summary>
    public static IEnumerable<string> Keys => [DocumentAtFault, OthersAtFault];

    /// <summary>Whether the values of a refusal name at least one document (lot 14 K7: then an address is refused).</summary>
    public static bool Names(IReadOnlyDictionary<string, object?> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        return Of(values).Count > 0;
    }

    /// <summary><paramref name="told"/>, followed by the sentences of the documents that <paramref name="values"/> names, when it names some.</summary>
    public static string Appended(ErrorMessages messages, string language, string told, IReadOnlyDictionary<string, object?> values)
    {
        ArgumentNullException.ThrowIfNull(messages);
        ArgumentNullException.ThrowIfNull(values);
        var documents = Of(values);
        if (documents.Count == 0)
            return told;
        var sentences = documents.Take(Named).Select(document => messages.Format(DocumentAtFault, language, document)).ToList();
        if (documents.Count > Named)
            sentences.Add(messages.Format(OthersAtFault, language, new Dictionary<string, object?> { ["count"] = documents.Count - Named }));
        return Sentences.Joined(language, [told, .. sentences]);
    }

    /// <summary>The documents <paramref name="values"/> names under <see cref="RefusedDocuments.Key"/>, none when it names none.</summary>
    private static List<IReadOnlyDictionary<string, object?>> Of(IReadOnlyDictionary<string, object?> values) =>
        values.GetValueOrDefault(RefusedDocuments.Key) is IEnumerable<IReadOnlyDictionary<string, object?>> named ? [.. named] : [];
}

/// <summary>
/// The labels of the fields a person types or chooses, in the message files beside the codes: <c>NOM_CHAMP_</c> followed
/// by the field in capitals, each the label of the interface between the quotation marks of its language; and the
/// sentence of the bound of the rows of a workbook.
/// </summary>
public static class FieldWords
{
    public const string Prefix = "NOM_CHAMP_";

    public const string FieldKey = "field";

    /// <summary>The rows of a workbook of translations, refused VALEUR_INVALIDE beyond their bound.</summary>
    public const string Rows = "rows";

    public const string TooManyRows = "CLASSEUR_TROP_DE_LIGNES";

    /// <summary>The codes whose message names a field.</summary>
    public static readonly IReadOnlySet<string> Codes = new HashSet<string>(StringComparer.Ordinal)
    {
        ErrorCodes.RequiredField, ErrorCodes.TextTooLong, ErrorCodes.HtmlForbidden, ErrorCodes.InvalidValue,
    };

    /// <summary>The fields that have a label: those of the sheet, of the map and the project, of the documents, of the flow of value and of the settings of the assistant.</summary>
    public static readonly IReadOnlyList<string> Fields =
    [
        "actor", "purpose", "tools", "frequency", "duration_minutes", "duration_min_minutes", "duration_max_minutes", "lead_time", "procedure",
        "free_text", "rules", "label", "name", "text", "description", "note", "shared_folder", "sharing_group_label", "translation_glossary",
        "display_name", "translations", "location", "medium", "wait_hours", "percent_complete_accurate", "pain_point", "lost_hours_per_month",
        "action", "owner", "due_date", "volume", "share", "headcount", "workday_hours", "fte_hours_per_month", "model", "region", "aws_profile",
        "resource",
    ];

    public static string KeyOf(string field)
    {
        ArgumentNullException.ThrowIfNull(field);
        return Prefix + field.ToUpperInvariant();
    }

    /// <summary>Every key of the labels and of the bound of the rows, which each message file holds next to the codes.</summary>
    public static IEnumerable<string> Keys => Fields.Select(KeyOf).Append(TooManyRows);
}

/// <summary>
/// Sentences put one after the other as the language writes them: a space between two sentences, none in Japanese,
/// whose full stop already holds its own blank. The same rule as the interface (the key `assembly.sentences` of each
/// language, which keeps the space in Chinese).
/// </summary>
internal static class Sentences
{
    public static string Joined(string language, params string[] sentences) =>
        string.Join(language == "ja" ? "" : " ", sentences);
}
