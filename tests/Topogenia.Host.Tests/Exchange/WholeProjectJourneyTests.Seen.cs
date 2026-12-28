// WholeProjectJourneyTests.Seen.cs
// What the journey of a whole project compares from one project to the next (lot 13): what the routes show of it, with what no route shows yet, read in the base (WholeProjectJourneyTests.Base.cs).

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>
    /// A project as a person finds it. By the routes: its settings with its members, its rules, its voices, its maps, what
    /// is said of their steps and flows in presentation, its sheets as the facilitator reads them, the texts of its workbook
    /// in the three languages (the names of its tools and its notes among them). In the base: the frozen texts of its
    /// validated versions with the translations deposited for them, its notes and its photos with their bytes, each in the
    /// order a person reads them, its marks « to check », and the dates and the authors of all of it.
    /// </summary>
    private sealed record Seen(IReadOnlyList<string> Settings, IReadOnlyList<string> Maps, IReadOnlyList<string> Said, IReadOnlyList<string> Sheets,
        IReadOnlyList<string> Texts, IReadOnlyList<string> Versions, IReadOnlyList<string> Notes, IReadOnlyList<string> Photos, IReadOnlyList<string> Marks,
        IReadOnlyList<string> Dates, IReadOnlyList<string> Authors)
    {
        /// <summary>The names of tools, as the workbook lists them.</summary>
        public IReadOnlyList<string> Tools => [.. Texts.Where(text => JsonNode.Parse(text)!["type"]!.GetValue<string>() == "tool")];
    }

    /// <summary>
    /// What changes from a project to its copy and is not its content: its code, the keys of its records and their versions
    /// (If-Match), the operation of the undo stack a step was born of. Who wrote a record and when are compared apart, by
    /// the links that keep them.
    /// </summary>
    private static readonly HashSet<string> Aside = new(StringComparer.Ordinal)
    {
        "project_code", "key", "version", "project_version", "structure_version", "last_modified", "created_at", "created_by", "updated_at", "updated_by", "origin_operation_id",
    };

    [GeneratedRegex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")]
    private static partial Regex Identifier();

    private static async Task<Seen> SeenAsync(ApiHost host, Guid projectId)
    {
        using var admin = host.As(Logins.Admin);
        var workspace = await WorkspaceAsync(host, projectId);
        var names = NamesOf(workspace, await LoginsAsync(host));
        string Plain(JsonElement reply) => Compared(reply, workspace.Project.Code, names);
        async Task<string> ReadAsync(string url) => Plain((await admin.GetAsync(url)).Ok());

        var project = $"/api/projects/{projectId}";
        var settings = new List<string> { await ReadAsync(project), await ReadAsync($"{project}/rules"), await ReadAsync($"{project}/presentation-voices") };
        var (shown, said, sheets) = (new List<string>(), new List<string>(), new List<string>());
        foreach (var map in workspace.All<ProcessMap>().Where(map => map.DeletedAt is null).OrderBy(map => map.ParentStepId is not null).ThenBy(map => names[Id(map.Id)], StringComparer.Ordinal))
        {
            shown.Add(Plain((await admin.GetAsync($"/api/maps/{map.Id}")).Ok().GetProperty("map")));
            said.Add(await ReadAsync($"/api/maps/{map.Id}/presentation-comments"));
            said.Add(await ReadAsync($"/api/maps/{map.Id}/flow-presentation-comments"));
        }
        foreach (var step in workspace.All<Step>().Where(step => step.DeletedAt is null).OrderBy(step => names[Id(step.Id)], StringComparer.Ordinal))
            sheets.Add(await ReadAsync($"/api/steps/{step.Id}/sheet"));
        var texts = (await admin.GetAsync($"{project}/translations?scope=all&languages=en,fr,ja")).Ok().GetProperty("texts").EnumerateArray().Select(Plain);
        var (dates, authors) = Stamps(workspace, names);
        return new Seen(settings, shown, said, sheets, Ordered(texts), Versions(workspace, names), Notes(workspace, names), await PhotosAsync(host, workspace, names),
            Marks(workspace, names), dates, authors);
    }

    private static List<string> Ordered(IEnumerable<string> lines) => [.. lines.Order(StringComparer.Ordinal)];

    private static readonly JsonSerializerOptions Readable = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>
    /// A reply without what <see cref="Aside"/> names, each identifier replaced by the name of its object, the code of the
    /// project by one word.
    /// </summary>
    private static string Compared(JsonElement element, string code, Dictionary<string, string> names)
    {
        var text = Identifier().Replace(element.GetRawText(), found => names.GetValueOrDefault(found.Value, "?"))
            .Replace($"{code}-", "CODE-", StringComparison.Ordinal).Replace($"\"{code}\"", "\"CODE\"", StringComparison.Ordinal);
        return Rewritten(text, (name, value) => Aside.Contains(name) ? LeftOut : value);
    }

    /// <summary>What a rewriting gives in the place of a value it leaves out.</summary>
    private static readonly JsonObject LeftOut = [];

    /// <summary>
    /// A reply written again, <paramref name="given"/> saying what takes the place of each value by its name (the name of
    /// its list for a child of a list), its names in order. The steps, the flows and what is said of them come in the order
    /// of their identifiers, which means nothing to a person and changes with them: they are put in the order of their text.
    /// So are the notes of a map, whose rank (`sort_order`) says the order among those of one anchor and stays compared.
    /// </summary>
    private static string Rewritten(string reply, Func<string, JsonNode?, JsonNode?> given)
    {
        return Of(string.Empty, JsonNode.Parse(reply))!.ToJsonString(Readable);

        JsonNode? Of(string name, JsonNode? value)
        {
            var taken = given(name, value);
            if (ReferenceEquals(taken, LeftOut))
                return LeftOut;
            if (taken is JsonObject found)
            {
                return new JsonObject(found.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => KeyValuePair.Create(pair.Key, Of(pair.Key, pair.Value)))
                    .Where(pair => !ReferenceEquals(pair.Value, LeftOut)));
            }
            if (taken is not JsonArray list)
                return taken?.DeepClone();
            var children = list.Select(child => Of(name, child)).Where(child => !ReferenceEquals(child, LeftOut));
            return new JsonArray([.. name is "steps" or "flows" or "inflows" or "comments" or "notes" ? children.OrderBy(child => child!.ToJsonString(Readable), StringComparer.Ordinal) : children]);
        }
    }
}
