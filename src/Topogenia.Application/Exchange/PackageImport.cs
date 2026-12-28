// PackageImport.cs
// The import of an exchange package: preview and import as a new project, preview and replacement of a project, the right checked before the package is received (spec 7.3, ADR 052); the addresses of documents that reach another machine, said by the preview (audit CYB-02).

using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Projects;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Snapshots;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Exchange;

/// <summary>Whether the code a package would take is free, the code of a live project, or of a project in the trash.</summary>
public enum CodeState { Free, Taken, InTrash }

/// <summary>
/// The preview of an import (spec 7.3): the code of the package and the code the project would take, whether it is free,
/// whether the package holds the people, what it holds, the logins it names that nobody has here, the members the project
/// would have, what the import would settle and, for a replacement, the code the replaced project would take in the trash
/// and the classification it would carry.
/// </summary>
public sealed record ImportPreview(
    string PackageCode,
    string ProjectCode,
    CodeState CodeState,
    bool WithPeople,
    PackageCounts Counts,
    IReadOnlyList<string> UnknownLogins,
    int Members,
    ImportSettlement Settlement,
    string? TrashCode)
{
    /// <summary>For a replacement, the classification that results (P1-C6, ADR 123 point 9); null for a new project.</summary>
    public ReplacementClassification? Classification { get; init; }

    /// <summary>
    /// The content fingerprint of the package (lot 7, ADR 129 point 4): the one its manifest gives, the same for two
    /// exports of an unchanged project; null when the reader does not compute it.
    /// </summary>
    public string? ContentSha256 { get; init; }

    /// <summary>
    /// The languages of the package that this installation does not configure, whose texts the import leaves out (lot 7,
    /// ADR 129 point 12): each once, in ordinal order, empty when none.
    /// </summary>
    public IReadOnlyList<string> IgnoredLanguages { get; init; } = [];

    /// <summary>
    /// The distinct addresses of the documents of the package and of its milestones that reach another machine when a person
    /// opens them (a web address, a network path <c>\\server\share</c>), as the opening of a `.pmap` counts them (audit
    /// CYB-02, lot 12 C7 point 7.7); for a replacement, only those the replaced project does not carry yet, a milestone it
    /// holds already bringing none, so that a reload of the same file says nothing.
    /// </summary>
    public int RemoteLocations { get; init; }
}

/// <summary>
/// The classifications at a replacement, as the preview gives them (ADR 123 point 9): that of the replaced project, that of
/// the package, the one kept (the stricter of the two, `ImportedProjects.ClassificationAfter`), and whether the project is
/// raised, which the screen says before the replacement.
/// </summary>
public sealed record ReplacementClassification(Classification Replaced, Classification Imported, Classification Kept, bool Changed)
{
    /// <summary>The classifications of the core, none for a new project.</summary>
    public static ReplacementClassification? Of(ReplacedClassification? classification) => classification is null
        ? null
        : new(classification.Replaced, classification.Imported, classification.Kept, classification.Changed);
}

/// <summary>
/// The addresses of documents that reach another machine when a person opens them (pre-audit 68 P3-02, audit CYB-02): a
/// web address, or a network path (<c>\\server\share</c>), which Windows may follow with the identity of the person; a
/// drive path stays on the machine. The opening of a `.pmap` and the preview of a package say how many before a link is
/// followed.
/// </summary>
public static class RemoteAddresses
{
    /// <summary>Whether an address leaves the machine: a web address, or a network path.</summary>
    public static bool IsRemote(string location) =>
        DocumentLocation.TryParse(location, out var parsed) && (parsed.Type == LocationType.Url || parsed.Address.StartsWith(@"\\", StringComparison.Ordinal));

