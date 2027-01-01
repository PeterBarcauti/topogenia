// MilestoneDoubles.cs
// The doubles of the milestones (3.5, ADR 127 and 128): the store of the frozen contents on the in-memory database, rolled back with its unit, the calls on the bytes of the attachments kept (3.6), and the formats of a frozen content on a snapshot of the records it froze.

using System.Security.Cryptography;
using System.Text;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Tests.Support;

/// <summary>
/// <see cref="IMilestoneContentStore"/> on the <see cref="InMemoryDatabase"/>, as the persistence keeps the rows: written
/// and erased in a unit only, rolled back with it; a row goes after its header (the foreign key) and never twice (the
/// key), and is never updated. The documents come back in an order other than the one received (by entry, in reverse),
/// so that nothing depends on it. <see cref="Fails"/> makes every write fail before it writes anything.
/// </summary>
public sealed class InMemoryMilestoneContentStore(InMemoryDatabase database) : IMilestoneContentStore
{
    /// <summary>When set, every write throws before anything is written, as a broken database would.</summary>
    public bool Fails { get; set; }

    /// <summary>The milestones named by each call of <see cref="EraseAsync"/>, in the order of the calls.</summary>
    public List<IReadOnlyCollection<Guid>> Erasures { get; } = [];

    /// <summary>The milestones whose rows were added, in the order of the calls.</summary>
    public List<Guid> Additions { get; } = [];

    /// <summary>The number of reads of contents (one per call).</summary>
    public int Reads { get; private set; }

    /// <summary>The project and the marks of each call of <see cref="EraseAttachmentsAsync"/>, in the order of the calls.</summary>
    public List<(Guid ProjectId, IReadOnlyCollection<string> Marks)> AttachmentErasures { get; } = [];

    /// <summary>The source, the target and the marks of each call of <see cref="CopyAttachmentsAsync"/>, in the order of the calls.</summary>
    public List<(Guid SourceProjectId, Guid TargetProjectId, IReadOnlyCollection<string> Marks)> AttachmentCopies { get; } = [];

