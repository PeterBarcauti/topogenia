// NoteCalls.cs
// The calls the tests of the notes, the marks and the attachments repeat (3.6, lot 13): create a note, read it back, count the entries of the operation log, a map whose elements carry the mark « to check ».

using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Domain.Model;
using Topogenia.Persistence.Schema;

namespace Topogenia.Host.Tests.Infrastructure;

public static class NoteCalls
{
    /// <summary>A new note on a map (its header unless a step or a flow is named), created through its route; its identifier.</summary>
    public static async Task<Guid> AddNoteAsync(this ApiProject project, ApiClient caller, string text, Guid? stepId = null, Guid? flowId = null, Guid? mapId = null)
    {
        ArgumentNullException.ThrowIfNull(project);
        ArgumentNullException.ThrowIfNull(caller);
        return (await caller.PostAsync($"/api/maps/{mapId ?? project.RootMapId}/notes", new { text, step_id = stepId, flow_id = flowId })).Ok().GetProperty("id").GetGuid();
    }

    /// <summary>The live notes of a map as a member reads them.</summary>
    public static async Task<JsonElement[]> NotesAsync(this ApiProject project, ApiClient caller, Guid? mapId = null)
    {
        ArgumentNullException.ThrowIfNull(project);
        ArgumentNullException.ThrowIfNull(caller);
        return [.. (await caller.GetAsync($"/api/maps/{mapId ?? project.RootMapId}/notes")).Ok().EnumerateArray()];
    }

    public static async Task<JsonElement> NoteAsync(this ApiProject project, Guid noteId, Guid? mapId = null)
    {
        ArgumentNullException.ThrowIfNull(project);
        using var reader = project.Reader;
        return (await project.NotesAsync(reader, mapId)).Single(note => note.GetProperty("id").GetGuid() == noteId);
    }

    public static async Task<int> NoteVersionAsync(this ApiProject project, Guid noteId, Guid? mapId = null) =>
        (await project.NoteAsync(noteId, mapId)).GetProperty("version").GetInt32();

    /// <summary>The entries the operation log keeps for a project, whoever wrote them, counted in its table.</summary>
    public static async Task<int> LoggedAsync(this ApiProject project)
    {
        ArgumentNullException.ThrowIfNull(project);
        await using var context = project.Host.Services.GetRequiredService<DatabaseEngine>().CreateContext();
        return await context.Set<OperationLogEntry>().CountAsync(entry => entry.ProjectId == project.Id, TestContext.Current.CancellationToken);
    }

    /// <summary>
    /// A file whose lane, first step, flow and notes carry the mark « to check »: only a proposal or a file sets it (cadrage 2.9),
    /// so the tests of the marks insert it as the detail of a step.
    /// </summary>
    private const string Marked = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Contrôle" },
          "map": {
            "notes": [ { "text": "Lu sur la porte", "needs_review": true } ],
            "lanes": [ { "id": "l1", "name": "Accueil", "needs_review": true } ],
            "steps": [
              { "id": "s1", "lane": "l1", "label": "Accueillir", "column": 0, "needs_review": true, "notes": [ { "text": "Mot raturé", "needs_review": true } ] },
              { "id": "s2", "lane": "l1", "label": "Orienter", "column": 1 }
            ],
            "flows": [ { "source": "s1", "target": "s2", "label": "Dossier", "needs_review": true } ]
          }
        }
        """;

    /// <summary>The map of <see cref="Marked"/>, inserted as the detail of a new step of the root map; its identifier.</summary>
    public static async Task<Guid> InsertMarkedAsync(this ApiProject project)
    {
        ArgumentNullException.ThrowIfNull(project);
        using var facilitator = project.Facilitator;
        var insert = $"/api/maps/{project.RootMapId}/insert-pmap";
        var preview = (await facilitator.PostAsync($"{insert}/preview", new { content = Marked })).Ok();
        return (await facilitator.PostAsync(insert, new { content = Marked, lane_id = project.FirstLaneId, column = 8, row = 0, with_sheets = true },
            preview.GetProperty("structure_version").GetInt32())).Ok().GetProperty("ids")[0].GetGuid();
    }
}
