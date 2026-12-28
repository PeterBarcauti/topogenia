// PackageImportTests.Attachments.cs
// The import writes beside the new project the contents its attachments cite (3.6, lot 13, task 13.21), and nothing of what a refused package brought.

using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Exchange;

public sealed partial class PackageImportTests
{
    private sealed record ReadWithContents(IReadPackage Inner, IReadOnlyDictionary<string, byte[]> AttachmentContents) : IReadPackage
    {
        public string ProjectCode => Inner.ProjectCode;

        public bool WithPeople => Inner.WithPeople;

        public IReadOnlyList<string> Logins => Inner.Logins;

        public IReadOnlyList<PackageMember> Members => Inner.Members;

        public PackageCounts Counts => Inner.Counts;

        public string? BaselineProjectCode => Inner.BaselineProjectCode;
    }

    /// <summary>The package of <see cref="FakeImporter"/> with contents of attachments, and a header on its map for each mark cited.</summary>
    private sealed class AttachingImporter(IReadOnlyDictionary<string, byte[]> contents, params string[] cited) : IPackageImporter
    {
        public FakeImporter Inner { get; init; } = new();

        public IReadPackage Read(byte[] content) => new ReadWithContents(Inner.Read(content), contents);

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => Rebuild(package, plan).Records;

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan)
        {
            var rebuilt = Inner.Rebuild(((ReadWithContents)package).Inner, plan);
            var (project, map) = ((Project)rebuilt.Records[0], rebuilt.Records.OfType<ProcessMap>().Single());
            return rebuilt with
            {
                Records = [.. rebuilt.Records, .. cited.Select((mark, index) => new MapAttachment(plan.Context.NewId(), project.Id, map.Id, AttachmentKind.Photo,
                    $"photo-{index + 1}.png", AttachmentMediaType.Png, mark, 3, 640, 480, plan.Context.Now, plan.Context.ActorId, null, null, null, null, 1))],
            };
        }
    }

    private static readonly string FirstMark = new('a', 64);

    private static readonly string SecondMark = new('b', 64);

    private static readonly string ForeignMark = new('c', 64);

    /// <summary>A whole picture, and no more, as the import asks of every content (ADR 162, second revision): a PNG of a header, a data and an end, of the width given.</summary>
    private static byte[] Picture(byte width, params byte[] after) =>
    [
        0x89, .. "PNG\r\n"u8, 0x1A, 0x0A,
        0, 0, 0, 13, .. "IHDR"u8, 0, 0, 0, width, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 3, .. "IDAT"u8, 0x78, 0x9C, 0x01, 0, 0, 0, 0,
        0, 0, 0, 0, .. "IEND"u8, 0, 0, 0, 0,
        .. after,
    ];

    private static Dictionary<string, byte[]> ThreeContents() =>
        new(StringComparer.Ordinal) { [FirstMark] = Picture(1), [SecondMark] = Picture(2), [ForeignMark] = Picture(3) };

    [Fact]
    public async Task An_import_writes_beside_the_new_project_the_contents_its_attachments_cite_and_no_other()
    {
        var fixture = new UsersFixture();
        var import = new PackageImport(fixture.Runner, new AttachingImporter(ThreeContents(), FirstMark, SecondMark, FirstMark), new FrozenContentsDouble());
        fixture.ActingAs(fixture.Project.Admin);

        var imported = await import.ImportAsync([1], null, withMembers: true, Token);

        Assert.Equal(3, fixture.Database.All<MapAttachment>().Count(header => header.ProjectId == imported.Id));
        var read = await fixture.Milestones.ReadAttachmentsAsync(imported.Id, [FirstMark, SecondMark, ForeignMark], Token);
        Assert.Equal([FirstMark, SecondMark], read.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(Picture(1), read[FirstMark]);
        Assert.Equal(Picture(2), read[SecondMark]);
        // Nothing is written beside another project.
        Assert.All(fixture.Milestones.AttachmentBytes.Keys, key => Assert.Equal(imported.Id, key.ProjectId));
    }

    [Fact]
    public async Task A_refused_import_writes_no_content_and_a_package_without_attachments_none_either()
    {
        var fixture = new UsersFixture();
        var refused = new PackageImport(fixture.Runner, new AttachingImporter(ThreeContents(), FirstMark) { Inner = new FakeImporter { SameCell = true } }, new FrozenContentsDouble());
        var plain = new PackageImport(fixture.Runner, new AttachingImporter(new Dictionary<string, byte[]>()), new FrozenContentsDouble());
        fixture.ActingAs(fixture.Project.Admin);

        var sameCell = await Assert.ThrowsAsync<DomainException>(() => refused.ImportAsync([1], null, withMembers: true, Token));
        // Its pictures are whole: it is its structure that refuses it, once they are read.
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"structure"), (sameCell.Code, sameCell.Details["reason"]));
        Assert.Empty(fixture.Milestones.AttachmentBytes);

        await plain.ImportAsync([1], null, withMembers: true, Token);
        Assert.Empty(fixture.Milestones.AttachmentBytes);
    }

    /// <summary>A content no header cites is refused as the others: the package is refused whole, with the entry at fault, and writes nothing.</summary>
    [Fact]
    public async Task A_content_that_is_no_picture_or_carries_more_than_one_refuses_the_whole_package()
    {
        foreach (var (content, reason) in new (byte[], string)[] { ([1, 2, 3], "image"), (Picture(3, 7, 8, 9), "metadata") })
        {
            var fixture = new UsersFixture();
            var contents = new Dictionary<string, byte[]>(ThreeContents(), StringComparer.Ordinal) { [ForeignMark] = content };
            var import = new PackageImport(fixture.Runner, new AttachingImporter(contents, FirstMark), new FrozenContentsDouble());
            fixture.ActingAs(fixture.Project.Admin);
            var projects = fixture.Database.All<Project>().Count();

            var refusal = await Assert.ThrowsAsync<DomainException>(() => import.ImportAsync([1], null, withMembers: true, Token));

            Assert.Equal((ErrorCodes.InvalidPackage, reason, $"attachments/{ForeignMark}"), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
            Assert.Empty(fixture.Milestones.AttachmentBytes);
            Assert.Equal(projects, fixture.Database.All<Project>().Count());
        }
    }
}
