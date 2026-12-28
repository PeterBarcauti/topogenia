// TextTranslationRoutesTests.cs
// The entry by hand of the translations of one text (3.6, lot 13, Q6): every kind of text the project translates, the rights of what bears it, its version, the refusals of the core readable, the translation read where a person reads the text, and no trace in the undo stacks.

using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class TextTranslationRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// Two lanes, the contributor actor of the first one; a step with its sheet in each, the first step giving a document
    /// that the second uses with a pain point and its action.
    /// </summary>
    private sealed record Scene(ApiProject Project, Guid Lane, Guid Mine, Guid Theirs, Guid Flow)
    {
        public async Task<JsonElement> SheetAsync(ApiClient caller, Guid step) => (await caller.GetAsync($"/api/steps/{step}/sheet")).Ok();

        public Task<ApiResponse> TranslateAsync(ApiClient caller, string type, Guid id, object body, int? version) =>
            caller.PutAsync($"/api/projects/{Project.Id}/translations/{type}/{id}", body, version);
    }

    private async Task<Scene> SceneAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await StepSheets.MakeContributorActorAsync(project);
        var lane = await project.AddLaneAsync("Bureau");
        var mine = (await project.AddStepAsync(0, "Mesurer")).Id;
        var theirs = (await project.AddStepAsync(1, "Classer", lane)).Id;
        var flow = await project.AddFlowAsync(mine, theirs, "Relevé");
        using var facilitator = project.Facilitator;
        foreach (var step in new[] { mine, theirs })
        {
            (await facilitator.PutAsync($"/api/steps/{step}/sheet", new
            {
                fields = new { actor = new { value = "Équipe du matin" }, purpose = new { value = "Relever la cote" }, tools = new { value = "Balance" } },
                procedure = new object[] { new { text = "Noter la cote", tool = "Balance" } }, free_text = "Sans gants.",
            }, 0)).Ok();
        }
        var document = (await facilitator.PostAsync($"/api/steps/{mine}/documents", new { direction = "output", name = "Relevé signé" })).Ok()
            .GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        (await facilitator.PutAsync($"/api/steps/{theirs}/uses/{document}", new { pain_point = "Le relevé arrive tard.", action = "Mesurer plus tôt." }, 0)).Ok();
        return new Scene(project, lane, mine, theirs, flow);
    }

    private static string? EnglishOf(JsonElement translations, string? field = null)
    {
        if (!translations.TryGetProperty("en", out var english))
            return null;
        var text = field is null ? english : english.GetProperty(field);
        return text.ValueKind == JsonValueKind.Object ? text.GetProperty("text").GetString() : text.GetString();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_text_of_a_sheet_is_translated_alone_and_read_with_the_sheet(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        using var contributor = scene.Project.Contributor;
        var sheet = await scene.SheetAsync(contributor, scene.Mine);
        var (id, version) = (sheet.GetProperty("sheet_id").GetGuid(), sheet.GetProperty("version").GetInt32());
        var logged = await scene.Project.LoggedAsync();

        // The contributor who holds the lane translates its sheet, each field by its name; the entry says what the text has become.
        var purpose = (await scene.TranslateAsync(contributor, "sheet", id, new { field = "purpose", translations = new { en = "Read the dimension", ja = "寸法を読む" } }, version)).Ok();
        Assert.Equal(("Relever la cote", "fr", 2), (purpose.GetProperty("original").GetString(), purpose.GetProperty("language").GetString(), purpose.GetProperty("written").GetInt32()));
        Assert.Equal(("寸法を読む", "manual", false), (purpose.GetProperty("translations").GetProperty("ja").GetProperty("text").GetString(),
            purpose.GetProperty("translations").GetProperty("ja").GetProperty("source").GetString(), purpose.GetProperty("translations").GetProperty("ja").GetProperty("stale").GetBoolean()));
        (await scene.TranslateAsync(contributor, "sheet", id, new { field = "actor", translations = new { en = "Morning team" } }, version)).Ok();
        (await scene.TranslateAsync(contributor, "sheet", id, new { field = "free_text", translations = new { en = "No gloves." } }, version)).Ok();
        var operation = sheet.GetProperty("content").GetProperty("procedure")[0].GetProperty("id").GetGuid();
        (await scene.TranslateAsync(contributor, "operation", operation, new { translations = new { en = "Write the dimension" } }, version)).Ok();
        var document = sheet.GetProperty("outputs")[0].GetProperty("document");
        (await scene.TranslateAsync(contributor, "document", document.GetProperty("id").GetGuid(), new { translations = new { en = "Signed record" } }, document.GetProperty("version").GetInt32())).Ok();
        var tool = Assert.Single(sheet.GetProperty("cited_tools").EnumerateArray());
        (await scene.TranslateAsync(facilitator, "tool", tool.GetProperty("id").GetGuid(), new { translations = new { en = "Scale" } }, tool.GetProperty("version").GetInt32())).Ok();

        var read = await scene.SheetAsync(contributor, scene.Mine);
        var translations = read.GetProperty("translations");
        Assert.Equal(("Read the dimension", "Morning team", "No gloves.", "Scale"), (EnglishOf(translations, "purpose"), EnglishOf(translations, "actor"),
            EnglishOf(translations, "free_text"), EnglishOf(translations, "tools")));
        var line = translations.GetProperty("en").GetProperty("procedure")[0];
        Assert.Equal(("Write the dimension", "Scale"), (line.GetProperty("text").GetProperty("text").GetString(), line.GetProperty("tool").GetProperty("text").GetString()));
        Assert.Equal("Signed record", EnglishOf(read.GetProperty("document_translations").GetProperty(document.GetProperty("id").GetString()!)));
        Assert.Equal("Scale", EnglishOf(read.GetProperty("cited_tools")[0].GetProperty("translations")));
        Assert.True(read.GetProperty("can_translate").GetBoolean());
        Assert.False(read.GetProperty("can_translate_tools").GetBoolean());

        // The pain point and its action, on the step that uses the document; then the pills of the map.
        var use = await scene.SheetAsync(facilitator, scene.Theirs);
        var point = use.GetProperty("pain_points")[0];
        foreach (var (field, text) in new[] { ("description", "The record comes late."), ("action", "Measure earlier.") })
            (await scene.TranslateAsync(facilitator, "pain_point", point.GetProperty("id").GetGuid(), new { field, translations = new { en = text } }, point.GetProperty("version").GetInt32())).Ok();
        var named = (await scene.SheetAsync(facilitator, scene.Theirs)).GetProperty("pain_point_translations").GetProperty(point.GetProperty("id").GetString()!);
        Assert.Equal(("The record comes late.", "Measure earlier."), (EnglishOf(named.GetProperty("description")), EnglishOf(named.GetProperty("action"))));
        var map = await scene.Project.MapAsync();
        Assert.Equal("Signed record", EnglishOf(StructureCalls.StepOf(map, scene.Theirs).GetProperty("markers").GetProperty("documents")[0].GetProperty("translations")));
        // The pill of a pain point is on the step that gives the document.
        Assert.Equal("The record comes late.", EnglishOf(StructureCalls.StepOf(map, scene.Mine).GetProperty("markers").GetProperty("pain_point_translations").GetProperty(point.GetProperty("id").GetString()!)));
        Assert.Equal("Signed record", EnglishOf(StructureCalls.FlowOf(map, scene.Flow).GetProperty("document_translations")[0]));

        // A null text takes the translation away. Nothing of all that enters an undo stack.
        (await scene.TranslateAsync(contributor, "sheet", id, new { field = "purpose", translations = new Dictionary<string, string?> { ["en"] = null } }, version)).Ok();
        Assert.Equal(JsonValueKind.Null, (await scene.SheetAsync(contributor, scene.Mine)).GetProperty("translations").GetProperty("en").GetProperty("purpose").ValueKind);
        Assert.Equal(logged, await scene.Project.LoggedAsync());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_labels_of_the_project_and_of_its_map_are_translated_by_the_facilitator_alone(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        var project = scene.Project;
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        (await facilitator.PutAsync($"/api/maps/{project.RootMapId}/summaries", new { summaries = new[] { new { map_id = project.RootMapId, text = "De la mesure au classement." } } })).Ok();
        var map = await project.MapAsync();
        var projectVersion = await project.ProjectVersionAsync();
        var texts = new (string Type, Guid Id, int Version)[]
        {
            ("project", project.Id, projectVersion), ("map", project.RootMapId, map.GetProperty("version").GetInt32()), ("lane", scene.Lane, await project.LaneVersionAsync(scene.Lane)),
            ("step", scene.Mine, await project.StepVersionAsync(scene.Mine)), ("flow", scene.Flow, StructureCalls.FlowOf(map, scene.Flow).GetProperty("version").GetInt32()),
            ("summary", project.RootMapId, map.GetProperty("summary").GetProperty("version").GetInt32()),
        };
        foreach (var (type, id, version) in texts)
        {
            var body = new { translations = new { en = $"English {type}" } };
            (await scene.TranslateAsync(contributor, type, id, body, version)).Refused(403, "ACCES_REFUSE");
            (await scene.TranslateAsync(facilitator, type, id, body, version + 1)).Refused(409, "CONFLIT_VERSION");
            Assert.Equal(version, (await scene.TranslateAsync(facilitator, type, id, body, version)).Ok().GetProperty("version").GetInt32());
        }
        var read = await project.MapAsync();
        Assert.Equal("English step", EnglishOf(StructureCalls.StepOf(read, scene.Mine).GetProperty("translations")));
        Assert.Equal("English flow", EnglishOf(StructureCalls.FlowOf(read, scene.Flow).GetProperty("translations")));
        Assert.Equal("English summary", EnglishOf(read.GetProperty("summary").GetProperty("translations")));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_translates_what_he_fills_and_his_notes_and_nothing_else(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        using var contributor = scene.Project.Contributor;
        using var reader = scene.Project.Reader;
        using var stranger = scene.Project.Stranger;
        var body = new { translations = new { en = "Text" } };
        var other = await scene.SheetAsync(facilitator, scene.Theirs);
        var version = other.GetProperty("version").GetInt32();
        var operation = other.GetProperty("content").GetProperty("procedure")[0].GetProperty("id").GetGuid();
        var point = other.GetProperty("pain_points")[0].GetProperty("id").GetGuid();
        var tool = other.GetProperty("cited_tools")[0].GetProperty("id").GetGuid();
        var theirNote = await scene.Project.AddNoteAsync(facilitator, "De l’animateur");
        var myNote = await scene.Project.AddNoteAsync(contributor, "Du contributeur");

        foreach (var (type, id) in new[] { ("sheet", other.GetProperty("sheet_id").GetGuid()), ("operation", operation), ("pain_point", point), ("tool", tool), ("note", theirNote) })
        {
            (await scene.TranslateAsync(contributor, type, id, body, null)).Refused(403, "ACCES_REFUSE");
            // The right before the version: a version that is not the one of the text changes nothing to the refusal.
            Assert.Empty((await scene.TranslateAsync(contributor, type, id, body, 99)).Refused(403, "ACCES_REFUSE").EnumerateObject());
        }
        (await scene.TranslateAsync(contributor, "note", myNote, body, 1)).Ok();
        (await scene.TranslateAsync(reader, "note", myNote, body, 1)).Refused(403, "ACCES_REFUSE");
        (await scene.TranslateAsync(stranger, "note", myNote, body, 1)).Refused(404, "INTROUVABLE");
        // The version of an operation is the one of its sheet.
        (await scene.TranslateAsync(facilitator, "operation", operation, body, version + 1)).Refused(409, "CONFLIT_VERSION");
        (await scene.TranslateAsync(facilitator, "operation", operation, body, version)).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task What_the_core_refuses_is_told_with_its_field_and_writes_nothing(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        var project = scene.Project;
        using var facilitator = project.Facilitator;
        // The actor that is the name of its lane follows it: translated on the lane, never on the sheet.
        (await facilitator.PatchAsync($"/api/lanes/{scene.Lane}", new { name = "Équipe du matin", translations = new { en = "Morning team" } }, await project.LaneVersionAsync(scene.Lane))).Ok();
        var sheet = await scene.SheetAsync(facilitator, scene.Theirs);
        var step = await project.StepVersionAsync(scene.Mine);
        async Task<string?> FieldAsync(string type, Guid id, object body, int version) =>
            (await scene.TranslateAsync(facilitator, type, id, body, version)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString();

        Assert.Equal("translations", await FieldAsync("sheet", sheet.GetProperty("sheet_id").GetGuid(), new { field = "actor", translations = new { en = "Another team" } }, StepSheets.VersionOf(sheet)));
        Assert.Equal("Morning team", EnglishOf((await scene.SheetAsync(facilitator, scene.Theirs)).GetProperty("translations"), "actor"));
        // A text that is empty takes no translation: the description of the project, the label of a flow.
        Assert.Equal("translations", await FieldAsync("project", project.Id, new { field = "description", translations = new { en = "Description" } }, await project.ProjectVersionAsync()));
        var bare = await project.AddFlowAsync(scene.Theirs, scene.Mine);
        Assert.Equal("translations", await FieldAsync("flow", bare, new { translations = new { en = "Label" } }, await project.FlowVersionAsync(bare)));
        // A field this kind of text does not bear, a kind unknown, no translation at all, a separator in a name of tool.
        Assert.Equal("field", await FieldAsync("step", scene.Mine, new { field = "purpose", translations = new { en = "Purpose" } }, step));
        Assert.Equal("type", await FieldAsync("drawing", scene.Mine, new { translations = new { en = "Text" } }, step));
        Assert.Equal("translations", (await scene.TranslateAsync(facilitator, "step", scene.Mine, new { }, step)).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        var tool = (await scene.SheetAsync(facilitator, scene.Mine)).GetProperty("cited_tools")[0];
        (await scene.TranslateAsync(facilitator, "tool", tool.GetProperty("id").GetGuid(), new { translations = new { en = "Scale, large" } }, tool.GetProperty("version").GetInt32())).Refused(400, "VALEUR_INVALIDE");
        (await scene.TranslateAsync(facilitator, "step", Guid.NewGuid(), new { translations = new { en = "Text" } }, step)).Refused(404, "INTROUVABLE");
        Assert.Empty((await scene.SheetAsync(facilitator, scene.Mine)).GetProperty("translations").EnumerateObject());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_reader_reads_the_translations_of_the_validated_version_never_those_of_the_draft(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        using var reader = scene.Project.Reader;
        var sheet = await scene.SheetAsync(facilitator, scene.Mine);
        var id = sheet.GetProperty("sheet_id").GetGuid();
        (await scene.TranslateAsync(facilitator, "sheet", id, new { field = "purpose", translations = new { en = "Read the dimension" } }, sheet.GetProperty("version").GetInt32())).Ok();
        // Never validated: the reader sees nothing of it, no sheet to name, no translation, not even counted.
        var unseen = await scene.SheetAsync(reader, scene.Mine);
        Assert.Equal((JsonValueKind.Null, 0, 0), (unseen.GetProperty("sheet_id").ValueKind, unseen.GetProperty("translations").EnumerateObject().Count(), unseen.GetProperty("cited_tools").GetArrayLength()));
        Assert.Equal(0, await SheetsInEnglishAsync(reader, scene.Project));
        Assert.Equal(1, await SheetsInEnglishAsync(facilitator, scene.Project));

        (await facilitator.PostAsync($"/api/steps/{scene.Mine}/sheet/validate", null, await StepSheets.ReadVersionAsync(facilitator, scene.Mine))).Ok();
        Assert.Equal("Read the dimension", EnglishOf((await scene.SheetAsync(reader, scene.Mine)).GetProperty("translations"), "purpose"));
        // The draft moves on: the facilitator reads « to review », the reader what he read.
        (await facilitator.PutAsync($"/api/steps/{scene.Mine}/sheet", StepSheets.Purpose("Relever la cote deux fois"), await StepSheets.ReadVersionAsync(facilitator, scene.Mine))).Ok();
        Assert.True((await scene.SheetAsync(facilitator, scene.Mine)).GetProperty("translations").GetProperty("en").GetProperty("purpose").GetProperty("stale").GetBoolean());
        var kept = (await scene.SheetAsync(reader, scene.Mine)).GetProperty("translations").GetProperty("en").GetProperty("purpose");
        Assert.Equal(("Read the dimension", false), (kept.GetProperty("text").GetString(), kept.GetProperty("stale").GetBoolean()));
    }

    /// <summary>The texts of the sheets written in English, as the view of the map counts them for its reader.</summary>
    private static async Task<int> SheetsInEnglishAsync(ApiClient caller, ApiProject project) =>
        (await caller.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("languages").GetProperty("sheets").GetProperty("written")
            .TryGetProperty("en", out var count) ? count.GetInt32() : 0;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_line_moved_and_rewritten_with_its_identifier_keeps_its_translation(EngineKind kind)
    {
        var scene = await SceneAsync(kind);
        using var facilitator = scene.Project.Facilitator;
        var sheet = await scene.SheetAsync(facilitator, scene.Mine);
        var version = sheet.GetProperty("version").GetInt32();
        var operation = sheet.GetProperty("content").GetProperty("procedure")[0].GetProperty("id").GetGuid();
        (await scene.TranslateAsync(facilitator, "operation", operation, new { translations = new { en = "Write the dimension" } }, version)).Ok();
        (await facilitator.PutAsync($"/api/steps/{scene.Mine}/sheet", new
        {
            procedure = new object[] { new { text = "Allumer" }, new { id = operation, text = "Noter la cote au stylo", tool = "Balance" } },
        }, version)).Ok();
        var lines = (await scene.SheetAsync(facilitator, scene.Mine)).GetProperty("translations").GetProperty("en").GetProperty("procedure");
        Assert.Equal(JsonValueKind.Null, lines[0].GetProperty("text").ValueKind);
        Assert.Equal(("Write the dimension", true), (lines[1].GetProperty("text").GetProperty("text").GetString(), lines[1].GetProperty("text").GetProperty("stale").GetBoolean()));
    }
}
