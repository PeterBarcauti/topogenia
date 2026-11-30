// MilestoneContentStoreTests.cs
// The frozen contents of the milestones on both engines (3.5, ADR 127): one row per document given back byte for byte, only the milestones that have rows, erased by milestone, written in a unit only and never updated.

using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Milestones;

/// <summary>What the tests of the milestones need: a header written beside a graph, a frozen content, a unit of the store, the commands sent.</summary>
internal static class MilestoneBench
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The header of a milestone of the graph, written in one save; its mark has the shape of a mark (the store never reads it).</summary>
    public static async Task<Milestone> HeaderAsync(TestDatabase database, ProjectGraph graph, int minute, MilestoneKind kind = MilestoneKind.Milestone)
    {
        var header = new Milestone(Guid.CreateVersion7(), graph.Project.Id, $"Jalon {minute}", "Note", kind, new string('a', 64), 120, graph.At(minute),
            graph.Owner.Id, null, null, 1);
        await using var context = database.Context();
        context.Add(header);
        await context.SaveChangesAsync(Token);
        return header;
    }

    /// <summary>A frozen content of three documents, each the canonical text of an entry with its final line feed.</summary>
    public static FrozenContent Content(string tag) => new("2.5",
    [
        new PackageText("project.json", $$"""{"code":"{{tag}}","name":"Clôture"}""" + "\n"),
        new PackageText("maps.json", """{"maps":[{"name":"Étape"}]}""" + "\n"),
        new PackageText("sheets.json", """{"sheets":[]}""" + "\n"),
    ]);

    /// <summary>One unit of work of the store, as a request runs it.</summary>
    public static async Task InUnitAsync(TestDatabase database, Func<MilestoneContentStore, CancellationToken, Task> work, params IInterceptor[] interceptors)
    {
        await using var session = database.Session(null, interceptors);
        var unit = new UnitOfWork(session);
        var store = new MilestoneContentStore(session);
        await unit.RunAsync(async token =>
        {
            await work(store, token);
            return true;
        }, Token);
    }

    public static async Task<FrozenContent?> ReadAsync(TestDatabase database, Guid milestoneId)
    {
        await using var session = database.Session();
        return await new MilestoneContentStore(session).ReadAsync(milestoneId, Token);
    }

    public static async Task<IReadOnlyDictionary<Guid, FrozenContent>> OfAsync(TestDatabase database, params Guid[] milestoneIds)
    {
        await using var session = database.Session();
        return await new MilestoneContentStore(session).OfMilestonesAsync(milestoneIds, Token);
    }

    /// <summary>The documents in the order of their paths: the store gives them in whatever order it reads them.</summary>
    public static IReadOnlyList<PackageText> Sorted(FrozenContent content) => [.. content.Documents.OrderBy(document => document.Path, StringComparer.Ordinal)];
}

