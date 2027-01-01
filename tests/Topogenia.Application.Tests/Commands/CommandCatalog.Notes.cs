// CommandCatalog.Notes.cs
// Rights of the notes, the images, the marks « to check » and the translation of one text (3.6, lot 13, Q6, Q7).

using Topogenia.Application.Attachments;
using Topogenia.Application.Maps;
using Topogenia.Application.Notes;
using Topogenia.Application.Translations;

namespace Topogenia.Application.Tests.Commands;

internal static partial class CommandCatalog
{
    internal static readonly Dictionary<Type, string> Notes = new()
    {
        [typeof(GetMapNotesQuery)] = "reader",
        // A contributor writes his own notes only, and translates what he fills only: the core refuses the rest (Q6, Q7).
        [typeof(CreateNoteCommand)] = "contributor",
        [typeof(UpdateNoteCommand)] = "contributor",
        [typeof(DeleteNoteCommand)] = "contributor",
        [typeof(ClearNoteReviewCommand)] = "contributor",
        [typeof(TranslateTextCommand)] = "contributor",
        [typeof(RankNoteCommand)] = "facilitator",
        [typeof(FileNoteIntoSheetCommand)] = "facilitator",
        [typeof(GetMapAttachmentsQuery)] = "reader",
        [typeof(ReadAttachmentQuery)] = "reader",
        [typeof(AttachImageCommand)] = "facilitator",
        [typeof(ReplaceAttachmentCommand)] = "facilitator",
        [typeof(RemoveAttachmentCommand)] = "facilitator",
        [typeof(LinkAttachmentCommand)] = "facilitator",
        [typeof(AttachAlsoCommand)] = "facilitator",
        [typeof(WriteThumbnailCommand)] = "facilitator",
        [typeof(ReadThumbnailQuery)] = "reader",
        [typeof(ClearLaneReviewCommand)] = "facilitator",
        [typeof(ClearStepReviewCommand)] = "facilitator",
        [typeof(ClearFlowReviewCommand)] = "facilitator",
        [typeof(ClearMapReviewCommand)] = "facilitator",
    };
}