    public Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken)
    {
        Reads++;
        return Task.FromResult(MilestoneDocument.ContentOf(RowsOf(milestoneId)));
    }

    public Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(milestoneIds);
        Reads++;
        IReadOnlyDictionary<Guid, FrozenContent> found = milestoneIds.Distinct()
            .Select(id => (Id: id, Content: MilestoneDocument.ContentOf(RowsOf(id))))
            .Where(pair => pair.Content is not null)
            .ToDictionary(pair => pair.Id, pair => pair.Content!);
        return Task.FromResult(found);
    }

    public Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken)
    {
        EnsureWrite();
        Add(milestoneId, content);
        return Task.CompletedTask;
    }

    public Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        EnsureWrite();
        foreach (var (milestoneId, content) in contents)
            Add(milestoneId, content);
        return Task.CompletedTask;
    }

    public Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(milestoneIds);
        EnsureWrite();
        foreach (var key in database.MilestoneDocuments.Keys.Where(key => milestoneIds.Contains(key.MilestoneId)).ToList())
            database.PutMilestoneDocument(key.MilestoneId, key.Entry, null);
        Erasures.Add([.. milestoneIds]);
        return Task.CompletedTask;
    }

    /// <summary>The bytes of the attachments live in no in-memory table: the call is kept, written in a unit only (3.6).</summary>
    public Task EraseAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        EnsureWrite();
        AttachmentErasures.Add((projectId, [.. marks]));
        return Task.CompletedTask;
    }

    /// <summary>
    /// The call is kept, written in a unit only (3.6); the bytes the source keeps in <see cref="AttachmentBytes"/> are copied,
    /// one that neither the source nor the target keeps, and one whose bytes are not those of its mark, are the errors of the
    /// persistence.
    /// </summary>
    public Task CopyAttachmentsAsync(Guid sourceProjectId, Guid targetProjectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        EnsureWrite();
        AttachmentCopies.Add((sourceProjectId, targetProjectId, [.. marks]));
        foreach (var mark in marks)
        {
            if (AttachmentBytes.ContainsKey((targetProjectId, mark)))
                continue;
            if (!AttachmentBytes.TryGetValue((sourceProjectId, mark), out var bytes))
                throw new AttachmentContentMissingException();
            if (!string.Equals(MarkOf(bytes), mark, StringComparison.Ordinal))
                throw new AttachmentContentDamagedException();
            AttachmentBytes.Add((targetProjectId, mark), bytes);
        }
        return Task.CompletedTask;
    }

    /// <summary>The mark of a content of an attachment: the SHA-256 of its bytes, in lower case.</summary>
    public static string MarkOf(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>
    /// The bytes of the contents of attachments, by project and by mark (lot 13): kept by the double itself, outside the
    /// in-memory tables, and therefore not rolled back with a unit. A test puts those of its project here.
    /// </summary>
    public Dictionary<(Guid ProjectId, string Mark), byte[]> AttachmentBytes { get; } = [];

    public Task<IReadOnlyDictionary<string, byte[]>> ReadAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(marks);
        IReadOnlyDictionary<string, byte[]> found = marks.Distinct(StringComparer.Ordinal).Where(mark => AttachmentBytes.ContainsKey((projectId, mark)))
            .ToDictionary(mark => mark, mark => AttachmentBytes[(projectId, mark)], StringComparer.Ordinal);
        return Task.FromResult(found);
    }

    public Task AddAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        EnsureWrite();
        foreach (var (mark, bytes) in contents)
            AttachmentBytes.TryAdd((projectId, mark), bytes);
        return Task.CompletedTask;
    }

    /// <summary>The bytes received take the place of those kept under their mark, and no erasure is kept: nothing beside the content is touched.</summary>
    public Task WriteAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(contents);
        EnsureWrite();
        foreach (var (mark, bytes) in contents)
            AttachmentBytes[(projectId, mark)] = bytes;
        return Task.CompletedTask;
    }

    private List<MilestoneDocument> RowsOf(Guid milestoneId) =>
        [.. database.MilestoneDocuments.Values.Where(row => row.MilestoneId == milestoneId).OrderByDescending(row => row.Entry, StringComparer.Ordinal)];

    private void Add(Guid milestoneId, FrozenContent content)
    {
        var rows = MilestoneDocument.RowsOf(milestoneId, content);
        if (!database.All<Milestone>().Any(milestone => milestone.Id == milestoneId))
            throw DomainException.Conflict(ErrorCodes.IntegrityConflict);
        if (rows.Select(row => row.Entry).Distinct(StringComparer.Ordinal).Count() != rows.Count
            || rows.Any(row => database.MilestoneDocuments.ContainsKey((milestoneId, row.Entry))))
            throw DomainException.Conflict(ErrorCodes.UniqueConflict);
        foreach (var row in rows)
            database.PutMilestoneDocument(milestoneId, row.Entry, row);
        Additions.Add(milestoneId);
    }

    private void EnsureWrite()
    {
        if (!database.InTransaction)
            throw new InvalidOperationException("The frozen contents are written in a unit of work.");
        if (Fails)
            throw new InvalidOperationException("The store of the frozen contents is broken.");
    }
}

/// <summary>
/// What the double of the formats keeps of a freeze: the records of the workspace frozen (never its milestones), and the
/// comments and voices given beside it.
/// </summary>
public sealed record FrozenSnapshot(
    Guid ProjectId,
    IReadOnlyList<IRecord> Records,
    IReadOnlyList<PresentationComment> Comments,
    IReadOnlyList<FlowPresentationComment> FlowComments,
    IReadOnlyList<PresentationVoice> Voices);

/// <summary>The read package the double gives: the snapshot it names, without the people, as <see cref="IFrozenContents.Read"/> promises.</summary>
public sealed record FrozenReadPackage(FrozenSnapshot Snapshot) : IReadPackage
{
    public string ProjectCode => Snapshot.Records.OfType<Project>().Single().Code;

    public bool WithPeople => false;

    public IReadOnlyList<string> Logins => [];

    public IReadOnlyList<PackageMember> Members => [];

    public PackageCounts Counts => new(Count<ProcessMap>(), Count<Lane>(), Count<Step>(), Count<Flow>(), Count<StepSheet>(), Count<Document>(),
        Count<PainPoint>(), Count<Translation>());

    public string? BaselineProjectCode => null;

    private int Count<T>() => Snapshot.Records.OfType<T>().Count();
}