public sealed class MilestoneContentStoreTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// The exact text of each document comes back: a character beyond the basic plane (a surrogate pair), letters outside
    /// ASCII, a tabulation and the final line feed; their UTF-8 bytes are the size the mark names.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_documents_of_a_milestone_come_back_byte_for_byte(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        var header = await MilestoneBench.HeaderAsync(database, graph, 10);
        var content = MilestoneBench.Content("PRJ") with
        {
            Documents =
            [
                .. MilestoneBench.Content("PRJ").Documents,
                new PackageText("painpoints.json", "{\"text\":\"Retard \uD83D\uDE80 d’envoi\\tcréé\"}\n"),
            ],
        };

        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(header.Id, content, token));

        var read = await MilestoneBench.ReadAsync(database, header.Id);
        Assert.Equal("2.5", read!.FormatVersion);
        Assert.Equal(MilestoneBench.Sorted(content), MilestoneBench.Sorted(read));
        foreach (var document in read.Documents)
            Assert.EndsWith("\n", document.Content, StringComparison.Ordinal);
        Assert.Equal(content.Documents.Sum(document => (long)Encoding.UTF8.GetByteCount(document.Content)),
            read.Documents.Sum(document => (long)Encoding.UTF8.GetByteCount(document.Content)));
        Assert.Equal(MilestoneBench.Sorted(content), MilestoneBench.Sorted((await MilestoneBench.OfAsync(database, header.Id))[header.Id]));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Only_complete_pairs_are_given_for_an_export(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        var kept = await MilestoneBench.HeaderAsync(database, graph, 10);
        var bare = await MilestoneBench.HeaderAsync(database, graph, 11);
        await MilestoneBench.InUnitAsync(database, (store, token) =>
            store.AddAsync(new Dictionary<Guid, FrozenContent> { [kept.Id] = MilestoneBench.Content("A") }, token));

        var found = await MilestoneBench.OfAsync(database, kept.Id, bare.Id, Guid.CreateVersion7());

        Assert.Equal([kept.Id], found.Keys);
        Assert.Null(await MilestoneBench.ReadAsync(database, bare.Id));
        Assert.Empty(await MilestoneBench.OfAsync(database));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Erasing_removes_the_documents_of_the_milestones_named_only(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, other) = (await PurgeBench.GraphAsync(database), await PurgeBench.GraphAsync(database));
        var first = await MilestoneBench.HeaderAsync(database, graph, 10);
        var second = await MilestoneBench.HeaderAsync(database, graph, 11);
        var elsewhere = await MilestoneBench.HeaderAsync(database, other, 10);
        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(new Dictionary<Guid, FrozenContent>
        {
            [first.Id] = MilestoneBench.Content("A"), [second.Id] = MilestoneBench.Content("B"), [elsewhere.Id] = MilestoneBench.Content("C"),
        }, token));

        await MilestoneBench.InUnitAsync(database, (store, token) => store.EraseAsync([first.Id, Guid.CreateVersion7()], token));

        Assert.Equal(new[] { second.Id, elsewhere.Id }.Order(), (await MilestoneBench.OfAsync(database, first.Id, second.Id, elsewhere.Id)).Keys.Order());
        await using var session = database.Session();
        await Assert.ThrowsAsync<InvalidOperationException>(() => new MilestoneContentStore(session).EraseAsync([second.Id], Token));
        await Assert.ThrowsAsync<InvalidOperationException>(() => new MilestoneContentStore(session).AddAsync(first.Id, MilestoneBench.Content("A"), Token));
        Assert.NotNull(await MilestoneBench.ReadAsync(database, second.Id));
    }

    /// <summary>
    /// A document already kept is refused, never replaced; a row without its header is refused by the foreign key; no
    /// statement of the store is an update. Rows of two versions of the format are a fault of the database.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_document_is_never_updated(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = await PurgeBench.GraphAsync(database);
        var header = await MilestoneBench.HeaderAsync(database, graph, 10);
        var (log, touches) = (new CommandLog(), new EntityTouches());
        IInterceptor[] seen = [log, touches];
        await MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(header.Id, MilestoneBench.Content("A"), token), seen);

        var again = await Assert.ThrowsAsync<DomainException>(() =>
            MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(header.Id, MilestoneBench.Content("B"), token), seen));
        var orphan = await Assert.ThrowsAsync<DomainException>(() =>
            MilestoneBench.InUnitAsync(database, (store, token) => store.AddAsync(Guid.CreateVersion7(), MilestoneBench.Content("C"), token), seen));
        var erasing = new CommandLog();
        await MilestoneBench.InUnitAsync(database, (store, token) => store.EraseAsync([header.Id], token), erasing);

        Assert.Equal(ErrorCodes.UniqueConflict, again.Code);
        Assert.Equal(ErrorCodes.IntegrityConflict, orphan.Code);
        // No update of a document: the writings are saves that add rows and modify none, with no statement by condition
        // (the units lock no project); the erasure is one statement by condition, which leaves no row of the milestone.
        Assert.Equal(0, touches.SavedOf<MilestoneDocument>(EntityState.Modified));
        Assert.NotEqual(0, touches.SavedOf<MilestoneDocument>(EntityState.Added));
        Assert.All(log.Commands, source => Assert.Contains(source, new[] { CommandSource.LinqQuery, CommandSource.SaveChanges }));
        Assert.Single(erasing.Commands, source => source is not CommandSource.LinqQuery and not CommandSource.SaveChanges);
        Assert.Null(await MilestoneBench.ReadAsync(database, header.Id));

        await using (var context = database.Context())
        {
            context.AddRange(new MilestoneDocument(header.Id, "project.json", "2.5", "{}\n"), new MilestoneDocument(header.Id, "maps.json", "2.4", "{}\n"));
            await context.SaveChangesAsync(Token);
        }
        await Assert.ThrowsAsync<InvalidOperationException>(() => MilestoneBench.ReadAsync(database, header.Id));
    }
}
