// ProjectGraph.Reopening.cs
// The records of the reopening of the core (3.6, lot 13) in the fictitious project: notes of every colour and anchor, attachments of every kind and media type, two of them linked to a step and to a document and the thumbnail of a content (3.7, lot A), a content a milestone cites, the bytes of a content, a name of tool, the translations deposited for a version, translations of the objects of the 3.6.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Attachments;

namespace Topogenia.Persistence.Tests.Infrastructure;

public sealed partial class ProjectGraph
{
    /// <summary>The mark of the content of the first attachment: 64 hexadecimal digits in lower case.</summary>
    public const string ContentMark = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0";

    /// <summary>The notes of the root map: one per colour of marker and one without, on the map, a step and a flow in turn, one deleted.</summary>
    public IReadOnlyList<MapNote> Notes { get; private set; } = [];

    /// <summary>
    /// The attachments of the root map: a diagram in PNG, a photo in JPEG, a photo in WebP deleted in <see cref="Batch"/>;
    /// then, since the 3.7 (lot A), an image of the kind `document` under the first step and a photo of the document that
    /// step holds.
    /// </summary>
    public IReadOnlyList<MapAttachment> Attachments { get; private set; } = [];

    /// <summary>The thumbnail of the content of the first attachment (3.7, lot A): a cache beside the core, no record of the domain.</summary>
    public AttachmentThumbnailRow Thumbnail { get; private set; } = null!;

    /// <summary>The name of tool of the project the operations cite.</summary>
    public ProjectTool Tool { get; private set; } = null!;

    /// <summary>
    /// The records of lot 13; none in a graph of an earlier version (<see cref="BeforeGlossary"/>): the versions before the
    /// 3.6 could not hold them, and the way down of the migration drops them.
    /// </summary>
    private void Reopening()
    {
        if (!valueStream)
            return;
        BuildNotes();
        Attachments =
        [
            Add(new MapAttachment(Guid.CreateVersion7(), Project.Id, RootMap.Id, AttachmentKind.Diagram, "board.png", AttachmentMediaType.Png, ContentMark,
                3_145_728, 1920, 1080, At(30), Owner.Id, null, null, null, null, 1)),
            Add(new MapAttachment(Guid.CreateVersion7(), Project.Id, RootMap.Id, AttachmentKind.Photo, "Tableau du matin.jpg", AttachmentMediaType.Jpeg,
                new string('a', 64), 10_485_760, 4032, 3024, At(30), Contributor.Id, At(31), Owner.Id, null, null, 2)),
            Add(new MapAttachment(Guid.CreateVersion7(), Project.Id, RootMap.Id, AttachmentKind.Photo, "old.webp", AttachmentMediaType.Webp,
                new string('b', 64), 1, 1, 1, At(30), Owner.Id, At(31), Owner.Id, At(31), Batch.Id, 2)),
            // The link of an image (3.7, lot A cadrage C1, C2): under a step that holds content, alone, then with a document
            // that step holds; the kind `document` on the first, the link on a photo too (the link does not follow the kind).
            Add(new MapAttachment(Guid.CreateVersion7(), Project.Id, RootMap.Id, AttachmentKind.Document, "Bon de commande.png", AttachmentMediaType.Png,
                ContentMark, 3_145_728, 1920, 1080, At(35), Owner.Id, null, null, null, null, 1) { StepId = Steps[0].Id }),
            Add(new MapAttachment(Guid.CreateVersion7(), Project.Id, RootMap.Id, AttachmentKind.Photo, "Order form.jpg", AttachmentMediaType.Jpeg,
                new string('a', 64), 10_485_760, 4032, 3024, At(35), Contributor.Id, At(36), Owner.Id, null, null, 2)
            {
                StepId = Documents[0].StepId,
                DocumentId = Documents[0].Id,
            }),
        ];
        Add(new MilestoneAttachment(Milestone.Id, ContentMark, 3_145_728));
        Add(new AttachmentContentRow(Project.Id, ContentMark, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0xFF]));
        // After its content: the thumbnail holds it by a foreign key (3.7, lot A cadrage R8).
        Thumbnail = Add(new AttachmentThumbnailRow(Project.Id, ContentMark, AttachmentMediaType.Webp, 6, 520, 293, [0x52, 0x49, 0x46, 0x46, 0x00, 0xFF]));
        Tool = Add(new ProjectTool(Guid.CreateVersion7(), Project.Id, "Spreadsheet", At(32), Owner.Id, At(33), Contributor.Id, 2));
        // The translations deposited for the first version: a field of the sheet (rank -1), the text and the tool of an
        // operation (rank 0 and 1), one « to review ».
        Add(new StepSheetVersionTranslation(Versions[0].Id, TranslationField.Actor, StepSheetVersionTranslation.NoOperation, "en", "Actor 0 (en)",
            TranslationSource.Manual, true));
        Add(new StepSheetVersionTranslation(Versions[0].Id, TranslationField.Text, 0, "en", "Operation 1 (en)", TranslationSource.Auto, false));
        Add(new StepSheetVersionTranslation(Versions[0].Id, TranslationField.Tool, 1, "ja", "表計算", TranslationSource.Manual, false));
        // Translations of the objects of the 3.6 (cadrage 2.1), one manual « to review ».
        Add(new Translation(TranslationObject.Project, Project.Id, TranslationField.Description, "en", "Purchase orders (en)", TranslationSource.Auto, At(34), null));
        Add(new Translation(TranslationObject.Sheet, Sheets[0].Id, TranslationField.FreeText, "en", "Free text (en)", TranslationSource.Manual, At(34), Owner.Id)
        {
            Stale = true,
        });
        Add(new Translation(TranslationObject.Operation, Operations[0].Id, TranslationField.Text, "en", "Operation 1 (en)", TranslationSource.Auto, At(34), null));
        Add(new Translation(TranslationObject.Document, Documents[0].Id, TranslationField.Name, "en", "Order form (en)", TranslationSource.Auto, At(34), null));
        Add(new Translation(TranslationObject.PainPoint, PainPoint.Id, TranslationField.Action, "en", "Read the extraction (en)", TranslationSource.Auto, At(34), null));
        Add(new Translation(TranslationObject.Note, Notes[0].Id, TranslationField.Text, "en", "Note (en)", TranslationSource.Auto, At(34), null));
        Add(new Translation(TranslationObject.Tool, Tool.Id, TranslationField.Name, "ja", "表計算", TranslationSource.Manual, At(34), Contributor.Id));
    }

    private void BuildNotes()
    {
        var colours = Enum.GetValues<NoteInkColor>().Select(colour => (NoteInkColor?)colour).Append(null).ToList();
        var notes = new List<MapNote>();
        for (var i = 0; i < colours.Count; i++)
        {
            var anchor = i % 3;
            var deleted = i == colours.Count - 1;
            notes.Add(Add(new MapNote(Guid.CreateVersion7(), Project.Id, anchor == 0 ? RootMap.Id : null, anchor == 1 ? Steps[i % Steps.Count].Id : null,
                anchor == 2 ? LiveFlow.Id : null, $"Note {i}\nsur deux lignes", i % 2 == 0 ? "fr" : "ja", anchor == 0 ? null : -600 + (i * 100),
                anchor == 0 ? null : 600 - (i * 50), i, i == 1, colours[i], At(28), i % 2 == 0 ? Owner.Id : Contributor.Id, i == 0 ? At(29) : null,
                i == 0 ? Owner.Id : null, deleted ? At(29) : null, deleted ? Batch.Id : null, i == 0 ? 2 : 1)));
        }
        Notes = notes;
    }
}
