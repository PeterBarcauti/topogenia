// SourceSnapshotConcurrencyTests.cs
// A project born from another one, or a reference read again on its source, while a workshop writes on that source (3.6, lot 13, E-1): the source is read whole as it was at one instant, whatever is written between two reads, and the workshop is never kept waiting.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// Five requests read a project they never lock (a lock would move its structure version, and refuse the next save of the
/// workshop). SQL Server gives each statement of a unit of work the last state committed: read in the unit, the source
/// came out torn, its steps of one instant and its flows of the next. Each request is stopped between its reading of the
/// steps and its reading of the flows of the source, a workshop writes meanwhile, then it goes on.
/// <para>
/// SQLite is played twice: as the desktop mode runs it, and with units that read statement by statement as those of SQL
/// Server (<see cref="StatementDialect"/>), so that the fault shows without the server.
/// </para>
/// </summary>
public sealed class SourceSnapshotConcurrencyTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>What the source is before the workshop, and so what is born from it.</summary>
    private const string Before = "Recevoir, Traiter | Recevoir > Traiter | Avant l'atelier";

    /// <summary>What the workshop leaves on the source.</summary>
    private const string After = "Chiffrer, Livrer, Recevoir, Relire, Traiter | Chiffrer > Relire, Relire > Livrer | Avant l'atelier, Sur Chiffrer, Sur Recevoir";

    /// <summary>The engine, then whether the units of SQLite read statement by statement.</summary>
    public static TheoryData<EngineKind, bool> Isolations => new()
    {
        { EngineKind.Sqlite, false },
        { EngineKind.Sqlite, true },
        { EngineKind.SqlServer, false },
    };

    /// <summary>The same, for each gesture that reads the maps of its source; a milestone is read whole in one content (its own test).</summary>
    public static TheoryData<EngineKind, bool, string> BirthsByIsolation()
    {
        var cases = new TheoryData<EngineKind, bool, string>();
        foreach (var row in Isolations)
        {
            foreach (var gesture in Births.All.Where(gesture => gesture != Births.Milestone))
                cases.Add(row.Data.Item1, row.Data.Item2, gesture);
        }
        return cases;
    }

    private sealed record Scene(ApiProject Source, Guid OtherLane, CreatedStep Receive, Guid Flow);

    private async Task<Scene> SceneAsync(EngineKind kind)
    {
        var source = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var other = await source.AddLaneAsync("Bureau d'études");
        var (receive, handle) = (await source.AddStepAsync(0, "Recevoir"), await source.AddStepAsync(1, "Traiter", other));
        var flow = await source.AddFlowAsync(receive.Id, handle.Id);
        using var facilitator = source.Facilitator;
        await source.AddNoteAsync(facilitator, "Avant l'atelier", receive.Id);
        Assert.Equal(Before, await StateAsync(source.Host, source.Id));
        return new Scene(source, other, receive, flow);
    }

    /// <summary>
    /// The workshop, through the routes: three steps linked across the two lanes, a note on a new step and one on a step
    /// already there, and the first flow gone. Its flows alone name steps that an earlier reading does not hold; its note
    /// on the first step alone belongs to no state the source ever had with the steps and flows of before.
    /// </summary>
    private static async Task WorkshopAsync(Scene scene)
    {
        var source = scene.Source;
        using var facilitator = source.Facilitator;
        var quote = await source.AddStepAsync(2, "Chiffrer");
        var check = await source.AddStepAsync(3, "Relire", scene.OtherLane);
        var ship = await source.AddStepAsync(4, "Livrer");
        await source.AddFlowAsync(quote.Id, check.Id);
        await source.AddFlowAsync(check.Id, ship.Id);
        await source.AddNoteAsync(facilitator, "Sur Chiffrer", quote.Id);
        await source.AddNoteAsync(facilitator, "Sur Recevoir", scene.Receive.Id);
        (await facilitator.DeleteAsync($"/api/flows/{scene.Flow}", await source.FlowVersionAsync(scene.Flow))).Ok();
    }

    /// <summary>The live steps, flows and notes of a project, by their words.</summary>
    private static async Task<string> StateAsync(ApiHost host, Guid projectId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var workspace = (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All, Token))!;
        var steps = workspace.All<Step>().Where(step => step.DeletedAt is null).ToDictionary(step => step.Id, step => step.Label);
        var flows = workspace.All<Flow>().Where(flow => flow.DeletedAt is null).Select(flow => $"{steps[flow.SourceStepId]} > {steps[flow.TargetStepId]}");
        var notes = workspace.All<MapNote>().Where(note => note.DeletedAt is null).Select(note => note.Text);
        return string.Join(" | ", new[] { steps.Values, flows, notes }.Select(words => string.Join(", ", words.Order(StringComparer.Ordinal))));
    }

    /// <summary>The race of a request that stops once it has read the steps of the source, before it reads its flows.</summary>
    private static ReadRace BetweenStepsAndFlows(Scene scene) => new("step", scene.Source.Id, () => WorkshopAsync(scene));

    /// <summary>Runs <paramref name="gesture"/> as the administrator in the race, and gives its answer once the workshop is known to have written meanwhile.</summary>
    private static async Task<ApiResponse> RacedAsync(ApiHost host, ReadRace race, bool statementByStatement, Func<ApiClient, Task<ApiResponse>> gesture)
    {
        ApiResponse? answer = null;
        await host.WithServicesAsync(services => race.On(services, statementByStatement), Logins.Admin, async admin => answer = await gesture(admin));
        await race.AssertMetAsync();
        return answer!;
    }

    /// <summary>
    /// What is born is the source of before the workshop, whole. Read torn, it was a project written without a word: its
    /// steps of before, no flow between them, a note of after.
    /// </summary>
    [Theory]
    [MemberData(nameof(BirthsByIsolation))]
    public async Task A_project_born_during_a_workshop_is_its_source_of_one_instant(EngineKind kind, bool statementByStatement, string gesture)
    {
        var scene = await SceneAsync(kind);
        var birth = await Births.OfAsync(scene.Source, gesture);

        var answer = await RacedAsync(scene.Source.Host, BetweenStepsAndFlows(scene), statementByStatement, admin => birth(admin, ApiProject.NewCode()));

        Assert.True(answer.Status == 201, $"{answer.Status} {answer.Body}");
        Assert.Equal(Before, await StateAsync(scene.Source.Host, answer.Json.GetProperty("id").GetGuid()));
        Assert.Equal(After, await StateAsync(scene.Source.Host, scene.Source.Id));
    }

    /// <summary>The indicators the source has before the workshop are those of a photo taken then; the handoffs alone differ after it.</summary>
    [Theory]
    [MemberData(nameof(Isolations))]
    public async Task A_reference_read_again_during_a_workshop_is_the_source_of_one_instant(EngineKind kind, bool statementByStatement)
    {
        var scene = await SceneAsync(kind);
        using var admin = scene.Source.Admin;
        var target = (await admin.PostAsync($"/api/projects/{scene.Source.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "Au départ" })).Ok(201).GetProperty("id").GetGuid();
        var before = await IndicatorsAsync(admin, scene.Source.Id, "Avant");

        var answer = await RacedAsync(scene.Source.Host, BetweenStepsAndFlows(scene), statementByStatement,
            racing => racing.PostAsync($"/api/projects/{target}/baseline", new { label = "Pendant l'atelier" }));

        Assert.True(answer.Status == 200, $"{answer.Status} {answer.Body}");
        var baseline = answer.Json.GetProperty("baseline");
        Assert.Equal(("Pendant l'atelier", before), (baseline.GetProperty("label").GetString(), baseline.GetProperty("indicators").GetRawText()));
        Assert.NotEqual(before, await IndicatorsAsync(admin, scene.Source.Id, "Après"));
        Assert.Equal(After, await StateAsync(scene.Source.Host, scene.Source.Id));
    }

    /// <summary>The indicators of a project now, by the photo a person takes of them.</summary>
    private static async Task<string> IndicatorsAsync(ApiClient admin, Guid projectId, string label) =>
        (await admin.PostAsync($"/api/projects/{projectId}/snapshots", new { label })).Ok().GetProperty("photos").EnumerateArray()
            .Single(photo => photo.GetProperty("label").GetString() == label).GetProperty("indicators").GetRawText();

    /// <summary>
    /// A milestone deleted by another person between the reading of its header and the one of its content: it opens as it
    /// was, or it is not found, and is never told damaged.
    /// </summary>
    [Theory]
    [MemberData(nameof(Isolations))]
    public async Task A_milestone_deleted_while_it_is_opened_is_never_told_damaged(EngineKind kind, bool statementByStatement)
    {
        var scene = await SceneAsync(kind);
        var milestone = await SetAsync(scene.Source, "Avant l'atelier");
        using var facilitator = scene.Source.Facilitator;
        using var admin = scene.Source.Admin;
        var race = new ReadRace("milestone", null, async () =>
            Assert.InRange((await facilitator.DeleteAsync(Milestone(scene.Source.Id, IdOf(milestone)), VersionOf(milestone))).Status, 200, 204));

        var answer = await RacedAsync(scene.Source.Host, race, statementByStatement,
            racing => racing.PostAsync(Open(scene.Source.Id, IdOf(milestone)), new { code = ApiProject.NewCode() }));

        Assert.True(answer.Status == 201, $"{answer.Status} {answer.Body}");
        Assert.Equal(Before, await StateAsync(scene.Source.Host, answer.Json.GetProperty("id").GetGuid()));
        (await admin.PostAsync(Open(scene.Source.Id, IdOf(milestone)), new { code = ApiProject.NewCode() })).Refused(404, "INTROUVABLE");
    }
}
