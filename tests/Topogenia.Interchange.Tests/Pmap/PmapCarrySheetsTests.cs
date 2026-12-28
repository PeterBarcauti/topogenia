// PmapCarrySheetsTests.cs
// A proposal of the assistant opened as a new project whose steps are those of its map of origin (3.6, ADR 082 and 163, finding F-02): what the answer writes wins, what it leaves out or cannot say (translations, status of a pain point, rules cited, routes, marks, glossary) stays; a text rewritten keeps nothing of the former one.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

/// <summary>
/// The answers are made from the map the assistant reads (`IPmapFormat.OutlineMap`, written as it is sent), then changed
/// as a model would: the gesture is replayed, not a document made for the test.
/// </summary>
public sealed class PmapCarrySheetsTests
{
    private static readonly DateTime At = new(2026, 12, 25, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    /// <summary>A project with everything a copy carries; its codes are REL-C01 to C03 and REL-E001 to E005 on its root map, the last one detailed (REL-C04, C05, E006 and E007).</summary>
    private const string File = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "code": "REL", "language": "fr", "workday_hours": 7.5, "fte_hours_per_month": 140, "glossary": "cale = block\nécart = gap",
            "tool_translations": [ { "name": "Jauge", "translations": { "en": "Gauge" } } ] },
          "rules": { "items": [ { "id": "REL-R1", "title": { "fr": "Deux mesures" }, "text": { "fr": "Toujours deux mesures." }, "status": "approved" } ] },
          "map": {
            "lanes": [
              { "id": "c1", "name": "Atelier", "color": "#D5F0E3", "headcount": 4, "translations": { "en": "Workshop" }, "needs_review": true },
              { "id": "c2", "name": "Qualité", "color": "#E5E0F8", "headcount": 2, "translations": { "en": "Quality" } },
              { "id": "c3", "name": "Logiciel", "type": "system", "color": "#FCE3D4" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Pièce reçue", "type": "start", "column": 0, "translations": { "en": "Part received" }, "volume": { "quantity": 40, "period": "month" } },
              { "id": "e2", "lane": "c1", "label": "Mesurer", "column": 1, "automation": "in_progress", "translations": { "en": "Measure" }, "value_class": "necessary", "needs_review": true,
                "raci": { "c2": "A", "c3": "I" },
                "sheet": {
                  "actor": "Mesureur", "actor_translations": { "en": "Gauger" },
                  "purpose": "Donner la cote.", "purpose_translations": { "en": "Give the measure." },
                  "tools": "Jauge", "frequency": "per_case", "duration_minutes": 5, "duration_min_minutes": 2, "duration_max_minutes": 9, "lead_time": { "value": 1, "unit": "day" },
                  "procedure": [
                    { "text": "Poser la cale", "tool": "Jauge", "nature": "check", "translations": { "en": "Set the block" } },
                    { "text": "Lire l’écart", "translations": { "en": "Read the gap" } } ],
                  "free_text": "Avec des gants.", "free_text_translations": { "en": "With gloves." },
                  "outputs": [ { "id": "d1", "name": "Relevé", "location": "C:\\Partage\\Releve", "share_confirmed": true, "medium": "paper", "translations": { "en": "Reading" } } ],
                  "inputs": [ { "name": "Plan", "location": "C:\\Partage\\Plan", "medium": "file", "wait_hours": 3, "translations": { "en": "Drawing" } } ],
                  "rules": [ "REL-R1" ] } },
              { "id": "e3", "lane": "c2", "label": "Cote bonne ?", "type": "decision", "column": 2, "translations": { "en": "Right measure?" },
                "sheet": {
                  "uses": [ { "document": "d1", "wait_hours": 4, "percent_complete_accurate": 80, "pain_point": "Relevé illisible", "lost_hours_per_month": 6,
                    "pain_point_code": "REL-I001", "pain_point_status": "in_progress", "pain_point_translations": { "en": "Unreadable reading" },
                    "action": "Saisir au clavier", "action_translations": { "en": "Type it" }, "owner": "Camille", "due_date": "2027-01-15" } ],
                  "rules": [ "REL-R1" ] } },
              { "id": "e4", "lane": "c1", "label": "Reprendre", "column": 3 },
              { "id": "e5", "lane": "c2", "label": "Classer", "column": 3,
                "sub_map": {
                  "notes": [ { "text": "Armoire du fond", "translations": { "en": "Cupboard at the back" } } ],
                  "lanes": [ { "id": "c4", "name": "Qualité", "color": "#E5E0F8", "headcount": 2, "translations": { "en": "Quality" } }, { "id": "c5", "name": "Archives" } ],
                  "steps": [
                    { "id": "e6", "lane": "c4", "label": "Tamponner", "column": 0, "translations": { "en": "Stamp" }, "raci": { "c5": "I" }, "notes": [ { "text": "Encre bleue" } ],
                      "sheet": { "purpose": "Dater le relevé.", "purpose_translations": { "en": "Date the reading." }, "outputs": [ { "id": "d2", "name": "Relevé daté" } ] } },
                    { "id": "e7", "lane": "c5", "label": "Ranger", "column": 1,
                      "sheet": { "uses": [ { "document": "d2", "pain_point": "Classeur plein", "lost_hours_per_month": 1, "pain_point_code": "REL-I002", "pain_point_status": "scored" } ] } } ],
                  "flows": [ { "source": "e6", "target": "e7", "label": "Lot", "route": { "from": "bottom" } } ] } } ],
            "flows": [
              { "source": "e1", "target": "e2" },
              { "source": "e2", "target": "e3", "label": "Bac", "translations": { "en": "Tray" }, "needs_review": true, "route": { "from": "bottom", "to": "left", "via": { "aisle": 1 } } },
              { "source": "e3", "target": "e4", "label": "non", "share": 30 },
              { "source": "e3", "target": "e5", "label": "oui", "share": 70 } ]
          }
        }
        """;

    private static ProjectWorkspace OpenedFrom(IPmapDocument document, string code)
    {
        var built = Format.Build(Context(), document, code, document.ProjectName, Inputs());
        return new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);
    }

    private static ProjectWorkspace Origin(string file = File)
    {
        Assert.NotNull(Read(file));
        return OpenedFrom(Format.Read(file, Languages, "ACI"), "REL");
    }

    /// <summary>The map as the assistant reads it: its answer starts from there.</summary>
    private static JsonNode MapRead(ProjectWorkspace origin) =>
        JsonNode.Parse(Format.Write(Format.OutlineMap(origin, origin.RootMap.Id, _ => Facilitator, null).Document, "Test", At))!;

    /// <summary>The whole copy of the project an answer opens from the root map of its origin, the codes of the new project said as those of the origin.</summary>
    private static JsonNode Opened(ProjectWorkspace origin, JsonNode answer) => WholeCopy(OpenedFrom(Carried(origin, answer, new PmapExtras([], [])), "PRO"));

    private static IPmapDocument Carried(ProjectWorkspace origin, JsonNode answer, PmapExtras extras) =>
        Format.Carry(Format.ReadProposal(answer.ToJsonString(), Languages, "ACI"), origin, origin.RootMap.Id, _ => Facilitator, extras);

    private static JsonNode WholeCopy(ProjectWorkspace workspace)
    {
        var copy = JsonNode.Parse(Format.Write(Format.Outline(workspace, _ => Facilitator, new PmapExtras([], [])).Document, "Test", At).Replace("PRO-", "REL-", StringComparison.Ordinal))!;
        copy["project"]!["code"] = "REL";
        // An operation takes a new identifier at every opening.
        foreach (var line in Steps(copy).SelectMany(step => step["sheet"]?["procedure"]?.AsArray() ?? []))
            line!.AsObject().Remove("id");
        return copy;
    }

    /// <summary>The steps of the root map of a document.</summary>
    private static IEnumerable<JsonObject> Steps(JsonNode document) => document["map"]!["steps"]!.AsArray().Select(step => step!.AsObject());

    private static JsonObject Step(JsonNode document, string id) => Steps(document).Single(step => step["id"]!.GetValue<string>() == id);

    private static JsonObject Flow(JsonNode document, string source, string target) => document["map"]!["flows"]!.AsArray()
        .Single(flow => (flow!["source"]!.GetValue<string>(), flow["target"]!.GetValue<string>()) == (source, target))!.AsObject();

    private static JsonNode Sheet(JsonNode document, string id) => Step(document, id)["sheet"]!;

    /// <summary>The value written at a place of a node, « absent » without it.</summary>
    private static string Said(JsonNode? node, params string[] path) => path.Aggregate(node, (at, name) => at?[name])?.ToJsonString(Plain).Trim('"') ?? "absent";

    private static readonly System.Text.Json.JsonSerializerOptions Plain = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    [Fact]
    public void An_answer_that_copies_the_sheets_keeps_the_translations_of_their_texts_of_their_documents_and_of_their_pain_points()
    {
        var origin = Origin();

        var opened = Opened(origin, MapRead(origin));

        var (measure, check) = (Sheet(opened, "REL-E002"), Sheet(opened, "REL-E003"));
        Assert.Equal(["Gauger", "Give the measure.", "With gloves.", "Set the block", "Read the gap", "Reading", "Drawing", "Unreadable reading", "Type it"],
        [
            Said(measure, "actor_translations", "en"), Said(measure, "purpose_translations", "en"), Said(measure, "free_text_translations", "en"),
            Said(measure["procedure"]![0], "translations", "en"), Said(measure["procedure"]![1], "translations", "en"),
            Said(measure["outputs"]![0], "translations", "en"), Said(measure["inputs"]![0], "translations", "en"),
            Said(check["uses"]![0], "pain_point_translations", "en"), Said(check["uses"]![0], "action_translations", "en"),
        ]);
    }

    [Fact]
    public void An_answer_that_copies_the_sheets_keeps_the_status_of_the_pain_points()
    {
        var origin = Origin();

        Assert.Equal("in_progress", Said(Sheet(Opened(origin, MapRead(origin)), "REL-E003")["uses"]![0], "pain_point_status"));
    }

    [Fact]
    public void An_answer_that_copies_the_sheets_keeps_the_rules_they_cite()
    {
        var origin = Origin();

        var opened = Opened(origin, MapRead(origin));

        Assert.Equal(("""["REL-R1"]""", """["REL-R1"]"""), (Said(Sheet(opened, "REL-E002"), "rules"), Said(Sheet(opened, "REL-E003"), "rules")));
    }

    [Fact]
    public void An_answer_that_copies_the_map_keeps_the_routes_and_the_marks_to_check()
    {
        var origin = Origin();

        var opened = Opened(origin, MapRead(origin));

        var flow = Flow(opened, "REL-E002", "REL-E003");
        Assert.Equal("""{"from":"bottom","to":"left","via":{"aisle":1}}""", Said(flow, "route"));
        Assert.Equal(("true", "true", "true"), (Said(flow, "needs_review"), Said(Step(opened, "REL-E002"), "needs_review"), Said(opened["map"]!["lanes"]![0], "needs_review")));
    }

    [Fact]
    public void The_glossary_of_the_project_of_origin_goes_with_its_words()
    {
        var origin = Origin();

        Assert.Equal("""cale = block\nécart = gap""", Said(Opened(origin, MapRead(origin)), "project", "glossary"));
    }

    [Fact]
    public void The_working_day_and_the_month_of_a_full_time_equivalent_an_answer_leaves_out_stay_those_of_the_origin()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        answer["project"]!.AsObject().Remove("workday_hours");
        answer["project"]!.AsObject().Remove("fte_hours_per_month");

        var opened = Opened(origin, answer);

        Assert.Equal(("7.5", "140"), (Said(opened, "project", "workday_hours"), Said(opened, "project", "fte_hours_per_month")));
    }

    [Fact]
    public void What_an_answer_leaves_out_of_a_step_a_lane_or_a_flow_kept_stays()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        foreach (var lane in answer["map"]!["lanes"]!.AsArray())
        {
            lane!.AsObject().Remove("color");
            lane.AsObject().Remove("headcount");
        }
        foreach (var step in answer["map"]!["steps"]!.AsArray())
        {
            step!.AsObject().Remove("raci");
            step.AsObject().Remove("volume");
        }
        foreach (var flow in answer["map"]!["flows"]!.AsArray())
            flow!.AsObject().Remove("share");

        var opened = Opened(origin, answer);

        Assert.Equal(["#D5F0E3 4", "#E5E0F8 2", "#FCE3D4 absent"], opened["map"]!["lanes"]!.AsArray().Select(lane => $"{Said(lane, "color")} {Said(lane, "headcount")}"));
        Assert.Equal("""{"REL-C02":"A","REL-C03":"I"}""", Said(Step(opened, "REL-E002"), "raci"));
        Assert.Equal("""{"quantity":40,"period":"month"}""", Said(Step(opened, "REL-E001"), "volume"));
        Assert.Equal(("30", "70"), (Said(Flow(opened, "REL-E003", "REL-E004"), "share"), Said(Flow(opened, "REL-E003", "REL-E005"), "share")));
    }

    [Fact]
    public void What_an_answer_leaves_out_of_a_sheet_stays()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        // The answer writes the purpose alone, in other words, and no sheet for the step that uses the output.
        Step(answer, "REL-E002")["sheet"] = new JsonObject { ["purpose"] = "Mesurer au centième." };
        Step(answer, "REL-E003").Remove("sheet");

        var sheet = Sheet(Opened(origin, answer), "REL-E002");

        Assert.Equal(("Mesurer au centième.", "absent"), (Said(sheet, "purpose"), Said(sheet, "purpose_translations")));
        Assert.Equal(("Mesureur", "Gauger", "Avec des gants."), (Said(sheet, "actor"), Said(sheet, "actor_translations", "en"), Said(sheet, "free_text")));
        Assert.Equal(("5", "2", "9"), (Said(sheet, "duration_minutes"), Said(sheet, "duration_min_minutes"), Said(sheet, "duration_max_minutes")));
        Assert.Equal((2, 1, 1), (sheet["procedure"]?.AsArray().Count ?? 0, sheet["outputs"]?.AsArray().Count ?? 0, sheet["inputs"]?.AsArray().Count ?? 0));
    }

    [Fact]
    public void A_document_and_a_line_rewritten_lose_their_translations_and_keep_what_the_answer_leaves_out()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        var written = Sheet(answer, "REL-E002");
        written["procedure"] = new JsonArray(new JsonObject { ["text"] = "Poser la cale" }, new JsonObject { ["text"] = "Noter l’écart" });
        written["outputs"] = new JsonArray(new JsonObject { ["id"] = "REL-E002-S1", ["name"] = "Fiche de relevé" });
        written["inputs"] = new JsonArray(new JsonObject { ["name"] = "Plan", ["location"] = "C:\\Autre\\Plan" });

        var sheet = Sheet(Opened(origin, answer), "REL-E002");

        var (first, second) = (sheet["procedure"]![0], sheet["procedure"]![1]);
        Assert.Equal(("Set the block", "Jauge", "check"), (Said(first, "translations", "en"), Said(first, "tool"), Said(first, "nature")));
        Assert.Equal(("Noter l’écart", "absent", "absent"), (Said(second, "text"), Said(second, "translations"), Said(second, "nature")));
        var (output, input) = (sheet["outputs"]![0], sheet["inputs"]![0]);
        Assert.Equal(("Fiche de relevé", "absent"), (Said(output, "name"), Said(output, "translations")));
        Assert.Equal((@"C:\\Partage\\Releve", "true", "paper"), (Said(output, "location"), Said(output, "share_confirmed"), Said(output, "medium")));
        Assert.Equal((@"C:\\Autre\\Plan", "Drawing", "3", "file"), (Said(input, "location"), Said(input, "translations", "en"), Said(input, "wait_hours"), Said(input, "medium")));
    }

    [Fact]
    public void The_uses_of_origin_follow_an_output_the_answer_names_by_another_identifier()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        Sheet(answer, "REL-E002")["outputs"] = new JsonArray(new JsonObject { ["id"] = "releve", ["name"] = "Relevé" });
        Step(answer, "REL-E003").Remove("sheet");

        var use = Assert.Single(Sheet(Opened(origin, answer), "REL-E003")["uses"]!.AsArray());

        Assert.Equal(("REL-E002-S1", "Relevé illisible", "in_progress"), (Said(use, "document"), Said(use, "pain_point"), Said(use, "pain_point_status")));
    }

    [Fact]
    public void A_pain_point_the_answer_leaves_out_stays_and_one_it_writes_in_other_words_is_another_one()
    {
        var origin = Origin();
        JsonNode UseOf(params (string Name, string Text)[] entries)
        {
            var answer = MapRead(origin);
            var use = new JsonObject { ["document"] = "REL-E002-S1" };
            foreach (var (name, text) in entries)
                use[name] = text;
            Sheet(answer, "REL-E003")["uses"] = new JsonArray(use);
            return Assert.Single(Sheet(Opened(origin, answer), "REL-E003")["uses"]!.AsArray())!;
        }

        var left = UseOf();
        Assert.Equal(("4", "80", "Relevé illisible", "Unreadable reading"), (Said(left, "wait_hours"), Said(left, "percent_complete_accurate"), Said(left, "pain_point"), Said(left, "pain_point_translations", "en")));
        Assert.Equal(("in_progress", "6", "Saisir au clavier", "Camille", "2027-01-15"),
            (Said(left, "pain_point_status"), Said(left, "lost_hours_per_month"), Said(left, "action"), Said(left, "owner"), Said(left, "due_date")));

        var planned = UseOf(("pain_point", "Relevé illisible"), ("action", "Changer de papier"));
        Assert.Equal(("in_progress", "Changer de papier", "absent", "Camille"), (Said(planned, "pain_point_status"), Said(planned, "action"), Said(planned, "action_translations"), Said(planned, "owner")));

        var other = UseOf(("pain_point", "Relevé en retard"));
        Assert.Equal(("4", "Relevé en retard", "absent"), (Said(other, "wait_hours"), Said(other, "pain_point"), Said(other, "pain_point_translations")));
        Assert.Equal(("reported", "absent", "absent"), (Said(other, "pain_point_status"), Said(other, "lost_hours_per_month"), Said(other, "action")));
    }

    /// <summary>A bound of the origin that would contradict what the answer writes is let go: kept, it would have the whole opening refused.</summary>
    [Theory]
    [InlineData("duration_minutes", 12, "12 2 absent")]
    [InlineData("duration_minutes", 1, "1 absent 9")]
    [InlineData("duration_max_minutes", 3, "absent 2 3")]
    [InlineData("duration_min_minutes", 20, "absent 20 absent")]
    public void A_duration_left_out_stays_while_it_is_in_order_with_what_the_answer_writes(string field, int minutes, string expected)
    {
        var origin = Origin();
        var answer = MapRead(origin);
        var written = Sheet(answer, "REL-E002").AsObject();
        foreach (var name in new[] { "duration_minutes", "duration_min_minutes", "duration_max_minutes" })
            written.Remove(name);
        written[field] = minutes;

        var sheet = Sheet(Opened(origin, answer), "REL-E002");

        Assert.Equal(expected, $"{Said(sheet, "duration_minutes")} {Said(sheet, "duration_min_minutes")} {Said(sheet, "duration_max_minutes")}");
    }

    [Fact]
    public void A_step_that_becomes_an_end_takes_no_sheet_no_role_and_no_class_and_the_project_opens()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        var step = Step(answer, "REL-E003");
        step["type"] = "end";
        step.Remove("sheet");
        answer["map"]!["flows"] = new JsonArray(new JsonObject { ["source"] = "REL-E001", ["target"] = "REL-E002" });
        var measure = Step(answer, "REL-E002");
        measure["type"] = "parallel";
        foreach (var name in new[] { "sheet", "raci", "value_class" })
            measure.Remove(name);

        var opened = Opened(origin, answer);

        Assert.Equal(("absent", "absent"), (Said(Step(opened, "REL-E003"), "sheet"), Said(Step(opened, "REL-E002"), "sheet")));
        Assert.Equal(("absent", "absent"), (Said(Step(opened, "REL-E002"), "raci"), Said(Step(opened, "REL-E002"), "value_class")));
    }

    [Fact]
    public void The_roles_follow_their_lanes_by_code_or_by_name_and_the_approver_of_the_answer_takes_the_place_of_the_former()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        // The second lane is renamed under its code, the third has an identifier of the assistant, and a new lane approves.
        var lanes = answer["map"]!["lanes"]!.AsArray();
        lanes[1] = new JsonObject { ["id"] = "REL-C02", ["name"] = "Contrôle qualité", ["type"] = "person" };
        lanes[2] = new JsonObject { ["id"] = "sys", ["name"] = "Logiciel", ["type"] = "system" };
        lanes.Add((JsonNode)new JsonObject { ["id"] = "chef", ["name"] = "Direction" });
        Step(answer, "REL-E002").Remove("raci");

        var opened = Opened(origin, answer);

        Assert.Equal("""{"REL-C02":"A","REL-C03":"I"}""", Said(Step(opened, "REL-E002"), "raci"));
        var renamed = opened["map"]!["lanes"]![1];
        Assert.Equal(("Contrôle qualité", "#E5E0F8", "2", "absent"), (Said(renamed, "name"), Said(renamed, "color"), Said(renamed, "headcount"), Said(renamed, "translations")));

        Step(answer, "REL-E002")["raci"] = new JsonObject { ["chef"] = "A" };
        Assert.Equal("""{"REL-C03":"I","REL-C04":"A"}""", Said(Step(Opened(origin, answer), "REL-E002"), "raci"));
    }

    /// <summary>An answer that numbers the lanes itself may give the code of one to another: the name says which lane it is.</summary>
    [Fact]
    public void A_lane_whose_code_was_given_to_another_is_known_by_its_name()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        answer["map"]!["lanes"] = new JsonArray(
            new JsonObject { ["id"] = "REL-C01", ["name"] = "Atelier" },
            new JsonObject { ["id"] = "REL-C02", ["name"] = "Logiciel", ["type"] = "system" },
            new JsonObject { ["id"] = "REL-C03", ["name"] = "Qualité" });
        foreach (var step in Steps(answer).Where(step => step["lane"]!.GetValue<string>() == "REL-C02"))
            step["lane"] = "REL-C03";
        Step(answer, "REL-E002").Remove("raci");

        var opened = Opened(origin, answer);

        Assert.Equal(["#D5F0E3 4", "#FCE3D4 absent", "#E5E0F8 2"], opened["map"]!["lanes"]!.AsArray().Select(lane => $"{Said(lane, "color")} {Said(lane, "headcount")}"));
        Assert.Equal("""{"REL-C02":"I","REL-C03":"A"}""", Said(Step(opened, "REL-E002"), "raci"));
        Assert.Equal("""{"from":"bottom","to":"left","via":{"aisle":1}}""", Said(Flow(opened, "REL-E002", "REL-E003"), "route"));
    }

    [Fact]
    public void A_step_moved_to_a_lane_that_had_a_role_loses_that_role_alone()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        var step = Step(answer, "REL-E002");
        step["lane"] = "REL-C02";
        step.Remove("raci");

        Assert.Equal("""{"REL-C03":"I"}""", Said(Step(Opened(origin, answer), "REL-E002"), "raci"));
    }

    [Fact]
    public void A_route_loses_its_passage_when_one_of_its_steps_leaves_its_cell_and_keeps_its_sides()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        Step(answer, "REL-E002")["row"] = 1;

        Assert.Equal("""{"from":"bottom","to":"left"}""", Said(Flow(Opened(origin, answer), "REL-E002", "REL-E003"), "route"));
    }

    [Fact]
    public void A_text_rewritten_was_read_again_and_loses_its_mark_to_check()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        answer["map"]!["lanes"]![0]!["name"] = "Atelier nord";
        Step(answer, "REL-E002")["label"] = "Mesurer la pièce";
        Flow(answer, "REL-E002", "REL-E003")["label"] = "Bac bleu";

        var opened = Opened(origin, answer);

        Assert.Equal(("absent", "absent", "absent"), (Said(opened["map"]!["lanes"]![0], "needs_review"), Said(Step(opened, "REL-E002"), "needs_review"),
            Said(Flow(opened, "REL-E002", "REL-E003"), "needs_review")));
        Assert.Equal("""{"from":"bottom","to":"left","via":{"aisle":1}}""", Said(Flow(opened, "REL-E002", "REL-E003"), "route"));
    }

    /// <summary>The assistant read the sheets in French; its answer opens an English project: their words are the English ones, the French beside them.</summary>
    [Fact]
    public void A_sheet_copied_in_the_words_read_takes_its_words_in_the_language_of_the_project_opened()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        answer["project"]!["language"] = "en";
        foreach (var translated in answer["map"]!["steps"]!.AsArray().Concat(answer["map"]!["lanes"]!.AsArray()).Concat(answer["map"]!["flows"]!.AsArray()))
            translated!.AsObject().Remove("translations");
        answer["project"]!.AsObject().Remove("translations");

        var opened = Opened(origin, answer);

        var (measure, check) = (Sheet(opened, "REL-E002"), Sheet(opened, "REL-E003"));
        Assert.Equal(("Give the measure.", "Donner la cote."), (Said(measure, "purpose"), Said(measure, "purpose_translations", "fr")));
        Assert.Equal(("Set the block", "Poser la cale", "Gauge"), (Said(measure["procedure"]![0], "text"), Said(measure["procedure"]![0], "translations", "fr"), Said(measure["procedure"]![0], "tool")));
        Assert.Equal(("Reading", "Relevé"), (Said(measure["outputs"]![0], "name"), Said(measure["outputs"]![0], "translations", "fr")));
        Assert.Equal(("Unreadable reading", "in_progress", "Type it"), (Said(check["uses"]![0], "pain_point"), Said(check["uses"]![0], "pain_point_status"), Said(check["uses"]![0], "action")));
    }

    /// <summary>
    /// The assistant does not see the detail of a step, whose lanes and documents have codes too: a lane it adds under one of
    /// them is a new lane, which takes nothing of the other.
    /// </summary>
    [Fact]
    public void A_new_lane_numbered_as_one_of_a_detail_the_assistant_does_not_see_takes_nothing_of_it()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        answer["map"]!["lanes"]!.AsArray().Add((JsonNode)new JsonObject { ["id"] = "REL-C04", ["name"] = "Direction" });
        answer["map"]!["steps"]!.AsArray().Add((JsonNode)new JsonObject { ["id"] = "neuve", ["lane"] = "REL-C04", ["label"] = "Signer", ["column"] = 4 });

        var opened = Opened(origin, answer);

        var added = opened["map"]!["lanes"]![3];
        Assert.Equal(("Direction", "absent"), (Said(added, "name"), Said(added, "headcount")));
        Assert.NotEqual("#E5E0F8", Said(added, "color"));
        var detail = Step(opened, "REL-E005")["sub_map"]!;
        Assert.Equal(["Qualité 2", "Archives absent"], detail["lanes"]!.AsArray().Select(lane => $"{Said(lane, "name")} {Said(lane, "headcount")}"));
    }

    /// <summary>A document the answer gives to another step has left the former: kept there too, one identifier would name two outputs and the opening be refused.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void An_output_the_answer_moves_to_another_step_is_not_kept_on_the_former(bool withoutSheet)
    {
        var origin = Origin();
        var answer = MapRead(origin);
        if (withoutSheet)
            Step(answer, "REL-E002").Remove("sheet");
        else
            Sheet(answer, "REL-E002").AsObject().Remove("outputs");
        var check = Sheet(answer, "REL-E003").AsObject();
        check.Remove("uses");
        check["outputs"] = new JsonArray(new JsonObject { ["id"] = "REL-E002-S1", ["name"] = "Relevé" });

        var opened = Opened(origin, answer);

        Assert.Null(Sheet(opened, "REL-E002")["outputs"]);
        Assert.Equal(["Relevé"], Sheet(opened, "REL-E003")["outputs"]!.AsArray().Select(output => Said(output, "name")));
        Assert.Null(Sheet(opened, "REL-E003")["uses"]);
    }

    /// <summary>A sheet that held nothing but an output the answer moves, or the use of one it leaves out, is no sheet any more: the opening counts those that hold something.</summary>
    [Theory]
    [InlineData(true, 4)]
    [InlineData(false, 3)]
    public void A_sheet_of_which_the_answer_leaves_nothing_is_not_counted_among_those_opened(bool moved, int sheets)
    {
        var held = moved ? """{ "outputs": [ { "id": "d3", "name": "Pièce reprise" } ] }""" : """{ "uses": [ { "document": "d1", "wait_hours": 2 } ] }""";
        var origin = Origin(File.Replace("\"label\": \"Reprendre\",", $"\"label\": \"Reprendre\", \"sheet\": {held},", StringComparison.Ordinal));
        var answer = MapRead(origin);
        Step(answer, "REL-E004").Remove("sheet");
        if (moved)
            Sheet(answer, "REL-E002")["outputs"]!.AsArray().Add((JsonNode)new JsonObject { ["id"] = "REL-E004-S1", ["name"] = "Pièce reprise" });
        else
        {
            Sheet(answer, "REL-E003").AsObject().Remove("uses");
            answer["map"]!["flows"]!.AsArray().Remove(Flow(answer, "REL-E001", "REL-E002"));
            answer["map"]!["flows"]!.AsArray().Remove(Flow(answer, "REL-E002", "REL-E003"));
            answer["map"]!["steps"]!.AsArray().Remove(Step(answer, "REL-E002"));
        }

        var built = Format.Build(Context(), Carried(origin, answer, new PmapExtras([], [])), "PRO", "Proposition", Inputs());

        Assert.Equal(sheets, built.Sheets);
    }

    [Fact]
    public void A_pain_point_the_answer_adds_takes_a_number_of_its_own_beside_the_ones_kept()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        var added = Sheet(answer, "REL-E002").AsObject();
        Sheet(answer, "REL-E003")["outputs"] = new JsonArray(new JsonObject { ["id"] = "avis", ["name"] = "Avis" });
        added["uses"] = new JsonArray(new JsonObject { ["document"] = "avis", ["pain_point"] = "Avis tardif" });

        var opened = Opened(origin, answer);

        var codes = new[] { Sheet(opened, "REL-E002")["uses"]![0], Sheet(opened, "REL-E003")["uses"]![0], Step(opened, "REL-E005")["sub_map"]!["steps"]![1]!["sheet"]!["uses"]![0] }
            .Select(use => Said(use, "pain_point_code")).ToList();
        Assert.Equal(3, codes.Distinct().Count());
        Assert.Equal("reported", Said(Sheet(opened, "REL-E002")["uses"]![0], "pain_point_status"));
    }

    /// <summary>The comments of presentation follow the steps and the flows kept, whatever becomes of their labels, as in place; those of a step or a flow left out go no further.</summary>
    [Fact]
    public void The_comments_of_presentation_follow_the_steps_and_the_flows_kept_in_every_language()
    {
        var origin = Origin();
        var steps = origin.All<Step>().ToDictionary(step => step.Label);
        var flows = origin.All<Flow>().ToDictionary(flow => origin.Step(flow.SourceStepId)!.Label + " > " + origin.Step(flow.TargetStepId)!.Label);
        PresentationComment OnStep(string label, string text, string language) => new(steps[label].Id, text, language, CommentSource.Manual, 1, At, Creator);
        FlowPresentationComment OnFlow(string ends, string text, string language) => new(flows[ends].Id, text, language, CommentSource.Manual, 1, At, Creator);
        var extras = new PmapExtras(
            [OnStep("Mesurer", "On mesure.", "fr"), OnStep("Mesurer", "We measure.", "en"), OnStep("Classer", "On classe.", "fr")],
            [OnFlow("Mesurer > Cote bonne ?", "Le bac passe.", "fr"), OnFlow("Cote bonne ? > Classer", "Tout va bien.", "fr")]);
        var answer = MapRead(origin);
        Step(answer, "REL-E002")["label"] = "Mesurer la pièce";
        answer["map"]!["steps"]!.AsArray().Remove(Step(answer, "REL-E005"));
        answer["map"]!["flows"]!.AsArray().Remove(Flow(answer, "REL-E003", "REL-E005"));

        var carried = Carried(origin, answer, extras);

        var written = JsonNode.Parse(Format.Write(carried, "Test", At))!;
        Assert.Equal("""{"text":"On mesure.","translations":{"en":"We measure."}}""", Said(Step(written, "REL-E002"), "comment"));
        Assert.Equal("""{"text":"Le bac passe."}""", Said(Flow(written, "REL-E002", "REL-E003"), "comment"));
        var built = Format.Build(Context(), carried, "PRO", "Proposition", Inputs());
        Assert.Equal((2, 1), (built.Comments.Count, built.FlowComments.Count));
    }

    /// <summary>
    /// The assistant reads the map open alone: an answer never means to take away the detail it does not see. As in place, a
    /// step kept keeps it; but once the answer brings a step of a detail up, it says what becomes of the levels, and the
    /// preview names the steps it leaves out.
    /// </summary>
    [Fact]
    public void A_step_kept_keeps_the_detail_the_answer_does_not_speak_of_unless_the_answer_changes_the_levels()
    {
        var origin = Origin();
        var answer = MapRead(origin);
        Assert.Null(Step(answer, "REL-E005")["sub_map"]);
        Step(answer, "REL-E005")["label"] = "Archiver";

        var opened = Opened(origin, answer);

        var detail = Step(opened, "REL-E005")["sub_map"]!;
        Assert.Equal(["Tamponner Stamp", "Ranger absent"], detail["steps"]!.AsArray().Select(step => $"{Said(step, "label")} {Said(step, "translations", "en")}"));
        Assert.Equal(["Armoire du fond"], detail["notes"]!.AsArray().Select(note => Said(note, "text")));
        Assert.Equal(("Encre bleue", "Date the reading."), (Said(detail["steps"]![0]!["notes"]![0], "text"), Said(detail["steps"]![0], "sheet", "purpose_translations", "en")));
        Assert.Null(opened["map"]!["notes"]);

        // The step becomes an end, which has no detail: the notes of the detail are not lost.
        Step(answer, "REL-E005")["type"] = "end";
        var ended = Opened(origin, answer);
        Assert.Null(Step(ended, "REL-E005")["sub_map"]);
        Assert.Equal(["Armoire du fond true", "Encre bleue true"], ended["map"]!["notes"]!.AsArray().Select(note => $"{Said(note, "text")} {Said(note, "needs_review")}"));

        var flat = MapRead(origin);
        flat["map"]!["steps"]!.AsArray().Add((JsonNode)new JsonObject { ["id"] = "REL-E006", ["lane"] = "REL-C02", ["label"] = "Tamponner", ["column"] = 4 });
        Assert.All(Steps(Opened(origin, flat)), step => Assert.Null(step["sub_map"]));
    }

    /// <summary>The whole gesture in one comparison: an answer that copies the map word for word opens the project a whole copy of it would.</summary>
    [Fact]
    public void An_answer_that_copies_the_map_word_for_word_opens_the_project_as_it_was()
    {
        var origin = Origin();
        var answer = MapRead(origin);

        Assert.Equal(WholeCopy(origin).ToJsonString(Indented), Opened(origin, answer).ToJsonString(Indented));
    }

    private static readonly System.Text.Json.JsonSerializerOptions Indented = new(Plain) { WriteIndented = true };
}
