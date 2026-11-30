// RefusedDocuments.cs
// The documents a refusal names, each by its name and the code of its step (audit CYB-02, lot 14 K5): those of an imported project whose address the check of an import refuses, each checked alone by the rule of the core.

using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// The detail <c>documents</c> of a refusal (audit CYB-02, lot 14 K5): a list of <c>{ name, step }</c>, the name of each
/// document at fault and the code of its step, so that the person finds the link to correct. An address a 3.4 base kept
/// and that deceives (a part before an at sign, a backslash, a host outside ASCII) refuses the copy as `.pmap`, the
/// opening of a `.pmap`, a package (target state, shared file, import) and the thaw of a milestone; each refusal names
/// the documents, and the host tells them after its sentence.
/// </summary>
public static class RefusedDocuments
{
    /// <summary>The key of the detail.</summary>
    public const string Key = "documents";

    /// <summary>The field of the address of a document, as the check of an import names it.</summary>
    public const string LocationField = "document.location";

    /// <summary>A document named: its name and the code of its step.</summary>
    public static IReadOnlyDictionary<string, object?> Named(string name, string step) =>
        new Dictionary<string, object?>(StringComparer.Ordinal) { ["name"] = name, ["step"] = step };

    /// <summary>
    /// The documents of an imported project whose address the check of an import refuses, when <paramref name="fields"/>
    /// names that field, empty otherwise. Each document is checked alone beside its project by
    /// <see cref="ImportedRecords.Violations"/>, so that the rule is the one of the core and never a copy of it. Each is named
    /// by the code of its step as the package writes it (<paramref name="packageCode"/>: an import under another code, a
    /// target state, rewrote the codes of the project), in the order of the codes, then of the names.
    /// </summary>
    public static IReadOnlyList<IReadOnlyDictionary<string, object?>> Of(ProjectWorkspace workspace, LanguageSettings languages,
        IReadOnlyList<string> fields, string packageCode)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(fields);
        if (!fields.Contains(LocationField, StringComparer.Ordinal))
            return [];
        var steps = workspace.All<Step>().ToDictionary(step => step.Id, step => step.Code);
        return [.. workspace.All<Document>()
            .Where(document => document.Location is not null && IsRefused(workspace.Project, document, languages))
            .Select(document => (document.Name, Step: CodeIn(packageCode, steps.GetValueOrDefault(document.StepId) ?? string.Empty)))
            .OrderBy(document => document.Step, StringComparer.Ordinal)
            .ThenBy(document => document.Name, StringComparer.Ordinal)
            .Select(document => Named(document.Name, document.Step))];
    }

    /// <summary>The refusal given, with <paramref name="documents"/> under <see cref="Key"/> when there are some, every other detail kept.</summary>
    public static DomainException With(DomainException refusal, IReadOnlyList<IReadOnlyDictionary<string, object?>> documents)
    {
        ArgumentNullException.ThrowIfNull(refusal);
        ArgumentNullException.ThrowIfNull(documents);
        return documents.Count == 0
            ? refusal
            : new DomainException(refusal.Code, refusal.Kind, new Dictionary<string, object?>(refusal.Details, StringComparer.Ordinal) { [Key] = documents });
    }

    /// <summary>
    /// <paramref name="details"/> with the documents that <paramref name="cause"/> named, for a refusal that takes the place
    /// of another one (JALON_ILLISIBLE for a milestone whose content a package would refuse): the same detail, never lost.
    /// </summary>
    public static IReadOnlyDictionary<string, object?> Carried(Exception? cause, Dictionary<string, object?> details)
    {
        ArgumentNullException.ThrowIfNull(details);
        if (cause is DomainException { Details: var given } && given.TryGetValue(Key, out var documents) && documents is not null)
            details[Key] = documents;
        return details;
    }

    /// <summary>Whether the check of an import refuses the address of the document, the document alone beside its project.</summary>
    private static bool IsRefused(Project project, Document document, LanguageSettings languages) =>
        ImportedRecords.Violations(new ProjectWorkspace(project.Id, [project, document]), languages).Contains(LocationField, StringComparer.Ordinal);

    /// <summary>A readable code under the code of the package; a code of another form as it is.</summary>
    private static string CodeIn(string packageCode, string code) =>
        ReadableCode.TryParse(code, out var parsed) && ProjectCode.TryParse(packageCode, out _)
            ? ReadableCode.Of(packageCode, parsed.Kind, parsed.Number).Value
            : code;
}
