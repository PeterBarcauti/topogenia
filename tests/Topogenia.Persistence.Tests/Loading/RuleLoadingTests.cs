// RuleLoadingTests.cs
// The rule set of a project read only when it is asked, loaded again and taken away under the lock of the project without a false conflict, and a kept number modified in place (plan 3.5, ADR 118).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Loading;

/// <summary>
/// The header and the rules carry no version (ADR 118): they are written under the lock of the project, and a rule read
/// again must equal the rule loaded, or every second load would be refused as a conflict (<see cref="UnversionedCheck"/>).
/// </summary>
public sealed class RuleLoadingTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static RuleInput Input(string id, string title, string? example = null) =>
        new(id, new RuleTextInput(title, null), new RuleTextInput("Une œuvre ne sort qu'avec son constat d'état.", null),
            example is null ? null : new RuleTextInput(example, null), "approved", 2, "Conservation ", "2026-11-02", null, null);

    private static RuleSetContent Content(Guid projectId, params RuleInput[] rules) =>
        RuleSetReading.Read(projectId, new RuleSetDocument("fr", "2026-11-24T08:00:00Z", rules)).Content
        ?? throw new InvalidOperationException("The document of the test is refused.");

    private static RuleSetContent Museum(Guid projectId) =>
        Content(projectId, Input("PRET-001", "Prêt d'une œuvre", "Le prêt de la statue au musée voisin."), Input("PRET-002", "Retour d'une œuvre"));

    private static Task<Outcome> LoadRulesAsync(StoreScenario scenario, RuleSetContent content, StoreSession? session = null) =>
        scenario.RunAsync((workspace, context) => RuleSetRules.Replace(workspace, context, content, "règles des prêts.json"), session: session);

    private static async Task<ProjectWorkspace> ReadAsync(TestDatabase database, Guid projectId, WorkspaceContent content)
    {
        await using var session = database.Session();
        return (await new WorkspaceStore(session).LoadAsync(projectId, content, Token))!;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_rule_set_is_loaded_only_when_it_is_asked(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var (graph, neighbour) = (ProjectGraph.New(), ProjectGraph.New());
        await Refusals.SaveAsync(database, [.. graph.Records, .. neighbour.Records]);

        foreach (var content in new[] { WorkspaceContent.None, WorkspaceContent.All & ~WorkspaceContent.Rules })
        {
            var without = await ReadAsync(database, graph.Project.Id, content);
            Assert.Empty(without.All<RuleSet>());
            Assert.Empty(without.All<Rule>());
        }
        foreach (var content in new[] { WorkspaceContent.Rules, WorkspaceContent.All })
        {
            var with = await ReadAsync(database, graph.Project.Id, content);
            Assert.Equal(graph.RuleSet, Assert.Single(with.All<RuleSet>()));
            Assert.Equal(graph.BusinessRules.OrderBy(rule => rule.Id, StringComparer.Ordinal), with.All<Rule>().OrderBy(rule => rule.Id, StringComparer.Ordinal));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_load_then_the_same_load_again_then_a_removal_write_without_a_version_conflict(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var content = Museum(scenario.ProjectId);

        var first = await scenario.AssertStoredAsync(await LoadRulesAsync(scenario, content));
        var again = await LoadRulesAsync(scenario, content);
        var stored = await scenario.AssertStoredAsync(again);
        Assert.Equal(first.All<Rule>().OrderBy(rule => rule.Id, StringComparer.Ordinal), stored.All<Rule>().OrderBy(rule => rule.Id, StringComparer.Ordinal));
        Assert.Equal(2, stored.All<Rule>().Count());
        Assert.DoesNotContain(again.Changes.Changes, change => change.Key.Type == "rule");

        var removal = await scenario.RunAsync((workspace, _) => RuleSetRules.Remove(workspace));

        var emptied = await scenario.AssertStoredAsync(removal);
        Assert.Empty(emptied.All<Rule>());
        Assert.Empty(emptied.All<RuleSet>());
        Assert.Equal(first.Project.Version + 2, emptied.Project.Version);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_rule_changed_since_the_loading_refuses_the_load_as_a_version_conflict(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        await LoadRulesAsync(scenario, Museum(scenario.ProjectId));
        var changed = Content(scenario.ProjectId, Input("PRET-001", "Prêt d'une œuvre à un autre musée"), Input("PRET-002", "Retour d'une œuvre"));
        var prepared = await scenario.PrepareAsync((workspace, context) => RuleSetRules.Replace(workspace, context, changed, null));
        // A change of the row behind the back of the project: its version does not move, only the rule tells it.
        await using (var context = scenario.Database.Context())
        {
            Assert.Equal(1, await context.Set<Rule>().Where(rule => rule.ProjectId == scenario.ProjectId && rule.Id == "PRET-001")
                .ExecuteUpdateAsync(set => set.SetProperty(rule => rule.Status, RuleStatus.Retired), Token));
        }

        var refusal = await Assert.ThrowsAsync<DomainException>(() => scenario.WriteAsync(prepared.Changes, locked: true));

        Assert.Equal(ErrorCodes.VersionConflict, refusal.Code);
        var stored = await scenario.LoadAsync();
        Assert.Equal(RuleStatus.Retired, stored.All<Rule>().Single(rule => rule.Id == "PRET-001").Status);
        Assert.Equal("Prêt d'une œuvre", stored.All<Rule>().Single(rule => rule.Id == "PRET-001").Title.Entries.Single().Text);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_load_modifies_a_kept_number_in_place_and_never_removes_then_creates_it(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        await LoadRulesAsync(scenario, Museum(scenario.ProjectId));
        var changed = Content(scenario.ProjectId, Input("PRET-001", "Prêt d'une œuvre à un autre musée"), Input("PRET-003", "Constat d'état"));
        var touches = new EntityTouches();
        await using var session = scenario.Database.Session(null, touches);

        var outcome = await LoadRulesAsync(scenario, changed, session);

        var rules = outcome.Changes.Changes.Where(change => change.Key.Type == "rule").ToList();
        Assert.Equal(ChangeKind.Modified, Assert.Single(rules, change => change.Key == Rule.KeyOf(scenario.ProjectId, "PRET-001")).Kind);
        Assert.Equal(ChangeKind.Removed, Assert.Single(rules, change => change.Key == Rule.KeyOf(scenario.ProjectId, "PRET-002")).Kind);
        Assert.Equal(ChangeKind.Created, Assert.Single(rules, change => change.Key == Rule.KeyOf(scenario.ProjectId, "PRET-003")).Kind);
        // One statement each on the table of the rules (not its header): the kept number modified in place.
        Assert.Equal((1, 1, 1), (touches.SavedOf<Rule>(EntityState.Modified), touches.SavedOf<Rule>(EntityState.Deleted), touches.SavedOf<Rule>(EntityState.Added)));
        var stored = await scenario.AssertStoredAsync(outcome);
        Assert.Equal(["PRET-001", "PRET-003"], stored.All<Rule>().Select(rule => rule.Id).Order(StringComparer.Ordinal));
        Assert.Equal("Prêt d'une œuvre à un autre musée", stored.All<Rule>().Single(rule => rule.Id == "PRET-001").Title.Entries.Single().Text);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_rules_are_read_in_the_ordinal_order_of_their_numbers_whatever_the_order_written(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var header = new RuleSet(scenario.ProjectId, FixedClock.Time, scenario.Actor.Id);
        var written = new[] { "pret-002", "PRET-010", "PRET-002", "PRET-001" }
            .Select(id => new Rule(scenario.ProjectId, id, ProjectGraph.RuleTextOf(("fr", $"Règle {id}")), ProjectGraph.RuleTextOf(("fr", "Texte.")), RuleStatus.Approved))
            .ToList();
        await scenario.WriteAsync(new ChangeSet([StoreScenario.Created(header), .. written.Select(rule => StoreScenario.Created(rule))]));

        var loaded = await ReadAsync(scenario.Database, scenario.ProjectId, WorkspaceContent.Rules);

        Assert.Equal(["PRET-001", "PRET-002", "PRET-010", "pret-002"], loaded.All<Rule>().Select(rule => rule.Id));
        Assert.Equal(written.OrderBy(rule => rule.Id, StringComparer.Ordinal), loaded.All<Rule>());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_rules_are_read_once_for_the_project_never_once_per_step(EngineKind kind)
    {
        var database = await databases.OfAsync(kind);
        var graph = ProjectGraph.New();
        await Refusals.SaveAsync(database, [.. graph.Records]);
        Assert.True(graph.Of<Step>().Count() > 2);
        var log = new CommandLog();
        await using var session = database.Session(null, log);
        var store = new WorkspaceStore(session);

        await store.LoadAsync(graph.Project.Id, WorkspaceContent.Sheets, Token);
        var without = log.Reads;
        log.Clear();
        var workspace = await store.LoadAsync(graph.Project.Id, WorkspaceContent.Sheets | WorkspaceContent.Rules, Token);

        Assert.Equal(without + 2, log.Reads);
        Assert.Equal(graph.BusinessRules.Count, workspace!.All<Rule>().Count());
    }

}
