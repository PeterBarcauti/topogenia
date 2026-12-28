// UndoOfNewToolsRoutesTests.cs
// The names of tools an operation brings, at its undo and at its redo, through the whole host on both databases: they stay with the sheets that cite them since, never twice, and what the project writes then is read again.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Assistant;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// Two operations of the undo stack write sheets, and with them the names of tools of the project: a file inserted with its
/// sheets and a proposal applied. The save of a sheet is out of the stack: another sheet may cite the tool before the undo.
/// </summary>
public sealed class UndoOfNewToolsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The operation that brings the tool.</summary>
    public enum Door
    {
        InsertedFile,
        AppliedProposal,
    }

    private const string Tool = "Pied à coulisse";

    /// <summary>A sub-process whose only sheet cites a tool the project does not have, with its translation.</summary>
    private const string Weighing = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Pesée", "language": "fr", "tool_translations": [ { "name": "Pied à coulisse", "translations": { "en": "Caliper" } } ] },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Peser", "column": 0, "sheet": { "purpose": "Connaître la cote.", "tools": "Pied à coulisse" } } ]
          }
        }
        """;

    public static TheoryData<EngineKind, Door> Doors()
    {
        var cases = new TheoryData<EngineKind, Door>();
        foreach (var kind in new[] { EngineKind.Sqlite, EngineKind.SqlServer })
        {
            foreach (var door in new[] { Door.InsertedFile, Door.AppliedProposal })
                cases.Add(kind, door);
        }
        return cases;
    }

    /// <summary>A project whose operation done last brought the tool, cited by one sheet, with its English translation.</summary>
    private async Task<ProposalBench> BroughtAsync(EngineKind kind, Door door)
    {
        var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        if (door == Door.InsertedFile)
        {
            var url = $"/api/maps/{bench.MapId}/insert-pmap";
            var lane = (await bench.MapAsync()).GetProperty("lanes")[0].GetProperty("id").GetGuid();
            var preview = (await bench.Client.PostAsync($"{url}/preview", new { content = Weighing })).Ok();
            (await bench.Client.PostAsync(url, new { content = Weighing, lane_id = lane, column = 4, row = 0, with_sheets = true }, ProposalBench.VersionOf(preview))).Ok();
        }
        else
        {
            var proposal = await bench.CopyAsync();
            proposal["project"]!["tool_translations"] = new JsonArray(new JsonObject { ["name"] = Tool, ["translations"] = new JsonObject { ["en"] = "Caliper" } });
            proposal["map"]!["steps"]!.AsArray().Add(new JsonObject
            {
                ["id"] = "new", ["lane"] = $"{bench.Code}-C02", ["label"] = "Pesée", ["column"] = 4,
                ["sheet"] = new JsonObject { ["purpose"] = "Connaître la cote.", ["tools"] = Tool },
            });
            await bench.ApplyAsync(proposal);
        }
        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
        Assert.Contains("Pesée", await LabelsAsync(bench));
        return bench;
    }

    /// <summary>The sheet of the third step, which the operation does not touch, saved with the tool: out of the undo stack. A new purpose makes it a change.</summary>
    private static async Task CiteAsync(ProposalBench bench, string purpose = "Garder une trace.")
    {
        var step = await bench.StepIdAsync(bench.Step(3));
        (await bench.Client.PutAsync($"/api/steps/{step}/sheet", new { fields = new { purpose = new { value = purpose }, tools = new { value = Tool } } },
            await StepSheets.ReadVersionAsync(bench.Client, step))).Ok();
    }

    /// <summary>Each tool of that name with its translations, as the database holds them; no translation is left without its tool.</summary>
    private static async Task<List<string>> ToolsAsync(ProposalBench bench)
    {
        var workspace = await bench.WorkspaceAsync();
        var texts = workspace.All<Translation>().Where(text => text.ObjectType == TranslationObject.Tool).OrderBy(text => text.Language, StringComparer.Ordinal).ToList();
        Assert.All(texts, text => Assert.NotNull(workspace.Find<ProjectTool>(ProjectTool.KeyOf(text.ObjectId))));
        return [.. workspace.All<ProjectTool>().Where(tool => tool.Name == Tool)
            .Select(tool => string.Join(" | ", texts.Where(text => text.ObjectId == tool.Id).Select(text => $"{text.Language} {text.Text}")))];
    }

    private static async Task<List<string?>> LabelsAsync(ProposalBench bench) =>
        [.. (await bench.MapAsync()).GetProperty("steps").EnumerateArray().Select(step => step.GetProperty("label").GetString())];

    private static async Task ReplayAsync(ProposalBench bench, string gesture) => (await bench.Client.PostAsync($"/api/maps/{bench.MapId}/{gesture}")).Ok();

    /// <summary>What the third step reads of its tool in English.</summary>
    private static async Task<string?> ReadInEnglishAsync(ProposalBench bench)
    {
        var sheet = (await bench.Client.GetAsync($"/api/steps/{await bench.StepIdAsync(bench.Step(3))}/sheet")).Ok();
        var tool = Assert.Single(sheet.GetProperty("cited_tools").EnumerateArray());
        return tool.GetProperty("translations").TryGetProperty("en", out var english) ? english.GetProperty("text").GetString() : null;
    }

    /// <summary>The package of the project is accepted by an import, and a milestone set now opens as a project: both with the tool and its translation.</summary>
    private static async Task AssertWrittenAndReadAgainAsync(ProposalBench bench)
    {
        var package = await bench.Client.PostAsync($"/api/projects/{bench.ProjectId}/export", new { without_people = true, with_milestones = true });
        Assert.Equal(200, package.Status);
        var imported = (await bench.Client.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", package.Bytes, null)).Ok(201);
        var milestone = MilestoneCalls.Of((await bench.Client.PostAsync(MilestoneCalls.MilestonesUrl(bench.ProjectId), new { name = "Après", note = (string?)null })).Ok())[^1];
        var opened = (await bench.Client.PostAsync(MilestoneCalls.Open(bench.ProjectId, MilestoneCalls.IdOf(milestone)), new { code = ApiProject.NewCode() })).Ok(201);
        foreach (var project in new[] { imported, opened })
        {
            var copy = await bench.Client.GetAsync($"/api/projects/{project.GetProperty("id").GetGuid()}/pmap?with_sheets=true");
            Assert.Equal(200, copy.Status);
            var tool = Assert.Single(JsonNode.Parse(copy.Body)!["project"]!["tool_translations"]!.AsArray(), tool => (string?)tool!["name"] == Tool);
            Assert.Equal("Caliper", (string?)tool!["translations"]!["en"]);
        }
    }

    [Theory]
    [MemberData(nameof(Doors))]
    public async Task A_tool_another_sheet_cites_since_stays_with_its_translation_when_the_operation_that_brought_it_is_undone(EngineKind kind, Door door)
    {
        using var bench = await BroughtAsync(kind, door);
        await CiteAsync(bench);
        Assert.Equal("Caliper", await ReadInEnglishAsync(bench));

        await ReplayAsync(bench, "undo");

        Assert.DoesNotContain("Pesée", await LabelsAsync(bench));
        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
        Assert.Equal("Caliper", await ReadInEnglishAsync(bench));
        await AssertWrittenAndReadAgainAsync(bench);
    }

    /// <summary>The save after the undo used to write the name a second time, and the redo to bring the first one back beside it.</summary>
    [Theory]
    [MemberData(nameof(Doors))]
    public async Task A_sheet_saved_between_the_undo_and_the_redo_never_leaves_two_tools_of_one_name_and_the_files_are_read_again(EngineKind kind, Door door)
    {
        using var bench = await BroughtAsync(kind, door);
        await CiteAsync(bench);
        await ReplayAsync(bench, "undo");
        await CiteAsync(bench, "Garder une trace un an.");

        await ReplayAsync(bench, "redo");

        Assert.Contains("Pesée", await LabelsAsync(bench));
        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
        await AssertWrittenAndReadAgainAsync(bench);

        // The same again from the redo, whose own entry the undo reads now.
        await ReplayAsync(bench, "undo");
        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
        await ReplayAsync(bench, "redo");
        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
    }

    /// <summary>The tool nothing cited any more went with the undo; a sheet cites its name since: the redo gives its translation to that tool.</summary>
    [Theory]
    [MemberData(nameof(Doors))]
    public async Task A_name_written_again_after_the_undo_takes_the_translation_the_redo_brings_back_and_stays_alone(EngineKind kind, Door door)
    {
        using var bench = await BroughtAsync(kind, door);
        await ReplayAsync(bench, "undo");
        Assert.Empty(await ToolsAsync(bench));
        await CiteAsync(bench);
        Assert.Equal([string.Empty], await ToolsAsync(bench));

        await ReplayAsync(bench, "redo");

        Assert.Equal(["en Caliper"], await ToolsAsync(bench));
        Assert.Equal("Caliper", await ReadInEnglishAsync(bench));
        await AssertWrittenAndReadAgainAsync(bench);
    }

    /// <summary>The witness: a tool no other sheet cites goes with its operation, and comes back with it as it was, corrected by hand since.</summary>
    [Theory]
    [MemberData(nameof(Doors))]
    public async Task A_tool_no_other_sheet_cites_goes_with_the_undo_and_comes_back_with_the_redo_as_it_was(EngineKind kind, Door door)
    {
        using var bench = await BroughtAsync(kind, door);
        var tool = (await bench.WorkspaceAsync()).All<ProjectTool>().Single(tool => tool.Name == Tool);
        (await bench.Client.PutAsync($"/api/projects/{bench.ProjectId}/translations/tool/{tool.Id}", new { translations = new { en = "Vernier caliper", ja = "ノギス" } }, tool.Version)).Ok();

        await ReplayAsync(bench, "undo");
        Assert.Empty(await ToolsAsync(bench));
        await ReplayAsync(bench, "redo");

        Assert.Equal(["en Vernier caliper | ja ノギス"], await ToolsAsync(bench));
        Assert.Equal(tool.Id, (await bench.WorkspaceAsync()).All<ProjectTool>().Single(kept => kept.Name == Tool).Id);
    }
}
