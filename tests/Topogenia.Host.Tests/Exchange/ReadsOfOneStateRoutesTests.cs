// ReadsOfOneStateRoutesTests.cs
// The answers put together from several reads are of one instant (3.6, lot 13, N-1 to N-3): the copies .pmap and their comments, the workbook and the code of its project, the comments of a presentation, while another person writes between two of the reads.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class ReadsOfOneStateRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>Two steps, their flow, and what the presentation says of the first step and of the flow.</summary>
    private sealed record Scene(ApiProject Project, Guid First, Guid Second, Guid Flow);

    private async Task<Scene> SceneAsync(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var (first, second) = (await StepSheets.StepAsync(project, 0, "Recevoir"), await StepSheets.StepAsync(project, 1, "Traiter"));
        var flow = await FlowAsync(facilitator, project, first, second);
        await SayAsync(facilitator, $"/api/steps/{first}", "On ouvre", 0);
        await SayAsync(facilitator, $"/api/flows/{flow}", "On transmet", 0);
        return new Scene(project, first, second, flow);
    }

    private static async Task<Guid> FlowAsync(ApiClient facilitator, ApiProject project, Guid source, Guid target) =>
        (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/flows", new { source_step_id = source, target_step_id = target })).Ok().GetProperty("id").GetGuid();

    private static async Task SayAsync(ApiClient facilitator, string subject, string text, int version) =>
        (await facilitator.PutAsync($"{subject}/presentation-comment", new { text, language = "fr" }, version)).Ok();

    /// <summary>The answer to a request, another person writing once the request has read the table given.</summary>
    private static async Task<ApiResponse> RacingAsync(ApiProject project, string table, Func<ApiClient, Task> meanwhile, string url)
    {
        using var other = project.Facilitator;
        var race = new ReadRace(table, null, () => meanwhile(other));
        ApiResponse? answer = null;
        await project.Host.WithServicesAsync(services => race.On(services), Logins.Facilitator, async racing => answer = await racing.GetAsync(url));
        await race.AssertMetAsync();
        return answer!;
    }

    public static TheoryData<EngineKind, string> Copies()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "project");
            data.Add(kind.Data, "map");
            data.Add(kind.Data, "bpmn");
        }
        return data;
    }

    /// <summary>
    /// N-1: the step renamed and its comment written again between the reading of the project and the one of its comments:
    /// the file says the name and the comment of before, never the name of one instant with the words of the next.
    /// </summary>
    [Theory]
    [MemberData(nameof(Copies))]
    public async Task A_copy_carries_the_comments_of_the_instant_of_its_steps(EngineKind kind, string copy)
    {
        var (project, first, _, flow) = await SceneAsync(kind);
        var url = copy switch
        {
            "project" => $"/api/projects/{project.Id}/pmap",
            "map" => $"/api/maps/{project.RootMapId}/pmap",
            _ => $"/api/maps/{project.RootMapId}/pmap?purpose=bpmn",
        };

        var file = await RacingAsync(project, "map_attachment", async other =>
        {
            var version = (await project.MapAsync()).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("id").GetGuid() == first).GetProperty("version").GetInt32();
            (await other.PatchAsync($"/api/steps/{first}", new { label = "Accueillir" }, version)).Ok();
            await SayAsync(other, $"/api/steps/{first}", "On accueille", 1);
            await SayAsync(other, $"/api/flows/{flow}", "On oriente", 1);
        }, url);

        Assert.Equal(200, file.Status);
        string[] told = [.. new[] { "Recevoir", "On ouvre", "On transmet", "Accueillir", "On accueille", "On oriente" }.Where(words => file.Body.Contains(words, StringComparison.Ordinal))];
        Assert.Equal(["Recevoir", "On ouvre", "On transmet"], told);
    }

    /// <summary>N-2: the project put in the trash once the texts of its workbook are read: the workbook comes whole, under the code of its project.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_workbook_whose_project_leaves_while_it_is_read_comes_whole_under_its_code(EngineKind kind)
    {
        var (project, _, _, _) = await SceneAsync(kind);
        using var admin = project.Admin;
        var version = (await admin.GetAsync($"/api/projects/{project.Id}")).Ok().GetProperty("version").GetInt32();

        var workbook = (await RacingAsync(project, "flow_presentation_comment",
            async _ => (await admin.DeleteAsync($"/api/projects/{project.Id}?confirmation={project.Code}", version)).Ok(204),
            $"/api/projects/{project.Id}/translations?scope=all")).Ok();

        Assert.Equal((project.Id, project.Code), (workbook.GetProperty("project_id").GetGuid(), workbook.GetProperty("project_code").GetString()));
        Assert.Equal("On transmet", Assert.Single(workbook.GetProperty("flow_comments").EnumerateArray()).GetProperty("original").GetString());
    }

    private static string[] Said(JsonElement comments) => [.. comments.EnumerateArray().Select(line => line.GetProperty("text").GetString()!)];

    /// <summary>
    /// N-3: a step (then a flow) that comes with its comment, and the comment of the first one written again, between the
    /// reading of the map and the one of its comments: the presentation says what was said before, never half of the change.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_comments_of_a_presentation_are_those_of_the_steps_and_the_flows_read(EngineKind kind)
    {
        var (project, first, second, flow) = await SceneAsync(kind);
        var steps = await RacingAsync(project, "step", async other =>
        {
            await SayAsync(other, $"/api/steps/{await StepSheets.StepAsync(project, 2, "Clore")}", "On ferme", 0);
            await SayAsync(other, $"/api/steps/{first}", "On accueille", 1);
        }, $"/api/maps/{project.RootMapId}/presentation-comments");
        var flows = await RacingAsync(project, "flow", async other =>
        {
            await SayAsync(other, $"/api/flows/{await FlowAsync(other, project, second, first)}", "On renvoie", 0);
            await SayAsync(other, $"/api/flows/{flow}", "On oriente", 1);
        }, $"/api/maps/{project.RootMapId}/flow-presentation-comments");

        Assert.Equal(["On ouvre"], Said(steps.Ok()));
        Assert.Equal(["On transmet"], Said(flows.Ok()));
    }
}
