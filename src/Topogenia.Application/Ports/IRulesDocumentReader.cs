// IRulesDocumentReader.cs
// Port that reads the bytes of a document of business rules (format 1.0) into the neutral document the core checks (plan 3.5, ADR 118).

using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;

namespace Topogenia.Application.Ports;

/// <summary>
/// What the reader of a file of business rules found: the document to hand to the core, or the faults of the file
/// itself (encoding, strict JSON, keys written twice, root, format version, types), the first 500 of them and their
/// count; or a file longer than <see cref="MaxBytes"/>, which is not read at all.
/// </summary>
public sealed record RulesDocumentRead(RuleSetDocument? Document, IReadOnlyList<FileError> Faults, int FaultCount, bool TooLarge)
{
    /// <summary>The bytes a document of rules may hold, byte order mark included (contract regles-1.0, 5 MiB).</summary>
    public const int MaxBytes = 5_242_880;
}

/// <summary>Reads the bytes of a document of business rules; implemented by the formats (Interchange).</summary>
public interface IRulesDocumentReader
{
    RulesDocumentRead Read(byte[] content);
}
