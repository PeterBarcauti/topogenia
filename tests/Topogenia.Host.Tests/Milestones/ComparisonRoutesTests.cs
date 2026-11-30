// ComparisonRoutesTests.cs
// The comparison of two states and the map of one state through the whole host (3.5, ADR 127, points 5 to 7 and 10): every role compares by its own role alone, no draft reaches who does not read it, a frozen side read-only and found by the number of its step, the unknown and the unreadable refused, a forged milestone refused at the import.

using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Interchange.Packages;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Milestones;

public sealed class ComparisonRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    /// <summary>
    /// A project whose main path runs from a start, of a volume of 120 cases a month, through one step to an end; the
    /// sheet of the step is validated at 10 minutes, frozen as a milestone, then drafted at 30 minutes, never validated:
    /// by the facilitator, or by the contributor made actor of its lane.
    /// </summary>
    private async Task<(ApiProject Project, Guid Step, string Milestone)> DraftedAsync(EngineKind kind, bool byContributor = false)
    {
        var project = await ProjectAsync(kind);
        var start = await project.AddStepAsync(0, "Demande reçue", type: "start");
        var step = (await project.AddStepAsync(1, Label)).Id;
        var end = await project.AddStepAsync(2, "Commande close", type: "end");
        await project.AddFlowAsync(start.Id, step);
        await project.AddFlowAsync(step, end.Id);
        using (var facilitator = project.Facilitator)
        {
            var version = StructureCalls.StepOf(await project.MapAsync(), start.Id).GetProperty("version").GetInt32();
            (await facilitator.PatchAsync($"/api/steps/{start.Id}", new { volume = new { quantity = 120, period = "month" } }, version)).Ok();
        }
        if (byContributor)
            await StepSheets.MakeContributorActorAsync(project);
        await ValidateAsync(project, step, "Passer la commande", 10);
        var milestone = IdOf(await SetAsync(project, "Avant l’atelier")).ToString();
        using var filler = byContributor ? project.Contributor : project.Facilitator;
        await DraftAsync(filler, step, "Commander en ligne", 30);
        return (project, step, milestone);
    }

    /// <summary>What a role that does not read the draft receives: nothing of it, neither a line, a count, the emptiness nor an indicator.</summary>
    private static void AssertNothingOfTheDraft(JsonElement compared, string role)
    {
        Assert.Equal((role, "validated"), (compared.GetProperty("role").GetString(), compared.GetProperty("sheets").GetString()));
        var difference = compared.GetProperty("difference");
        Assert.True(difference.GetProperty("is_empty").GetBoolean(), role);
        Assert.Equal((0, 0, false), (difference.GetProperty("changes").GetArrayLength(), difference.GetProperty("counts").GetArrayLength(),
            difference.GetProperty("truncated").GetBoolean()));
        Assert.Equal(12, compared.GetProperty("indicators").GetArrayLength());
        Assert.All(compared.GetProperty("indicators").EnumerateArray(), gap => Assert.True(gap.GetProperty("gain").ValueKind == JsonValueKind.Null
            || gap.GetProperty("gain").GetDouble() == 0, $"{role}: {gap.GetProperty("indicator").GetString()}"));
    }

    /// <summary>The label of the step whose sheet is drafted.</summary>
    private const string Label = "Commander";

    /// <summary>The summary of the sheet that the view of a side shows on the step drafted.</summary>
    private static JsonElement SheetOf(JsonElement map) =>
        map.GetProperty("view").GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == Label).GetProperty("sheet");

    private static string SummaryOf(JsonElement map) => SheetOf(map).ToString();

    /// <summary>The indicators of a comparison whose gain is known and not zero.</summary>
    private static string[] Moved(JsonElement compared) =>
        [.. compared.GetProperty("indicators").EnumerateArray().Where(gap => gap.GetProperty("gain") is { ValueKind: JsonValueKind.Number } gain && gain.GetDouble() != 0)
            .Select(gap => gap.GetProperty("indicator").GetString()!)];

    /// <summary>The indicators of a comparison as a text, for comparing two of them whole.</summary>
    private static string IndicatorsOf(JsonElement compared) => compared.GetProperty("indicators").ToString();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_compares_and_sees_validated_versions_only(EngineKind kind)
    {
        var (project, _, milestone) = await DraftedAsync(kind);
        using var reader = project.Reader;
        using var contributor = project.Contributor;

        var compared = (await reader.GetAsync(Comparison(project.Id, milestone, "current"))).Ok();
        AssertNothingOfTheDraft(compared, "reader");
        Assert.Equal(IndicatorsOf((await reader.GetAsync(Comparison(project.Id, milestone, milestone))).Ok()), IndicatorsOf(compared));
        Assert.Equal(("milestone", "current"), (compared.GetProperty("before").GetProperty("state").GetString(), compared.GetProperty("after").GetProperty("state").GetString()));
        Assert.Equal((project.Code, "fr", JsonValueKind.Null), (compared.GetProperty("after").GetProperty("project_code").GetString(),
            compared.GetProperty("after").GetProperty("source_language").GetString(), compared.GetProperty("after").GetProperty("milestone").ValueKind));
        Assert.Equal(milestone, compared.GetProperty("before").GetProperty("milestone").GetProperty("id").GetString());
        // A contributor who does not fill the step learns no more than the reader.
        AssertNothingOfTheDraft((await contributor.GetAsync(Comparison(project.Id, milestone, "current"))).Ok(), "contributor");
        AssertNothingOfTheDraft((await reader.GetAsync(Comparison(project.Id, "current", milestone))).Ok(), "reader");
        var frozen = SummaryOf((await reader.GetAsync(StateMap(project.Id, milestone))).Ok());
        Assert.Equal(frozen, SummaryOf((await reader.GetAsync(StateMap(project.Id, "current"))).Ok()));
        Assert.Equal(frozen, SummaryOf((await contributor.GetAsync(StateMap(project.Id, "current"))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_facilitator_compares_drafts(EngineKind kind)
    {
        var (project, _, milestone) = await DraftedAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        foreach (var caller in new[] { facilitator, admin })
        {
            var compared = (await caller.GetAsync(Comparison(project.Id, milestone, "current"))).Ok();
            Assert.Equal(("facilitator", "drafts"), (compared.GetProperty("role").GetString(), compared.GetProperty("sheets").GetString()));
            var sheet = Assert.Single(Changes(compared, "sheet"));
            Assert.Equal("changed", sheet.GetProperty("nature").GetString());
            Assert.Equal(["purpose", "duration_minutes"], sheet.GetProperty("fields").EnumerateArray().Select(field => field.GetString()));
            Assert.False(compared.GetProperty("difference").GetProperty("is_empty").GetBoolean());
            Assert.NotEmpty(Moved(compared));
        }
        var without = (await facilitator.GetAsync(Comparison(project.Id, milestone, "current", "false"))).Ok();
        Assert.Equal(JsonValueKind.Null, without.GetProperty("indicators").ValueKind);
        Assert.Single(Changes(without, "sheet"));
        Assert.NotEqual(SummaryOf((await facilitator.GetAsync(StateMap(project.Id, milestone))).Ok()),
            SummaryOf((await facilitator.GetAsync(StateMap(project.Id, "current"))).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_does_not_see_his_draft_in_the_comparison(EngineKind kind)
    {
        var (project, step, milestone) = await DraftedAsync(kind, byContributor: true);
        using var contributor = project.Contributor;

        var compared = (await contributor.GetAsync(Comparison(project.Id, milestone, "current"))).Ok();
        AssertNothingOfTheDraft(compared, "contributor");
        Assert.Equal(IndicatorsOf((await contributor.GetAsync(Comparison(project.Id, milestone, milestone))).Ok()), IndicatorsOf(compared));
        var current = (await contributor.GetAsync(StateMap(project.Id, "current"))).Ok();
        var frozen = (await contributor.GetAsync(StateMap(project.Id, milestone))).Ok();

        Assert.Equal(SummaryOf(frozen), SummaryOf(current));
        Assert.False(SheetOf(current).GetProperty("can_fill").GetBoolean());
        Assert.Equal((false, "contributor"), (current.GetProperty("view").GetProperty("rights").GetProperty("structure").GetBoolean(),
            current.GetProperty("view").GetProperty("rights").GetProperty("role").GetString()));
        // His own sheet, read by its route, still shows him his draft: only the comparison keeps to the validated versions.
        Assert.Equal("Commander en ligne", StepSheets.PurposeOf((await contributor.GetAsync($"/api/steps/{step}/sheet")).Ok()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_map_of_a_frozen_side_is_read_only_and_found_by_its_reference(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var row = await Dissolutions.DetailedRow.CreateAsync(project, "Bon de commande");
        var milestone = IdOf(await SetAsync(project, "Avant")).ToString();
        using var reader = project.Reader;
        var live = await project.MapAsync();
        var macro = live.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("id").GetGuid() == row.Macro);
        var number = int.Parse(macro.GetProperty("code").GetString()![^3..], CultureInfo.InvariantCulture);

        var first = (await reader.GetAsync(StateMap(project.Id, milestone))).Ok();
        var second = (await reader.GetAsync(StateMap(project.Id, milestone))).Ok();
        var detail = (await reader.GetAsync(StateMap(project.Id, milestone, number))).Ok();

        Assert.Equal(["state", "map", "view", "presentation_comments", "flow_presentation_comments"], first.EnumerateObject().Select(property => property.Name));
        Assert.Equal(("milestone", JsonValueKind.Null), (first.GetProperty("state").GetProperty("state").GetString(), first.GetProperty("map").GetProperty("parent_step").ValueKind));
        Assert.Equal((false, "reader"), (first.GetProperty("view").GetProperty("rights").GetProperty("structure").GetBoolean(),
            first.GetProperty("view").GetProperty("rights").GetProperty("role").GetString()));
        Assert.Equal(live.GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("code").GetString()).Order(),
            first.GetProperty("view").GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("code").GetString()).Order());
        Assert.NotEqual(first.GetProperty("view").GetProperty("id").GetGuid(), second.GetProperty("view").GetProperty("id").GetGuid());
        Assert.NotEqual(project.RootMapId, first.GetProperty("view").GetProperty("id").GetGuid());
        Assert.Equal(number, detail.GetProperty("map").GetProperty("parent_step").GetInt32());
        Assert.NotEqual(row.SubMap, detail.GetProperty("view").GetProperty("id").GetGuid());
        Assert.Equal((await project.MapAsync(row.SubMap)).GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("code").GetString()).Order(),
            detail.GetProperty("view").GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("code").GetString()).Order());
        var current = (await reader.GetAsync(StateMap(project.Id, "current", number))).Ok();
        Assert.Equal((row.SubMap, false), (current.GetProperty("view").GetProperty("id").GetGuid(), current.GetProperty("view").GetProperty("rights").GetProperty("structure").GetBoolean()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_unknown_state_or_map_is_not_found(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var milestone = IdOf(await SetAsync(project, "Avant")).ToString();
        var other = await ProjectAsync(kind);
        var foreign = IdOf(await SetAsync(other, "Ailleurs")).ToString();
        using var reader = project.Reader;
        using var stranger = project.Stranger;

        (await reader.GetAsync(Comparison(project.Id, Guid.NewGuid().ToString(), "current"))).Refused(404, "INTROUVABLE");
        (await reader.GetAsync(Comparison(project.Id, foreign, "current"))).Refused(404, "INTROUVABLE");
        (await reader.GetAsync(StateMap(project.Id, foreign))).Refused(404, "INTROUVABLE");
        (await reader.GetAsync(StateMap(project.Id, milestone, 99))).Refused(404, "INTROUVABLE");
        (await stranger.GetAsync(Comparison(project.Id, milestone, "current"))).Refused(404, "INTROUVABLE");
        Assert.Equal("before", (await reader.GetAsync($"/api/projects/{project.Id}/comparison?after=current")).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        Assert.Equal("after", (await reader.GetAsync(Comparison(project.Id, milestone, "maintenant"))).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("indicators", (await reader.GetAsync(Comparison(project.Id, milestone, "current", "oui"))).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("state", (await reader.GetAsync($"/api/projects/{project.Id}/comparison/map")).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        Assert.Equal("parent_step", (await reader.GetAsync($"/api/projects/{project.Id}/comparison/map?state=current&parent_step=x")).Refused(400, "VALEUR_INVALIDE")
            .GetProperty("field").GetString());
    }

    /// <summary>The real format, whose freeze forges a validated version of a sheet that is no sheet, its mark made on the forged text.</summary>
    private sealed class ForgingFreeze : IFrozenContents
    {
        private readonly FrozenContentFormat inner = new();

        public FrozenContent Freeze(FreezeRequest request)
        {
            var frozen = inner.Freeze(request);
            return frozen with { Documents = [.. frozen.Documents.Select(WithAVersionThatIsNoSheet)] };
        }

        public ContentMark Mark(FrozenContent content) => inner.Mark(content);

        public IReadPackage Read(FrozenContent content, ContentMark mark) => inner.Read(content, mark);

        public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context) => inner.Thaw(content, mark, context);
    }

    /// <summary>
    /// A kept content whose rows are gone, whose text no longer gives the mark of its header, or whose mark is right on a
    /// validated version that is no sheet: JALON_ILLISIBLE with the milestone named, never an internal error, on the
    /// comparison both ways, on the map of its side and on the opening as a new project; the other milestones stay usable.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_damaged_content_is_unreadable_on_the_comparison_the_map_and_the_opening(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        await ValidateAsync(project, step, "Passer la commande", 10);
        var sound = IdOf(await SetAsync(project, "Sain")).ToString();
        var erased = IdOf(await SetAsync(project, "Effacé"));
        var altered = IdOf(await SetAsync(project, "Altéré"));
        await DamageAsync(project.Host, erased, null);
        await DamageAsync(project.Host, altered, document => document with { Content = " " + document.Content });
        Guid forged = default;
        await project.Host.WithServicesAsync(services =>
        {
            services.RemoveAll<IFrozenContents>();
            services.AddSingleton<IFrozenContents>(new ForgingFreeze());
        }, Logins.Facilitator, async variant => forged = IdOf(Of((await variant.PostAsync(MilestonesUrl(project.Id), new { name = "Forgé" })).Ok())[^1]));
        using var reader = project.Reader;
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        foreach (var damaged in new[] { erased, altered, forged })
        {
            var id = damaged.ToString();
            foreach (var caller in new[] { reader, facilitator })
            {
                AssertUnreadable(await caller.GetAsync(Comparison(project.Id, id, "current")), damaged);
                AssertUnreadable(await caller.GetAsync(Comparison(project.Id, sound, id)), damaged);
                AssertUnreadable(await caller.GetAsync(StateMap(project.Id, id)), damaged);
            }
            AssertUnreadable(await admin.PostAsync(Open(project.Id, damaged), new { code = ApiProject.NewCode() }), damaged);
        }
        Assert.True((await reader.GetAsync(Comparison(project.Id, sound, "current"))).Ok().GetProperty("difference").GetProperty("is_empty").GetBoolean());
        (await reader.GetAsync(StateMap(project.Id, sound))).Ok();
        (await admin.PostAsync(Open(project.Id, Guid.Parse(sound)), new { code = ApiProject.NewCode() })).Ok(201);
    }

    /// <summary>
    /// A package whose milestones.json carries a milestone whose mark is right and one validated version of a sheet of
    /// its content is no sheet (posed by the forging format, exported as it is kept): its preview, which thaws each
    /// milestone as the import does (lot 12, C10), its import and the replacement refuse it whole, naming the milestone, and
    /// write nothing.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_forged_package_is_refused_whole_naming_its_milestone_from_its_preview_on(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = await StepSheets.StepAsync(project, 0);
        await ValidateAsync(project, step, "Passer la commande", 10);
        await project.Host.WithServicesAsync(services =>
        {
            services.RemoveAll<IFrozenContents>();
            services.AddSingleton<IFrozenContents>(new ForgingFreeze());
        }, Logins.Facilitator, async variant => (await variant.PostAsync(MilestonesUrl(project.Id), new { name = "Forgé" })).Ok());
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var forged = (await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true, with_milestones = true })).Bytes;
        var code = ApiProject.NewCode();

        Assert.Equal("Forgé", (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?code={code}&with_members=false", forged, null))
            .Refused(400, "PAQUET_INVALIDE").GetProperty("milestone").GetString());
        var refused = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={code}&with_members=false", forged, null)).Refused(400, "PAQUET_INVALIDE");
        Assert.Equal(("Forgé", "milestones.json"), (refused.GetProperty("milestone").GetString(), refused.GetProperty("entry").GetString()));
        var version = await Api.VersionReads.ProjectVersionAsync(project);
        (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", forged, version)).Refused(400, "PAQUET_INVALIDE");

        Assert.Equal(version, await Api.VersionReads.ProjectVersionAsync(project));
        Assert.Equal("Forgé", Assert.Single(Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok())).GetProperty("name").GetString());
        var clean = (await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true, with_milestones = false })).Bytes;
        Assert.Equal(code, (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={code}&with_members=false", clean, null)).Ok(201)
            .GetProperty("code").GetString());
    }

    private static void AssertUnreadable(ApiResponse reply, Guid milestone) =>
        Assert.Equal(milestone, reply.Refused(409, "JALON_ILLISIBLE").GetProperty("milestone").GetGuid());
}
