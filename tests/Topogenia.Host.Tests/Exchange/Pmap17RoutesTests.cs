// Pmap17RoutesTests.cs
// The .pmap 1.7 through the whole host on a real database (3.6, lot 13 task 13.20): a file with notes, marks and translations of the 3.6 opens, its copy opens again as the same project, and its duplication keeps the notes without the sheets.

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class Pmap17RoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>A file 1.7 with every addition of the version: notes on the map, a step and a flow, marks, translations of the 3.6, a name of tool.</summary>
    private const string File17 = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Clôture", "language": "fr", "description": "La clôture du mois.",
            "description_translations": { "en": "The month end." },
            "tool_translations": [ { "name": "Tableur", "translations": { "en": "Spreadsheet" } } ] },
          "map": {
            "notes": [ { "text": "Légende : rouge = urgent", "ink_color": "red", "translations": { "en": "Legend: red = urgent" } }, { "text": "Mot raturé", "needs_review": true } ],
            "lanes": [ { "id": "c1", "name": "Comptable", "needs_review": true }, { "id": "c2", "name": "Direction" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Extraire", "needs_review": true,
                "notes": [ { "text": "Encre inconnue", "ink_color": "teal", "needs_review": true, "offset": { "x": -30, "y": 45 }, "translations": { "en": "Unknown ink" } },
                           { "text": "Doublon" }, { "text": "Doublon" } ],
                "sheet": { "actor": "Le comptable", "actor_translations": { "en": "The accountant" },
                  "purpose": "Sortir les chiffres.", "purpose_translations": { "en": "Get the figures." },
                  "tools": "Tableur",
                  "procedure": [
                    { "id": "op-a", "text": "Contrôler", "tool": "Tableur", "translations": { "en": "Check, first" } },
                    { "id": "op-b", "text": "Contrôler", "translations": { "en": "Check, second" } } ],
                  "outputs": [ { "id": "d1", "name": "Balance", "translations": { "en": "Trial balance" } } ] } },
              { "id": "e2", "lane": "c2", "label": "Valider",
                "sheet": { "uses": [ { "document": "d1", "pain_point": "La balance arrive tard.", "pain_point_translations": { "en": "The balance comes late." },
                  "action": "Avancer l'extraction.", "action_translations": { "en": "Extract earlier." } } ] } }
            ],
            "flows": [ { "source": "e1", "target": "e2", "needs_review": true, "notes": [ { "text": "Par courriel", "offset": { "x": 0, "y": 0 } } ] } ]
          }
        }
        """;

    private static async Task<JsonElement> OpenAsync(ApiClient admin, string content) =>
        (await admin.PostAsync("/api/projects/import-pmap", new { content, code = ApiProject.NewCode() })).Ok(201);

    private static async Task<string> CopyAsync(ApiClient client, JsonElement project) =>
        (await client.GetAsync($"/api/projects/{project.GetProperty("id").GetGuid()}/pmap?with_sheets=true")).Body;

    /// <summary>The notes and the marks of a copy, in the order of the file: the note lists as written, then each mark with the name of what bears it.</summary>
    private static List<string> NotesAndMarks(string copy)
    {
        var lines = new List<string>();
        Walk(JsonNode.Parse(copy)!["map"]);
        return lines;

        void Walk(JsonNode? node)
        {
            switch (node)
            {
                case JsonObject found:
                    if (found["notes"] is JsonArray notes)
                        lines.Add("notes " + notes.ToJsonString());
                    if (found["needs_review"] is { } mark && found["text"] is null)
                        lines.Add("mark " + ((found["name"] ?? found["label"])?.GetValue<string>() ?? "flow") + " " + mark.ToJsonString());
                    foreach (var child in found.Where(pair => pair.Key != "notes").Select(pair => pair.Value).ToList())
                        Walk(child);
                    break;
                case JsonArray list:
                    foreach (var child in list)
                        Walk(child);
                    break;
            }
        }
    }

    /// <summary>
    /// The lines of the procedure of a step of a copy: the text, the tool and the translation of each, in their order; every
    /// line has an identifier, and no two the same.
    /// </summary>
    private static List<(string? Text, string? Tool, string? Translation)> LinesOf(JsonNode step, string language)
    {
        var lines = step["sheet"]!["procedure"]!.AsArray();
        var ids = lines.Select(line => line!["id"]?.GetValue<string>()).ToList();
        Assert.All(ids, id => Assert.True(Guid.TryParse(id, out var found) && found != Guid.Empty, $"A line has no identifier: {id}"));
        Assert.Equal(ids.Count, ids.Distinct(StringComparer.Ordinal).Count());
        return [.. lines.Select(line => (line!["text"]?.GetValue<string>(), line["tool"]?.GetValue<string>(), line["translations"]?[language]?.GetValue<string>()))];
    }

    /// <summary>
    /// A copy without what changes from a project to the next: its date, its code, which the identifiers of its lanes, steps,
    /// documents and pain points begin with, and the identifiers of its operations, always new.
    /// </summary>
    private static JsonNode Comparable(string copy)
    {
        var code = JsonNode.Parse(copy)!["project"]!["code"]!.GetValue<string>();
        var node = JsonNode.Parse(copy.Replace("\"" + code, "\"CODE", StringComparison.Ordinal))!.AsObject();
        node.Remove("generated_at");
        Strip(node);
        return node;

        static void Strip(JsonNode? at)
        {
            switch (at)
            {
                case JsonObject found:
                    if (found["procedure"] is JsonArray lines)
                    {
                        foreach (var line in lines.OfType<JsonObject>())
                            line.Remove("id");
                    }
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

    /// <summary>The step of a label, on a map or on one of its details.</summary>
    private static JsonNode StepOf(JsonNode map, string label)
    {
        return Assert.Single(Every(map), step => step["label"]!.GetValue<string>() == label);

        static IEnumerable<JsonNode> Every(JsonNode at) => at["steps"]!.AsArray().SelectMany(step => step!["sub_map"] is { } detail ? Every(detail).Prepend(step) : [step]);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_1_7_opens_with_its_notes_and_its_copy_opens_again_as_the_same_project_and_its_duplication_keeps_the_notes(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;

        var opened = await OpenAsync(admin, File17);
        var copy = await CopyAsync(admin, opened);
        var again = await CopyAsync(admin, await OpenAsync(admin, copy));
        var duplicated = (await admin.PostAsync($"/api/projects/{opened.GetProperty("id").GetGuid()}/duplicate", new { code = ApiProject.NewCode() })).Ok(201);
        var ofDuplicate = await CopyAsync(admin, duplicated);

        // The copy says what the file said: six notes on three anchors, three marks beside those of the notes, every translation.
        Assert.Contains("\"version\": \"1.7\"", copy, StringComparison.Ordinal);
        var said = NotesAndMarks(copy);
        Assert.Equal(3, said.Count(line => line.StartsWith("notes ", StringComparison.Ordinal)));
        Assert.Equal(["mark Comptable true", "mark Extraire true", "mark flow true"], said.Where(line => line.StartsWith("mark ", StringComparison.Ordinal)));
        foreach (var text in new[] { "Légende : rouge = urgent", "Legend: red = urgent", "Mot raturé", "Encre inconnue", "Unknown ink", "\"ink_color\": \"other\"", "Par courriel",
            "The month end.", "The accountant", "Get the figures.", "Check, first", "Check, second", "Trial balance", "The balance comes late.", "Extract earlier.", "Spreadsheet" })
            Assert.Contains(text, copy, StringComparison.Ordinal);
        Assert.Equal(2, JsonNode.Parse(copy)!["map"]!["steps"]![0]!["notes"]!.AsArray().Count(note => note!["text"]!.GetValue<string>() == "Doublon"));
        // Two lines of the same text: each keeps its own tool and its own translation, under an identifier of its own.
        foreach (var file in new[] { copy, again })
            Assert.Equal([("Contrôler", "Tableur", "Check, first"), ("Contrôler", null, "Check, second")], LinesOf(JsonNode.Parse(file)!["map"]!["steps"]![0]!, "en"));
        // Opened again, the copy is the same project: nothing lost through the database.
        Assert.True(JsonNode.DeepEquals(Comparable(copy), Comparable(again)), "The copy of the project opened from the copy is not the copy.\n" + copy + "\n" + again);
        // The duplication keeps the notes, their translations and the marks, and takes no sheet.
        Assert.Equal(0, duplicated.GetProperty("sheets").GetInt32());
        Assert.Equal(said, NotesAndMarks(ofDuplicate));
        Assert.Contains("The month end.", ofDuplicate, StringComparison.Ordinal);
        Assert.DoesNotContain("\"sheet\"", ofDuplicate, StringComparison.Ordinal);
    }

    /// <summary>
    /// The review of the critical path, M1: an English file with French translations inserted under a step of a French
    /// project, saved in a real database; then the project copied, the copy opened again, and the project duplicated. The
    /// file has one language, French: each French text is the text, the English one its translation, and nothing is lost.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_1_7_of_another_language_inserted_then_copied_opened_again_and_duplicated_loses_no_text(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        // The file declares English; what it holds under "fr" are its French translations, the name of tool included.
        var english = File17.Replace("\"language\": \"fr\"", "\"language\": \"en\"", StringComparison.Ordinal).Replace("{ \"en\": ", "{ \"fr\": ", StringComparison.Ordinal);
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = english })).Ok();

        (await facilitator.PostAsync(insert, new { content = english, lane_id = project.FirstLaneId, column = 0, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();
        var copy = (await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body;
        var again = await CopyAsync(admin, await OpenAsync(admin, copy));
        var ofDuplicate = await CopyAsync(admin, (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201));

        Assert.Equal("fr", JsonNode.Parse(copy)!["project"]!["language"]!.GetValue<string>());
        foreach (var pair in new[] { ("\"text\": \"Unknown ink\"", "\"en\": \"Encre inconnue\""), ("\"purpose\": \"Get the figures.\"", "\"en\": \"Sortir les chiffres.\""),
            ("\"text\": \"Check, first\"", "\"en\": \"Contrôler\""), ("\"name\": \"Trial balance\"", "\"en\": \"Balance\""),
            ("\"pain_point\": \"The balance comes late.\"", "\"en\": \"La balance arrive tard.\""), ("\"action\": \"Extract earlier.\"", "\"en\": \"Avancer l'extraction.\"") })
        {
            Assert.Contains(pair.Item1, copy, StringComparison.Ordinal);
            Assert.Contains(pair.Item2, copy, StringComparison.Ordinal);
        }
        // The tool is turned as every text is (ADR 163, point 5): in the tools of the sheet, on the line that uses it, each line keeping its
        // own tool and its own translation, and in the names of the project.
        foreach (var file in new[] { copy, again }.Select(text => JsonNode.Parse(text)!))
        {
            var extract = StepOf(file["map"]!, "Extraire");
            Assert.Equal("Spreadsheet", extract["sheet"]!["tools"]!.GetValue<string>());
            Assert.Equal([("Check, first", "Spreadsheet", "Contrôler"), ("Check, second", null, "Contrôler")], LinesOf(extract, "en"));
            var tool = Assert.Single(file["project"]!["tool_translations"]!.AsArray())!;
            Assert.Equal(("Spreadsheet", "Tableur"), (tool["name"]!.GetValue<string>(), tool["translations"]!["en"]!.GetValue<string>()));
        }
        Assert.True(JsonNode.DeepEquals(Comparable(copy), Comparable(again)), "The copy of the project opened from the copy is not the copy.\n" + copy + "\n" + again);
        Assert.Equal(NotesAndMarks(copy), NotesAndMarks(ofDuplicate));
        Assert.Contains("\"text\": \"Unknown ink\"", ofDuplicate, StringComparison.Ordinal);
        Assert.Contains("\"en\": \"Encre inconnue\"", ofDuplicate, StringComparison.Ordinal);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_file_of_a_later_version_is_refused_for_its_version_alone(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var admin = project.Admin;
        var future = File17.Replace("\"version\": \"1.7\"", "\"version\": \"1.8\", \"future\": true", StringComparison.Ordinal);

        var refused = await admin.PostAsync("/api/projects/import-pmap", new { content = future, code = ApiProject.NewCode() });

        var fault = Assert.Single(refused.Refused(400, "FICHIER_INVALIDE").GetProperty("errors").EnumerateArray());
        Assert.Equal(("version", "PMAP_VERSION"), (fault.GetProperty("path").GetString(), fault.GetProperty("code").GetString()));
    }
}
