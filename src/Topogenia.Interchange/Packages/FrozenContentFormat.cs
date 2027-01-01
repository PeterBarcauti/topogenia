// FrozenContentFormat.cs
// Adapter of the port of the frozen content of a milestone (format 2.3, ADR 120 and 128): Freeze by the writing of a package, Mark on the kept texts, Read as the entries of a package, Thaw as an import checked as an import.

using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// <see cref="IFrozenContents"/> in the interchange: a frozen content is a package in the package (format 2.3). Every
/// refusal is PAQUET_INVALIDE on the entry milestones.json, with its reason (<c>hash</c>, <c>json</c>, <c>schema</c>,
/// <c>reference</c>, <c>login</c>, <c>values</c> with its fields and the documents whose address it refuses (lot 14 K5),
/// <c>structure</c> with its rules, <c>content</c> for a text
/// that does not read), or PAQUET_TROP_RECENT; nothing is kept from one call to the next.
/// </summary>
public sealed class FrozenContentFormat : IFrozenContents
{
    /// <summary>
    /// The documents an export without the people, without the milestones and without baselineProject writes now, by the
    /// very function of the entries of a package: the same removal of the dropped characters, the same refusals. No
    /// milestone header is read and no bound is held. The notes and the headers of the attachments are among them
    /// (format 2.6); the bytes of the attachments are not: the content cites them by mark, and the core links the
    /// milestone to them.
    /// </summary>
    public FrozenContent Freeze(FreezeRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        var options = new PackageOptions(WithoutPeople: true) { Comments = request.Comments, FlowComments = request.FlowComments, Voices = request.Voices };
        var built = PackageWriter.Built(request.Workspace, new Dictionary<Guid, string>(), options);
        var documents = built.Entries.Select(entry => new PackageText(entry.Path, Encoding.UTF8.GetString(entry.Content))).ToList();
        // The oldest version that holds the content, among those that write milestones (lot 13, cadrage 5.2): 2.5 without
        // anything the 3.6 adds, so that the project still exports a package the version 3.5 reads; 2.6 without anything
        // the 3.7 adds (a link of an attachment, the kind document, more than twenty attachments), which the 3.6 reads;
        // 2.7 otherwise (ADR 165).
        return new FrozenContent(PackageWriter.VersionOf(built.Scope) ?? PackageFormat.VersionWithoutNotes, documents);
    }

    public ContentMark Mark(FrozenContent content) => ContentMarks.Mark(content);