    /// <summary>
    /// The distinct remote addresses of the documents of an import that <paramref name="kept"/> does not hold already,
    /// compared as the rule keeps them: an address a base keeps with an invisible character is the one the import cleaned.
    /// </summary>
    public static int NewIn(IEnumerable<Document> imported, IEnumerable<string> kept)
    {
        var known = kept.Select(DocumentLocation.Cleaned).OfType<string>().ToHashSet(StringComparer.Ordinal);
        return imported.Select(document => document.Location).OfType<string>().Where(IsRemote).Distinct(StringComparer.Ordinal)
            .Count(location => !known.Contains(location));
    }
}

/// <summary>
/// The preview of a package reduced to its content fingerprint (lot 7, ADR 129): what each Ctrl+S of a linked project asks
/// first, read up to the manifest only, nothing rebuilt; null when the reader does not compute it.
/// </summary>
public sealed record PackageFingerprint(string? ContentSha256);

/// <summary>A project imported: what the reply 201 and its `Location` name, the code given to a replaced project, the users created.</summary>
public sealed record ImportedProject(Guid Id, string Code, Guid RootMapId, string? TrashCode, IReadOnlyList<Guid> CreatedUserIds);

/// <summary>
/// Runs the four requests of the import, each one reading the package itself, once its right is granted. Given the reader
/// of the body that carries the package, the right is granted before the body is received (audit 3.2.0): a refused user
/// never makes the server receive a package, nor open an archive; the request checks its right again when it runs. The
/// formats of a frozen content check, before anything is written, each milestone the package carries (ADR 127), and the
/// previews check them the same (lot 12, C10).
/// </summary>
public sealed class PackageImport(UserRunner runner, IPackageImporter importer, IFrozenContents frozen)
{
    public Task<ImportPreview> PreviewAsync(byte[] content, string? code, bool withMembers, CancellationToken cancellationToken) =>
        PreviewAsync(Given(content), code, withMembers, cancellationToken);

    public Task<ImportPreview> PreviewAsync(Func<CancellationToken, Task<byte[]>> body, string? code, bool withMembers, CancellationToken cancellationToken) =>
        RunAsync(source => new PreviewImportQuery(source, code, withMembers), body, cancellationToken);

    public Task<ImportedProject> ImportAsync(byte[] content, string? code, bool withMembers, CancellationToken cancellationToken) =>
        ImportAsync(Given(content), code, withMembers, cancellationToken);

    public Task<ImportedProject> ImportAsync(Func<CancellationToken, Task<byte[]>> body, string? code, bool withMembers, CancellationToken cancellationToken) =>
        RunAsync(source => new ImportProjectCommand(source, code, withMembers), body, cancellationToken);

    /// <summary>The fingerprint of a package for an import as a new project: the right of the preview, nothing rebuilt.</summary>
    public Task<PackageFingerprint> FingerprintAsync(Func<CancellationToken, Task<byte[]>> body, CancellationToken cancellationToken) =>
        RunAsync(source => new PreviewFingerprintQuery(source), body, cancellationToken);

    /// <summary>The fingerprint of a package for the replacement of a project: the right of its preview, nothing rebuilt.</summary>
    public Task<PackageFingerprint> ReplacementFingerprintAsync(Guid projectId, Func<CancellationToken, Task<byte[]>> body, CancellationToken cancellationToken) =>
        RunAsync(source => new PreviewReplacementFingerprintQuery(projectId, source), body, cancellationToken);

    public Task<ImportPreview> PreviewReplacementAsync(Guid projectId, byte[] content, bool withMembers, CancellationToken cancellationToken) =>
        PreviewReplacementAsync(projectId, Given(content), withMembers, cancellationToken);

    public Task<ImportPreview> PreviewReplacementAsync(Guid projectId, Func<CancellationToken, Task<byte[]>> body, bool withMembers,
        CancellationToken cancellationToken) =>
        RunAsync(source => new PreviewReplacementQuery(projectId, source, withMembers), body, cancellationToken);

    public Task<ImportedProject> ReplaceAsync(Guid projectId, byte[] content, bool withMembers, int? version, CancellationToken cancellationToken) =>
        ReplaceAsync(projectId, Given(content), withMembers, version, cancellationToken);

