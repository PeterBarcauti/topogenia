// RuleFaultMessages.cs
// The message of a fault of a document of business rules: chosen by the reason the core gives to a fault of the content, beside the codes of the faults the reader of the file finds (ADR 125).

using Topogenia.Interchange.Rules;

namespace Topogenia.Host.Errors;

/// <summary>
/// The core gives a fault of the content of a document of rules an existing code (TEXTE_TROP_LONG, VALEUR_INVALIDE...)
/// and a stable reason (<c>RuleFaultReasons</c>); the message of such a fault is that of its reason, under the key
/// <c>REGLE_</c> followed by the reason in capitals, so that it tells what is wrong and where. The code stays the one
/// of the core in the body. The faults of the file itself, found by its reader, have their own codes
/// (<see cref="RuleFileErrors"/>) and carry their place in the file.
/// </summary>
public static class RuleFaultMessages
{
    /// <summary>The prefix of the key of the message of a reason.</summary>
    public const string Prefix = "REGLE_";

    /// <summary>The value of a fault that holds its reason (set by the core on a fault of the content).</summary>
    public const string ReasonKey = "reason";

    /// <summary>The values of a fault of the content carried in the element of the body: its reason, its number, its bound.</summary>
    public static readonly IReadOnlyList<string> RuleValues = [ReasonKey, "id", "max"];

    /// <summary>The values of a fault of the file carried in the element of the body: its line, its column, the type expected.</summary>
    public static readonly IReadOnlyList<string> FileValues = ["line", "column", "expected"];

    /// <summary>The codes of the faults of the file found by the reader.</summary>
    public static readonly IReadOnlySet<string> FileCodes = new HashSet<string>(StringComparer.Ordinal)
    {
        RuleFileErrors.Encoding, RuleFileErrors.NotJson, RuleFileErrors.DuplicateKey, RuleFileErrors.UnreadableText,
        RuleFileErrors.NotObject, RuleFileErrors.Format, RuleFileErrors.WrongType,
    };

    /// <summary>The key of the message of a reason: <c>too_long</c> gives <c>REGLE_TOO_LONG</c>.</summary>
    public static string KeyOf(string reason)
    {
        ArgumentException.ThrowIfNullOrEmpty(reason);
        return Prefix + reason.ToUpperInvariant();
    }
}
