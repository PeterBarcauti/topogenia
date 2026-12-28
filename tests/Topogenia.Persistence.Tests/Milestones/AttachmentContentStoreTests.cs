// AttachmentContentStoreTests.cs
// The bytes of the contents of attachments beside the core on both engines (3.6, lot 13, review of thread B, M4): copied from a source to a target state, a content the target keeps left as it is, a content neither keeps, or whose bytes are not those of its mark, refused with nothing written; erased by project and by mark only.

using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Milestones;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Milestones;

public sealed class AttachmentContentStoreTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Copied = new('1', 64);
    private static readonly string Shared = new('2', 64);
    private static readonly string Missing = new('3', 64);

    /// <summary>The mark of the bytes 1, 2, 3: a copy holds the bytes to their mark, the other gestures do not.</summary>
    private static readonly string Sound = Convert.ToHexStringLower(SHA256.HashData([1, 2, 3]));

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static async Task AddAsync(TestDatabase database, params AttachmentContentRow[] rows)
    {
        await using var context = database.Context();
        context.AddRange(rows);
        await context.SaveChangesAsync(Token);
    }

    private static async Task<Dictionary<string, byte[]>> ContentsAsync(TestDatabase database, Guid projectId)
    {
        await using var context = database.Context();
        return await context.Set<AttachmentContentRow>().AsNoTracking().Where(row => row.ProjectId == projectId)
            .ToDictionaryAsync(row => row.ContentSha256, row => row.Content, StringComparer.Ordinal, Token);
    }

    /// <summary>
    /// Point 3: the target receives the bytes of the source for each mark it does not keep yet; a mark it keeps already is
    /// left with its own bytes (an import that brought them first); the source is not touched.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_contents_are_copied_to_the_target_and_a_content_it_keeps_is_left(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (source, target) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(source.Project.Id, Sound, [1, 2, 3]), new AttachmentContentRow(source.Project.Id, Shared, [4, 5]),
            new AttachmentContentRow(target.Project.Id, Shared, [9]));
        var before = await ContentsAsync(database, source.Project.Id);

        await MilestoneBench.InUnitAsync(database, (store, token) => store.CopyAttachmentsAsync(source.Project.Id, target.Project.Id, [Sound, Shared, Sound], token));

        var copied = await ContentsAsync(database, target.Project.Id);
        Assert.Equal(new byte[] { 1, 2, 3 }, copied[Sound]);
        Assert.Equal(new byte[] { 9 }, copied[Shared]);
        Assert.Equal(before.OrderBy(pair => pair.Key, StringComparer.Ordinal), (await ContentsAsync(database, source.Project.Id)).OrderBy(pair => pair.Key, StringComparer.Ordinal));
    }

    /// <summary>A content that neither the source nor the target keeps is an error of its own: the whole unit goes back, nothing is copied.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_the_source_does_not_keep_refuses_the_whole_copy(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (source, target) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(source.Project.Id, Sound, [1, 2, 3]));
        var before = await ContentsAsync(database, target.Project.Id);

        await Assert.ThrowsAsync<AttachmentContentMissingException>(() => MilestoneBench.InUnitAsync(database,
            (store, token) => store.CopyAttachmentsAsync(source.Project.Id, target.Project.Id, [Sound, Missing], token)));

        Assert.Equal(before.Keys.Order(StringComparer.Ordinal), (await ContentsAsync(database, target.Project.Id)).Keys.Order(StringComparer.Ordinal));
    }

    /// <summary>A content whose bytes in the source are no longer those of its mark is an error of its own: the one copied before it goes back too.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_the_source_keeps_damaged_refuses_the_whole_copy(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (source, target) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(source.Project.Id, Sound, [1, 2, 3]), new AttachmentContentRow(source.Project.Id, Copied, [4, 5]));
        var before = await ContentsAsync(database, target.Project.Id);

        await Assert.ThrowsAsync<AttachmentContentDamagedException>(() => MilestoneBench.InUnitAsync(database,
            (store, token) => store.CopyAttachmentsAsync(source.Project.Id, target.Project.Id, [Sound, Copied], token)));

        Assert.Equal(before.Keys.Order(StringComparer.Ordinal), (await ContentsAsync(database, target.Project.Id)).Keys.Order(StringComparer.Ordinal));
    }

    /// <summary>Point 4: the erasure takes the marks named of the project named, none of another project, none of another mark.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_erasure_takes_the_marks_named_of_the_project_named_only(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(graph.Project.Id, Copied, [1]), new AttachmentContentRow(other.Project.Id, Copied, [1]));

        await MilestoneBench.InUnitAsync(database, (store, token) => store.EraseAttachmentsAsync(graph.Project.Id, [Copied, Missing], token));

        Assert.Equal(new[] { ProjectGraph.ContentMark }, (await ContentsAsync(database, graph.Project.Id)).Keys);
        Assert.Equal(new[] { ProjectGraph.ContentMark, Copied }, (await ContentsAsync(database, other.Project.Id)).Keys.Order(StringComparer.Ordinal));
    }

    /// <summary>The read of the export of a package 2.6 (task 13.21): the contents the project keeps among the marks named, each once, none of another project.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_read_gives_the_contents_the_project_keeps_among_the_marks_named(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(graph.Project.Id, Copied, [1, 2, 3]), new AttachmentContentRow(graph.Project.Id, Shared, [4, 5]),
            new AttachmentContentRow(other.Project.Id, Missing, [9]));

        IReadOnlyDictionary<string, byte[]> read;
        await using (var session = database.Session())
            read = await new MilestoneContentStore(session).ReadAttachmentsAsync(graph.Project.Id, [Copied, Missing, Copied], Token);
        IReadOnlyDictionary<string, byte[]> none;
        await using (var session = database.Session())
            none = await new MilestoneContentStore(session).ReadAttachmentsAsync(graph.Project.Id, [], Token);

        Assert.Equal(new[] { Copied }, read.Keys);
        Assert.Equal(new byte[] { 1, 2, 3 }, read[Copied]);
        Assert.Empty(none);
    }

    /// <summary>The writing of the import of a package 2.6 (task 13.21): each content beside the project named, a content it keeps already left as it is.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_addition_writes_the_contents_beside_the_project_and_leaves_a_content_it_keeps(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        await AddAsync(database, new AttachmentContentRow(graph.Project.Id, Shared, [9]));
        var before = await ContentsAsync(database, other.Project.Id);
        var contents = new Dictionary<string, byte[]>(StringComparer.Ordinal) { [Copied] = [1, 2, 3], [Shared] = [4, 5], [Missing] = [6] };

        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAttachmentsAsync(graph.Project.Id, contents, token));
        // A second time, as a package imported twice in the same project would: nothing changes, nothing is refused.
        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAttachmentsAsync(graph.Project.Id, contents, token));

        var kept = await ContentsAsync(database, graph.Project.Id);
        Assert.Equal(new byte[] { 1, 2, 3 }, kept[Copied]);
        Assert.Equal(new byte[] { 9 }, kept[Shared]);
        Assert.Equal(new byte[] { 6 }, kept[Missing]);
        Assert.Equal(before.Keys.Order(StringComparer.Ordinal), (await ContentsAsync(database, other.Project.Id)).Keys.Order(StringComparer.Ordinal));
        // The contents written are read back by the export.
        IReadOnlyDictionary<string, byte[]> read;
        await using (var session = database.Session())
            read = await new MilestoneContentStore(session).ReadAttachmentsAsync(graph.Project.Id, [Copied, Shared, Missing], Token);
        Assert.Equal(3, read.Count);
    }
}
