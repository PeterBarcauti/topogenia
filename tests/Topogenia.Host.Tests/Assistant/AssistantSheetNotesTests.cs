// AssistantSheetNotesTests.cs
// The practice `notes` through the whole host on both databases (3.6, lot 6 bis, ADR 143): the step aimed checked before anything leaves (right to fill, step with content, step of the map, notes not empty, classification), the home routes that refuse it after the right of the administrator, the step and the version of the sheet in the bodies, the block of the prompt counted in its size, the version and the content read with the prompt, the copy and paste, the retry.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantSheetNotesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Key = "sk-ant-test-notes-0123456789";

    /// <summary>The notes of the step; their first words are plain letters, which the `.pmap` of the map writes as they are.</summary>
    private const string Notes = "Ouvrir la facture dans Compta, vérifier le montant.\nUn quart d'heure environ.";

    private const string Answer = """{"form":"answer","message":"La carte compte une étape.","cited":[],"questions":[],"findings":[],"pmap":null}""";

    /// <summary>A step of the root map of a new project, its code, the version of its sheet saved by the facilitator.</summary>
    private sealed record Aimed(ApiProject Project, Guid Step, string Code, int Version)
    {
        public string Url(string route, Guid? mapId = null) => $"/api/maps/{mapId ?? Project.RootMapId}/assistant/{route}";
    }

    /// <summary>A new project whose first step, in the first lane, has its sheet saved by the facilitator with the notes given.</summary>
    private static async Task<Aimed> AimedAsync(ApiHost host, string? notes = Notes)
    {
        var project = await ApiProject.CreateAsync(host);
        var step = await StepSheets.StepAsync(project, 0, "Contrôler la facture");
        using var facilitator = project.Facilitator;
        var version = await SaveAsync(facilitator, step, notes);
        var code = StructureCalls.StepOf(await project.MapAsync(), step).GetProperty("code").GetString()!;
        return new Aimed(project, step, code, version);
    }

    /// <summary>Saves the sheet of the step as its form does, after reading it: a purpose, a duration, a rule cited, the notes; returns the version saved.</summary>
    private static async Task<int> SaveAsync(ApiClient writer, Guid step, string? notes, string purpose = "Payer le fournisseur")
    {
        var body = new { fields = new { purpose = new { value = purpose }, duration_minutes = new { number = 30 } }, free_text = notes, rules = new[] { "PRET-001" } };
        return StepSheets.VersionOf((await writer.PutAsync($"/api/steps/{step}/sheet", body, await StepSheets.ReadVersionAsync(writer, step))).Ok());
    }

    private static object Ask(string intent = "notes", Guid? step = null, object[]? history = null) =>
        new { intent, request = "Range les notes dans la fiche.", selection = Array.Empty<string>(), history = history ?? [], step };

    private static object Paste(string reply, Guid? step, int? sheetVersion, string intent = "notes") =>
        new { intent, request = "Range les notes dans la fiche.", reply, step, sheet_version = sheetVersion };

    /// <summary>A reply of the form `sheet`: two lines of procedure, the second without text, a document and an uncertainty.</summary>
    private static string SheetReply() => JsonSerializer.Serialize(new
    {
        form = "sheet", message = "La fiche est rangée.", cited = Array.Empty<string>(), questions = Array.Empty<object>(), findings = Array.Empty<object>(),
        pmap = (string?)null,
        sheet = new
        {
            actor = "Le comptable", purpose = "Payer la facture", tools = "Compta", frequency = "daily", duration_minutes = 15,
            duration_min_minutes = (decimal?)null, duration_max_minutes = (decimal?)null, lead_time = (object?)null,
            procedure = new object[] { new { text = "Ouvrir la facture", tool = "Compta", nature = "extract" }, new { text = " ", tool = "Compta", nature = (string?)null } },
            documents = new[] { "Facture" }, pain_points = Array.Empty<string>(), uncertainties = new[] { "Le délai n'est pas donné." },
        },
    });

    private static TestConnector Anthropic(ApiHost host) =>
        host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);

    /// <summary>The settings of the test: the connector given, the key kept for the API of Anthropic, the classifications allowed.</summary>
    private static async Task SetAsync(ApiHost host, string connector, string[]? allowed = null)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new
        {
            connector, secret = connector == "anthropic" ? Key : null, model = (string?)null, region = (string?)null, allowed_classifications = allowed ?? ["internal"],
        }, version)).Ok();
    }

    /// <summary>The reply of the stream of an exchange: its last line.</summary>
    private static JsonElement ReplyOf(ApiResponse response)
    {
        Assert.Equal(200, response.Status);
        var last = JsonDocument.Parse(response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries)[^1]).RootElement.Clone();
        Assert.True(last.GetProperty("type").GetString() == "reply", last.ToString());
        return last.GetProperty("reply");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_sorts_the_notes_of_a_step_assigned_to_them_or_of_their_lane_and_is_refused_elsewhere(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        var assigned = await StepSheets.StepAsync(aimed.Project, 1, "Saisir la facture");
        using (var facilitator = aimed.Project.Facilitator)
        {
            await SaveAsync(facilitator, assigned, Notes);
            (await facilitator.PatchAsync($"/api/steps/{assigned}", new { assignee_user_id = await StepSheets.ContributorIdAsync(aimed.Project) },
                await aimed.Project.StepVersionAsync(assigned))).Ok();
        }
        using var contributor = aimed.Project.Contributor;

        Assert.Contains("<notes_of_step", (await contributor.PostAsync(aimed.Url("prompt"), Ask(step: assigned))).Ok().GetProperty("prompt").GetString(), StringComparison.Ordinal);
        (await contributor.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Refused(403, "ACCES_REFUSE");
        (await contributor.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, aimed.Version))).Refused(403, "ACCES_REFUSE");
        // The actor of the lane fills its sheets: the step of the lane is now his to sort.
        await StepSheets.MakeContributorActorAsync(aimed.Project);
        Assert.Equal(aimed.Version, (await contributor.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("sheet_version").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_facilitator_sorts_the_notes_of_any_step_and_a_reader_is_refused(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;
        using var admin = aimed.Project.Admin;
        using var reader = aimed.Project.Reader;
        using var stranger = aimed.Project.Stranger;

        Assert.Equal(aimed.Version, (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("sheet_version").GetInt32());
        Assert.Equal(aimed.Version, (await admin.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("sheet_version").GetInt32());
        (await reader.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Refused(403, "ACCES_REFUSE");
        (await reader.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, aimed.Version))).Refused(403, "ACCES_REFUSE");
        (await stranger.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Refused(404, "INTROUVABLE");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_without_content_is_refused(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        var start = await StepSheets.StepAsync(aimed.Project, 1, "Facture reçue", "start");
        using var facilitator = aimed.Project.Facilitator;

        (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: start))).Refused(400, "ETAPE_SANS_CONTENU");
        (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), start, 1))).Refused(400, "ETAPE_SANS_CONTENU");
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_of_another_map_is_refused_on_the_step(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        var macro = await StepSheets.StepAsync(aimed.Project, 1, "Régler");
        var (detail, lane) = await aimed.Project.DetailAsync(macro);
        using var facilitator = aimed.Project.Facilitator;
        var inner = (await facilitator.PostAsync($"/api/maps/{detail}/steps", new { lane_id = lane, column = 0, label = "Virer le montant" })).Ok().GetProperty("id").GetGuid();
        await SaveAsync(facilitator, inner, Notes);
        var other = await AimedAsync(host);

        (await facilitator.PostAsync(aimed.Url("prompt", detail), Ask(step: inner))).Ok();
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: inner))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("prompt", detail), Ask(step: aimed.Step))).Refused(400, "VALEUR_INVALIDE").Field());
        // A step of another project, or no step at all, is no step of the map either.
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: other.Step))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: Guid.NewGuid()))).Refused(400, "VALEUR_INVALIDE").Field());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Empty_notes_are_refused_and_nothing_leaves(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host, notes: null);
        var bare = await StepSheets.StepAsync(aimed.Project, 1, "Classer la facture");
        using var facilitator = aimed.Project.Facilitator;
        var before = connector.Prompts.Count;

        foreach (var step in new[] { aimed.Step, bare })
        {
            Assert.Equal("intent", (await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: step))).Refused(400, "VALEUR_INVALIDE").Field());
            Assert.Equal("intent", (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: step))).Refused(400, "VALEUR_INVALIDE").Field());
        }
        Assert.Equal(before, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_home_routes_refuse_the_notes_on_the_intent_and_nothing_changes_for_the_other_genres(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        using var admin = host.As(Logins.Admin);
        var before = connector.Prompts.Count;

        Assert.Equal("intent", (await admin.PostAsync("/api/assistant/exchanges", Ask())).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("intent", (await admin.PostAsync("/api/assistant/prompt", Ask())).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("intent", (await admin.PostAsync("/api/assistant/replies", Paste(SheetReply(), null, null))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal(before, connector.Prompts.Count);

        // Another genre is a project to create, as today: no version of a sheet is copied with its prompt.
        foreach (var intent in new[] { "create", "modify", "free" })
        {
            ReplyOf(await admin.PostAsync("/api/assistant/exchanges", Ask(intent)));
            Assert.Equal((AssistantIntent.Create, AssistantScope.NewProject, (AssistantNotesOfStep?)null),
                (connector.Prompts[^1].Intent, connector.Prompts[^1].Scope, connector.Prompts[^1].NotesOfStep));
        }
        var copied = (await admin.PostAsync("/api/assistant/prompt", Ask("analyze"))).Ok();
        Assert.Equal(JsonValueKind.Null, copied.GetProperty("sheet_version").ValueKind);
        Assert.DoesNotContain("<notes_of_step", copied.GetProperty("prompt").GetString(), StringComparison.Ordinal);
        Assert.Equal("answer", (await admin.PostAsync("/api/assistant/replies", Paste(Answer, null, null, "create"))).Ok().GetProperty("reply").GetProperty("form").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_step_or_a_sheet_version_given_with_another_genre_is_refused_on_the_routes_of_a_map_and_of_the_home(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;
        using var admin = host.As(Logins.Admin);
        var before = connector.Prompts.Count;

        foreach (var route in new[] { "exchanges", "prompt" })
            Assert.Equal("step", (await facilitator.PostAsync(aimed.Url(route), Ask("free", aimed.Step))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("replies"), Paste(Answer, aimed.Step, null, "analyze"))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("sheet_version", (await facilitator.PostAsync(aimed.Url("replies"), Paste(Answer, null, aimed.Version, "free"))).Refused(400, "VALEUR_INVALIDE").Field());

        // The home routes, the genre absent or a creation: the step on the three routes, then the version at the paste.
        foreach (var route in new[] { "exchanges", "prompt", "replies" })
        {
            Assert.Equal("step", (await admin.PostAsync($"/api/assistant/{route}", new { request = "Décris l'achat.", reply = Answer, step = aimed.Step }))
                .Refused(400, "VALEUR_INVALIDE").Field());
            Assert.Equal("step", (await admin.PostAsync($"/api/assistant/{route}", new { intent = "create", request = "Décris l'achat.", reply = Answer, step = aimed.Step }))
                .Refused(400, "VALEUR_INVALIDE").Field());
        }
        Assert.Equal("sheet_version", (await admin.PostAsync("/api/assistant/replies", new { request = "Décris l'achat.", reply = Answer, sheet_version = aimed.Version }))
            .Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal("sheet_version", (await admin.PostAsync("/api/assistant/replies", Paste(Answer, null, aimed.Version, "create"))).Refused(400, "VALEUR_INVALIDE").Field());
        Assert.Equal(before, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task On_the_home_routes_a_member_who_is_not_administrator_is_refused_before_the_body_is_read(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        foreach (var route in new[] { "exchanges", "prompt", "replies" })
        {
            (await facilitator.PostAsync($"/api/assistant/{route}", Paste(SheetReply(), null, null))).Refused(403, "ACCES_REFUSE");
            (await facilitator.PostAsync($"/api/assistant/{route}", new { intent = "create", request = "Décris l'achat.", reply = Answer, step = aimed.Step }))
                .Refused(403, "ACCES_REFUSE");
            (await facilitator.PostAsync($"/api/assistant/{route}", Paste(Answer, aimed.Step, aimed.Version, "free"))).Refused(403, "ACCES_REFUSE");
        }
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_step_is_required_in_the_three_bodies_of_the_notes(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        foreach (var route in new[] { "exchanges", "prompt" })
            Assert.Equal("step", (await facilitator.PostAsync(aimed.Url(route), Ask())).Refused(400, "CHAMP_OBLIGATOIRE").Field());
        Assert.Equal("step", (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), null, aimed.Version))).Refused(400, "CHAMP_OBLIGATOIRE").Field());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_prompt_names_the_step_and_the_language_of_its_sheet_beside_the_map_counted_in_the_size(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        connector.Next(SheetReply());
        ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step)));
        var prompt = connector.Prompts[^1];
        Assert.Equal((AssistantIntent.Notes, new AssistantNotesOfStep(aimed.Code, "fr"), (AssistantIndicators?)null), (prompt.Intent, prompt.NotesOfStep, prompt.Indicators));
        Assert.Equal([AssistantForm.Sheet], prompt.Forms);
        // The notes leave with the map, as they always did; the block names the step beside it.
        Assert.Contains("Ouvrir la facture dans Compta", prompt.OpenMap, StringComparison.Ordinal);
        var copied = (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("prompt").GetString()!;
        Assert.Contains($"</exchange>\n\n<notes_of_step step=\"{aimed.Code}\" sheet_language=\"fr\" />\n\n", copied, StringComparison.Ordinal);

        // One former turn fills what the map, the schema and the request leave: past the bound by the block alone, it is refused.
        const string Turn = "Q";
        var room = AssistantBounds.PromptMax - (prompt.Schema!.Length + prompt.OpenMap!.Length + prompt.Request.Length + Turn.Length);
        var block = aimed.Code.Length + "fr".Length;
        object[] History(int reply) => [new { request = Turn, reply = new string('r', reply) }];
        var before = connector.Prompts.Count;
        (await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step, history: History(room - block + 1)))).Refused(413, AssistantErrors.ContentTooLarge);
        Assert.Equal(before, connector.Prompts.Count);
        connector.Next(SheetReply());
        ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step, history: History(room - block))));
        Assert.Equal(before + 1, connector.Prompts.Count);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_reply_carries_the_version_and_the_content_read_with_the_prompt_rules_and_notes_included(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        connector.Next(SheetReply());
        var reply = ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step)));
        Assert.Equal("sheet", reply.GetProperty("form").GetString());
        var notes = reply.GetProperty("sheet_notes");
        Assert.Equal((aimed.Step, aimed.Code, "Contrôler la facture", aimed.Version, false, "draft"), (notes.GetProperty("step_id").GetGuid(),
            notes.GetProperty("step_code").GetString(), notes.GetProperty("step_label").GetString(), notes.GetProperty("version").GetInt32(),
            notes.GetProperty("changed_since_copy").GetBoolean(), notes.GetProperty("status").GetString()));
        var current = notes.GetProperty("current");
        Assert.Equal((Notes, "Payer le fournisseur", 30m), (current.GetProperty("free_text").GetString(), current.GetProperty("purpose").GetString(),
            current.GetProperty("duration_minutes").GetDecimal()));
        Assert.Equal(["PRET-001"], current.GetProperty("rule_ids").EnumerateArray().Select(rule => rule.GetString()));
        var proposed = notes.GetProperty("proposed");
        Assert.Equal(("Le comptable", "Payer la facture", "Compta", "daily", 15m), (proposed.GetProperty("actor").GetString(), proposed.GetProperty("purpose").GetString(),
            proposed.GetProperty("tools").GetString(), proposed.GetProperty("frequency").GetString(), proposed.GetProperty("duration_minutes").GetDecimal()));
        Assert.False(proposed.TryGetProperty("free_text", out _) || proposed.TryGetProperty("rule_ids", out _));
        Assert.Equal([("Ouvrir la facture", "Compta", "extract")], proposed.GetProperty("procedure").EnumerateArray()
            .Select(line => (line.GetProperty("text").GetString(), line.GetProperty("tool").GetString(), line.GetProperty("nature").GetString())));
        Assert.Equal([(2, "CHAMP_OBLIGATOIRE")], notes.GetProperty("dropped_lines").EnumerateArray().Select(line => (line.GetProperty("rank").GetInt32(), line.GetProperty("code").GetString())));
        Assert.Empty(notes.GetProperty("dropped_fields").EnumerateArray());
        Assert.Equal(["Facture"], Texts(notes, "documents"));
        Assert.Empty(Texts(notes, "pain_points"));
        Assert.Equal(["Le délai n'est pas donné."], Texts(notes, "uncertainties"));

        // A validated sheet is said as such: applied, it goes back to a draft.
        var validated = StepSheets.VersionOf((await facilitator.PostAsync($"/api/steps/{aimed.Step}/sheet/validate", null, aimed.Version)).Ok());
        connector.Next(SheetReply());
        var again = ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step))).GetProperty("sheet_notes");
        Assert.Equal((validated, "validated"), (again.GetProperty("version").GetInt32(), again.GetProperty("status").GetString()));
        // Another genre carries no sheet.
        Assert.Equal(JsonValueKind.Null, ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask("free"))).GetProperty("sheet_notes").ValueKind);
    }

    private static string[] Texts(JsonElement notes, string name) => [.. notes.GetProperty(name).EnumerateArray().Select(text => text.GetString()!)];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_copied_prompt_gives_the_version_read_with_it_and_the_paste_requires_it(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        var copied = (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok();
        Assert.Equal(aimed.Version, copied.GetProperty("sheet_version").GetInt32());
        Assert.Contains($"<notes_of_step step=\"{aimed.Code}\" sheet_language=\"fr\" />", copied.GetProperty("prompt").GetString(), StringComparison.Ordinal);
        Assert.Equal("sheet_version", (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, null))).Refused(400, "CHAMP_OBLIGATOIRE").Field());
        var notes = (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, aimed.Version))).Ok().GetProperty("reply").GetProperty("sheet_notes");
        Assert.Equal((aimed.Version, false, Notes), (notes.GetProperty("version").GetInt32(), notes.GetProperty("changed_since_copy").GetBoolean(),
            notes.GetProperty("current").GetProperty("free_text").GetString()));
        Assert.Equal(JsonValueKind.Null, (await facilitator.PostAsync(aimed.Url("prompt"), Ask("free"))).Ok().GetProperty("sheet_version").ValueKind);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_sheet_changed_since_the_copy_is_said_in_the_reply_pasted(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;
        var copied = (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("sheet_version").GetInt32();

        var changed = await SaveAsync(facilitator, aimed.Step, Notes + "\nPuis classer.", "Régler la facture");
        var notes = (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, copied))).Ok().GetProperty("reply").GetProperty("sheet_notes");
        // The version the reply answers is the one copied: applied with it, the route of the sheet refuses it.
        Assert.Equal((copied, true, "Régler la facture"), (notes.GetProperty("version").GetInt32(), notes.GetProperty("changed_since_copy").GetBoolean(),
            notes.GetProperty("current").GetProperty("purpose").GetString()));
        var now = (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, changed))).Ok().GetProperty("reply").GetProperty("sheet_notes");
        Assert.Equal((changed, false), (now.GetProperty("version").GetInt32(), now.GetProperty("changed_since_copy").GetBoolean()));

        // Notes erased since the copy: refused at the paste as at the copy.
        await SaveAsync(facilitator, aimed.Step, null);
        Assert.Equal("intent", (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, copied))).Refused(400, "VALEUR_INVALIDE").Field());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_retry_reads_the_sheet_again(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host);
        using var facilitator = aimed.Project.Facilitator;

        connector.Next(SheetReply());
        Assert.Equal(aimed.Version, ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step))).GetProperty("sheet_notes").GetProperty("version").GetInt32());
        var changed = await SaveAsync(facilitator, aimed.Step, "Relancer le fournisseur par courriel.");
        connector.Next(SheetReply());
        var notes = ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step))).GetProperty("sheet_notes");
        Assert.Equal((changed, "Relancer le fournisseur par courriel."), (notes.GetProperty("version").GetInt32(), notes.GetProperty("current").GetProperty("free_text").GetString()));
        Assert.Contains("Relancer le fournisseur par courriel.", connector.Prompts[^1].OpenMap, StringComparison.Ordinal);

        // By copy and paste, the prompt copied again gives the version of its own reading.
        await SetAsync(host, "copy_paste");
        var later = await SaveAsync(facilitator, aimed.Step, "Relancer puis classer.");
        Assert.Equal(later, (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Ok().GetProperty("sheet_version").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_classification_not_allowed_is_refused_as_today(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var aimed = await AimedAsync(host);
        await SetAsync(host, "anthropic", allowed: []);
        var connector = Anthropic(host);
        using var facilitator = aimed.Project.Facilitator;
        var before = connector.Prompts.Count;

        (await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step))).Refused(403, AssistantErrors.ClassificationRefused);
        (await facilitator.PostAsync(aimed.Url("prompt"), Ask(step: aimed.Step))).Refused(403, AssistantErrors.ClassificationRefused);
        (await facilitator.PostAsync(aimed.Url("replies"), Paste(SheetReply(), aimed.Step, aimed.Version))).Refused(403, AssistantErrors.ClassificationRefused);
        Assert.Equal(before, connector.Prompts.Count);
    }

    /// <summary>
    /// Two people on the same sheet, as in server mode: the facilitator read the sheet, then the contributor saved notes of
    /// his own; the click of the facilitator reads the sheet as it is then, the notes of the other included.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Another_writer_before_the_click_is_read_by_the_prompt(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var connector = Anthropic(host);
        var aimed = await AimedAsync(host);
        await StepSheets.MakeContributorActorAsync(aimed.Project);
        using var facilitator = aimed.Project.Facilitator;
        using var contributor = aimed.Project.Contributor;
        const string Written = "Le contributeur ajoute : controler le bon de livraison.";

        var read = await StepSheets.ReadVersionAsync(facilitator, aimed.Step);
        var saved = await SaveAsync(contributor, aimed.Step, Written);
        connector.Next(SheetReply());
        var notes = ReplyOf(await facilitator.PostAsync(aimed.Url("exchanges"), Ask(step: aimed.Step))).GetProperty("sheet_notes");

        Assert.NotEqual(read, saved);
        Assert.Equal((saved, Written), (notes.GetProperty("version").GetInt32(), notes.GetProperty("current").GetProperty("free_text").GetString()));
        Assert.Contains(Written, connector.Prompts[^1].OpenMap, StringComparison.Ordinal);
    }

    /// <summary>
    /// The map open says the language of its project and gives a sheet of another language by its translation (3.6, lot
    /// 13); sorting is not translating (ADR 143): the sheet of the step aimed leaves in the words its notes were typed in,
    /// which `sheet_language` names, and for any other practice in the language of the project.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_notes_of_a_sheet_of_another_language_than_the_project_leave_in_the_words_they_were_typed_in(EngineKind kind)
    {
        const string Detail = """
            {
              "format": "topogenia", "version": "1.7", "project": { "name": "Readings", "language": "en" },
              "map": {
                "lanes": [ { "id": "l1", "name": "Workshop" } ],
                "steps": [ { "id": "s1", "lane": "l1", "label": "Measure", "sheet": {
                  "free_text": "Open the gauge, read it twice.", "free_text_translations": { "fr": "Ouvrir la jauge, la lire deux fois." } } } ],
                "flows": []
              }
            }
            """;
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = Detail })).Ok();
        (await facilitator.PostAsync(insert, new { content = Detail, lane_id = project.FirstLaneId, column = 0, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok();
        var detail = Assert.Single((await project.MapAsync()).GetProperty("steps").EnumerateArray()).GetProperty("sub_map_id").GetGuid();
        var step = Assert.Single((await project.MapAsync(detail)).GetProperty("steps").EnumerateArray()).GetProperty("id").GetGuid();

        async Task<string> OpenMapAsync(string intent, Guid? aimed)
        {
            var prompt = (await facilitator.PostAsync($"/api/maps/{detail}/assistant/prompt", Ask(intent, aimed))).Ok().GetProperty("prompt").GetString()!;
            Assert.Equal(aimed is not null, prompt.Contains("sheet_language=\"en\"", StringComparison.Ordinal));
            return prompt[prompt.IndexOf("<map name=", StringComparison.Ordinal)..prompt.IndexOf("</map>", StringComparison.Ordinal)];
        }
        var aimed = await OpenMapAsync("notes", step);
        Assert.Contains("Open the gauge, read it twice.", aimed, StringComparison.Ordinal);
        Assert.DoesNotContain("Ouvrir la jauge", aimed, StringComparison.Ordinal);
        var asked = await OpenMapAsync("ask", null);
        Assert.Contains("Ouvrir la jauge, la lire deux fois.", asked, StringComparison.Ordinal);
        Assert.DoesNotContain("Open the gauge", asked, StringComparison.Ordinal);
    }
}
