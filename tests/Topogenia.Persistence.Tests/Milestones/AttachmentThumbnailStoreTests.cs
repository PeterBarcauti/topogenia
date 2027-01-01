// AttachmentThumbnailStoreTests.cs
// The store of the thumbnails of the attachments on both engines (3.7, lot A, cadrage C8): a row written beside its content alone, in the place of the former, its weight counted from its bytes and never received beside them; bytes out of bounds refused with nothing written; read and told by project and by mark.

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Milestones;

public sealed class AttachmentThumbnailStoreTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static readonly string Kept = new('5', 64);
    private static readonly string Gone = new('6', 64);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A project that keeps a content under <see cref="Kept"/>, without a thumbnail, and none under <see cref="Gone"/>.</summary>
    private async Task<(TestDatabase Database, Guid ProjectId)> ProjectAsync(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        await using var context = database.Context();
        context.Add(new AttachmentContentRow(graph.Project.Id, Kept, [1, 2, 3]));
        await context.SaveChangesAsync(Token);
        return (database, graph.Project.Id);
    }

    private static async Task<bool> WriteAsync(TestDatabase database, Guid projectId, string mark, AttachmentThumbnail thumbnail)
    {
        await using var session = database.Session();
        var store = new AttachmentThumbnailStore(session);
        return await new UnitOfWork(session).RunAsync(token => store.WriteAsync(projectId, mark, thumbnail, token), Token);
    }

    private static async Task<AttachmentThumbnailRow?> RowAsync(TestDatabase database, Guid projectId, string mark)
    {
        await using var context = database.Context();
        return await context.Set<AttachmentThumbnailRow>().AsNoTracking().SingleOrDefaultAsync(row => row.ProjectId == projectId && row.ContentSha256 == mark, Token);
    }

    private static AttachmentThumbnail Thumbnail(int bytes, byte fill = 7) => new(AttachmentMediaType.Webp, 260, 195, [.. Enumerable.Repeat(fill, bytes)]);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_thumbnail_is_written_beside_its_content_alone_in_the_place_of_the_former_and_read_back(EngineKind kind)
    {
        var (database, project) = await ProjectAsync(kind);
        Assert.True(await WriteAsync(database, project, Kept, Thumbnail(40)));
        // Written again, another one: no conflict, the former row is replaced.
        var second = new AttachmentThumbnail(AttachmentMediaType.Jpeg, 520, 390, [9, 8, 7, 6, 5]);
        Assert.True(await WriteAsync(database, project, Kept, second));
        Assert.Equal((AttachmentMediaType.Jpeg, 5, 520, 390), await RowAsync(database, project, Kept) is { } row ? (row.MediaType, row.ContentBytes, row.WidthPx, row.HeightPx) : default);
        // A content the project does not keep has no thumbnail: nothing is written, and the base is not asked to refuse it.
        Assert.False(await WriteAsync(database, project, Gone, Thumbnail(40)));
        Assert.Null(await RowAsync(database, project, Gone));

        await using var session = database.Session();
        var store = new AttachmentThumbnailStore(session);
        var read = await store.ReadAsync(project, Kept, Token);
        Assert.Equal((second.MediaType, second.WidthPx, second.HeightPx), (read!.MediaType, read.WidthPx, read.HeightPx));
        Assert.Equal(second.Content, read.Content);
        Assert.Null(await store.ReadAsync(project, Gone, Token));
        Assert.Null(await store.ReadAsync(Guid.NewGuid(), Kept, Token));
        Assert.Equal([Kept], await store.KeptAsync(project, [Gone, Kept, Kept], Token));
        Assert.Empty(await store.KeptAsync(Guid.NewGuid(), [Kept], Token));
        // Outside a unit of work nothing is written.
        await Assert.ThrowsAsync<InvalidOperationException>(() => store.WriteAsync(project, Kept, Thumbnail(40), Token));
    }

    /// <summary>
    /// The guard of the base bounds the column `content_bytes`, not the bytes (review of the base, m1): the store counts
    /// the weight from the bytes themselves, in one place, and holds them to their bounds before it writes. The bound is
    /// written here as the cadrage says it (65 536), not read from the code under test.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_weight_of_a_thumbnail_is_the_length_of_its_bytes_and_bytes_out_of_bounds_write_nothing(EngineKind kind)
    {
        var (database, project) = await ProjectAsync(kind);
        foreach (var bytes in new[] { 1, 40, 65_536 })
        {
            Assert.True(await WriteAsync(database, project, Kept, Thumbnail(bytes)));
            var row = await RowAsync(database, project, Kept);
            Assert.Equal((bytes, bytes), (row!.ContentBytes, row.Content.Length));
        }
        Assert.True(await WriteAsync(database, project, Kept, Thumbnail(40, fill: 3)));

        // No bytes, or one too many: refused before the former thumbnail is erased, which stays whole.
        foreach (var bytes in new[] { 0, 65_537 })
        {
            var refused = await Assert.ThrowsAsync<DomainException>(() => WriteAsync(database, project, Kept, Thumbnail(bytes)));
            Assert.Equal((ErrorCodes.InvalidValue, AttachmentThumbnail.MediaTypeField), (refused.Code, refused.Details["field"]));
            var row = await RowAsync(database, project, Kept);
            Assert.Equal((40, (byte)3), (row!.ContentBytes, row.Content[0]));
        }
    }

    /// <summary>The row of the store is made in one place, which receives no weight: it cannot disagree with its bytes.</summary>
    [Fact]
    public void The_row_of_a_thumbnail_counts_its_weight_from_its_bytes()
    {
        var project = Guid.NewGuid();
        var row = AttachmentThumbnailRow.Of(project, Kept, new AttachmentThumbnail(AttachmentMediaType.Jpeg, 12, 8, [1, 2, 3, 4]));
        Assert.Equal((project, Kept, AttachmentMediaType.Jpeg, 4, 12, 8), (row.ProjectId, row.ContentSha256, row.MediaType, row.ContentBytes, row.WidthPx, row.HeightPx));
        Assert.Throws<DomainException>(() => AttachmentThumbnailRow.Of(project, Kept, Thumbnail(0)));
        Assert.Throws<DomainException>(() => AttachmentThumbnailRow.Of(project, Kept, Thumbnail(AttachmentThumbnailRow.ContentBytesMax + 1)));
        var factories = typeof(AttachmentThumbnailRow).GetMethods().Where(method => method.IsStatic && method.ReturnType == typeof(AttachmentThumbnailRow)).ToList();
        Assert.DoesNotContain(Assert.Single(factories).GetParameters(), parameter => parameter.ParameterType == typeof(int));
    }
}
