// ProposalContentsRoutesTests.cs
// The contents of the 3.6 in a proposal through the whole host (lot 13 task 13.15, cadrage 2.4, 2.5, 3.9): the copy of a project translated into one language and pasted back, a general proposal on steps with and without a sheet, the actor that follows its lane, what a person confirmed kept, the names of tools, a detailed map of another language, the undo and the redo.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class ProposalContentsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static JsonObject In(string language, string text) => new() { [language] = text };

    private static JsonNode StepOf(JsonNode copy, int rank) => copy["map"]!["steps"]![rank - 1]!;

    private static JsonArray Tools(params (string Name, string Text)[] tools) =>
        [.. tools.Select(tool => (JsonNode)new JsonObject { ["name"] = tool.Name, ["translations"] = In("en", tool.Text) })];

    /// <summary>The copy without its translations, its codes and versions kept: what a translation must leave as it was.</summary>
    private static string WithoutTranslations(JsonObject copy)
    {
        var node = copy.DeepClone();
        Strip(node);
        return node.ToJsonString();

        static void Strip(JsonNode? at)
        {
            switch (at)
            {
                case JsonObject found:
                    foreach (var key in found.Select(pair => pair.Key).Where(key => key.EndsWith("translations", StringComparison.Ordinal)).ToList())
                        found.Remove(key);
                    foreach (var child in found.Select(pair => pair.Value).ToList())
                        Strip(child);
                    break;
                case JsonArray list:
                    foreach (var child in list)
                        Strip(child);
                    break;
            }
        }
    }

    /// <summary>Test 1 of the reading grid: every text of the 3.6 translated in the copy, offline, then pasted back on the project that gave it.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_copy_translated_offline_and_pasted_back_translates_the_whole_project_and_changes_nothing_else(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var sheet = (await bench.Client.GetAsync($"/api/steps/{await bench.StepIdAsync(bench.Step(1))}/sheet")).Ok();
        (await bench.Client.PostAsync($"/api/steps/{await bench.StepIdAsync(bench.Step(1))}/sheet/validate", null, sheet.GetProperty("version").GetInt32())).Ok();
        var before = await bench.CopyAsync();
        var proposal = before.DeepClone();
        // A translation up to one and a half times the bound of its original (3.6): 5,200 characters for a purpose of 4,000 at most.
        var longPurpose = string.Join(' ', Enumerable.Repeat("measure", 650));
        proposal["project"]!["description_translations"] = new JsonObject { ["en"] = "The records of the workshop.", ["ja"] = "記録" };
        proposal["project"]!["tool_translations"] = Tools(("Tableur", "Spreadsheet"), ("messagerie", "Mail"), ("Inconnu", "Unknown"));
        proposal["map"]!["notes"]![0]!["translations"] = In("en", "Legend: red = urgent");
        proposal["map"]!["notes"]!.AsArray().Add(new JsonObject { ["text"] = "Une note de plus" });
        proposal["map"]!["lanes"]![0]!["needs_review"] = true;
        var first = StepOf(proposal, 1);
        first["label"] = "Mesurer la pièce";
        first["translations"] = new JsonObject { ["en"] = "Measure", ["ja"] = "測る" };
        first["notes"]![0]!["translations"] = In("en", "Check the delay");
        first["sheet"]!["actor_translations"] = In("en", "The technician");
        first["sheet"]!["purpose"] = "Relever une autre cote.";
        first["sheet"]!["purpose_translations"] = In("en", longPurpose);
        first["sheet"]!["free_text_translations"] = In("en", "See the binder.");
        foreach (var (line, rank) in first["sheet"]!["procedure"]!.AsArray().Select((line, index) => (line!, index + 1)))
            line["translations"] = In("en", $"Line {rank}");
        first["sheet"]!["outputs"]![0]!["translations"] = In("en", "Record of sizes");
        first["sheet"]!["inputs"]![0]!["translations"] = In("en", "Drawing of the part");
        var use = StepOf(proposal, 2)["sheet"]!["uses"]![0]!;
        use["pain_point_translations"] = In("en", "The record comes late.");
        use["action_translations"] = In("en", "Measure earlier.");
        // The two operations of the same text change places in the file: each keeps its translation by its identifier.
        var lines = first["sheet"]!["procedure"]!.AsArray();
        var moved = lines[0]!;
        lines.RemoveAt(0);
        lines.Insert(1, moved);

        var preview = await bench.ApplyAsync(proposal, "en");

        var expected = new[]
        {
            "project.description Les relevés de l'atelier. = The records of the workshop. auto",
            "step.label Mesurer = Measure auto",
            "sheet.actor Le technicien = The technician auto",
            $"sheet.purpose Relever la cote. = {longPurpose} auto",
            "sheet.free_text Voir le classeur. = See the binder. auto",
            "operation.text Contrôler = Line 1 auto",
            "operation.text Contrôler = Line 2 auto",
            "operation.text Ranger = Line 3 auto",
            "document.name Relevé de cotes = Record of sizes auto",
            "document.name Plan de la pièce = Drawing of the part auto",
            "pain_point.description Le relevé arrive tard. = The record comes late. auto",
            "pain_point.action Avancer la mesure. = Measure earlier. auto",
            "note.text Légende : rouge = urgent = Legend: red = urgent auto",
            "note.text Vérifier le délai = Check the delay auto",
            "tool.name Tableur = Spreadsheet auto",
            "tool.name Messagerie = Mail auto",
        };
        Assert.Equal(expected.Order(StringComparer.Ordinal), (await bench.TranslationsAsync("en")).Order(StringComparer.Ordinal));
        Assert.Empty(await bench.TranslationsAsync("ja"));
        // The preview gave each of these texts, with its field, and no other.
        var said = preview.GetProperty("translations").EnumerateArray().Select(text =>
            $"{text.GetProperty("kind").GetString()}.{text.GetProperty("field").GetString()} {text.GetProperty("original").GetString()} = {text.GetProperty("text").GetString()} auto");
        Assert.Equal(expected.Order(StringComparer.Ordinal), said.Order(StringComparer.Ordinal));
        // Nothing of the original moved: neither text, note, mark nor sheet, and the validated sheet stays validated.
        Assert.Equal(WithoutTranslations(before), WithoutTranslations(await bench.CopyAsync()));
        var after = (await bench.Client.GetAsync($"/api/steps/{await bench.StepIdAsync(bench.Step(1))}/sheet")).Ok();
        Assert.Equal("validated", after.GetProperty("status").GetString());
        Assert.DoesNotContain((await bench.WorkspaceAsync()).All<Lane>(), lane => lane.NeedsReview);
    }

    /// <summary>
    /// Test 2 of the reading grid: a general proposal gives the sheet of a step that has one, that has only a document, that
    /// has none; the first two keep all they had and take the translations.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_general_proposal_translates_the_sheets_that_exist_and_writes_those_that_do_not(EngineKind kind)
    {
        using var bench = await ProposalBench.OpenAsync(await hosts.OfAsync(kind));
        var third = await bench.StepIdAsync(bench.Step(3));
        (await bench.Client.PostAsync($"/api/steps/{third}/documents", new { direction = "output", name = "Dossier rangé" })).Ok();
        var before = await bench.WorkspaceAsync();
        var proposal = (await bench.CopyAsync()).DeepClone();
        proposal["project"]!["tool_translations"] = Tools(("Tableur", "Spreadsheet"), ("Pied à coulisse", "Caliper"));
        var sheet = StepOf(proposal, 1)["sheet"]!;
        sheet["purpose_translations"] = In("en", "Take the size.");
        sheet["procedure"]![1]!["translations"] = In("en", "Check again");
        sheet["outputs"]![0]!["translations"] = In("en", "Record of sizes");
        StepOf(proposal, 2)["sheet"]!["uses"]![0]!["pain_point_translations"] = In("en", "The record comes late.");
        StepOf(proposal, 3)["sheet"] = new JsonObject
        {
            ["purpose"] = "Garder une trace.", ["purpose_translations"] = In("en", "Keep a record."),
            ["outputs"] = new JsonArray(new JsonObject { ["id"] = $"{bench.Step(3)}-S1", ["name"] = "Dossier rangé", ["translations"] = In("en", "Filed folder") }),
        };
        proposal["map"]!["steps"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "new", ["lane"] = $"{bench.Code}-C02", ["label"] = "Peser", ["column"] = 3, ["translations"] = In("en", "Weigh"),
            ["sheet"] = new JsonObject
            {
                ["actor"] = "Le contrôleur", ["actor_translations"] = In("en", "The inspector"), ["purpose"] = "Connaître la masse.", ["purpose_translations"] = In("en", "Know the mass."),
                ["tools"] = "Pied à coulisse", ["procedure"] = new JsonArray(new JsonObject { ["text"] = "Poser la pièce", ["translations"] = In("en", "Lay the part") }),
                ["outputs"] = new JsonArray(new JsonObject { ["id"] = "masse", ["name"] = "Masse", ["translations"] = In("en", "Mass") }),
                ["uses"] = new JsonArray(new JsonObject
                {
                    ["document"] = $"{bench.Step(1)}-S1", ["pain_point"] = "La cote manque.", ["pain_point_translations"] = In("en", "The size is missing."),
                }),
            },
        });

        var preview = await bench.ApplyAsync(proposal);

        var changes = ProposalBench.Changes(preview);
        Assert.Contains($"step {bench.Step(1)} changed translations", changes);
        Assert.Contains($"step {bench.Step(3)} changed translations", changes);
        Assert.Contains($"project {bench.Code} changed translations", changes);
        Assert.Equal(new[]
        {
            "document.name Dossier rangé = Filed folder auto", "document.name Masse = Mass auto", "document.name Relevé de cotes = Record of sizes auto",
            "operation.text Contrôler = Check again auto", "operation.text Poser la pièce = Lay the part auto",
            "pain_point.description La cote manque. = The size is missing. auto", "pain_point.description Le relevé arrive tard. = The record comes late. auto",
            "sheet.actor Le contrôleur = The inspector auto", "sheet.purpose Connaître la masse. = Know the mass. auto", "sheet.purpose Relever la cote. = Take the size. auto",
            "step.label Peser = Weigh auto", "tool.name Pied à coulisse = Caliper auto", "tool.name Tableur = Spreadsheet auto",
        }.Order(StringComparer.Ordinal), (await bench.TranslationsAsync("en")).Order(StringComparer.Ordinal));
        // The sheets, the documents and the uses that existed are the ones that exist, down to their versions; the step
        // with a document alone took no sheet.
        var after = await bench.WorkspaceAsync();
        Assert.All(before.All<StepSheet>(), row => Assert.Equal(row, after.All<StepSheet>().Single(kept => kept.Id == row.Id)));
        Assert.All(before.All<Document>(), row => Assert.Equal(row, after.All<Document>().Single(kept => kept.Id == row.Id)));
        Assert.Equal(before.All<SheetOperation>().OrderBy(row => row.Id), after.All<SheetOperation>().Where(row => before.All<StepSheet>().Any(owner => owner.Id == row.SheetId)).OrderBy(row => row.Id));
        Assert.Null(SheetQueries.SheetOf(after, third));
        Assert.Equal(before.All<Document>().Count() + 1, after.All<Document>().Count());
        var added = after.All<Step>().Single(step => step.Label == "Peser");
        Assert.Equal(SheetStatus.Draft, SheetQueries.SheetOf(after, added.Id)!.Status);
    }
}
