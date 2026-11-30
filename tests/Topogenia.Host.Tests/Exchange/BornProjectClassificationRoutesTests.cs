// BornProjectClassificationRoutesTests.cs
// The classification of a project born from another one, through the whole host with the real format and the real importer (neutral audit of the 3.5, CONF-01): a duplicate, a proposal opened as a new project and a milestone opened as a new project are written strictly confidential when their source is, with and without a rule set.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Rules;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The application tests of the correction (`PmapExchangeTests`, `MilestoneCommandsTests`) run on doubles of the format
/// and of the importer, none with a rule set. These run the routes: the build of the format loads the rule set the copy
/// carries (`RuleSetRules.Replace`), which touches the project it built, and the import of a frozen content rebuilds its
/// rule set; each case reads the classification the base holds for the new project, beside its rules and the sheet that
/// cites one of them, so that a case with a rule set is the one asked.
/// </summary>
public sealed class BornProjectClassificationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string StrictlyConfidential = "strictly_confidential";

    private const string Cited = "CONGES-001";

    private const string StepLabel = "Saisir la demande";

    /// <summary>A document of two rules; the sheet of the source cites the first one.</summary>
    private static readonly byte[] Rules = TestRules.Bytes(TestRules.Document(
        """{ "id": "CONGES-001", "title": "Demander un mois avant", "text": "Toute demande arrive un mois avant le départ.", "status": "approved" }""",
        """{ "id": "CONGES-002", "title": "Deux semaines de suite", "text": "Un congé d’été dure au moins deux semaines.", "status": "proposed" }"""));

    /// <summary>Each engine, without then with a rule set.</summary>
    public static TheoryData<EngineKind, bool> Cases => new()
    {
        { EngineKind.Sqlite, false },
        { EngineKind.Sqlite, true },
        { EngineKind.SqlServer, false },
        { EngineKind.SqlServer, true },
    };

    /// <summary>
    /// A project with one step whose sheet the facilitator saved; with a rule set, the rules are loaded first by the route of
    /// the rules and the sheet cites one of them.
    /// </summary>
    private async Task<ApiProject> SourceAsync(EngineKind kind, bool withRules)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        if (withRules)
            await TestRules.LoadAsync(facilitator, project.Id, Rules);
        var step = await StepSheets.StepAsync(project, 0, StepLabel);
        var sheet = withRules ? new { fields = new { purpose = new { value = "Demander" } }, rules = new[] { Cited } } : StepSheets.Purpose("Demander");
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", sheet, StepSheets.NoRecord)).Ok();
        return project;
    }

    private static async Task ClassifyAsync(ApiProject project, string classification)
    {
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification }, await project.ProjectVersionAsync())).Ok();
    }

    /// <summary>
    /// What the base holds for the new project, read by the store of the host: its classification, the numbers of its rules,
    /// and the numbers its sheets cite when the gesture carries sheets (a duplicate carries none, AR-10).
    /// </summary>
    private static async Task<(Classification Classification, string Rules, string Cited)> StoredAsync(ApiHost host, Guid projectId, bool withSheets)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var workspace = (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All,
            TestContext.Current.CancellationToken))!;
        var cited = withSheets ? string.Join(' ', workspace.All<StepSheet>().Select(sheet => sheet.RuleIds).OfType<string>().Order(StringComparer.Ordinal)) : "";
        return (workspace.Project.Classification, string.Join(' ', workspace.All<Rule>().Select(rule => rule.Id).Order(StringComparer.Ordinal)), cited);
    }

    private static (Classification, string, string) Expected(bool withRules, bool withSheets) =>
        (Classification.StrictlyConfidential, withRules ? "CONGES-001 CONGES-002" : "", withRules && withSheets ? Cited : "");

    /// <summary>A proposal of the assistant on the root map of the project: its step of origin, then a new one.</summary>
    private static async Task<string> ProposalAsync(ApiClient admin, ApiProject project)
    {
        var map = (await admin.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map");
        var lane = map.GetProperty("lanes")[0];
        var laneCode = lane.GetProperty("code").GetString();
        var first = map.GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == StepLabel).GetProperty("code").GetString();
        return JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.6", project = new { name = "Proposition" },
            map = new
            {
                lanes = new[] { new { id = laneCode, name = lane.GetProperty("name").GetString() } },
                steps = new object[]
                {
                    new { id = first, lane = laneCode, label = StepLabel, column = 0 },
                    new { id = "N1", lane = laneCode, label = "Nouvelle", column = 1 },
                },
                flows = Array.Empty<object>(),
            },
        });
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_duplicate_of_a_strictly_confidential_project_is_written_strictly_confidential(EngineKind kind, bool withRules)
    {
        var project = await SourceAsync(kind, withRules);
        await ClassifyAsync(project, StrictlyConfidential);
        using var admin = project.Admin;

        var created = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        Assert.Equal(Expected(withRules, withSheets: false), await StoredAsync(project.Host, created, withSheets: false));
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_proposal_on_a_map_of_a_strictly_confidential_project_opens_a_project_written_strictly_confidential(EngineKind kind, bool withRules)
    {
        var project = await SourceAsync(kind, withRules);
        await ClassifyAsync(project, StrictlyConfidential);
        using var admin = project.Admin;
        var proposal = await ProposalAsync(admin, project);

        var created = (await admin.PostAsync("/api/projects/import-pmap", new { content = proposal, code = ApiProject.NewCode(), origin_map_id = project.RootMapId }))
            .Ok(201).GetProperty("id").GetGuid();

        Assert.Equal(Expected(withRules, withSheets: true), await StoredAsync(project.Host, created, withSheets: true));
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_milestone_of_a_project_strictly_confidential_since_opens_a_project_written_strictly_confidential(EngineKind kind, bool withRules)
    {
        // The milestone is set while the project is internal, so its frozen content says internal; the project is strictly
        // confidential since: the content alone would give an internal project.
        var project = await SourceAsync(kind, withRules);
        var milestone = MilestoneCalls.IdOf(await MilestoneCalls.SetAsync(project, "Avant la revue"));
        await ClassifyAsync(project, StrictlyConfidential);
        using var admin = project.Admin;

        var created = (await admin.PostAsync(MilestoneCalls.Open(project.Id, milestone), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        Assert.Equal(Expected(withRules, withSheets: true), await StoredAsync(project.Host, created, withSheets: true));
    }
}
