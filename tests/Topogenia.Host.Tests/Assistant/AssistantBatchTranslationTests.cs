// AssistantBatchTranslationTests.cs
// A translation of the whole project by batches through the whole host on both databases (lot 13, cadrage 6.1): the run by a model in a stream of JSON lines with its progress, the texts it saved and its account, a project with a sheet, its operations and a translation typed by hand marked « to review » read again from the base, the copy and paste without a model under the keys of the plan, the reply of another batch refused, the rights.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

public sealed partial class AssistantBatchTranslationTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Key = "sk-ant-api03-batch-0123456789";

    private static async Task SetAsync(ApiHost host, string connector)
    {
        using var admin = host.As(Logins.Admin);
        var version = (await admin.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync("/api/admin/assistant", new
        {
            connector, secret = connector == "anthropic" ? Key : null, allowed_classifications = new[] { "internal" },
        }, version)).Ok();
    }

    /// <summary>Two steps linked by a flow labelled « ok » in the first lane.</summary>
    private static async Task<ApiProject> ProjectAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/steps";
        var first = (await facilitator.PostAsync(url, new { lane_id = project.FirstLaneId, column = 0, label = "Saisir" })).Ok().GetProperty("id").GetGuid();
        var second = (await facilitator.PostAsync(url, new { lane_id = project.FirstLaneId, column = 1, label = "Envoyer" })).Ok().GetProperty("id").GetGuid();
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/flows", new { source_step_id = first, target_step_id = second, label = "ok" })).Ok();
        return project;
    }

    private static List<JsonElement> Lines(ApiResponse response)
    {
        Assert.Equal(200, response.Status);
        return [.. response.Body.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(line => JsonDocument.Parse(line).RootElement.Clone())];
    }

    private static List<string?> English(JsonElement map, string kind) =>
        [.. map.GetProperty(kind).EnumerateArray().Select(item => item.GetProperty("translations").TryGetProperty("en", out var text) ? text.GetString() : null)];

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_run_by_a_model_streams_its_progress_writes_each_batch_and_gives_its_account_a_second_run_finding_nothing_left(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var project = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/assistant/translations";

        var lines = Lines(await facilitator.PostAsync(url, new { language = "en" }));

        Assert.Equal("started", lines[0].GetProperty("type").GetString());
        Assert.Equal("anthropic", lines[0].GetProperty("destination").GetProperty("connector").GetString());
        Assert.Contains(lines, line => line.GetProperty("type").GetString() == "progress" && line.GetProperty("progress").GetProperty("batch").GetInt32() == 1);
        // The texts saved, named for a resume, after the writing of the batch.
        var saved = lines.Where(line => line.GetProperty("type").GetString() == "progress" && line.GetProperty("progress").TryGetProperty("saved", out var keys)
            && keys.ValueKind == JsonValueKind.Array).SelectMany(line => line.GetProperty("progress").GetProperty("saved").EnumerateArray()).ToList();
        Assert.Equal(5, saved.Count);
        var result = lines[^1];
        Assert.Equal("result", result.GetProperty("type").GetString());
        var account = result.GetProperty("result");
        Assert.Equal(JsonValueKind.Null, account.GetProperty("failure").ValueKind);
        Assert.Equal((5, 5, 1), (account.GetProperty("texts").GetInt32(), account.GetProperty("written").GetInt32(), account.GetProperty("batches").GetInt32()));
        var map = await project.MapAsync();
        Assert.Equal(["[en] Saisir", "[en] Envoyer"], English(map, "steps"));
        Assert.Equal(["[en] ok"], English(map, "flows"));
        // The batch went alone: the instruction of a translation by batches, never the documentation of the formats nor a file.
        var connector = host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);
        var batch = connector.Prompts.Last(prompt => prompt.TranslationBatch is not null);
        Assert.Equal((null, 0), (batch.OpenMap, batch.Attachments.Count));

        var again = Lines(await facilitator.PostAsync(url, new { language = "en" }))[^1].GetProperty("result");
        Assert.Equal((0, 0, 0), (again.GetProperty("texts").GetInt32(), again.GetProperty("batches").GetInt32(), again.GetProperty("written").GetInt32()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_resume_while_the_provider_still_holds_the_batch_under_way_at_the_stop_is_refused_and_once_it_is_written_asks_none_of_its_texts_again(
        EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var project = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/assistant/translations";
        var connector = host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);
        Lines(await facilitator.PostAsync(url, new { language = "en" }));
        var before = connector.Prompts.Count;
        var resume = new { language = "en", scope = "auto", done = Array.Empty<string>() };
        var held = connector.Hold();
        try
        {
            // The person stops while the provider holds the batch under way: the page leaves the stream (review L).
            Assert.True(await facilitator.AbandonAsync(url, new { language = "en", scope = "auto" }, held.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken)));
            // Resumed at once, whatever the page does: refused before anything is sent.
            (await facilitator.PostAsync(url, resume)).Refused(409, AssistantErrors.TranslationUnderWay);
            // The page asks whether the run is over: once the batch is written, it is told so (the wait itself is proven by the application tests).
            var state = facilitator.GetAsync($"{url}/run?language=en");
            connector.Open();
            Assert.False((await state).Ok().GetProperty("under_way").GetBoolean());
        }
        finally
        {
            connector.Open();
        }

        // The page never read what the batch held saved; the host kept it: the resume asks none of its texts again.
        var resumed = Lines(await facilitator.PostAsync(url, resume))[^1].GetProperty("result");
        Assert.Equal((0, 0), (resumed.GetProperty("texts").GetInt32(), resumed.GetProperty("batches").GetInt32()));
        Assert.Equal(before + 1, connector.Prompts.Count);
    }

    /// <summary>Every text of the project with its translations, as the workbook of the project gives them.</summary>
    private static async Task<List<JsonElement>> TextsAsync(ApiClient client, ApiProject project) =>
        [.. (await client.GetAsync($"/api/projects/{project.Id}/translations?scope=all&languages=en")).Ok().GetProperty("texts").EnumerateArray()];

    /// <summary>The English translation of the text of an original, its source, and the number of languages it asks to review.</summary>
    private static (string? Text, string? Source, int Stale) Written(List<JsonElement> texts, string original)
    {
        var text = Assert.Single(texts, text => text.GetProperty("original").GetString() == original);
        return (text.GetProperty("translations").GetProperty("en").GetString(), text.GetProperty("sources").GetProperty("en").GetString(), text.GetProperty("stale").GetArrayLength());
    }

    private static int VersionOf(JsonElement map, Guid step) =>
        map.GetProperty("steps").EnumerateArray().Single(item => item.GetProperty("id").GetGuid() == step).GetProperty("version").GetInt32();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_read_again_from_the_base_sends_the_operations_of_its_sheets_and_treats_a_translation_typed_by_hand_marked_to_review_by_the_scope(
        EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "anthropic");
        var project = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        var steps = (await project.MapAsync()).GetProperty("steps").EnumerateArray().Select(item => item.GetProperty("id").GetGuid()).ToList();
        // Every request reads the project again from the base: a sheet with two operations, a translation typed by hand whose
        // original then changes (marked « to review »), another typed by hand left sound.
        string[] operations = [$"Poser la pièce {project.Code}", $"Lire la cote {project.Code}"];
        (await facilitator.PutAsync($"/api/steps/{steps[0]}/sheet", new
        {
            fields = new { purpose = new { value = "Saisir sans erreur" } }, procedure = operations.Select(text => new { text }),
        }, 0)).Ok();
        (await facilitator.PutAsync($"/api/steps/{steps[0]}/translations", new { translations = new { en = "Enter" } }, VersionOf(await project.MapAsync(), steps[0]))).Ok();
        (await facilitator.PatchAsync($"/api/steps/{steps[0]}", new { label = "Saisir le relevé" }, VersionOf(await project.MapAsync(), steps[0]))).Ok();
        (await facilitator.PutAsync($"/api/steps/{steps[1]}/translations", new { translations = new { en = "Send by hand" } }, VersionOf(await project.MapAsync(), steps[1]))).Ok();
        var url = $"/api/maps/{project.RootMapId}/assistant/translations";
        var connector = host.Services.GetServices<IAssistantConnector>().OfType<TestConnector>().Single(item => item.Kind == AssistantConnector.Anthropic);
        List<string> Sent() => [.. connector.Prompts.Where(prompt => prompt.TranslationBatch is not null).SelectMany(prompt => prompt.TranslationBatch!.Entries)
            .Where(entry => entry.Kind == "operation_text" && operations.Contains(entry.Text)).Select(entry => entry.Text)];

        var missing = Lines(await facilitator.PostAsync(url, new { language = "en" }))[^1].GetProperty("result");

        // `missing`: the operations leave, each once, under their identifiers read from the base; both translations typed by hand are kept.
        Assert.Equal(JsonValueKind.Null, missing.GetProperty("failure").ValueKind);
        Assert.Equal(operations, Sent());
        Assert.Equal((2, 0), (missing.GetProperty("kept").GetInt32(), missing.GetProperty("failed").GetArrayLength()));
        Assert.Equal(["Enter", "Send by hand"], English(await project.MapAsync(), "steps"));
        // Each translation is the one of its own text, never of its neighbour; the one typed by hand still asks its review.
        var texts = await TextsAsync(facilitator, project);
        foreach (var original in operations.Append("Saisir sans erreur"))
            Assert.Equal(($"[en] {original}", "auto", 0), Written(texts, original));
        Assert.Equal(("Enter", "manual", 1), Written(texts, "Saisir le relevé"));
        // Read again, nothing is left: the translations of the operations were written under identifiers the base gives back.
        Assert.Equal(0, Lines(await facilitator.PostAsync(url, new { language = "en" }))[^1].GetProperty("result").GetProperty("texts").GetInt32());

        var auto = Lines(await facilitator.PostAsync(url, new { language = "en", scope = "auto" }))[^1].GetProperty("result");

        // `auto`: the translation typed by hand marked « to review » is written again, the sound one never; the operations leave again.
        Assert.Equal(JsonValueKind.Null, auto.GetProperty("failure").ValueKind);
        Assert.Equal(1, auto.GetProperty("kept").GetInt32());
        Assert.Equal(["[en] Saisir le relevé", "Send by hand"], English(await project.MapAsync(), "steps"));
        // Read again by the workbook: automatic now, and nothing asks to review it any more; the sound one stays typed by hand.
        var after = await TextsAsync(facilitator, project);
        Assert.Equal(("[en] Saisir le relevé", "auto", 0), Written(after, "Saisir le relevé"));
        Assert.Equal(("Send by hand", "manual", 0), Written(after, "Envoyer"));
        Assert.Equal([.. operations, .. operations], Sent());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Without_a_model_the_batches_are_planned_copied_and_their_replies_pasted_and_only_a_facilitator_translates(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        await SetAsync(host, "copy_paste");
        var project = await ProjectAsync(host);
        using var facilitator = project.Facilitator;
        var root = $"/api/maps/{project.RootMapId}/assistant/translations";

        (await facilitator.PostAsync(root, new { language = "en" })).Refused(400, "IA_INDISPONIBLE");
        var plan = (await facilitator.PostAsync($"{root}/plan", new { language = "en" })).Ok();
        var batch = plan.GetProperty("batches")[0];
        var copied = (await facilitator.PostAsync($"{root}/prompt", new
        {
            language = "en", number = 1, count = 1,
            items = batch.GetProperty("items").EnumerateArray().Select(item => new
            {
                key = item.GetProperty("key").GetString(), type = item.GetProperty("type").GetString(), id = item.GetProperty("id").GetGuid(),
                field = item.GetProperty("field").GetString(),
            }),
        })).Ok();
        var prompt = copied.GetProperty("prompt").GetString()!;
        Assert.Contains("<translation_batch>", prompt, StringComparison.Ordinal);
        Assert.Contains("You translate the texts of a process map", prompt, StringComparison.Ordinal);
        Assert.DoesNotContain("# The documentation of the formats", prompt, StringComparison.Ordinal);
        var items = copied.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(5, items.Count);
        Assert.Equal(batch.GetProperty("items").EnumerateArray().Select(item => item.GetProperty("key").GetString()), items.Select(item => item.GetProperty("key").GetString()));
        // The block of another batch (its keys elsewhere in the plan): refused, nothing written.
        var other = JsonSerializer.Serialize(new
        {
            form = "translations", message = "", cited = Array.Empty<string>(), translations = new[] { new { key = "T0099", text = "Elsewhere" } },
        });
        var refused = (await facilitator.PostAsync($"{root}/replies", new { language = "en", items, reply = other })).Ok();
        Assert.Equal("other_batch", refused.GetProperty("failure").GetString());
        Assert.Equal([null, null], English(await project.MapAsync(), "steps"));
        var reply = JsonSerializer.Serialize(new
        {
            form = "translations", message = "", cited = Array.Empty<string>(),
            translations = items.Select(item => new { key = item.GetProperty("key").GetString(), text = "[en] " + item.GetProperty("original").GetString() }),
        });

        var pasted = (await facilitator.PostAsync($"{root}/replies", new { language = "en", items, reply })).Ok();

        Assert.Equal((5, 0), (pasted.GetProperty("written").GetInt32(), pasted.GetProperty("faults").GetArrayLength()));
        Assert.Equal(["[en] Saisir", "[en] Envoyer"], English(await project.MapAsync(), "steps"));
        using var reader = project.Reader;
        (await reader.PostAsync($"{root}/plan", new { language = "en" })).Refused(403, "ACCES_REFUSE");
        (await facilitator.PostAsync($"{root}/plan", new { language = "en", scope = "all" })).Refused(400, "VALEUR_INVALIDE");
    }
}