    public Task<ImportedProject> ReplaceAsync(Guid projectId, Func<CancellationToken, Task<byte[]>> body, bool withMembers, int? version,
        CancellationToken cancellationToken) =>
        RunAsync(source => new ReplaceProjectCommand(projectId, source, withMembers, version), body, cancellationToken);

    private static Func<CancellationToken, Task<byte[]>> Given(byte[] content) => _ => Task.FromResult(content);

    /// <summary>The right of the request first, then the body received, then the request run, its right checked again.</summary>
    private async Task<TResult> RunAsync<TResult>(Func<PackageSource, UserRequest<TResult>> request, Func<CancellationToken, Task<byte[]>> body,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var source = new PackageSource(importer, frozen);
        var built = request(source);
        await runner.DemandAsync(built, cancellationToken);
        source.Receive(await body(cancellationToken));
        return await runner.RunAsync(built, cancellationToken);
    }
}

/// <summary>
/// The bytes of a received package and their reading, done once, after the right of the request is granted (a refused
/// user never makes the server open an archive), and kept across the attempts of a unit of work. The bytes are received
/// once the right is granted too. Every door reads the package here, preview or import: its images are pictures alone, or it
/// is refused (<see cref="PackageImages"/>). The formats of a frozen content go with it, to check the milestones it carries.
/// </summary>
public sealed class PackageSource(IPackageImporter importer, IFrozenContents frozen)
{
    private byte[]? content;
    private IReadPackage? read;

    public IPackageImporter Importer { get; } = importer;

    /// <summary>The formats that thaw each content of a milestone of the package before an import writes it or its preview accepts it (ADR 127, point 10).</summary>
    public IFrozenContents Frozen { get; } = frozen;

    public void Receive(byte[] bytes) => content = bytes ?? throw new ArgumentNullException(nameof(bytes));

    public IReadPackage Read() =>
        read ??= PackageImages.Checked(Importer.Read(content ?? throw new InvalidOperationException("The package is read once it is received.")));

    /// <summary>The content fingerprint of the package, read up to its manifest only: nothing rebuilt.</summary>
    public PackageFingerprint Fingerprint() =>
        new(Importer.Fingerprint(content ?? throw new InvalidOperationException("The package is read once it is received.")));
}

/// <summary>`POST /api/projects/import/preview?fingerprint_only=true` (admin, as the preview): the fingerprint alone (lot 7, ADR 129).</summary>
[RequiresAdmin]
public sealed class PreviewFingerprintQuery(PackageSource source) : UserRequest<PackageFingerprint>
{
    public override Task<PackageFingerprint> RunAsync(UserScope scope, CancellationToken cancellationToken) => Task.FromResult(source.Fingerprint());
}

/// <summary>
/// `POST /api/projects/{id}/import/preview?fingerprint_only=true` (facilitator of the project, as the preview of its
/// replacement): the fingerprint alone, the project neither loaded nor rebuilt (lot 7, ADR 129).
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PreviewReplacementFingerprintQuery(Guid projectId, PackageSource source) : UserRequest<PackageFingerprint>
{
    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override Task<PackageFingerprint> RunAsync(UserScope scope, CancellationToken cancellationToken) => Task.FromResult(source.Fingerprint());
}

/// <summary>
/// `POST /api/projects/import/preview` (admin): everything the import does, but the writing (AR-38), the thaw of each
/// milestone included (lot 12, C10): a package whose milestone the import would refuse is refused here, with the same
/// refusal, rather than promised then refused at the confirmation. A save of a linked project asks the fingerprint first.
/// </summary>
[RequiresAdmin]
public sealed class PreviewImportQuery(PackageSource source, string? code, bool withMembers) : UserRequest<ImportPreview>
{
    public override bool ReadsInSnapshot => true;

