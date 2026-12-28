// NamesToReviewRoutesTests.cs
// The languages « to review » of the names a map shows, a step, a lane, a flow and the map itself (3.6, lot 13): named once the original changed, gone once confirmed with the same text, told to the facilitator who alone confirms them.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class NamesToReviewRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly object BothLanguages = new { translations = new { ja = "確認する", en = "Check" } };

    private static string Stale(JsonElement named) =>
        named.TryGetProperty("stale", out var languages) ? string.Join(",", languages.EnumerateArray().Select(language => language.GetString())) : "not told";

    private static JsonElement LaneOf(JsonElement map, Guid id) => map.GetProperty("lanes").EnumerateArray().Single(lane => lane.GetProperty("id").GetGuid() == id);

    private static int VersionOf(JsonElement named) => named.GetProperty("version").GetInt32();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_name_changed_after_its_translation_by_hand_names_its_languages_until_each_is_confirmed(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = (await project.AddStepAsync(0, "Vérifier")).Id;
        var next = (await project.AddStepAsync(1, "Classer")).Id;
        var flow = await project.AddFlowAsync(step, next, "Relevé");
        using var facilitator = project.Facilitator;
        (string Write, Func<JsonElement, JsonElement> Of)[] names =
        [
            ($"/api/steps/{step}", map => StructureCalls.StepOf(map, step)), ($"/api/flows/{flow}", map => StructureCalls.FlowOf(map, flow)),
            ($"/api/lanes/{project.FirstLaneId}", map => LaneOf(map, project.FirstLaneId)),
        ];
        async Task<JsonElement> TranslateAsync(string path, object body, int version) =>
            (path.Contains("lanes", StringComparison.Ordinal) ? await facilitator.PatchAsync(path, body, version) : await facilitator.PutAsync($"{path}/translations", body, version)).Ok().GetProperty("map");

        foreach (var (write, of) in names)
        {
            var translated = await TranslateAsync(write, BothLanguages, VersionOf(of(await project.MapAsync())));
            Assert.Equal((write, ""), (write, Stale(of(translated))));

            object renamed = write.Contains("lanes", StringComparison.Ordinal) ? new { name = "Contrôle" } : new { label = "Contrôler" };
            var map = (await facilitator.PatchAsync(write, renamed, VersionOf(of(translated)))).Ok().GetProperty("map");
            Assert.Equal((write, "en,ja"), (write, Stale(of(map))));
            Assert.Equal("Check", of(map).GetProperty("translations").GetProperty("en").GetString());

            // The same text confirms its language and that one alone.
            var confirmed = await TranslateAsync(write, new { translations = new { en = "Check" } }, VersionOf(of(map)));
            Assert.Equal((write, "ja"), (write, Stale(of(confirmed))));
        }
        var read = await project.MapAsync();
        Assert.Equal(["ja", "ja", "ja"], names.Select(name => Stale(name.Of(read))));
        // As many as the languages of the project count: a witness counted is one the dialog can show.
        Assert.Equal(3, read.GetProperty("languages").GetProperty("stale").GetProperty("ja").GetInt32());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_name_of_a_detailed_map_is_to_review_with_the_step_it_details_and_confirmed_with_it(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = (await project.AddStepAsync(0, "Vérifier")).Id;
        var (detail, _) = await project.DetailAsync(step);
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/steps/{step}/translations", BothLanguages, await project.StepVersionAsync(step))).Ok();
        Assert.Equal("", Stale(await project.MapAsync(detail)));

        (await facilitator.PatchAsync($"/api/steps/{step}", new { label = "Contrôler" }, await project.StepVersionAsync(step))).Ok();
        Assert.Equal("en,ja", Stale(await project.MapAsync(detail)));

        (await facilitator.PutAsync($"/api/steps/{step}/translations", BothLanguages, await project.StepVersionAsync(step))).Ok();
        Assert.Equal("", Stale(await project.MapAsync(detail)));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Who_may_not_confirm_a_name_reads_its_translations_as_before_and_no_language_to_review(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var step = (await project.AddStepAsync(0, "Vérifier")).Id;
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/steps/{step}/translations", BothLanguages, await project.StepVersionAsync(step))).Ok();
        (await facilitator.PatchAsync($"/api/steps/{step}", new { label = "Contrôler" }, await project.StepVersionAsync(step))).Ok();
        Assert.Equal("en,ja", Stale(StructureCalls.StepOf(await project.MapAsync(), step)));

        using var contributor = project.Contributor;
        using var reader = project.Reader;
        foreach (var member in new[] { contributor, reader })
        {
            var read = StructureCalls.StepOf((await member.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map"), step);
            Assert.Equal(("Check", "確認する"), (read.GetProperty("translations").GetProperty("en").GetString(), read.GetProperty("translations").GetProperty("ja").GetString()));
            Assert.Equal("", Stale(read));
        }
    }
}
