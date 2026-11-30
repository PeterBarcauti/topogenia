// MilestoneRoutesTests.cs
// The milestones of a project through the whole host (3.5, ADR 127, points 3, 4 and 9): a facilitator sets, renames and deletes, every member reads, the bounds refused with their codes even to two poses sent together, the audit without text, the origin of a target state never deleted.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Audit;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Packages;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Milestones;

public sealed class MilestoneRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    /// <summary>The real format, whose marks say <paramref name="bytes"/> for every content: a volume reached without writing megabytes.</summary>
    private sealed class MarksOf(long bytes) : IFrozenContents
    {
        private readonly FrozenContentFormat inner = new();

        public FrozenContent Freeze(FreezeRequest request) => inner.Freeze(request);

        public ContentMark Mark(FrozenContent content) => inner.Mark(content) with { Bytes = bytes };

        public IReadPackage Read(FrozenContent content, ContentMark mark) => inner.Read(content, mark);

        public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context) => inner.Thaw(content, mark, context);
    }

    private static void WithMarksOf(IServiceCollection services, long bytes)
    {
        services.RemoveAll<IFrozenContents>();
        services.AddSingleton<IFrozenContents>(new MarksOf(bytes));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_facilitator_sets_renames_and_deletes_and_every_member_reads(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await Sheets.StepSheets.StepAsync(project, 0);
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        using var stranger = project.Stranger;

        var set = (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = "Avant l’atelier", note = "Avant la revue." })).Ok();
        var milestone = Assert.Single(Of(set));
        Assert.Equal(("Avant l’atelier", "Avant la revue.", "milestone", 1), (milestone.GetProperty("name").GetString(), milestone.GetProperty("note").GetString(),
            milestone.GetProperty("kind").GetString(), VersionOf(milestone)));
        Assert.Equal(["id", "name", "note", "kind", "created_at", "created_by", "updated_at", "updated_by", "version", "content_bytes"],
            milestone.EnumerateObject().Select(property => property.Name));
        Assert.True(milestone.GetProperty("content_bytes").GetInt64() > 0);
        Assert.Equal((1, 30, milestone.GetProperty("content_bytes").GetInt64(), 104_857_600L), (set.GetProperty("count").GetInt32(), set.GetProperty("max").GetInt32(),
            set.GetProperty("content_bytes").GetInt64(), set.GetProperty("content_bytes_max").GetInt64()));
        Assert.Equal((false, JsonValueKind.Null, "not_a_target_state"), (set.GetProperty("before_after").GetProperty("offered").GetBoolean(),
            set.GetProperty("before_after").GetProperty("origin_id").ValueKind, set.GetProperty("before_after").GetProperty("reason").GetString()));
        foreach (var member in new[] { contributor, reader })
        {
            Assert.Equal(IdOf(milestone), IdOf(Assert.Single(Of((await member.GetAsync(MilestonesUrl(project.Id))).Ok()))));
            (await member.PostAsync(MilestonesUrl(project.Id), new { name = "Non" })).Refused(403, "ACCES_REFUSE");
            (await member.PutAsync(Milestone(project.Id, IdOf(milestone)), new { name = "Non" }, 1)).Refused(403, "ACCES_REFUSE");
            (await member.DeleteAsync(Milestone(project.Id, IdOf(milestone)), 1)).Refused(403, "ACCES_REFUSE");
        }
        (await stranger.GetAsync(MilestonesUrl(project.Id))).Refused(404, "INTROUVABLE");

        var renamed = Assert.Single(Of((await facilitator.PutAsync(Milestone(project.Id, IdOf(milestone)), new { name = "Avant", note = (string?)null }, 1)).Ok()));
        Assert.Equal(("Avant", JsonValueKind.Null, 2), (renamed.GetProperty("name").GetString(), renamed.GetProperty("note").ValueKind, VersionOf(renamed)));
        Assert.Equal(JsonValueKind.String, renamed.GetProperty("updated_at").ValueKind);
        var same = Assert.Single(Of((await facilitator.PutAsync(Milestone(project.Id, IdOf(milestone)), new { name = "Avant" }, 2)).Ok()));
        Assert.Equal(2, VersionOf(same));
        (await facilitator.PutAsync(Milestone(project.Id, Guid.NewGuid()), new { name = "Avant" }, 1)).Refused(404, "INTROUVABLE");
        Assert.Empty(Of((await facilitator.DeleteAsync(Milestone(project.Id, IdOf(milestone)), 2)).Ok()));
        (await facilitator.DeleteAsync(Milestone(project.Id, IdOf(milestone)), 2)).Refused(404, "INTROUVABLE");
        await AssertTheAuditNamesNoTextAsync(project);
    }

    /// <summary>
    /// The size of a frozen content tells a draft (the content freezes the drafts): a draft saved between two poses, the
    /// sizes are given to the facilitator and to the administrator only, each and in all, in the list, on the sides of a
    /// comparison and on the map of a side; a reader and a contributor read null there, the count and the bounds kept.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_sizes_of_the_contents_are_given_to_who_reads_the_drafts_alone(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await Sheets.StepSheets.StepAsync(project, 0);
        await ValidateAsync(project, step, "Passer la commande", 10);
        var first = IdOf(await SetAsync(project, "Avant"));
        using (var filler = project.Facilitator)
            await DraftAsync(filler, step, "Passer la commande en ligne, avec un texte bien plus long que le premier", 30);
        var second = IdOf(await SetAsync(project, "Apres"));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        using var contributor = project.Contributor;
        using var reader = project.Reader;

        foreach (var member in new[] { facilitator, admin })
        {
            var list = (await member.GetAsync(MilestonesUrl(project.Id))).Ok();
            var sizes = Of(list).Select(milestone => milestone.GetProperty("content_bytes").GetInt64()).ToArray();
            Assert.True(sizes[1] > sizes[0], $"the draft weighs nothing: {sizes[0]} then {sizes[1]}");
            Assert.Equal(sizes.Sum(), list.GetProperty("content_bytes").GetInt64());
            Assert.Equal(sizes, SidesOf((await member.GetAsync(Comparison(project.Id, first.ToString(), second.ToString()))).Ok())
                .Select(side => side.GetInt64()));
            Assert.Equal(sizes[0], MapSideOf((await member.GetAsync(StateMap(project.Id, first.ToString()))).Ok()).GetInt64());
        }
        foreach (var member in new[] { contributor, reader })
        {
            var list = (await member.GetAsync(MilestonesUrl(project.Id))).Ok();
            Assert.All(Of(list), milestone => Assert.Equal(JsonValueKind.Null, milestone.GetProperty("content_bytes").ValueKind));
            Assert.Equal((2, 30, JsonValueKind.Null, 104_857_600L), (list.GetProperty("count").GetInt32(), list.GetProperty("max").GetInt32(),
                list.GetProperty("content_bytes").ValueKind, list.GetProperty("content_bytes_max").GetInt64()));
            Assert.All(SidesOf((await member.GetAsync(Comparison(project.Id, first.ToString(), second.ToString()))).Ok()),
                side => Assert.Equal(JsonValueKind.Null, side.ValueKind));
            Assert.Equal(JsonValueKind.Null, MapSideOf((await member.GetAsync(StateMap(project.Id, second.ToString()))).Ok()).ValueKind);
        }
    }

    private static JsonElement[] SidesOf(JsonElement comparison) =>
        [.. new[] { "before", "after" }.Select(side => comparison.GetProperty(side).GetProperty("milestone").GetProperty("content_bytes"))];

    private static JsonElement MapSideOf(JsonElement map) => map.GetProperty("state").GetProperty("milestone").GetProperty("content_bytes");

    /// <summary>The pose, the renaming and the deletion are audited by identifiers and numbers alone: never the name nor the note.</summary>
    private static async Task AssertTheAuditNamesNoTextAsync(ApiProject project)
    {
        using var admin = project.Admin;
        foreach (var kindOf in new[] { AuditKinds.MilestoneSet, AuditKinds.MilestoneRenamed, AuditKinds.MilestoneDeleted })
        {
            var details = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={kindOf}")).Ok().EnumerateArray())
                .GetProperty("details").ToString();
            Assert.DoesNotContain("Avant", details, StringComparison.Ordinal);
            Assert.DoesNotContain("revue", details, StringComparison.Ordinal);
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_bounds_are_refused_with_their_codes(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        Assert.Equal("name", (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = " " })).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        var tooLong = (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = "A", note = new string('n', 1001) })).Refused(400, "TEXTE_TROP_LONG");
        Assert.Equal(("note", 1000), (tooLong.GetProperty("field").GetString(), tooLong.GetProperty("max").GetInt32()));
        await project.Host.WithServicesAsync(services => WithMarksOf(services, MilestoneRules.ContentBytesMax + 1), Logins.Facilitator, async variant =>
            Assert.Equal(104_857_600L, (await variant.PostAsync(MilestonesUrl(project.Id), new { name = "Trop gros" })).Refused(409, "JALONS_VOLUME")
                .GetProperty("max").GetInt64()));
        Assert.Empty(Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok()));

        for (var count = 1; count <= 30; count++)
            (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = $"Jalon {count}" })).Ok();
        Assert.Equal(30, (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = "Trente et unième" })).Refused(409, "JALONS_LIMITE")
            .GetProperty("max").GetInt32());
        Assert.Equal(30, Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok()).Length);
    }

    /// <summary>Two poses sent at the same instant at the edge of a bound: the lock of the project orders them, the second sees the first.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_poses_sent_together_never_pass_the_bounds(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        for (var count = 1; count <= 29; count++)
            (await facilitator.PostAsync(MilestonesUrl(project.Id), new { name = $"Jalon {count}" })).Ok();
        var replies = await Task.WhenAll(facilitator.PostAsync(MilestonesUrl(project.Id), new { name = "Trentième" }),
            admin.PostAsync(MilestonesUrl(project.Id), new { name = "Trentième aussi" }));
        Assert.Single(replies, reply => reply.Status == 200);
        Assert.Single(replies, reply => reply.Status == 409).Refused(409, "JALONS_LIMITE");
        Assert.Equal(30, Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok()).Length);

        var other = await ProjectAsync(kind);
        await other.Host.WithVariantAsync(services => WithMarksOf(services, (MilestoneRules.ContentBytesMax / 2) + 1), async clientOf =>
        {
            using var first = clientOf(Logins.Facilitator);
            using var second = clientOf(Logins.Admin);
            var both = await Task.WhenAll(first.PostAsync(MilestonesUrl(other.Id), new { name = "Moitié" }), second.PostAsync(MilestonesUrl(other.Id), new { name = "Moitié aussi" }));
            Assert.Single(both, reply => reply.Status == 200);
            Assert.Single(both, reply => reply.Status == 409).Refused(409, "JALONS_VOLUME");
        });
        using var reading = other.Facilitator;
        Assert.Single(Of((await reading.GetAsync(MilestonesUrl(other.Id))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_origin_is_refused_to_deletion(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await Sheets.StepSheets.StepAsync(project, 0);
        using var admin = project.Admin;
        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "État d’origine" }))
            .Ok(201).GetProperty("id").GetGuid();

        var list = (await admin.GetAsync(MilestonesUrl(target))).Ok();
        var origin = Assert.Single(Of(list));
        Assert.Equal(("origin", "État d’origine", JsonValueKind.Null), (origin.GetProperty("kind").GetString(), origin.GetProperty("name").GetString(),
            origin.GetProperty("note").ValueKind));
        Assert.Equal((true, IdOf(origin), JsonValueKind.Null), (list.GetProperty("before_after").GetProperty("offered").GetBoolean(),
            list.GetProperty("before_after").GetProperty("origin_id").GetGuid(), list.GetProperty("before_after").GetProperty("reason").ValueKind));
        Assert.Equal("kind", (await admin.DeleteAsync(Milestone(target, IdOf(origin)), VersionOf(origin))).Refused(400, "VALEUR_INVALIDE")
            .GetProperty("field").GetString());
        var renamed = Assert.Single(Of((await admin.PutAsync(Milestone(target, IdOf(origin)), new { name = "Avant" }, VersionOf(origin))).Ok()));
        Assert.Equal(("origin", "Avant"), (renamed.GetProperty("kind").GetString(), renamed.GetProperty("name").GetString()));
        var before = (await admin.GetAsync(Comparison(target, IdOf(origin).ToString(), "current"))).Ok();
        Assert.True(before.GetProperty("difference").GetProperty("is_empty").GetBoolean());
        Assert.Equal(("milestone", "origin"), (before.GetProperty("before").GetProperty("state").GetString(),
            before.GetProperty("before").GetProperty("milestone").GetProperty("kind").GetString()));
    }
}