    public override async Task<ImportPreview> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var package = source.Read();
        var target = ProjectCode.Parse(code ?? package.ProjectCode).Value;
        var existing = await scope.Ports.Projects.CodesAsync(target, cancellationToken);
        var prepared = await ImportPreparation.PrepareAsync(scope, source.Importer, package, target, withMembers, null, cancellationToken);
        var carried = ImportPreparation.CheckMilestones(source.Frozen, prepared, scope.Operation);
        var state = existing.Count == 0 ? CodeState.Free : existing.Any(project => project.InTrash) ? CodeState.InTrash : CodeState.Taken;
        return await PackageImportReplies.PreviewAsync(scope, package, target, state, prepared, carried, null, cancellationToken);
    }
}

/// <summary>
/// `POST /api/projects/import` (admin, like the creation of a project): a new project, new identifiers, the codes of the
/// package or, when its code is taken, a free <c>code</c> that rewrites every readable code (spec 7.3, S-7.3-04, 05). The
/// users, the project, its records and its audit event are written in one unit of work, all or nothing (S-7.3-09).
/// </summary>
[RequiresAdmin]
public sealed class ImportProjectCommand(PackageSource source, string? code, bool withMembers) : UserRequest<ImportedProject>
{
    public override bool InUnitOfWork => true;

    public override async Task<ImportedProject> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var package = source.Read();
        var target = ProjectCode.Parse(code ?? package.ProjectCode);
        ProjectCodeRules.EnsureFree(target, await scope.Ports.Projects.CodesAsync(target.Value, cancellationToken));
        var prepared = await ImportPreparation.PrepareAsync(scope, source.Importer, package, target.Value, withMembers, null, cancellationToken);
        ImportPreparation.CheckMilestones(source.Frozen, prepared, scope.Operation);
        await PackageImportReplies.WriteAsync(scope, prepared, "new", withMembers, 0, cancellationToken);
        return PackageImportReplies.Imported(prepared, null);
    }
}

/// <summary>`POST /api/projects/{id}/import/preview` (facilitator of the replaced project): the replacement, but the writing, the thaw of each milestone included (lot 12, C10).</summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class PreviewReplacementQuery(Guid projectId, PackageSource source, bool withMembers) : UserRequest<ImportPreview>
{
    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool ReadsInSnapshot => true;

    public override async Task<ImportPreview> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var package = source.Read();
        var replaced = await PackageImportReplies.ReplacedAsync(scope, cancellationToken);
        var trashCode = await PackageImportReplies.TrashCodeAsync(scope, replaced.Project.Code, cancellationToken);
        var prepared = await ImportPreparation.PrepareAsync(scope, source.Importer, package, replaced.Project.Code, withMembers, replaced,
            cancellationToken);
        var carried = ImportPreparation.CheckMilestones(source.Frozen, prepared, scope.Operation);
        return await PackageImportReplies.PreviewAsync(scope, package, replaced.Project.Code, CodeState.Taken, prepared, carried, trashCode, cancellationToken);
    }
}

