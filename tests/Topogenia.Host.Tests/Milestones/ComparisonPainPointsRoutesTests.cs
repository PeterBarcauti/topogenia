// ComparisonPainPointsRoutesTests.cs
// The pain points of each side of a comparison through the whole host on both databases (3.6, ADR 155): a step in the trash, an erased pain point, the remainder of a dissolution, detached ones, a status changed or reopened, the open lines and the indicators, the current state with itself, the same lines for every role, no identifier.

using System.Globalization;
using System.Text.Json;
using Topogenia.Host.Tests.Dissolutions;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Milestones;

public sealed class ComparisonPainPointsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Action = "Lire l'extraction";
    private const string Owner = "Service paie";
    private const string DueDate = "2026-12-15";

    /// <summary>The three members every comparison is read by, each by his own role.</summary>
    private static readonly (string Role, string Login)[] Members =
        [("facilitator", Logins.Facilitator), ("contributor", Logins.Contributor), ("reader", Logins.Reader)];

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    /// <summary>The same comparison read by the facilitator, the contributor and the reader, each reply checked to be his role's.</summary>
    private static async Task<List<JsonElement>> CompareAsync(ApiProject project, string before, string after, string? indicators = null)
    {
        var replies = new List<JsonElement>();
        foreach (var (role, login) in Members)
        {
            using var client = project.Host.As(login);
            var compared = (await client.GetAsync(Comparison(project.Id, before, after, indicators))).Ok();
            Assert.Equal(role, compared.GetProperty("role").GetString());
            replies.Add(compared);
        }
        return replies;
    }

    /// <summary>Two steps of the root map, « Extraire », which produces, and « Saisir », which uses.</summary>
    private static async Task<(CreatedStep Producer, CreatedStep Consumer)> StepsAsync(ApiProject project) =>
        (await project.AddStepAsync(0, "Extraire"), await project.AddStepAsync(1, "Saisir"));

    /// <summary>A new output of <paramref name="producer"/>; returns the document.</summary>
    private static async Task<Guid> OutputAsync(ApiProject project, Guid producer, string name)
    {
        using var facilitator = project.Facilitator;
        var sheet = (await facilitator.PostAsync($"/api/steps/{producer}/documents", new { direction = "output", name })).Ok();
        return sheet.GetProperty("outputs").EnumerateArray().Single(output => output.GetProperty("document").GetProperty("name").GetString() == name)
            .GetProperty("document").GetProperty("id").GetGuid();
    }

    /// <summary>The document used by <paramref name="consumer"/> with a pain point, its hours and its plan; returns the pain point.</summary>
    private static async Task<Guid> UseAsync(ApiProject project, Guid consumer, Guid document, string description, decimal hours)
    {
        using var facilitator = project.Facilitator;
        var body = new { pain_point = description, lost_hours_per_month = hours, action = Action, owner = Owner, due_date = DueDate };
        var used = (await facilitator.PutAsync($"/api/steps/{consumer}/uses/{document}", body, StepSheets.NoRecord)).Ok();
        return used.GetProperty("pain_points").EnumerateArray().Single(point => point.GetProperty("description").GetString() == description).GetProperty("id").GetGuid();
    }

    /// <summary>A pain point raised on <paramref name="producer"/> by the use of a new output of it; returns the document and the pain point.</summary>
    private static async Task<(Guid Document, Guid PainPoint)> RaiseAsync(ApiProject project, Guid producer, Guid consumer, string description, decimal hours)
    {
        var document = await OutputAsync(project, producer, $"Sortie {description}");
        return (document, await UseAsync(project, consumer, document, description, hours));
    }

    /// <summary>The status of a pain point chosen by the facilitator on the sheet of the step that uses it.</summary>
    private static async Task ChooseAsync(ApiProject project, Guid consumer, Guid painPoint, string status)
    {
        using var facilitator = project.Facilitator;
        var point = (await facilitator.GetAsync($"/api/steps/{consumer}/sheet")).Ok().GetProperty("pain_points").EnumerateArray()
            .Single(candidate => candidate.GetProperty("id").GetGuid() == painPoint);
        (await facilitator.PutAsync($"/api/steps/{consumer}/pain-points/{painPoint}/status", new { status }, point.GetProperty("version").GetInt32())).Ok();
    }

    /// <summary>The pain point taken off the use that carries it, the use kept: erased when never followed, detached from its step otherwise (AR-02).</summary>
    private static async Task WithdrawAsync(ApiProject project, Guid consumer, Guid document)
    {
        using var facilitator = project.Facilitator;
        var input = (await facilitator.GetAsync($"/api/steps/{consumer}/sheet")).Ok().GetProperty("inputs").EnumerateArray()
            .Single(candidate => candidate.GetProperty("document").GetProperty("id").GetGuid() == document);
        (await facilitator.PutAsync($"/api/steps/{consumer}/uses/{document}", new { wait_hours = 1 }, input.GetProperty("use").GetProperty("version").GetInt32())).Ok();
    }

    private static JsonElement[] Lines(JsonElement compared, string side) => [.. compared.GetProperty($"{side}_pain_points").EnumerateArray()];

    private static JsonElement Line(JsonElement compared, string side, string description) =>
        Assert.Single(Lines(compared, side), line => line.GetProperty("description").GetString() == description);

    private static (string? Status, bool Open) StateOf(JsonElement line) => (line.GetProperty("status").GetString(), line.GetProperty("open").GetBoolean());

    /// <summary>The step a line names, written « code number label language », or null for a detached pain point.</summary>
    private static string? StepOf(JsonElement line) =>
        line.GetProperty("step") is { ValueKind: JsonValueKind.Object } step
            ? $"{step.GetProperty("code").GetString()} {step.GetProperty("number").GetInt32()} {step.GetProperty("label").GetString()} {step.GetProperty("language").GetString()}"
            : null;

    /// <summary>What <see cref="StepOf"/> gives for a step of the project, whose label is in French: the number of a code is its digits after the letter.</summary>
    private static string Named(string code, string label) =>
        $"{code} {int.Parse(code[(code.LastIndexOf('-') + 2)..], CultureInfo.InvariantCulture)} {label} fr";

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_of_a_step_put_in_the_trash_is_read_before_with_its_action_owner_and_due_date_and_absent_after(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        await RaiseAsync(project, producer.Id, consumer.Id, "Saisie en double", 6m);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        using (var facilitator = project.Facilitator)
            (await facilitator.DeleteAsync($"/api/steps/{producer.Id}", await project.StepVersionAsync(producer.Id))).Ok();

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            var line = Assert.Single(Lines(compared, "before"));
            Assert.Equal(($"{project.Code}-I001", 1, "Saisie en double", "fr"), (line.GetProperty("code").GetString(), line.GetProperty("number").GetInt32(),
                line.GetProperty("description").GetString(), line.GetProperty("language").GetString()));
            Assert.Equal(("reported", true), StateOf(line));
            Assert.Equal((6m, Action, Owner, DueDate), (line.GetProperty("lost_hours_per_month").GetDecimal(), line.GetProperty("action").GetString(),
                line.GetProperty("owner").GetString(), line.GetProperty("due_date").GetString()));
            Assert.Equal(Named(producer.Code, "Extraire"), StepOf(line));
            Assert.Empty(Lines(compared, "after"));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_erased_pain_point_never_followed_is_absent_after(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        var (document, _) = await RaiseAsync(project, producer.Id, consumer.Id, "Relance oubliée", 2m);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        await WithdrawAsync(project, consumer.Id, document);

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            Assert.Equal(Named(producer.Code, "Extraire"), StepOf(Line(compared, "before", "Relance oubliée")));
            Assert.Empty(Lines(compared, "after"));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_in_the_remainder_of_an_open_dissolution_is_absent_after(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var row = await DetailedRow.CreateAsync(project, "Bon de commande");
        await UseAsync(project, row.After, row.Documents[0], "Bon égaré", 2m);
        var macro = StructureCalls.StepOf(await project.MapAsync(), row.Macro).GetProperty("code").GetString()!;
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        using (var facilitator = project.Facilitator)
            (await facilitator.PostAsync($"/api/steps/{row.Macro}/dissolve", null, await row.MacroVersionAsync())).Ok();
        var remainder = (await project.MapAsync()).GetProperty("dissolution").GetProperty("pain_points");
        Assert.Equal("Bon égaré", Assert.Single(remainder.EnumerateArray()).GetProperty("description").GetString());

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            Assert.Equal(Named(macro, "Achats"), StepOf(Line(compared, "before", "Bon égaré")));
            Assert.Empty(Lines(compared, "after"));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_detached_at_the_milestone_is_listed_on_both_sides_without_step(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        var (document, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Papier égaré", 3m);
        await ChooseAsync(project, consumer.Id, point, "in_progress");
        await WithdrawAsync(project, consumer.Id, document);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            var before = Assert.Single(Lines(compared, "before"));
            Assert.Equal(before.ToString(), Assert.Single(Lines(compared, "after")).ToString());
            Assert.Equal(("Papier égaré", JsonValueKind.Null), (before.GetProperty("description").GetString(), before.GetProperty("step").ValueKind));
            Assert.Equal(("in_progress", true), StateOf(before));
            Assert.Equal((Action, Owner, DueDate), (before.GetProperty("action").GetString(), before.GetProperty("owner").GetString(), before.GetProperty("due_date").GetString()));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_changed_since_the_milestone_then_detached_is_read_after_with_its_status(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        var (document, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Saisie en double", 6m);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        await ChooseAsync(project, consumer.Id, point, "implemented");
        await WithdrawAsync(project, consumer.Id, document);

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            var (before, after) = (Line(compared, "before", "Saisie en double"), Line(compared, "after", "Saisie en double"));
            Assert.Equal((("reported", true), ("implemented", false)), (StateOf(before), StateOf(after)));
            Assert.Equal(Named(producer.Code, "Extraire"), StepOf(before));
            Assert.Null(StepOf(after));
            Assert.Equal((before.GetProperty("code").GetString(), Action, 6m), (after.GetProperty("code").GetString(), after.GetProperty("action").GetString(),
                after.GetProperty("lost_hours_per_month").GetDecimal()));
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pain_point_dealt_with_at_the_milestone_then_reopened_is_open_after(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        var (_, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Relance", 2m);
        await ChooseAsync(project, consumer.Id, point, "implemented");
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        await ChooseAsync(project, consumer.Id, point, "in_progress");

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            var (before, after) = (Line(compared, "before", "Relance"), Line(compared, "after", "Relance"));
            Assert.Equal((("implemented", false), ("in_progress", true)), (StateOf(before), StateOf(after)));
            Assert.Equal(StepOf(before), StepOf(after));
            Assert.Equal(Named(producer.Code, "Extraire"), StepOf(after));
        }
    }

    /// <summary>
    /// A root map and the map that details one of its steps, a pain point detached, one closed: the open lines of each side are
    /// the open pain points its indicators count, and their hours the hours lost its indicators add.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_open_lines_of_each_side_count_the_open_pain_points_of_its_indicators(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var row = await DetailedRow.CreateAsync(project);
        var (_, retyped) = await RaiseAsync(project, row.Before, row.After, "Ressaisie", 4m);
        await RaiseAsync(project, row.First, row.Second, "Attente du visa", 2.5m);
        var (_, copied) = await RaiseAsync(project, row.Before, row.After, "Copie papier", 8m);
        await ChooseAsync(project, row.After, copied, "implemented");
        var (reminder, chased) = await RaiseAsync(project, row.After, row.Before, "Relance", 1.5m);
        await ChooseAsync(project, row.Before, chased, "in_progress");
        await WithdrawAsync(project, row.Before, reminder);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        await ChooseAsync(project, row.After, retyped, "implemented");
        await RaiseAsync(project, row.First, row.Second, "Double contrôle", 3m);

        foreach (var compared in await CompareAsync(project, milestone, "current"))
        {
            var counted = compared.GetProperty("indicators").EnumerateArray().ToDictionary(gap => gap.GetProperty("indicator").GetString()!);
            foreach (var (side, open, hours) in new[] { ("before", 3, 8d), ("after", 3, 7d) })
            {
                var lines = Lines(compared, side).Where(line => line.GetProperty("open").GetBoolean()).ToList();
                Assert.Equal(open, lines.Count);
                Assert.Equal((double)open, counted["open_pain_points"].GetProperty(side).GetDouble());
                Assert.Equal(hours, lines.Sum(line => line.GetProperty("lost_hours_per_month").GetDouble()), 9);
                Assert.Equal(hours, counted["lost_hours_per_month"].GetProperty(side).GetDouble(), 9);
            }
            Assert.Equal(4, Lines(compared, "before").Length);
            Assert.Equal(5, Lines(compared, "after").Length);
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_current_state_compared_with_itself_lists_its_pain_points_detached_ones_included(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        await RaiseAsync(project, producer.Id, consumer.Id, "Saisie en double", 6m);
        var (document, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Papier égaré", 3m);
        await ChooseAsync(project, consumer.Id, point, "scored");
        await WithdrawAsync(project, consumer.Id, document);

        foreach (var compared in await CompareAsync(project, "current", "current", "false"))
        {
            Assert.Equal(JsonValueKind.Null, compared.GetProperty("indicators").ValueKind);
            Assert.Equal(compared.GetProperty("before_pain_points").ToString(), compared.GetProperty("after_pain_points").ToString());
            Assert.Equal(["Saisie en double", "Papier égaré"], Lines(compared, "after").Select(line => line.GetProperty("description").GetString()));
            Assert.Equal(Named(producer.Code, "Extraire"), StepOf(Line(compared, "after", "Saisie en double")));
            Assert.Null(StepOf(Line(compared, "after", "Papier égaré")));
            Assert.Equal(("scored", true), StateOf(Line(compared, "after", "Papier égaré")));
        }
    }

    /// <summary>
    /// The contributor fills the sheet of a step and leaves a draft: the roles read different sheets, and the same lines of
    /// pain points on both sides, which hang on no sheet.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_lines_are_the_same_for_a_facilitator_a_contributor_and_a_reader(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await StepSheets.MakeContributorActorAsync(project);
        var (producer, consumer) = await StepsAsync(project);
        await ValidateAsync(project, consumer.Id, "Saisir la demande", 10);
        var (_, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Saisie en double", 6m);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier")).ToString();
        using (var contributor = project.Contributor)
            await DraftAsync(contributor, consumer.Id, "Saisir en ligne", 30);
        await ChooseAsync(project, consumer.Id, point, "adopted");
        await RaiseAsync(project, consumer.Id, producer.Id, "Relance", 1m);

        var replies = await CompareAsync(project, milestone, "current");

        Assert.Equal(["drafts", "validated", "validated"], replies.Select(compared => compared.GetProperty("sheets").GetString()));
        Assert.Equal([1, 0, 0], replies.Select(compared => Changes(compared, "sheet").Length));
        foreach (var side in new[] { "before", "after" })
            Assert.Single(replies.Select(compared => compared.GetProperty($"{side}_pain_points").ToString()).Distinct(StringComparer.Ordinal));
        Assert.Equal((1, 2), (Lines(replies[2], "before").Length, Lines(replies[2], "after").Length));
        Assert.Equal(("adopted", false), StateOf(Line(replies[2], "after", "Saisie en double")));
    }

    /// <summary>
    /// ADR 121, point 8: no member of a line is named as an identifier, no value is one, and none of the identifiers of the
    /// project, its steps, documents, pain points or milestone shows in them.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task No_name_nor_value_of_a_pain_point_line_is_an_identifier(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var (producer, consumer) = await StepsAsync(project);
        var (kept, raised) = await RaiseAsync(project, producer.Id, consumer.Id, "Saisie en double", 6m);
        var (document, point) = await RaiseAsync(project, producer.Id, consumer.Id, "Papier égaré", 3m);
        await ChooseAsync(project, consumer.Id, point, "in_progress");
        await WithdrawAsync(project, consumer.Id, document);
        var milestone = IdOf(await SetAsync(project, "Avant l'atelier"));
        Guid[] known = [project.Id, project.RootMapId, project.FirstLaneId, producer.Id, consumer.Id, kept, raised, document, point, milestone];

        foreach (var compared in await CompareAsync(project, milestone.ToString(), "current"))
        {
            foreach (var side in new[] { "before", "after" })
            {
                var lines = compared.GetProperty($"{side}_pain_points");
                Assert.Equal(2, lines.GetArrayLength());
                Assert.All(Walk(lines), node =>
                {
                    Assert.False(node.Name == "id" || node.Name.EndsWith("_id", StringComparison.Ordinal), node.Name);
                    Assert.False(node.Value.ValueKind == JsonValueKind.String && Guid.TryParse(node.Value.GetString(), out _), $"{node.Name}: {node.Value}");
                });
                Assert.All(known, id => Assert.DoesNotContain(id.ToString(), lines.ToString(), StringComparison.OrdinalIgnoreCase));
            }
        }
    }

    /// <summary>Every member of a tree of the reply, with its name (empty for an item of a list).</summary>
    private static IEnumerable<(string Name, JsonElement Value)> Walk(JsonElement element, string name = "")
    {
        yield return (name, element);
        IEnumerable<(string Name, JsonElement Value)> children = element.ValueKind switch
        {
            JsonValueKind.Object => element.EnumerateObject().Select(property => (property.Name, property.Value)),
            JsonValueKind.Array => element.EnumerateArray().Select(item => (string.Empty, item)),
            _ => [],
        };
        foreach (var (childName, child) in children)
        {
            foreach (var node in Walk(child, childName))
                yield return node;
        }
    }
}
