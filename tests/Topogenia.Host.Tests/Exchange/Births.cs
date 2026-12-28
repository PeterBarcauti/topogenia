// Births.cs
// The four gestures that make a project from another one, by name, for the tests of what the source does meanwhile (3.6, lot 13, E-1).

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// A duplication, a target state, a proposal opened with its map of origin, a milestone opened: each reads a project it
/// does not lock, and writes a new one.
/// </summary>
internal static class Births
{
    public const string Duplicate = "duplicate";
    public const string Target = "target";
    public const string Proposal = "proposal";
    public const string Milestone = "milestone";

    public static IReadOnlyList<string> All { get; } = [Duplicate, Target, Proposal, Milestone];

    /// <summary>
    /// Makes ready the gesture on the source as it is now (the text of a proposal, a milestone set), and gives the request
    /// it sends, under the code given.
    /// </summary>
    public static async Task<Func<ApiClient, string, Task<ApiResponse>>> OfAsync(ApiProject source, string gesture)
    {
        ArgumentNullException.ThrowIfNull(source);
        switch (gesture)
        {
            case Duplicate:
                return (admin, code) => admin.PostAsync($"/api/projects/{source.Id}/duplicate", new { code });
            case Target:
                return (admin, code) => admin.PostAsync($"/api/projects/{source.Id}/target", new { code, name = "Cible", label = "Au départ" });
            case Proposal:
                var content = ProposalOn(await source.MapAsync());
                return (admin, code) => admin.PostAsync("/api/projects/import-pmap", new { content, code, origin_map_id = source.RootMapId });
            case Milestone:
                var milestone = IdOf(await SetAsync(source, "Au départ"));
                return (admin, code) => admin.PostAsync(Open(source.Id, milestone), new { code });
            default:
                throw new ArgumentOutOfRangeException(nameof(gesture), gesture, "Unknown gesture.");
        }
    }

    /// <summary>A proposal of the assistant that keeps the map as it is: its lanes, steps and flows, under their codes.</summary>
    private static string ProposalOn(JsonElement map)
    {
        var lanes = map.GetProperty("lanes").EnumerateArray().ToDictionary(lane => lane.GetProperty("id").GetGuid());
        var steps = map.GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("id").GetGuid());
        string? Code(JsonElement item) => item.GetProperty("code").GetString();
        return JsonSerializer.Serialize(new
        {
            format = "topogenia", version = "1.7", project = new { name = "Proposition" },
            map = new
            {
                lanes = lanes.Values.Select(lane => new { id = Code(lane), name = lane.GetProperty("name").GetString() }),
                steps = steps.Values.Select(step => new
                {
                    id = Code(step), lane = Code(lanes[step.GetProperty("lane_id").GetGuid()]), label = step.GetProperty("label").GetString(), column = step.GetProperty("column").GetInt32(),
                }),
                flows = map.GetProperty("flows").EnumerateArray().Select(flow => new
                {
                    source = Code(steps[flow.GetProperty("source_step_id").GetGuid()]), target = Code(steps[flow.GetProperty("target_step_id").GetGuid()]),
                }),
            },
        });
    }
}
