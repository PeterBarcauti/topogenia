// RightsMatrixTests.Notes.cs
// The entries of the matrix the 3.6 adds (lot 13, task 13.22): the notes, the images, the marks « to check », the translation of one text, and what an export would leave out; the link and the thumbnail of an image (3.7, lot A).

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;

namespace Topogenia.Host.Tests.Api;

public sealed partial class RightsMatrixTests
{
    private static readonly byte[] Image = CapturePhotos.Png(12, 8);

    /// <summary>The thumbnail of the image, as the page of a facilitator makes one.</summary>
    private static readonly byte[] Thumbnail = CapturePhotos.Webp(CapturePhotos.Lossy(12, 8));

    /// <summary>The name of the image, which the page sends beside its bytes.</summary>
    private static readonly (string Name, string Value) ImageName = ("X-File-Name", "photo.png");

    /// <summary>The note of the contributor on Before, his own: what he may change, translate and delete (Q7).</summary>
    private static string NoteUrl(Targets targets) => $"/api/notes/{targets.Note}";

    private static readonly Entry[] NotesAndImages =
    [
        new("GET /api/maps/{id}/notes", "GET", t => $"/api/maps/{t.Root}/notes", _ => null, Right.Reader),
        new("POST /api/maps/{id}/notes", "POST", t => $"/api/maps/{t.Root}/notes", t => new { text = "Appeler la veille", step_id = t.Row.Before }, Right.Contributor),
        new("PATCH /api/notes/{id}", "PATCH", NoteUrl, _ => new { text = "Appeler deux jours avant" }, Right.Contributor, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        new("DELETE /api/notes/{id}", "DELETE", NoteUrl, _ => null, Right.Contributor, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        new("DELETE /api/notes/{id}/review-mark", "DELETE", t => $"{NoteUrl(t)}/review-mark", _ => null, Right.Contributor, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        new("PUT /api/notes/{id}/rank", "PUT", t => $"{NoteUrl(t)}/rank", _ => new { position = 0 }, Right.Facilitator, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        new("POST /api/notes/{id}/file-into-sheet", "POST", t => $"{NoteUrl(t)}/file-into-sheet", _ => null, Right.Facilitator, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        // The translation of one text (Q6): the right of what bears it, here the note of the contributor.
        new("PUT /api/projects/{id}/translations/{type}/{objectId}", "PUT", t => $"/api/projects/{t.Project.Id}/translations/note/{t.Note}",
            _ => new { translations = new { en = "Call the day before" } }, Right.Contributor, Version: (t, _) => NoteVersionAsync(t), NeedsNote: true),
        new("GET /api/maps/{id}/attachments", "GET", t => $"/api/maps/{t.Root}/attachments", _ => null, Right.Reader),
        new("POST /api/maps/{id}/attachments", "POST", t => $"/api/maps/{t.Root}/attachments?kind=photo", _ => Image, Right.Facilitator, Headers: [ImageName]),
        new("GET /api/attachments/{id}/content", "GET", t => $"/api/attachments/{t.Attachment}/content", _ => null, Right.Reader, NeedsAttachment: true),
        new("PUT /api/attachments/{id}/content", "PUT", t => $"/api/attachments/{t.Attachment}/content", _ => CapturePhotos.Png(9, 9), Right.Facilitator,
            Version: (t, caller) => AttachmentVersionAsync(t, caller), NeedsAttachment: true),
        new("DELETE /api/attachments/{id}", "DELETE", t => $"/api/attachments/{t.Attachment}", _ => null, Right.Facilitator,
            Version: (t, caller) => AttachmentVersionAsync(t, caller), NeedsAttachment: true),
        // The link and the thumbnail of an image (3.7, lot A): the right of the images; a thumbnail is read as its image.
        new("PUT /api/attachments/{id}/link", "PUT", t => $"/api/attachments/{t.Attachment}/link", t => new { step_id = t.Row.Before }, Right.Facilitator,
            Version: (t, caller) => AttachmentVersionAsync(t, caller), NeedsAttachment: true),
        new("POST /api/attachments/{id}/also", "POST", t => $"/api/attachments/{t.Attachment}/also", t => new { step_id = t.Row.Before }, Right.Facilitator, NeedsAttachment: true),
        new("PUT /api/attachments/{id}/thumbnail", "PUT", t => $"/api/attachments/{t.Attachment}/thumbnail", _ => Thumbnail, Right.Facilitator, NeedsAttachment: true),
        new("GET /api/attachments/{id}/thumbnail", "GET", t => $"/api/attachments/{t.Attachment}/thumbnail", _ => null, Right.Reader, NeedsAttachment: true, NeedsThumbnail: true),
        new("DELETE /api/lanes/{id}/review-mark", "DELETE", t => $"/api/lanes/{t.Lane}/review-mark", _ => null, Right.Facilitator, Version: (t, _) => LaneVersionAsync(t)),
        new("DELETE /api/steps/{id}/review-mark", "DELETE", t => $"/api/steps/{t.Row.Before}/review-mark", _ => null, Right.Facilitator,
            Version: (t, _) => t.Project.StepVersionAsync(t.Row.Before)),
        new("DELETE /api/flows/{id}/review-mark", "DELETE", t => $"/api/flows/{t.Flow}/review-mark", _ => null, Right.Facilitator, Version: (t, _) => FlowVersionAsync(t)),
        new("DELETE /api/maps/{id}/review-marks", "DELETE", t => $"/api/maps/{t.Root}/review-marks", _ => null, Right.Facilitator),
        // What an export would leave out (Q4): whoever may export counts, whoever may copy counts.
        new("POST /api/projects/{id}/export/left-out", "POST", t => $"/api/projects/{t.Project.Id}/export/left-out", _ => new { without_people = true, compatible_35 = true }, Right.Facilitator),
        new("GET /api/projects/{id}/pmap/left-out", "GET", t => $"/api/projects/{t.Project.Id}/pmap/left-out?compatible_35=true", _ => null, Right.Reader),
    ];

    /// <summary>The note and the image a case needs: the note written by the contributor on Before, the image by the facilitator on the root map.</summary>
    private static async Task<Targets> NoteAndImageAsync(Targets targets, Entry entry)
    {
        if (entry.NeedsNote)
        {
            using var contributor = targets.Project.Contributor;
            targets = targets with { Note = await targets.Project.AddNoteAsync(contributor, "Prévenir la veille", stepId: targets.Row.Before) };
        }
        if (entry.NeedsAttachment)
        {
            using var facilitator = targets.Project.Facilitator;
            targets = targets with { Attachment = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{targets.Root}/attachments?kind=photo", Image, null, ImageName))
                .Ok().GetProperty("id").GetGuid() };
            if (entry.NeedsThumbnail)
                (await facilitator.PutAsync($"/api/attachments/{targets.Attachment}/thumbnail", Thumbnail)).Ok();
        }
        return targets;
    }

    private static Task<int> NoteVersionAsync(Targets targets) => targets.Project.NoteVersionAsync(targets.Note!.Value);

    private static async Task<int> AttachmentVersionAsync(Targets targets, ApiClient caller) =>
        (await caller.GetAsync($"/api/maps/{targets.Root}/attachments")).Ok().EnumerateArray()
            .Single(image => image.GetProperty("id").GetGuid() == targets.Attachment).GetProperty("version").GetInt32();
}