    /// <summary>
    /// The mark first, before any JSON is read (reason <c>hash</c>); then each document read as the entry of its version,
    /// with the guards of the reading of a package (strict JSON, bounded depth, schema), and a trial rebuild that refuses
    /// every login (reason <c>login</c>) and resolves every reference. Neither thawed nor judged by the core: that is
    /// <see cref="Thaw"/>.
    /// </summary>
    public IReadPackage Read(FrozenContent content, ContentMark mark)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (Mark(content) != mark)
            throw PackageReader.Invalid("hash", PackageFormat.Milestones);
        return Checked(content);
    }

    /// <summary>
    /// <see cref="Read"/>, then the rebuild of an import under the code of the content, without members, by the actor and
    /// at the time of the context, under new identifiers; then the checks of an imported project that hold for a content
    /// alone: the fields (<c>ImportedRecords.Violations</c>, frozen versions included), then the structure
    /// (<c>ImportedProjects.Violations</c>). Between the two, as an import, the actor that bears the name of its lane takes
    /// its translations, which the content does not repeat (<see cref="TranslationRules.FollowEveryLane"/>). The language
    /// of origin is never checked against the installation, and nothing of the receiving project is (code, members). A text
    /// of a document or of a frozen version that does not read is the
    /// refusal of the content, never an exception of the engine. Nothing is written.
    /// </summary>
    public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var read = (PackageImporter.ReadPackage)Read(content, mark);
        return OnContent(() => Thawed(read, context));
    }

    private static ThawedContent Thawed(PackageImporter.ReadPackage read, OperationContext context)
    {
        try
        {
            var build = new PackageBuild(read.Entries, context, read.ProjectCode, RefusedLogin, withMembers: false);
            var records = build.Run();
            var workspace = new ProjectWorkspace(((Project)records[0]).Id, [records[0]]);
            foreach (var record in records.Skip(1))
                workspace.Put(record);
            var languages = LanguagesOf(read.Entries, ((Project)records[0]).SourceLanguage);
            if (ImportedRecords.Violations(workspace, languages) is { Count: > 0 } fields)
                throw RefusedDocuments.With(Refusal("values", "fields", fields), RefusedDocuments.Of(workspace, languages, fields, read.ProjectCode));
            TranslationRules.FollowEveryLane(workspace, context);
            if (ImportedProjects.Violations(workspace) is { Count: > 0 } rules)
                throw Refusal("structure", "rules", [.. rules.Select(rule => rule.Split(':')[0]).Distinct(StringComparer.Ordinal)]);
            return new ThawedContent(workspace, build.Comments, build.FlowComments, build.Voices);
        }
        catch (Exception exception) when (exception is JsonException or FormatException or ArgumentException or InvalidOperationException or KeyNotFoundException)
        {
            throw PackageReader.Invalid("content", PackageFormat.Milestones);
        }
    }

    /// <summary>A content whose mark is known good, read as the entries of its version and rebuilt on trial with every login refused.</summary>
    internal static PackageImporter.ReadPackage Checked(FrozenContent content) => OnContent(() =>
    {
        var entries = PackageReader.ReadContent(content);
        var code = entries.Manifest["projectCode"]!.GetValue<string>();
        var trial = new PackageBuild(entries, new OperationContext(Guid.Empty, DateTime.UnixEpoch, "en", AppSettings.Default), code, RefusedLogin, withMembers: false);
        trial.Run();
        return new PackageImporter.ReadPackage(entries, code, [], [], PackageImporter.CountsOf(trial), null);
    });

    /// <summary>
    /// A refusal met in a document of a content is a refusal of the content: on the entry milestones.json, the document at
    /// fault under <c>document</c>, every other detail kept, so that the application tells a milestone from its package.
    /// </summary>
    private static T OnContent<T>(Func<T> read)
    {
        try
        {
            return read();
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.InvalidPackage
            && !Equals(refusal.Details.GetValueOrDefault("entry"), PackageFormat.Milestones))
        {
            var details = new Dictionary<string, object?>(refusal.Details) { ["entry"] = PackageFormat.Milestones };
            if (refusal.Details.GetValueOrDefault("entry") is { } document)
                details["document"] = document;
            throw new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, details);
        }
    }

    /// <summary>Every login of a content refuses it: a frozen content names no account (format 2.3, rule 1).</summary>
    private static Guid? RefusedLogin(string login) => throw PackageReader.Invalid("login", PackageFormat.Milestones);

    /// <summary>
    /// The languages the content names (every <c>sourceLanguage</c> and <c>language</c> of its documents), each admitted:
    /// the language of origin of a content is never checked against the installation (format 2.3).
    /// </summary>
    private static LanguageSettings LanguagesOf(PackageEntries entries, string first)
    {
        var languages = new SortedSet<string>(StringComparer.Ordinal) { first };
        foreach (var document in entries.Content.Values)
            Collect(document, languages);
        return new LanguageSettings([.. languages], first, languages.ToDictionary(language => language, _ => "-", StringComparer.Ordinal));
    }

    private static void Collect(JsonNode? node, SortedSet<string> languages)
    {
        switch (node)
        {
            case JsonObject item:
                foreach (var (name, child) in item)
                {
                    if (name is "sourceLanguage" or "language" && child is JsonValue value && value.TryGetValue<string>(out var language))
                        languages.Add(language);
                    else
                        Collect(child, languages);
                }
                break;
            case JsonArray items:
                foreach (var child in items)
                    Collect(child, languages);
                break;
        }
    }

    private static DomainException Refusal(string reason, string key, IReadOnlyList<string> values) =>
        new(ErrorCodes.InvalidPackage, RefusalKind.Invalid, new Dictionary<string, object?>
        {
            ["reason"] = reason,
            ["entry"] = PackageFormat.Milestones,
            [key] = values,
        });
}
