// WholeProjectJourneyTests.Dressing.cs
// What the project of the journey carries beside its texts (lot 13): its people, its colours, its rules, its summaries, its roles, a route drawn by hand, the words said in presentation, its settings, an English process inserted with its marks « to check », and several notes on one step.

using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Rules;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>The rules of the workshop, one of them in French alone.</summary>
    private static readonly byte[] Rules = TestRules.Bytes(TestRules.Document(
        """
        { "id": "MES-001", "title": { "fr": "Relevé signé", "en": "Signed reading" }, "text": { "fr": "Tout relevé porte une signature.", "en": "Every reading bears a signature." },
          "status": "approved", "version": 2 }
        """,
        """{ "id": "MES-002", "title": "Pièce froide", "text": "Une pièce se mesure froide.", "status": "proposed" }"""));

    /// <summary>
    /// An English process: its lane, its first step, its flow and two of its notes marked « to check », its first sheet
    /// complete, its second step with a pain point and its action on the document of the first. Only its name and one of
    /// its two tools have a French name.
    /// </summary>
    private const string English = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Calibration", "language": "en", "translations": { "fr": "Étalonnage" },
            "tool_translations": [ { "name": "Caliper", "translations": { "fr": "Pied à coulisse" } } ] },
          "map": {
            "summary": { "text": "The block, then the gap." },
            "notes": [ { "text": "Read on the door", "needs_review": true } ],
            "lanes": [ { "id": "l1", "name": "Reference room", "needs_review": true } ],
            "steps": [
              { "id": "s1", "lane": "l1", "label": "Set the gauge block", "column": 0, "needs_review": true,
                "notes": [ { "text": "Block of 20 mm", "ink_color": "turquoise", "needs_review": true, "offset": { "x": -30, "y": 45 } }, { "text": "Block of 10 mm", "ink_color": "green" } ],
                "sheet": { "actor": "Reference room", "purpose": "Check the caliper.", "tools": "Caliper, Gauge block", "free_text": "Wear gloves.",
                  "procedure": [ { "text": "Close the jaws", "tool": "Caliper" }, { "text": "Read zero" } ], "outputs": [ { "id": "d1", "name": "Calibration card", "medium": "paper" } ] } },
              { "id": "s2", "lane": "l1", "label": "Read the gap", "column": 1,
                "sheet": { "purpose": "Know the gap.",
                  "uses": [ { "document": "d1", "pain_point": "The card is hard to read.", "action": "Print it larger.", "owner": "The workshop", "due_date": "2027-03-01" } ] } }
            ],
            "flows": [ { "source": "s1", "target": "s2", "label": "Card", "needs_review": true, "notes": [ { "text": "By hand" } ] } ]
          }
        }
        """;

    /// <summary>The English process inserted after the last step, its sheets taken, the first one validated in English; gives its first step.</summary>
    private static async Task<Guid> InsertEnglishAsync(ApiProject project, ApiClient facilitator)
    {
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = English })).Ok();
        var reply = (await facilitator.PostAsync(insert, new { content = English, lane_id = project.FirstLaneId, column = 3, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();
        var step = (await project.MapAsync(reply.GetProperty("ids")[0].GetGuid())).GetProperty("steps").EnumerateArray()
            .Single(found => found.GetProperty("label").GetString() == "Set the gauge block").GetProperty("id").GetGuid();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        await SaidAsync(facilitator, $"/api/steps/{step}/presentation-comment", "Here the block is set.", "en");
        return step;
    }

    /// <summary>
    /// The settings of the project and what a person sets on its map: the working time, the classification, the glossary,
    /// the rules and a voice; a lane with its colour, its headcount and the contributor who holds it; a step with its
    /// value, its automation and the reader it is given to; two roles; a flow drawn by hand; the summaries of two maps.
    /// </summary>
    private static async Task DressAsync(ApiProject project, ApiClient facilitator, (Guid Lane, Guid Inspection, Guid Measure, Guid File, Guid Flow, Guid Detail) at)
    {
        var url = $"/api/projects/{project.Id}";
        (await facilitator.PutAsync($"{url}/work-time", new { workday_hours = 7.5, fte_hours_per_month = 150 }, await project.ProjectVersionAsync())).Ok();
        (await facilitator.PutAsync($"{url}/classification", new { classification = "confidential" }, await project.ProjectVersionAsync())).Ok();
        (await facilitator.PutAsync($"{url}/translation-glossary", new { glossary = "cote = dimension" }, await project.ProjectVersionAsync())).Ok();
        (await facilitator.PutAsync($"{url}/presentation-voices/fr", new { name = "Voix claire", local = true }, await project.VoiceVersionAsync("fr"))).Ok();
        await TestRules.LoadAsync(facilitator, project.Id, Rules);

        var members = (await facilitator.GetAsync(url)).Ok().GetProperty("members").EnumerateArray()
            .ToDictionary(member => member.GetProperty("login").GetString()!, member => member.GetProperty("user_id").GetGuid(), StringComparer.OrdinalIgnoreCase);
        (await facilitator.PatchAsync($"/api/lanes/{at.Lane}", new { color = "#AA3366", headcount = 3, actor_user_id = members[Logins.Contributor] }, await project.LaneVersionAsync(at.Lane))).Ok();
        (await facilitator.PatchAsync($"/api/steps/{at.Measure}", new { value_class = "necessary", automation_status = "in_progress", assignee_user_id = members[Logins.Reader] },
            await project.StepVersionAsync(at.Measure))).Ok();
        (await facilitator.PutAsync($"/api/steps/{at.Measure}/raci", new { lane_id = at.Inspection, role = "A" }, await project.StepVersionAsync(at.Measure))).Ok();
        (await facilitator.PutAsync($"/api/steps/{at.File}/raci", new { lane_id = at.Inspection, role = "C" }, await project.StepVersionAsync(at.File))).Ok();
        (await facilitator.PutAsync($"/api/flows/{at.Flow}/route", new { source_side = "right", target_side = "left", via = new { aisle = 0 } },
            StructureCalls.FlowOf(await project.MapAsync(), at.Flow).GetProperty("version").GetInt32())).Ok();
        await SaidAsync(facilitator, $"/api/steps/{at.Measure}/presentation-comment", "Ici, la pièce est mesurée.", "fr");
        await SaidAsync(facilitator, $"/api/flows/{at.Flow}/presentation-comment", "Le relevé passe de main en main.", "fr");
        (await facilitator.PutAsync($"/api/maps/{project.RootMapId}/summaries", new
        {
            summaries = new[] { new { map_id = project.RootMapId, text = "De la mesure au classement." }, new { map_id = at.Detail, text = "Le relevé devient un fichier." } },
        })).Ok();
    }

    /// <summary>The sheet of the English step, written a second time in its own language.</summary>
    private static object EnglishSheet => new
    {
        fields = new { actor = new { value = "Reference room" }, purpose = new { value = "Check the caliper twice." }, tools = new { value = "Pied à coulisse, Gauge block" } },
        procedure = new object[] { new { text = "Close the jaws", tool = (string?)"Pied à coulisse" }, new { text = "Read zero", tool = (string?)null } },
        free_text = "Wear gloves.",
    };

    /// <summary>What is said in presentation, in the three languages: a comment has no line in the workbook.</summary>
    private static async Task SaidAsync(ApiClient client, string url, string text, string origin)
    {
        foreach (var (language, words) in Both(text, origin).Prepend(KeyValuePair.Create(origin, text)))
            (await client.PutAsync(url, new { text = words, language }, 0)).Ok();
    }

    /// <summary>Two more notes on the step, in green and in an ink the list does not know, the last one then read first.</summary>
    private static async Task MoreNotesAsync(ApiProject project, Guid step)
    {
        await NoteAsync(project, new CreateNoteRequest(null, step, null, "Au pied à coulisse", InkColor: "green"));
        var last = await NoteAsync(project, new CreateNoteRequest(null, step, null, "Vu avec l’équipe", InkColor: "turquoise"));
        await CoreGestures.RunAsync(project, (workspace, context) =>
        {
            NoteOperations.Rank(workspace, context, MemberRole.Facilitator, new RankNoteRequest(last, 0));
            return last;
        });
    }
}