/// <summary>
/// `POST /api/projects/{id}/import` (facilitator of the replaced project, S-7.3-06): under the lock of the project, it
/// takes a free code derived from its own and goes to the trash with every readable code rewritten
/// (`ProjectReplacement.Retire`, restorable 30 days, S-7.3-07); the package takes its place under its code (S-7.3-08), with the
/// stricter of its classification and that of the replaced project (ADR 123), and with its members when it brings none (AR-115). Both
/// are written in one unit of work, the replaced project first so that its codes are free, with their audit events, and
/// the target states that named the replaced project as their source name the new one (F-108). The
/// If-Match of the request is the version of the replaced project, as for its move to the trash (spec 5.3).
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ReplaceProjectCommand(Guid projectId, PackageSource source, bool withMembers, int? version) : UserRequest<ImportedProject>
{
    public override AccessTarget? Target => AccessTarget.Project(projectId);

    public override bool InUnitOfWork => true;

    public override bool LocksTarget => true;

    public override async Task<ImportedProject> RunAsync(UserScope scope, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(scope);
        var package = source.Read();
        var replaced = await PackageImportReplies.ReplacedAsync(scope, cancellationToken);
        RecordVersion.Ensure(replaced.Project, version);
        var code = replaced.Project.Code;
        var trashCode = await PackageImportReplies.TrashCodeAsync(scope, code, cancellationToken);
        var prepared = await ImportPreparation.PrepareAsync(scope, source.Importer, package, code, withMembers, replaced, cancellationToken);
        ImportPreparation.CheckMilestones(source.Frozen, prepared, scope.Operation);
        // The target states of the replaced project follow it (F-108): read before anything is written.
        var targets = await scope.Ports.Projects.TargetsOfAsync(replaced.ProjectId, cancellationToken);
        ProjectReplacement.Retire(replaced, scope.Operation, trashCode);
        await scope.Ports.Store.SaveAsync(replaced.Commit(scope.Operation), cancellationToken);
        await scope.Ports.Store.SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Created, null,
            AuditTrail.Event(scope.Operation, AuditKinds.ProjectTrashed, scope.User.Id, replaced.ProjectId))]), cancellationToken);
        await PackageImportReplies.WriteAsync(scope, prepared, "replace", withMembers, targets.Count, cancellationToken);
        await FollowAsync(scope, targets, replaced.ProjectId, prepared.Project.Id, cancellationToken);
        return PackageImportReplies.Imported(prepared, trashCode);
    }

    /// <summary>
    /// Each target state of the replaced project, live or in the trash, names the project that takes its place (F-108,
    /// `SnapshotRules.FollowReplacement`), in the same unit of work: the replacement and the links are written all or nothing.
    /// </summary>
    private static async Task FollowAsync(UserScope scope, IReadOnlyList<Guid> targets, Guid replacedId, Guid replacementId,
        CancellationToken cancellationToken)
    {
        foreach (var id in targets)
        {
            var target = await scope.Ports.Store.LoadAsync(id, WorkspaceContent.None, cancellationToken) ?? throw DomainException.NotFound();
            SnapshotRules.FollowReplacement(target, replacedId, replacementId);
            await scope.Ports.Store.SaveAsync(target.Commit(scope.Operation), cancellationToken);
        }
    }
}

/// <summary>What the four requests share: the replaced project, its code in the trash, the writing and the replies.</summary>
internal static class PackageImportReplies
{
    public static async Task<ProjectWorkspace> ReplacedAsync(UserScope scope, CancellationToken cancellationToken) =>
        await scope.Ports.Store.LoadAsync(scope.Project, WorkspaceContent.All, cancellationToken) ?? throw DomainException.NotFound();

    public static async Task<string> TrashCodeAsync(UserScope scope, string code, CancellationToken cancellationToken) =>
        ProjectCodeErrors.TrashCode(code, await scope.Ports.Projects.CodesStartingWithAsync(ProjectCodeRules.TrashCodePrefix(code), cancellationToken));

    /// <summary>
    /// The preview counts what the import writes: the translations of the package less those it leaves out (AR-119), its
    /// comments of presentation with, among them, those it leaves out (F-146), and the remote addresses of its documents and
    /// of those its milestones carry (<paramref name="carried"/>) that the project a replacement replaces does not carry yet
    /// (audit CYB-02, lot 12 C7 point 7.7).
    /// </summary>
    public static async Task<ImportPreview> PreviewAsync(UserScope scope, IReadPackage package, string target, CodeState state, PreparedImport prepared,
        IReadOnlyList<Document> carried, string? trashCode, CancellationToken cancellationToken)
    {
        var counts = package.Counts with
        {
            Translations = package.Counts.Translations - prepared.IgnoredTranslations,
            PresentationComments = prepared.Comments.Count + prepared.FlowComments.Count + prepared.IgnoredComments,
            IgnoredComments = prepared.IgnoredComments,
        };
        return new(package.ProjectCode, target, state, package.WithPeople, counts, await ImportPreparation.UnknownLoginsAsync(scope, package, cancellationToken),
            prepared.Members, prepared.Settlement, trashCode)
        {
            Classification = ReplacementClassification.Of(prepared.Classification),
            ContentSha256 = package.ContentSha256,
            IgnoredLanguages = prepared.IgnoredLanguages,
            RemoteLocations = RemoteAddresses.NewIn(prepared.Changes.Select(change => change.After).OfType<Document>().Concat(carried), prepared.KeptLocations),
        };
    }

