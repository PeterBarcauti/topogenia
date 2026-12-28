// ImportPreparation.cs
// What an import writes, prepared without writing: the users of its logins, its records, the importer facilitator, its consistency, the frozen contents of its milestones and their check before the writing; a refused address names its document.

using System.Collections.ObjectModel;
using System.Text.Json;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Summaries;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>
/// An import ready to be written: its project, its root map, the users to create first, its records, what it settled and
/// the translations of the package that it leaves out (AR-119), so that the preview counts what the import writes; and
/// the comments of presentation of its steps and of its flows (format 2.4, ADR 099), written beside them, as the voices
/// its project keeps (ADR 103).
/// </summary>
internal sealed record PreparedImport(Project Project, Guid RootMapId, int Members, IReadOnlyList<AppUser> NewUsers, IReadOnlyList<RecordChange> Changes,
    ImportSettlement Settlement, int IgnoredTranslations, IReadOnlyList<PresentationComment> Comments, IReadOnlyList<FlowPresentationComment> FlowComments)
{
    /// <summary>The voices its project keeps (format 2.4, ADR 103), written beside it: none by default.</summary>
    public IReadOnlyList<PresentationVoice> Voices { get; init; } = [];

    /// <summary>The comments of presentation of the package, of its steps and of its flows, that the import leaves out (F-146): none by default.</summary>
    public int IgnoredComments { get; init; }

    /// <summary>
    /// For a replacement, the classifications of the replaced project, of the package and the one kept (P1-C6, ADR 123
    /// point 9), which the preview gives and the audit follows; null for a new project.
    /// </summary>
    public ReplacedClassification? Classification { get; init; }

    /// <summary>
    /// The frozen content of each milestone of the import, by the identifier of its header among <see cref="Changes"/>, as
    /// the format gave it (ADR 127, point 10): only the contents whose key is a milestone of the import (consigne P.04), none
    /// by default; written after the records.
    /// </summary>
    public IReadOnlyDictionary<Guid, FrozenContent> Milestones { get; init; } = ReadOnlyDictionary<Guid, FrozenContent>.Empty;

    /// <summary>
    /// The bytes of the contents of attachments the package brought (format 2.6, lot 13), by their mark, each one checked
    /// by its reader: none by default, none for a frozen content, whose contents stay beside its project.
    /// </summary>
    public IReadOnlyDictionary<string, byte[]> AttachmentContents { get; init; } = ReadOnlyDictionary<string, byte[]>.Empty;

    /// <summary>
    /// The contents the records of the import cite, by their headers of attachments and by the links of its milestones:
    /// the only ones written beside its project.
    /// </summary>
    public IReadOnlyDictionary<string, byte[]> CitedContents()
    {
        var cited = Changes.Select(change => change.After).OfType<MapAttachment>().Select(attachment => attachment.ContentSha256)
            .Concat(Changes.Select(change => change.After).OfType<MilestoneAttachment>().Select(link => link.ContentSha256))
            .ToHashSet(StringComparer.Ordinal);
        return AttachmentContents.Where(pair => cited.Contains(pair.Key)).ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
    }

    /// <summary>
    /// The languages of the package that this installation does not configure and that the import leaves out (lot 7,
    /// ADR 129 point 12), each once, in ordinal order: none by default.
    /// </summary>
    public IReadOnlyList<string> IgnoredLanguages { get; init; } = [];

    /// <summary>
    /// For a replacement, the addresses of the documents of the replaced project, which the preview does not count among the
    /// remote addresses the package brings (audit CYB-02): none for a new project.
    /// </summary>
    public IReadOnlyList<string> KeptLocations { get; init; } = [];

    /// <summary>
    /// For a replacement, the fingerprints of the milestones of the replaced project: a milestone of the package with one of
    /// them brings no address the preview counts (lot 12 C7, point 7.7). None for a new project.
    /// </summary>
    public IReadOnlyList<string> KeptMilestones { get; init; } = [];
}

