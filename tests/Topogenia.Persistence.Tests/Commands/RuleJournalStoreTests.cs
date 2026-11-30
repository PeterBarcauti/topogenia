// RuleJournalStoreTests.cs
// The undo of an entry of the operation log on the database: an entry written by 3.4, without the numbers of the rules, and the numbers of a sheet undone and redone with it (plan 3.5, consigne 2.04).

using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Commands;
using Topogenia.Application.Maps;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Steps;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Commands;

/// <summary>
/// The changes of a sheet reach the log when an operation that is logged writes them (an applied proposal, an inserted
/// file): the entry is written here from the change set of a save of the sheet, as the recorder writes it, then undone
/// and redone by the commands of the journal on the database.
/// </summary>
public sealed class RuleJournalStoreTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static SheetInput Draft(string text, params string[] rules) =>
        new(null, null, text) { Rules = rules.Length == 0 ? null : rules };

    private static async Task<CommandOutcome<T>> RunAsync<T>(StoreScenario scenario, ProjectCommand<T> command)
    {
        await using var session = scenario.Database.Session();
        var runner = new CommandRunner(new UnitOfWork(session), new AccessReader(session), new WorkspaceStore(session),
            new OperationLogStore(session), new MapViewBuilder(AppSettings.Default),
            new SessionUser(new CurrentUser(scenario.Actor.Id, scenario.Actor.Login, scenario.Actor.DisplayName, "fr", scenario.Actor.IsAdmin)),
            new FixedClock(), AppSettings.Default, new VersionsRead(),
            new Topogenia.Application.Presentation.BesidePorts(new Topogenia.Persistence.Presentation.PresentationCommentStore(session),
                new Topogenia.Persistence.Presentation.FlowPresentationCommentStore(session)));
        return await runner.RunAsync(command, Token);
    }

    /// <summary>A step with a first draft, then a second draft whose change set is logged as <paramref name="forward"/> makes it.</summary>
    private static async Task<(Guid Map, Guid Step)> LoggedSecondDraftAsync(StoreScenario scenario, SheetInput first, SheetInput second,
        Func<string, string> forward)
    {
        Guid map = default, step = default;
        await scenario.RunAsync((workspace, context) =>
        {
            map = workspace.RootMap.Id;
            step = StepOperations.Create(workspace, context, new CreateStepRequest(map, workspace.LanesOf(map)[0].Id, 0, "Prêter")).Id;
        });
        await scenario.RunAsync((workspace, context) => SheetWorkflow.Save(workspace, context, step, first));
        var saved = await scenario.RunAsync((workspace, context) => SheetWorkflow.Save(workspace, context, step, second));
        var entry = new OperationLogEntry(Guid.CreateVersion7(), scenario.ProjectId, map, scenario.Actor.Id, OperationKinds.Proposal, 1,
            forward(ChangeSetJson.Write(saved.Changes)), OperationRecorder.NotUndoneYet, ChangeSetJson.WriteTouched(saved.Changes), FixedClock.Time, null, null);
        await scenario.WriteAsync(new ChangeSet([StoreScenario.Created(entry)]));
        return (map, step);
    }

    /// <summary>The column of the numbers as stored, the sheet read back, and the free text of its draft.</summary>
    private static async Task<(string? Column, StepSheet Sheet, string? FreeText)> StoredAsync(StoreScenario scenario, Guid step)
    {
        await using var context = scenario.Database.Context();
        var column = await context.Set<StepSheet>().Where(sheet => sheet.StepId == step).Select(sheet => sheet.RuleIds).SingleAsync(Token);
        var workspace = await scenario.LoadAsync();
        var sheet = workspace.All<StepSheet>().Single(sheet => sheet.StepId == step);
        return (column, sheet, SheetQueries.DraftOf(workspace, sheet).FreeText);
    }

    /// <summary>The JSON of a change set as 3.4 wrote it: no record carries `rule_ids`.</summary>
    private static string As3_4(string json)
    {
        var changes = JsonNode.Parse(json)!.AsArray();
        foreach (var change in changes)
        {
            foreach (var side in new[] { "before", "after" })
            {
                if (change![side] is JsonObject record && record.ContainsKey("rule_ids"))
                    Assert.True(record.Remove("rule_ids"));
            }
        }
        var written = changes.ToJsonString();
        Assert.DoesNotContain("rule_ids", written, StringComparison.Ordinal);
        Assert.Contains("\"type\":\"sheet\"", written, StringComparison.Ordinal);
        return written;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_entry_of_3_4_without_rule_ids_is_undone_on_the_stored_sheet(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var (map, step) = await LoggedSecondDraftAsync(scenario, Draft("Vérifier le constat."), Draft("Vérifier le constat et la caisse."), As3_4);

        await RunAsync(scenario, new UndoCommand(map));

        var (column, sheet, text) = await StoredAsync(scenario, step);
        Assert.Null(column);
        Assert.Null(sheet.RuleIds);
        Assert.Equal("Vérifier le constat.", text);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_numbers_of_a_sheet_are_stored_and_undone_with_it(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var (map, step) = await LoggedSecondDraftAsync(scenario, Draft("Vérifier le constat.", "PRET-001", "INCONNU-9"),
            Draft("Vérifier le constat.", "PRET-002"), json => json);
        Assert.Equal("PRET-002", (await StoredAsync(scenario, step)).Column);

        await RunAsync(scenario, new UndoCommand(map));
        var undone = await StoredAsync(scenario, step);
        await RunAsync(scenario, new RedoCommand(map));
        var redone = await StoredAsync(scenario, step);

        Assert.Equal("PRET-001,INCONNU-9", undone.Column);
        Assert.Equal("PRET-001,INCONNU-9", undone.Sheet.RuleIds);
        Assert.Equal("PRET-002", redone.Column);
    }
}
