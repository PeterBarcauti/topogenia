// RulesUpload.cs
// A file of business rules received for a preview or a load: what the reader of the file found and the name the person gave it, turned into the content the core checked (plan 3.5, ADR 118, ADR 125).

using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;

namespace Topogenia.Application.Rules;

/// <summary>
/// A file of business rules as the host received it: what <see cref="IRulesDocumentReader"/> found in its bytes, and the
/// name of the file as it came with the request (null when none), handed to the core as received: the core cleans it and
/// a name never refuses a load (ADR 118, point 7; ADR 125, point 3).
/// </summary>
public sealed record RulesUpload(RulesDocumentRead Read, string? FileName)
{
    /// <summary>
    /// The checked content of the file for a project, or its refusal, in two stages under one body (ADR 125, point 2):
    /// a file longer than <see cref="RulesDocumentRead.MaxBytes"/> is FICHIER_TROP_GROS with its bound in megabytes; a
    /// file with faults of its own is FICHIER_INVALIDE with their count and those kept, and the core is not called;
    /// otherwise the core reads the document (<see cref="RuleSetReading.Read"/>) and refuses it whole with all its faults.
    /// </summary>
    public RuleSetContent ContentFor(Guid projectId)
    {
        ArgumentNullException.ThrowIfNull(Read);
        if (Read.TooLarge)
            throw new DomainException(ErrorCodes.FileTooLarge, RefusalKind.Invalid, new Dictionary<string, object?>
            {
                ["max"] = RulesDocumentRead.MaxBytes / (1024 * 1024),
            });
        if (Read.FaultCount > 0 || Read.Faults.Count > 0)
            throw new DomainException(ErrorCodes.InvalidFile, RefusalKind.Invalid, new Dictionary<string, object?>
            {
                ["count"] = Math.Max(Read.FaultCount, Read.Faults.Count),
                [FileError.DetailsKey] = Read.Faults.ToList(),
            });
        var document = Read.Document ?? throw new InvalidOperationException("A file read without fault gives its document.");
        var reading = RuleSetReading.Read(projectId, document);
        if (reading.Content is { } content)
            return content;
        throw reading.Refusal();
    }
}