/// <summary>
/// The part common to the preview and to the import (spec 7.3: the preview is a complete validation without writing; the
/// import does it again, AR-38). The logins of the package are looked up in the database, and those nobody has are given a
/// user as a member invited would be (`UserRules.NewUser`, the name of the directory, else the name the package gives a
/// member); only the users that the rebuilt records name are kept for creation. The project, rebuilt under
/// <c>code</c>, takes a language of origin configured here (LANGUE_INVALIDE otherwise), the importer becomes facilitator
/// and the holders who are not members are released (`ImportedProjects.Settle`); a value that the rule of its entry
/// would refuse is refused PAQUET_INVALIDE, reason <c>values</c>, with the names of the fields (`ImportedRecords`) and the
/// documents whose address it refuses, by their name and the code of their step (`RefusedDocuments`, lot 14 K5), and a
/// project that breaks a rule of the structure, reason <c>structure</c>, with the names of the rules (ADR 052).
/// </summary>
internal static class ImportPreparation
{
    /// <summary>
    /// <paramref name="replaced"/> is the project that the import replaces, none for a new project: the imported project
    /// keeps the stricter of its classification and that of the replaced project (ADR 123), and its members when the
    /// import brings none (AR-115).
    /// </summary>
    public static Task<PreparedImport> PrepareAsync(UserScope scope, IPackageImporter importer, IReadPackage package, string code, bool withMembers,
        ProjectWorkspace? replaced, CancellationToken cancellationToken) =>
        PrepareAsync(scope, importer, package, code, null, withMembers, replaced, cancellationToken);