    /// <summary>
    /// The new users first (the records name them), then the project and its records, then its audit event, which says how
    /// many target states follow a replaced source when there are some (F-108), and, when a replacement raises the
    /// classification, the event of that change, in the same unit; last the comments of presentation of its steps and of
    /// its flows (ADR 099), which name them, and the voices it keeps (ADR 103), which name it.
    /// </summary>
    public static async Task WriteAsync(UserScope scope, PreparedImport prepared, string mode, bool withMembers, int targetsRelinked,
        CancellationToken cancellationToken)
    {
        var details = targetsRelinked == 0
            ? JsonSerializer.Serialize(new { mode, with_members = withMembers })
            : JsonSerializer.Serialize(new { mode, with_members = withMembers, targets_relinked = targetsRelinked });
        var audit = AuditTrail.Event(scope.Operation, AuditKinds.ProjectImported, scope.User.Id, prepared.Project.Id, details);
        var changes = prepared.NewUsers.Select(user => new RecordChange(ChangeKind.Created, null, user))
            .Concat(prepared.Changes)
            .Append(new RecordChange(ChangeKind.Created, null, audit));
        if (ClassificationEvent(scope, prepared) is { } raised)
            changes = changes.Append(new RecordChange(ChangeKind.Created, null, raised));
        await scope.Ports.Store.SaveAsync(new ChangeSet([.. changes]), cancellationToken);
        // The frozen contents of its milestones, after their headers (the foreign key), as the format gave them (ADR 127).
        // The bytes of the attachments the package brought (format 2.6, lot 13), beside the project once it is written.
        if (prepared.CitedContents() is { Count: > 0 } contents)
            await scope.Ports.Milestones.AddAttachmentsAsync(prepared.Project.Id, contents, cancellationToken);
        if (prepared.Milestones.Count > 0)
            await scope.Ports.Milestones.AddAsync(prepared.Milestones, cancellationToken);
        await scope.Ports.Comments.AddAsync(prepared.Comments, cancellationToken);
        await scope.Ports.FlowComments.AddAsync(prepared.FlowComments, cancellationToken);
        await scope.Ports.Voices.AddAsync(prepared.Voices, cancellationToken);
    }

    /// <summary>
    /// The audit event of a replacement that raises the classification (ADR 123 point 9), on the project that takes the
    /// place, from the level of the replaced project to the one kept, never to that of the package; the details are those of
    /// a change of the classification (`AuditTrail.ClassificationDetails`). None when the classification stays.
    /// </summary>
    private static AuditEvent? ClassificationEvent(UserScope scope, PreparedImport prepared)
    {
        if (prepared.Classification is not { Changed: true } classification)
            return null;
        var before = prepared.Project with { Classification = classification.Replaced };
        var after = prepared.Project with { Classification = classification.Kept };
        var details = AuditTrail.ClassificationDetails(new ChangeSet([new RecordChange(ChangeKind.Modified, before, after)]));
        return AuditTrail.Event(scope.Operation, AuditKinds.ClassificationChanged, scope.User.Id, prepared.Project.Id, details);
    }

    public static ImportedProject Imported(PreparedImport prepared, string? trashCode) =>
        new(prepared.Project.Id, prepared.Project.Code, prepared.RootMapId, trashCode, [.. prepared.NewUsers.Select(user => user.Id)]);
}