/// <summary>
/// <see cref="IFrozenContents"/> for the tests of the application: <see cref="Freeze"/> keeps a snapshot of the records and
/// gives one document, `project.json`, that names it; <see cref="Mark"/> gives the SHA-256 of the documents in the order of
/// their paths (so the same for any order) and their UTF-8 bytes, or <see cref="MarkBytes"/> when it is set (a content as
/// large as a test needs); <see cref="Read"/> and <see cref="Thaw"/> refuse a mark that is not the one of the content, or a
/// content that names no snapshot, with PAQUET_INVALIDE, or with <see cref="Refusal"/> when it is set; <see cref="Thaw"/>
/// gives a new workspace on the snapshot at each call. Every call is counted.
/// </summary>
public sealed class FrozenContentsDouble : IFrozenContents
{
    public const string Version = "2.5";
    public const string ProjectEntry = "project.json";

    private readonly Dictionary<string, FrozenSnapshot> snapshots = new(StringComparer.Ordinal);

    /// <summary>The size every mark gives when set, instead of the bytes of the documents.</summary>
    public long? MarkBytes { get; set; }

    /// <summary>The refusal <see cref="Read"/> and <see cref="Thaw"/> throw when set, whatever the content.</summary>
    public DomainException? Refusal { get; set; }

    /// <summary>The requests of every freeze, in order.</summary>
    public List<FreezeRequest> Freezes { get; } = [];

    public int Marks { get; private set; }

    public int ReadCalls { get; private set; }

    public int Thaws { get; private set; }

    public FrozenContent Freeze(FreezeRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        Freezes.Add(request);
        var name = $"snapshot-{snapshots.Count + 1}";
        snapshots[name] = new FrozenSnapshot(request.Workspace.ProjectId, RecordsOf(request.Workspace), [.. request.Comments], [.. request.FlowComments],
            [.. request.Voices]);
        return new FrozenContent(Version, [new PackageText(ProjectEntry, $$"""{"snapshot":"{{name}}"}""" + "\n")]);
    }

    public ContentMark Mark(FrozenContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        Marks++;
        var ordered = content.Documents.OrderBy(document => document.Path, StringComparer.Ordinal).ToList();
        var lines = string.Concat(ordered.Select(document => $"{document.Path} {Sha256(document.Content)}\n"));
        return new ContentMark(Sha256(lines), MarkBytes ?? ordered.Sum(document => (long)Encoding.UTF8.GetByteCount(document.Content)));
    }

    public IReadPackage Read(FrozenContent content, ContentMark mark)
    {
        ReadCalls++;
        return new FrozenReadPackage(SnapshotOf(content, mark));
    }

    public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        Thaws++;
        var snapshot = SnapshotOf(content, mark);
        return new ThawedContent(new ProjectWorkspace(snapshot.ProjectId, snapshot.Records), snapshot.Comments, snapshot.FlowComments, snapshot.Voices);
    }

    /// <summary>The snapshot a content names, once its mark is checked.</summary>
    public FrozenSnapshot SnapshotOf(FrozenContent content, ContentMark mark)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (Refusal is { } refusal)
            throw refusal;
        if (Mark(content) != mark)
            throw Invalid("hash");
        var project = content.Documents.SingleOrDefault(document => document.Path == ProjectEntry)?.Content ?? "";
        return snapshots.FirstOrDefault(pair => project == $$"""{"snapshot":"{{pair.Key}}"}""" + "\n").Value ?? throw Invalid("schema");
    }

    /// <summary>Every record of a workspace but its milestones, which a freeze never reads (ADR 128).</summary>
    public static IReadOnlyList<IRecord> RecordsOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var all = typeof(ProjectWorkspace).GetMethod(nameof(ProjectWorkspace.All))!;
        return [.. typeof(IRecord).Assembly.GetTypes()
            .Where(type => type is { IsClass: true, IsAbstract: false } && typeof(IRecord).IsAssignableFrom(type) && type != typeof(Milestone))
            .OrderBy(type => type.FullName, StringComparer.Ordinal)
            .SelectMany(type => ((System.Collections.IEnumerable)all.MakeGenericMethod(type).Invoke(workspace, null)!).Cast<IRecord>())];
    }

    private static DomainException Invalid(string reason) =>
        new(ErrorCodes.InvalidPackage, RefusalKind.Invalid, new Dictionary<string, object?> { ["entry"] = "milestones.json", ["reason"] = reason });

    private static string Sha256(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
}