    /// <summary>
    /// The import under <paramref name="name"/> instead of the name of the package (a target state, a milestone opened under
    /// another name), null to keep it: the project takes it before anything is checked, and the translations of the former
    /// name are left out (`ImportedProjects.ForgetFormerName`, as an opening of a document renamed, A-2.17-39).
    /// </summary>
    public static async Task<PreparedImport> PrepareAsync(UserScope scope, IPackageImporter importer, IReadPackage package, string code, string? name,
        bool withMembers, ProjectWorkspace? replaced, CancellationToken cancellationToken)
    {
        var candidates = await CandidatesAsync(scope, package, cancellationToken);
        var newUsers = new Dictionary<Guid, AppUser>();
        var rebuilt = importer.Rebuild(package, new ImportPlan(scope.Operation, code, login =>
        {
            if (!candidates.TryGetValue(Login.Normalize(login), out var candidate))
                return null;
            if (candidate.New)
                newUsers.TryAdd(candidate.User.Id, candidate.User);
            return candidate.User.Id;
        }, withMembers));
        var records = rebuilt.Records;
        var origins = records.OfType<Step>().ToDictionary(step => step.Id, step => step.SourceLanguage);
        var comments = PresentationCommentRules.Imported(rebuilt.Comments, origins, scope.Languages);
        // A flow has no language of its own: the original of its comment is in the language of origin of its source step.
        var flowComments = FlowPresentationCommentRules.Imported(rebuilt.FlowComments, FlowPresentationCommentRules.Origins(records.OfType<Flow>(), origins),
            scope.Languages);
        var voices = PresentationVoiceRules.Imported(rebuilt.Voices, scope.Languages);
        var project = (Project)records[0];
        var formerName = project.Name;
        if (name is not null)
            project = project with { Name = name };
        scope.Languages.Require(project.SourceLanguage, "source_language");
        var classification = replaced is null ? null : ImportedProjects.ClassificationAfter(project, replaced.Project);
        if (classification is not null)
            project = project with { Classification = classification.Kept };
        if (await SourceOfAsync(scope, package, replaced, cancellationToken) is { } source)
            project = project with { BaselineProjectId = source };
        var workspace = new ProjectWorkspace(project.Id, [project]);
        foreach (var record in records.Skip(1))
            workspace.Put(record);
        var leftOut = LanguagesLeftOut(workspace, rebuilt, scope.Languages);
        ImportedProjects.ForgetFormerName(workspace, formerName);
        var ignored = ImportedRecords.IgnoreTranslations(workspace, scope.Languages);
        if (ImportedRecords.Violations(workspace, scope.Languages) is { Count: > 0 } fields)
            throw RefusedDocuments.With(ImportedRecords.Refusal(fields), RefusedDocuments.Of(workspace, scope.Languages, fields, package.ProjectCode));
        if (replaced is not null)
            ImportedProjects.KeepMembers(workspace, replaced.All<ProjectMember>());
        var settlement = ImportedProjects.Settle(workspace, scope.Operation);
        // The summaries that described their map take the fingerprint of the map as built (plan 3.1, lot R).
        MapSummaryRules.StampImported(workspace);
        var violations = ImportedProjects.Violations(workspace);
        if (violations.Count > 0)
            throw new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, new Dictionary<string, object?>
            {
                ["reason"] = "structure",
                ["rules"] = violations.Select(violation => violation.Split(':')[0]).Distinct(StringComparer.Ordinal).ToList(),
            });
        var rootMapId = workspace.RootMap.Id;
        var members = workspace.All<ProjectMember>().Count();
        // Only the contents of the milestones the import writes: never the package naming what is written (consigne P.04).
        var milestones = rebuilt.MilestoneContents.Where(pair => workspace.Find<Milestone>(Milestone.KeyOf(pair.Key)) is not null)
            .ToDictionary(pair => pair.Key, pair => pair.Value);
        var changes = workspace.Commit(scope.Operation);
        return new PreparedImport(project, rootMapId, members, [.. newUsers.Values], [new RecordChange(ChangeKind.Created, null, project), .. changes.Changes],
            settlement, ignored, comments, flowComments)
        {
            Voices = voices, Classification = classification, Milestones = milestones, IgnoredLanguages = leftOut,
            AttachmentContents = package.AttachmentContents,
            KeptLocations = replaced is null ? [] : [.. replaced.All<Document>().Select(document => document.Location).OfType<string>()],
            KeptMilestones = replaced is null ? [] : [.. replaced.All<Milestone>().Select(milestone => milestone.ContentSha256)],
            IgnoredComments = rebuilt.Comments.Count + rebuilt.FlowComments.Count - comments.Count - flowComments.Count,
        };
    }

    /// <summary>
    /// At the writing of an import or of a replacement, before anything is written (ADR 127, point 10): each content of a
    /// milestone of the import thawed and checked by the formats as a package imported (fields, frozen versions of the
    /// sheets, structure), one at a time, nothing kept of the thawed workspace but its documents. A content refused refuses the whole package,
    /// with its own code (PAQUET_INVALIDE, PAQUET_TROP_RECENT), its details, and the name of the milestone; a JSON that cannot
    /// be read is PAQUET_INVALIDE too, never an internal error. The previews call it too, and write nothing: they refuse what
    /// the import would refuse (lot 12, C10). Returns the documents of the milestones thawed, for the addresses the preview
    /// counts (lot 12 C7, point 7.7), except those of a milestone whose fingerprint the replaced project holds already.
    /// </summary>
    public static IReadOnlyList<Document> CheckMilestones(IFrozenContents frozen, PreparedImport prepared, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(frozen);
        ArgumentNullException.ThrowIfNull(prepared);
        var documents = new List<Document>();
        foreach (var header in prepared.Changes.Select(change => change.After).OfType<Milestone>())
        {
            if (!prepared.Milestones.TryGetValue(header.Id, out var content))
                continue;
            try
            {
                var thawed = frozen.Thaw(content, new ContentMark(header.ContentSha256, header.ContentBytes), context);
                if (!prepared.KeptMilestones.Contains(header.ContentSha256, StringComparer.Ordinal))
                    documents.AddRange(thawed.Workspace.All<Document>());
            }
            catch (DomainException refusal) when (refusal.Code is ErrorCodes.InvalidPackage or ErrorCodes.PackageTooRecent)
            {
                throw MilestoneRefusal(header, refusal.Code, refusal.Kind, refusal.Details);
            }
            catch (JsonException)
            {
                throw MilestoneRefusal(header, ErrorCodes.InvalidPackage, RefusalKind.Invalid,
                    new Dictionary<string, object?> { ["entry"] = "milestones.json", ["reason"] = "json" });
            }
        }
        return documents;
    }

    /// <summary>The refusal of a package for the content of one of its milestones: the refusal of the formats, the milestone named.</summary>
    private static DomainException MilestoneRefusal(Milestone header, string code, RefusalKind kind, IReadOnlyDictionary<string, object?> details)
    {
        var named = new Dictionary<string, object?>(details) { ["milestone"] = header.Name };
        return new DomainException(code, kind, named);
    }

    /// <summary>
    /// The languages that the import leaves out (lot 7, ADR 129 point 12), read before anything is left out: those of the
    /// translations, of the translations deposited for a validated version (lot 13), of the lines of the comments of the
    /// steps and of the flows and of the voices of the package that
    /// <paramref name="languages"/> does not configure, each once, in ordinal order. A translation in the language of origin
    /// of its object is left out too, but names no language: that language is configured, or the package is refused
    /// (`ImportedRecords.Violations`). The rules and the milestones keep every language of the package.
    /// </summary>
    private static IReadOnlyList<string> LanguagesLeftOut(ProjectWorkspace workspace, RebuiltPackage rebuilt, LanguageSettings languages) =>
    [
        .. workspace.All<Translation>().Select(translation => translation.Language)
            .Concat(workspace.All<StepSheetVersionTranslation>().Select(deposit => deposit.Language))
            .Concat(rebuilt.Comments.Select(comment => comment.Language))
            .Concat(rebuilt.FlowComments.Select(comment => comment.Language))
            .Concat(rebuilt.Voices.Select(voice => voice.Language))
            .Where(language => !languages.IsSupported(language))
            .Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal),
    ];

    /// <summary>
    /// The source of a target state (Makigami M6, ADR 095): the live project of the code the package gives, when the importer
    /// may see it and it is not the project the import replaces (which goes to the trash); none otherwise, the reference
    /// photo of the package staying the reference of the project.
    /// </summary>
    private static async Task<Guid?> SourceOfAsync(UserScope scope, IReadPackage package, ProjectWorkspace? replaced, CancellationToken cancellationToken)
    {
        if (package.BaselineProjectCode is not { } code)
            return null;
        var source = await scope.Ports.Projects.LiveIdAsync(code, scope.Visibility, cancellationToken);
        return source == replaced?.ProjectId ? null : source;
    }

    /// <summary>The logins of the package that no user of the database has, by login as the package writes them.</summary>
    public static async Task<IReadOnlyList<string>> UnknownLoginsAsync(UserScope scope, IReadPackage package, CancellationToken cancellationToken)
    {
        var known = await KnownAsync(scope, package, cancellationToken);
        return [.. package.Logins.Where(login => !known.ContainsKey(Login.Normalize(login)))];
    }

    /// <summary>The users of the logins of the package: those of the database, and a new user for each other login.</summary>
    private static async Task<Dictionary<string, (AppUser User, bool New)>> CandidatesAsync(UserScope scope, IReadPackage package,
        CancellationToken cancellationToken)
    {
        var candidates = (await KnownAsync(scope, package, cancellationToken)).ToDictionary(pair => pair.Key, pair => (pair.Value, false), StringComparer.Ordinal);
        var names = package.Members.GroupBy(member => Login.Normalize(member.Login), StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.First().DisplayName, StringComparer.Ordinal);
        foreach (var login in package.Logins.Where(login => !candidates.ContainsKey(Login.Normalize(login))))
        {
            var entry = await scope.Ports.Directory.FindAsync(login, cancellationToken);
            if (entry?.DisplayName is null && names.TryGetValue(Login.Normalize(login), out var name))
                entry = new DirectoryEntry(name, entry?.Email);
            var user = UserRules.NewUser(scope.Operation, login, entry, scope.Ports.Administrators.Logins);
            candidates[user.LoginNormalized] = (user, true);
        }
        return candidates;
    }

    private static async Task<Dictionary<string, AppUser>> KnownAsync(UserScope scope, IReadPackage package, CancellationToken cancellationToken)
    {
        var found = package.Logins.Count == 0 ? [] : await scope.Ports.Users.FindByLoginsAsync([.. package.Logins], cancellationToken);
        return found.ToDictionary(user => user.LoginNormalized, StringComparer.Ordinal);
    }
}
