// RuleFileErrors.cs
// The codes of the faults of the file of a document of business rules that its reader finds before the core reads it, out of the closed core, with a message in each language of the host.

namespace Topogenia.Interchange.Rules;

/// <summary>
/// The faults of the file itself, found by <see cref="RulesDocumentReader"/>: what tells whether the bytes are a document
/// of rules at all (ADR 118: the reader of the file holds the size, the encoding, the strict JSON and the types). The
/// faults of the content keep the codes of the core (<c>RuleSetReading</c>). Out of the closed core, like
/// <c>CollectionErrors</c>; each code has a message in every language of the host.
/// </summary>
public static class RuleFileErrors
{
    /// <summary>The bytes are not UTF-8, once a UTF-8 byte order mark is taken out (UTF-16, Windows-1252, an encoded surrogate).</summary>
    public const string Encoding = "REGLES_ENCODAGE";

    /// <summary>The text is not strict JSON (a comment, a trailing comma, a syntax fault, an empty file), at `line` and `column`.</summary>
    public const string NotJson = "REGLES_JSON";

    /// <summary>A key is written twice in one object, at any depth: `line` and `column` of its second writing.</summary>
    public const string DuplicateKey = "REGLES_CLE_DOUBLE";

    /// <summary>An escape gives half of a surrogate pair (<c>"\uD800"</c> without its other half): a text that does not read.</summary>
    public const string UnreadableText = "REGLES_TEXTE";

    /// <summary>The root of the document is not an object.</summary>
    public const string NotObject = "REGLES_RACINE";

    /// <summary>`formatVersion` is absent, not a text, longer than 16 characters, or not of the format 1 (`2.0`).</summary>
    public const string Format = "REGLES_FORMAT";

    /// <summary>A value is not of its type, at its path, with the type `expected`: text, object, list, integer, text_or_object.</summary>
    public const string WrongType = "REGLES_TYPE";
}
