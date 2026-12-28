// SnapshotRoleRoutesTests.cs
// The photos of the indicators read by the role alone through the whole host on both databases (3.6, ADR 155, point 7): beside the reading by the person, which the panel keeps, the indicators now and the comparison of each photo and of the reference by the role; a photo still taken with the sight of the facilitator.

using System.Text.Json;
using Topogenia.Domain.ValueStreams;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Projects;

public sealed class SnapshotRoleRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The three members every reading is made by, in this order.</summary>
    private static readonly string[] Members = [Logins.Facilitator, Logins.Contributor, Logins.Reader];

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    /// <summary>
    /// A project whose main path runs from a start, of a volume of 120 cases a month, through « Commander » to an end; the
    /// contributor holds the lane, and the sheet of the step is validated at 10 minutes. Returns the project and the step.
    /// </summary>
    private async Task<(ApiProject Project, Guid Step)> ValidatedAsync(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var start = await project.AddStepAsync(0, "Demande reçue", type: "start");
        var step = (await project.AddStepAsync(1, "Commander")).Id;
        var end = await project.AddStepAsync(2, "Commande close", type: "end");
        await project.AddFlowAsync(start.Id, step);
        await project.AddFlowAsync(step, end.Id);
        using (var facilitator = project.Facilitator)
        {
            var version = StructureCalls.StepOf(await project.MapAsync(), start.Id).GetProperty("version").GetInt32();
            (await facilitator.PatchAsync($"/api/steps/{start.Id}", new { volume = new { quantity = 120, period = "month" } }, version)).Ok();
        }
        await StepSheets.MakeContributorActorAsync(project);
        await MilestoneCalls.ValidateAsync(project, step, "Passer la commande", 10);
        return (project, step);
    }

    /// <summary>The draft of the contributor, 30 minutes, never validated.</summary>
    private static async Task DraftAsync(ApiProject project, Guid step)
    {
        using var contributor = project.Contributor;
        await MilestoneCalls.DraftAsync(contributor, step, "Commander en ligne", 30);
    }

    private static async Task TakeAsync(ApiProject project, Guid projectId, string label)
    {
        using var facilitator = project.Facilitator;
        (await facilitator.PostAsync($"/api/projects/{projectId}/snapshots", new { label })).Ok();
    }

    /// <summary>The photos of a project read by the facilitator, the contributor and the reader, in this order.</summary>
    private static async Task<List<JsonElement>> ReadAsync(ApiHost host, Guid projectId)
    {
        var replies = new List<JsonElement>();
        foreach (var login in Members)
        {
            using var client = host.As(login);
            replies.Add((await client.GetAsync($"/api/projects/{projectId}/snapshots")).Ok());
        }
        return replies;
    }

    private static double Minutes(JsonElement indicators) => indicators.GetProperty("work_minutes").GetDouble();

    /// <summary>The gap of the work minutes in a comparison, as (before, after).</summary>
    private static (double Before, double After) MinutesOf(JsonElement changes)
    {
        var gap = changes.EnumerateArray().Single(change => change.GetProperty("indicator").GetString() == "work_minutes");
        return (gap.GetProperty("before").GetDouble(), gap.GetProperty("after").GetDouble());
    }

    /// <summary>
    /// The contributor who holds the lane reads his draft by person, as the panel of the 3.5 shows it, and by the role alone
    /// the validated version, as any other contributor and the comparison read it; for the facilitator and the reader both
    /// readings are equal.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_with_a_draft_reads_by_role_the_figures_of_another_contributor_and_the_panel_keeps_his_own(EngineKind kind)
    {
        var (project, step) = await ValidatedAsync(kind);
        await DraftAsync(project, step);

        var replies = await ReadAsync(project.Host, project.Id);

        Assert.Equal([(30d, 30d), (30d, 10d), (10d, 10d)],
            replies.Select(view => (Minutes(view.GetProperty("current")), Minutes(view.GetProperty("current_by_role")))));
        foreach (var view in new[] { replies[0], replies[2] })
            Assert.Equal(view.GetProperty("current").ToString(), view.GetProperty("current_by_role").ToString());
        using var contributor = project.Contributor;
        var compared = (await contributor.GetAsync(MilestoneCalls.Comparison(project.Id, "current", "current"))).Ok();
        var byRole = replies[1].GetProperty("current_by_role");
        Assert.All(compared.GetProperty("indicators").EnumerateArray(), gap =>
            Assert.Equal(gap.GetProperty("after").GetRawText(), byRole.GetProperty(gap.GetProperty("indicator").GetString()!).GetRawText()));
    }

    /// <summary>
    /// A target state, its reference and a photo taken in it, then the draft of the contributor: each photo and the reference
    /// carry their comparison with the indicators now read by the role, twelve gaps in the order of the core; for the
    /// contributor it differs from the comparison by person, for the facilitator and the reader it does not.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Each_photo_and_the_reference_carry_their_changes_by_role(EngineKind kind)
    {
        var (source, _) = await ValidatedAsync(kind);
        using var admin = source.Admin;
        var created = (await admin.PostAsync($"/api/projects/{source.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "État actuel" })).Ok(201);
        var target = created.GetProperty("id").GetGuid();
        await TakeAsync(source, target, "Atelier");
        var step = (await admin.GetAsync($"/api/maps/{created.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map").GetProperty("steps").EnumerateArray()
            .Single(candidate => candidate.GetProperty("label").GetString() == "Commander").GetProperty("id").GetGuid();
        using (var contributor = source.Contributor)
            await MilestoneCalls.DraftAsync(contributor, step, "Commander en ligne", 30);

        var replies = await ReadAsync(source.Host, target);

        foreach (var (view, index) in replies.Select((view, index) => (view, index)))
        {
            var byRole = view.GetProperty("current_by_role");
            JsonElement[] photos = [view.GetProperty("baseline"), Assert.Single(view.GetProperty("photos").EnumerateArray())];
            foreach (var photo in photos)
            {
                var changes = photo.GetProperty("changes_by_role");
                Assert.Equal(IndicatorComparison.Indicators.Select(indicator => indicator.Code), changes.EnumerateArray().Select(change => change.GetProperty("indicator").GetString()));
                Assert.All(changes.EnumerateArray(), change =>
                {
                    var code = change.GetProperty("indicator").GetString()!;
                    Assert.Equal(photo.GetProperty("indicators").GetProperty(code).GetRawText(), change.GetProperty("before").GetRawText());
                    Assert.Equal(byRole.GetProperty(code).GetRawText(), change.GetProperty("after").GetRawText());
                });
                Assert.Equal(index == 1, changes.ToString() != photo.GetProperty("changes").ToString());
                Assert.Equal(index == 0 ? (10d, 30d) : (10d, 10d), MinutesOf(changes));
            }
        }
    }

    /// <summary>
    /// The facilitator takes a photo while the contributor holds a draft: the photo keeps the sight of the facilitator, the
    /// draft counted, for every member who reads it; by the role, the contributor and the reader see it moved since.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_photo_taken_keeps_the_figures_of_the_facilitator(EngineKind kind)
    {
        var (project, step) = await ValidatedAsync(kind);
        await DraftAsync(project, step);
        await TakeAsync(project, project.Id, "Atelier");

        var photos = (await ReadAsync(project.Host, project.Id)).Select(view => Assert.Single(view.GetProperty("photos").EnumerateArray())).ToList();

        Assert.Single(photos.Select(photo => photo.GetProperty("indicators").ToString()).Distinct(StringComparer.Ordinal));
        Assert.Equal(30d, Minutes(photos[0].GetProperty("indicators")));
        Assert.Equal([(30d, 30d), (30d, 10d), (30d, 10d)], photos.Select(photo => MinutesOf(photo.GetProperty("changes_by_role"))));
        Assert.Equal([(30d, 30d), (30d, 30d), (30d, 10d)], photos.Select(photo => MinutesOf(photo.GetProperty("changes"))));
    }
}
