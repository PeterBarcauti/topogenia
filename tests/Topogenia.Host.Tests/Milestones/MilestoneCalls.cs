// MilestoneCalls.cs
// The calls of the tests of the milestones and of the comparison through the host (3.5, ADR 127): the addresses of the routes, a milestone set, a sheet validated then drafted, a kept content damaged.

using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;

namespace Topogenia.Host.Tests.Milestones;

internal static class MilestoneCalls
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public static string MilestonesUrl(Guid projectId) => $"/api/projects/{projectId}/milestones";

    public static string Milestone(Guid projectId, Guid milestoneId) => $"/api/projects/{projectId}/milestones/{milestoneId}";

    public static string Open(Guid projectId, Guid milestoneId) => $"/api/projects/{projectId}/milestones/{milestoneId}/open";

    public static string Comparison(Guid projectId, string before, string after, string? indicators = null) =>
        $"/api/projects/{projectId}/comparison?before={before}&after={after}" + (indicators is null ? "" : $"&indicators={indicators}");

    public static string StateMap(Guid projectId, string state, int? parentStep = null) =>
        $"/api/projects/{projectId}/comparison/map?state={state}" + (parentStep is null ? "" : $"&parent_step={parentStep}");

    /// <summary>The milestones of a list reply.</summary>
    public static JsonElement[] Of(JsonElement list) => [.. list.GetProperty("milestones").EnumerateArray()];

    /// <summary>Sets a milestone as the facilitator and returns it (the last of the list).</summary>
    public static async Task<JsonElement> SetAsync(ApiProject project, string name, string? note = null)
    {
        ArgumentNullException.ThrowIfNull(project);
        using var facilitator = project.Facilitator;
        return Of((await facilitator.PostAsync(MilestonesUrl(project.Id), new { name, note })).Ok())[^1];
    }

    public static Guid IdOf(JsonElement milestone) => milestone.GetProperty("id").GetGuid();

    public static int VersionOf(JsonElement milestone) => milestone.GetProperty("version").GetInt32();

    /// <summary>A sheet of <paramref name="minutes"/> minutes and of <paramref name="purpose"/>.</summary>
    public static object Sheet(string purpose, int minutes) =>
        new { fields = new { purpose = new { value = purpose }, duration_minutes = new { number = minutes }, frequency = new { value = "per_case" } } };

    /// <summary>The sheet of a new step saved then validated by the facilitator.</summary>
    public static async Task ValidateAsync(ApiProject project, Guid stepId, string purpose, int minutes)
    {
        ArgumentNullException.ThrowIfNull(project);
        using var facilitator = project.Facilitator;
        var saved = (await facilitator.PutAsync($"/api/steps/{stepId}/sheet", Sheet(purpose, minutes), StepSheets.NoRecord)).Ok();
        (await facilitator.PostAsync($"/api/steps/{stepId}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
    }

    /// <summary>A draft of the sheet of a step, saved by <paramref name="filler"/> and never validated.</summary>
    public static async Task DraftAsync(ApiClient filler, Guid stepId, string purpose, int minutes)
    {
        ArgumentNullException.ThrowIfNull(filler);
        var read = await StepSheets.ReadVersionAsync(filler, stepId);
        (await filler.PutAsync($"/api/steps/{stepId}/sheet", Sheet(purpose, minutes), read)).Ok();
    }

    /// <summary>The changes of a comparison of one kind of object.</summary>
    public static JsonElement[] Changes(JsonElement comparison, string kind) =>
        [.. comparison.GetProperty("difference").GetProperty("changes").EnumerateArray().Where(change => change.GetProperty("object").GetString() == kind)];

    /// <summary>
    /// The kept content of a milestone replaced in the base, as a damaged disk or a hand on the file would leave it, by
    /// <paramref name="damage"/> applied to each of its documents; null erases its rows.
    /// </summary>
    public static async Task DamageAsync(ApiHost host, Guid milestoneId, Func<PackageText, PackageText>? damage)
    {
        ArgumentNullException.ThrowIfNull(host);
        await using var scope = host.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>();
        var kept = (await store.ReadAsync(milestoneId, Token))!;
        var unit = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
        await unit.RunAsync(async token =>
        {
            await store.EraseAsync([milestoneId], token);
            if (damage is not null)
                await store.AddAsync(milestoneId, kept with { Documents = [.. kept.Documents.Select(damage)] }, token);
            return true;
        }, Token);
    }

    /// <summary>
    /// The frozen content of the first validated version of a sheet in <c>sheets.json</c> replaced by a text that is no
    /// sheet, the rest of the document kept byte for byte: what a frozen content forged with its mark right holds.
    /// </summary>
    public static PackageText WithAVersionThatIsNoSheet(PackageText document)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (document.Path != "sheets.json")
            return document;
        var text = document.Content;
        var key = text.IndexOf("\"content\":", text.IndexOf("\"versions\"", StringComparison.Ordinal), StringComparison.Ordinal);
        Assert.True(key > 0, "sheets.json holds no validated version");
        var start = text.IndexOf('"', key + "\"content\":".Length) + 1;
        var end = start;
        while (text[end] != '"')
            end += text[end] == '\\' ? 2 : 1;
        return document with { Content = string.Concat(text.AsSpan(0, start), "pas une fiche", text.AsSpan(end)) };
    }
}
