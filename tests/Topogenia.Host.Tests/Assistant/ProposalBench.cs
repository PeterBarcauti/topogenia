// ProposalBench.cs
// What the tests of the contents of a proposal set up through the host (3.6, lot 13 task 13.15): a project opened from a .pmap 1.7, its copy, which a proposal is made from, the preview and the application of a proposal, what the database holds then.

using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Assistant;

/// <summary>A project opened from a file by the administrator, who is its facilitator: written by the routes a person has, read again in the database.</summary>
internal sealed class ProposalBench : IDisposable
{
    /// <summary>
    /// A workshop in French: a map with a note in its header, a step with a note and a whole sheet, two operations of the same
    /// text, two tools, a document that leaves it and another that enters; a step that uses it with a pain point and its
    /// action; a step that has a document and no sheet saved; a step with nothing.
    /// </summary>
    public const string Workshop = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "language": "fr", "description": "Les relevés de l'atelier." },
          "map": {
            "notes": [ { "text": "Légende : rouge = urgent", "ink_color": "red" } ],
            "lanes": [ { "id": "c1", "name": "Atelier" }, { "id": "c2", "name": "Contrôle" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Mesurer", "notes": [ { "text": "Vérifier le délai", "offset": { "x": -30, "y": 45 } } ],
                "sheet": { "actor": "Le technicien", "purpose": "Relever la cote.", "free_text": "Voir le classeur.", "tools": "Tableur, Messagerie",
                  "procedure": [ { "text": "Contrôler", "tool": "Tableur" }, { "text": "Contrôler" }, { "text": "Ranger" } ],
                  "outputs": [ { "id": "d1", "name": "Relevé de cotes" } ], "inputs": [ { "name": "Plan de la pièce" } ] } },
              { "id": "e2", "lane": "c2", "label": "Valider",
                "sheet": { "purpose": "Accepter la pièce.", "uses": [ { "document": "d1", "pain_point": "Le relevé arrive tard.", "action": "Avancer la mesure." } ] } },
              { "id": "e3", "lane": "c1", "label": "Archiver" }
            ],
            "flows": [ { "source": "e1", "target": "e2", "label": "prêt" }, { "source": "e2", "target": "e3" } ]
          }
        }
        """;

    private readonly ApiHost host;

    private ProposalBench(ApiHost host, ApiClient client, Guid projectId, Guid mapId, string code)
    {
        this.host = host;
        Client = client;
        ProjectId = projectId;
        MapId = mapId;
        Code = code;
    }

    public ApiClient Client { get; }

    public Guid ProjectId { get; }

    public Guid MapId { get; }

    public string Code { get; }

    /// <summary>The code of a step of the root map, by its rank from 1.</summary>
    public string Step(int rank) => $"{Code}-E{rank:000}";

    public static async Task<ProposalBench> OpenAsync(ApiHost host, string file = Workshop)
    {
        var client = host.As(Logins.Admin);
        var opened = (await client.PostAsync("/api/projects/import-pmap", new { content = file, code = ApiProject.NewCode() })).Ok(201);
        return new ProposalBench(host, client, opened.GetProperty("id").GetGuid(), opened.GetProperty("root_map_id").GetGuid(), opened.GetProperty("code").GetString()!);
    }

    /// <summary>The copy of the project with its sheets, as an assistant receives it.</summary>
    public async Task<JsonObject> CopyAsync()
    {
        var copy = await Client.GetAsync($"/api/projects/{ProjectId}/pmap?with_sheets=true");
        Assert.Equal(200, copy.Status);
        var node = JsonNode.Parse(copy.Body)!.AsObject();
        node.Remove("generated_at");
        // The copy says the earliest version that carries it; a proposal says the one its additions ask for.
        node["version"] = "1.7";
        return node;
    }

    public Task<ApiResponse> TryPreviewAsync(JsonNode proposal, string? language = null, Guid? mapId = null) =>
        Client.PostAsync($"/api/maps/{mapId ?? MapId}/assistant/preview", new { pmap = proposal.ToJsonString(), language });

    public async Task<JsonElement> PreviewAsync(JsonNode proposal, string? language = null, Guid? mapId = null) => (await TryPreviewAsync(proposal, language, mapId)).Ok();

    public Task<ApiResponse> TryApplyAsync(JsonNode proposal, int version, string? language = null, Guid? mapId = null) =>
        Client.PostAsync($"/api/maps/{mapId ?? MapId}/assistant/apply", new { pmap = proposal.ToJsonString(), language }, version);

    /// <summary>Previews then applies a proposal under the version of its preview, as the panel does; its preview.</summary>
    public async Task<JsonElement> ApplyAsync(JsonNode proposal, string? language = null, Guid? mapId = null)
    {
        var preview = await PreviewAsync(proposal, language, mapId);
        (await TryApplyAsync(proposal, VersionOf(preview), language, mapId)).Ok();
        return preview;
    }

    public static int VersionOf(JsonElement preview) => preview.GetProperty("structure_version").GetInt32();

    public async Task<int> VersionAsync(Guid? mapId = null) =>
        (await Client.GetAsync($"/api/maps/{mapId ?? MapId}")).Ok().GetProperty("map").GetProperty("structure_version").GetInt32();

    public async Task<Guid> StepIdAsync(string code) => (await Client.GetAsync($"/api/maps/{MapId}")).Ok().GetProperty("map").GetProperty("steps").EnumerateArray()
        .Single(step => step.GetProperty("code").GetString() == code).GetProperty("id").GetGuid();

    /// <summary>A map as the editor reads it.</summary>
    public async Task<JsonElement> MapAsync(Guid? mapId = null) => (await Client.GetAsync($"/api/maps/{mapId ?? MapId}")).Ok().GetProperty("map");

    /// <summary>The matrix of a map: `step | lane | letter`, by the labels and the names a person reads.</summary>
    public async Task<List<string>> MatrixAsync(Guid? mapId = null)
    {
        var map = await MapAsync(mapId);
        var steps = map.GetProperty("steps").EnumerateArray().ToDictionary(step => step.GetProperty("id").GetGuid(), step => step.GetProperty("label").GetString());
        var lanes = map.GetProperty("lanes").EnumerateArray().ToDictionary(lane => lane.GetProperty("id").GetGuid(), lane => lane.GetProperty("name").GetString());
        return [.. map.GetProperty("raci").EnumerateArray().Select(role =>
            $"{steps[role.GetProperty("step_id").GetGuid()]} | {lanes[role.GetProperty("lane_id").GetGuid()]} | {role.GetProperty("role").GetString()}").Order(StringComparer.Ordinal)];
    }

    /// <summary>The project as the database holds it, loaded by a unit of its own.</summary>
    public async Task<ProjectWorkspace> WorkspaceAsync()
    {
        await using var scope = host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(ProjectId, WorkspaceContent.All, TestContext.Current.CancellationToken))!;
    }

    /// <summary>
    /// The translations of the project into a language, as the database holds them, one line each in the reading order of the
    /// project: `type.field original = text`, then its source and `stale` when it is « to review ». As the workbook, it leaves out
    /// the actor that follows its lane.
    /// </summary>
    public async Task<List<string>> TranslationsAsync(string language) =>
        [.. TranslationCatalog.List(await WorkspaceAsync(), TranslationScope.All, [language]).Where(text => text.Translations.ContainsKey(language))
            .Select(text => $"{Codes.Of(text.Type)}.{Codes.Of(text.Field)} {text.Original} = {text.Translations[language]} {Codes.Of(text.Sources[language])}"
                + (text.Stale.Contains(language) ? " stale" : string.Empty))];

    /// <summary>The changes of a preview that are not kept objects: `kind code action fields`.</summary>
    public static List<string> Changes(JsonElement preview) =>
        [.. preview.GetProperty("changes").EnumerateArray().Select(change =>
            $"{change.GetProperty("kind").GetString()} {change.GetProperty("code").GetString() ?? "-"} {change.GetProperty("action").GetString()} "
            + string.Join(",", change.GetProperty("fields").EnumerateArray().Select(field => field.GetString())))];

    public static List<string?> Warnings(JsonElement preview) => [.. preview.GetProperty("warnings").EnumerateArray().Select(warning => warning.GetString())];

    public void Dispose() => Client.Dispose();
}
