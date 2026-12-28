// NoteRoutesTests.cs
// The routes of the notes of a map (3.6, lot 13, cadrage 2.7, 2.8, 3.6, Q7): create, read, change, move, reanchor, rank, delete, their bounds, the rights of a contributor on his own notes and the undo stack his gestures never enter.

using System.Text.Json;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Notes;

public sealed class NoteRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    private static string? TextOf(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null ? value.ToString() : null;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_is_created_on_the_header_a_step_or_a_flow_and_read_with_the_map(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var before = (await project.AddStepAsync(0, "Accueillir")).Id;
        var after = (await project.AddStepAsync(1, "Orienter")).Id;
        var flow = await project.AddFlowAsync(before, after, "dossier");
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;

        var header = await project.AddNoteAsync(facilitator, "  Vu avec l’équipe  ");
        var reply = (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/notes",
            new { text = "Au crayon", step_id = before, offset_x = -40, offset_y = 60, ink_color = "green" })).Ok();
        var onStep = reply.GetProperty("id").GetGuid();
        var onFlow = await project.AddNoteAsync(facilitator, "À la main", flowId: flow);

        // The reply of the creation carries the map up to date, as every command on a map, and the operation to undo.
        Assert.Equal(JsonValueKind.String, reply.GetProperty("operation_id").ValueKind);
        Assert.Equal([header, onStep], reply.GetProperty("map").GetProperty("notes").EnumerateArray().Select(note => note.GetProperty("id").GetGuid()));

        var notes = await project.NotesAsync(reader);
        Assert.Equal([header, onStep, onFlow], notes.Select(note => note.GetProperty("id").GetGuid()));
        Assert.Equal(["Vu avec l’équipe", "Au crayon", "À la main"], notes.Select(note => note.GetProperty("text").GetString()));
        Assert.Equal([project.RootMapId.ToString(), null, null], notes.Select(note => TextOf(note, "map_id")));
        Assert.Equal([null, before.ToString(), null], notes.Select(note => TextOf(note, "step_id")));
        Assert.Equal([null, null, flow.ToString()], notes.Select(note => TextOf(note, "flow_id")));
        Assert.Equal([null, "green", null], notes.Select(note => TextOf(note, "ink_color")));
        Assert.Equal((-40, 60), (notes[1].GetProperty("offset_x").GetInt32(), notes[1].GetProperty("offset_y").GetInt32()));
        Assert.All(notes, note => Assert.False(note.GetProperty("needs_review").GetBoolean()));
        Assert.All(notes, note => Assert.Equal("fr", note.GetProperty("source_language").GetString()));

        // The same notes in the view of the map, with what the reader may do: nothing.
        var seen = (await reader.GetAsync($"/api/maps/{project.RootMapId}")).Ok().GetProperty("map").GetProperty("notes").EnumerateArray().ToList();
        Assert.Equal(notes.Select(note => note.GetRawText()), seen.Select(note => note.GetRawText()));
        Assert.All(seen, note => Assert.All(note.GetProperty("permissions").EnumerateObject(), right => Assert.False(right.Value.GetBoolean())));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_refusals_of_a_creation_are_those_of_the_core(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = (await project.AddStepAsync(0, "Accueillir")).Id;
        var next = (await project.AddStepAsync(1, "Orienter")).Id;
        var flow = await project.AddFlowAsync(step, next);
        var (detail, _) = await project.DetailAsync(step);
        using var facilitator = project.Facilitator;
        var url = $"/api/maps/{project.RootMapId}/notes";

        Assert.Equal("anchor", (await facilitator.PostAsync(url, new { text = "Deux ancres", step_id = step, flow_id = flow })).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("text", (await facilitator.PostAsync(url, new { text = "   " })).Refused(400, "CHAMP_OBLIGATOIRE").GetProperty("field").GetString());
        Assert.Equal(2000, (await facilitator.PostAsync(url, new { text = new string('a', 2001) })).Refused(400, "TEXTE_TROP_LONG").GetProperty("max").GetInt32());
        (await facilitator.PostAsync(url, new { text = "Trop loin", step_id = step, offset_x = 601, offset_y = 0 })).Refused(400, "VALEUR_INVALIDE");
        (await facilitator.PostAsync(url, new { text = "En-tête sans place", offset_x = 10, offset_y = 0 })).Refused(400, "VALEUR_INVALIDE");
        // A step of another map of the project is not of this one: the route names the map, the body its element.
        (await facilitator.PostAsync($"/api/maps/{detail}/notes", new { text = "Autre carte", step_id = step })).Refused(404, "INTROUVABLE");
        (await facilitator.PostAsync($"/api/maps/{detail}/notes", new { text = "Autre carte", flow_id = flow })).Refused(404, "INTROUVABLE");
        Assert.Empty(await project.NotesAsync(facilitator));
        // A colour the list does not know is kept as `other`, never a refusal (Q11).
        (await facilitator.PostAsync(url, new { text = "Turquoise", ink_color = "turquoise" })).Ok();
        Assert.Equal("other", (await project.NotesAsync(facilitator)).Single().GetProperty("ink_color").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_map_of_five_hundred_notes_takes_no_other(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await CoreGestures.RunAsync(project, (workspace, context) =>
        {
            for (var rank = 0; rank < MapNoteRules.MaxPerMap; rank++)
            {
                workspace.Put(new MapNote(context.NewId(), workspace.ProjectId, project.RootMapId, null, null, $"Note {rank}", "fr", null, null, rank, false, null,
                    context.Now, context.ActorId, null, null, null, null, 1));
            }
            return Guid.Empty;
        });
        using var contributor = project.Contributor;
        Assert.Equal(500, (await contributor.PostAsync($"/api/maps/{project.RootMapId}/notes", new { text = "Une de trop" })).Refused(409, "NOTES_CARTE_LIMITE")
            .GetProperty("max").GetInt32());
        Assert.Equal(500, (await project.NotesAsync(contributor)).Length);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_facilitator_changes_moves_reanchors_ranks_and_deletes_a_note_each_undone_by_one_undo(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = (await project.AddStepAsync(0, "Accueillir")).Id;
        var next = (await project.AddStepAsync(1, "Orienter")).Id;
        using var facilitator = project.Facilitator;
        var undo = $"/api/maps/{project.RootMapId}/undo";
        var note = await project.AddNoteAsync(facilitator, "Au crayon", step);
        var other = await project.AddNoteAsync(facilitator, "Au feutre", step);
        async Task<int> VersionAsync() => await project.NoteVersionAsync(note);

        (await facilitator.PatchAsync($"/api/notes/{note}", new { text = "Au stylo" }, await VersionAsync())).Ok();
        Assert.Equal("Au stylo", (await project.NoteAsync(note)).GetProperty("text").GetString());
        Assert.Equal("modifier_note", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());
        Assert.Equal("Au crayon", (await project.NoteAsync(note)).GetProperty("text").GetString());

        (await facilitator.PatchAsync($"/api/notes/{note}", new { offset_x = 100, offset_y = -20 }, await VersionAsync())).Ok();
        Assert.Equal(100, (await project.NoteAsync(note)).GetProperty("offset_x").GetInt32());
        // The text alone leaves the note where it is; one axis alone keeps the other.
        (await facilitator.PatchAsync($"/api/notes/{note}", new { text = "Au crayon gras" }, await VersionAsync())).Ok();
        (await facilitator.PatchAsync($"/api/notes/{note}", new { offset_y = 30 }, await VersionAsync())).Ok();
        Assert.Equal((100, 30), ((await project.NoteAsync(note)).GetProperty("offset_x").GetInt32(), (await project.NoteAsync(note)).GetProperty("offset_y").GetInt32()));
        Assert.Equal("deplacer_note", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());

        (await facilitator.PatchAsync($"/api/notes/{note}", new { step_id = next }, await VersionAsync())).Ok();
        Assert.Equal(next, (await project.NoteAsync(note)).GetProperty("step_id").GetGuid());
        Assert.Null(TextOf(await project.NoteAsync(note), "offset_x"));
        (await facilitator.PostAsync(undo)).Ok();
        Assert.Equal(step, (await project.NoteAsync(note)).GetProperty("step_id").GetGuid());
        (await facilitator.PatchAsync($"/api/notes/{note}", new { map_id = project.RootMapId }, await VersionAsync())).Ok();
        Assert.Equal(project.RootMapId, (await project.NoteAsync(note)).GetProperty("map_id").GetGuid());
        (await facilitator.PostAsync(undo)).Ok();
        (await facilitator.PatchAsync($"/api/notes/{note}", new { step_id = step, map_id = project.RootMapId }, await VersionAsync())).Refused(400, "VALEUR_INVALIDE");

        Assert.Equal([note, other], (await project.NotesAsync(facilitator)).Select(found => found.GetProperty("id").GetGuid()));
        (await facilitator.PutAsync($"/api/notes/{other}/rank", new { position = 0 }, await project.NoteVersionAsync(other))).Ok();
        Assert.Equal([other, note], (await project.NotesAsync(facilitator)).Select(found => found.GetProperty("id").GetGuid()));
        Assert.Equal("position", (await facilitator.PutAsync($"/api/notes/{other}/rank", new { position = 2 }, await project.NoteVersionAsync(other)))
            .Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal("ordonner_notes", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());

        (await facilitator.DeleteAsync($"/api/notes/{note}", await VersionAsync())).Ok();
        Assert.Equal([other], (await project.NotesAsync(facilitator)).Select(found => found.GetProperty("id").GetGuid()));
        (await facilitator.DeleteAsync($"/api/notes/{note}")).Refused(404, "INTROUVABLE");
        Assert.Equal("supprimer_note", (await facilitator.PostAsync(undo)).Ok().GetProperty("code").GetString());
        Assert.Equal([note, other], (await project.NotesAsync(facilitator)).Select(found => found.GetProperty("id").GetGuid()));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_contributor_changes_his_own_notes_only_and_no_gesture_of_his_enters_an_undo_stack(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var step = (await project.AddStepAsync(0, "Accueillir")).Id;
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        var theirs = await project.AddNoteAsync(facilitator, "De l’animateur", step);
        var logged = await project.LoggedAsync();
        var history = (await facilitator.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok().GetRawText();

        var created = (await contributor.PostAsync($"/api/maps/{project.RootMapId}/notes", new { text = "Du contributeur", step_id = step })).Ok();
        Assert.Equal(JsonValueKind.Null, created.GetProperty("operation_id").ValueKind);
        var mine = created.GetProperty("id").GetGuid();
        (await contributor.PatchAsync($"/api/notes/{mine}", new { text = "Du contributeur, relu" }, await project.NoteVersionAsync(mine))).Ok();

        // The rights the view gives him: his note to change and to delete, never to move; nothing on the note of another.
        var seen = (await project.NotesAsync(contributor)).ToDictionary(note => note.GetProperty("id").GetGuid(), note => note.GetProperty("permissions"));
        Assert.Equal((true, false, false, true), Rights(seen[mine]));
        Assert.Equal((false, false, false, false), Rights(seen[theirs]));

        (await contributor.PatchAsync($"/api/notes/{mine}", new { offset_x = 10, offset_y = 10 }, await project.NoteVersionAsync(mine))).Refused(403, "ACCES_REFUSE");
        (await contributor.PatchAsync($"/api/notes/{mine}", new { map_id = project.RootMapId }, await project.NoteVersionAsync(mine))).Refused(403, "ACCES_REFUSE");
        (await contributor.PutAsync($"/api/notes/{mine}/rank", new { position = 0 }, await project.NoteVersionAsync(mine))).Refused(403, "ACCES_REFUSE");
        (await contributor.PatchAsync($"/api/notes/{theirs}", new { text = "Réécrite" }, await project.NoteVersionAsync(theirs))).Refused(403, "ACCES_REFUSE");
        // A body that names nothing is refused as a change of the text, and a version that is not the one of the note changes nothing to the refusal.
        (await contributor.PatchAsync($"/api/notes/{theirs}", new { }, await project.NoteVersionAsync(theirs))).Refused(403, "ACCES_REFUSE");
        (await contributor.PatchAsync($"/api/notes/{theirs}", new { text = "Réécrite" }, 99)).Refused(403, "ACCES_REFUSE");
        (await contributor.DeleteAsync($"/api/notes/{theirs}", await project.NoteVersionAsync(theirs))).Refused(403, "ACCES_REFUSE");
        (await reader.PostAsync($"/api/maps/{project.RootMapId}/notes", new { text = "Du lecteur" })).Refused(403, "ACCES_REFUSE");
        (await reader.DeleteAsync($"/api/notes/{mine}", await project.NoteVersionAsync(mine))).Refused(403, "ACCES_REFUSE");

        (await contributor.DeleteAsync($"/api/notes/{mine}", await project.NoteVersionAsync(mine))).Ok();
        Assert.Equal([theirs], (await project.NotesAsync(contributor)).Select(note => note.GetProperty("id").GetGuid()));

        // Nothing of all that is in the operation log: the stack of the facilitator is the one he left.
        Assert.Equal(logged, await project.LoggedAsync());
        Assert.Equal(history, (await facilitator.GetAsync($"/api/maps/{project.RootMapId}/history")).Ok().GetRawText());
        Assert.Equal("creer_note", (await facilitator.PostAsync($"/api/maps/{project.RootMapId}/undo")).Ok().GetProperty("code").GetString());
        Assert.Empty(await project.NotesAsync(contributor));
    }

    private static (bool Edit, bool Move, bool Reanchor, bool Delete) Rights(JsonElement permissions) =>
        (permissions.GetProperty("edit").GetBoolean(), permissions.GetProperty("move").GetBoolean(), permissions.GetProperty("reanchor").GetBoolean(),
            permissions.GetProperty("delete").GetBoolean());

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_text_changed_marks_the_translation_written_by_hand_to_review_and_the_note_is_read_with_it(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var note = await project.AddNoteAsync(facilitator, "Au crayon");
        (await facilitator.PutAsync($"/api/projects/{project.Id}/translations/note/{note}", new { translations = new { en = "In pencil" } }, await project.NoteVersionAsync(note))).Ok();
        Assert.Equal("In pencil", (await project.NoteAsync(note)).GetProperty("translations").GetProperty("en").GetString());
        Assert.Empty((await project.NoteAsync(note)).GetProperty("stale").EnumerateArray());

        (await facilitator.PatchAsync($"/api/notes/{note}", new { text = "Au stylo" }, await project.NoteVersionAsync(note))).Ok();
        var read = await project.NoteAsync(note);
        Assert.Equal("In pencil", read.GetProperty("translations").GetProperty("en").GetString());
        Assert.Equal(["en"], read.GetProperty("stale").EnumerateArray().Select(language => language.GetString()));
    }
}
