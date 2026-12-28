// CheckConstraintTests.Reopening.cs
// The CHECK constraints of the records of the reopening of the core on both engines: a note with two anchors, an offset on a note of the map, half an offset on a note of a step or of a flow, a colour, an attachment of no byte or no pixel, a kind or a media type outside its list, a deposit whose rank does not fit its field, versions below 1 refused; their bounds accepted (3.6, lot 13, task 13.19).

using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Model;

public sealed partial class CheckConstraintTests
{
    /// <summary>A new note of the map (no offset), valid but for what a case breaks.</summary>
    private static MapNote OtherNote(ProjectGraph graph) => graph.Notes[0] with { Id = Guid.CreateVersion7() };

    /// <summary>A new note anchored on a step, its offset within its bounds.</summary>
    private static MapNote OtherStepNote(ProjectGraph graph) =>
        graph.Notes[0] with { Id = Guid.CreateVersion7(), MapId = null, StepId = graph.Steps[0].Id, OffsetX = 10, OffsetY = -10 };

    /// <summary>A new attachment of the map, valid but for what a case breaks.</summary>
    private static MapAttachment OtherAttachment(ProjectGraph graph) => graph.Attachments[0] with { Id = Guid.CreateVersion7() };

    /// <summary>A content the milestone of the graph cites, by a mark of its own.</summary>
    private static MilestoneAttachment OtherCitation(ProjectGraph graph, char mark, long bytes) => new(graph.Milestone.Id, new string(mark, 64), bytes);

    /// <summary>A deposit for the second version of the graph, in a language of its own.</summary>
    private static StepSheetVersionTranslation OtherDeposit(ProjectGraph graph, TranslationField field, int rank, string language = "de") =>
        new(graph.Versions[1].Id, field, rank, language, "Deposit (de)", TranslationSource.Auto, false);

    private static Dictionary<string, Func<ProjectGraph, object[]>> ReopeningViolations() => new()
    {
        ["CK_map_note_anchor"] = graph => [OtherNote(graph) with { StepId = graph.Steps[0].Id }],
        ["CK_map_note_deletion"] = graph => [OtherNote(graph) with { DeletedAt = graph.At(40) }],
        ["CK_map_note_ink_color"] = graph => [OtherNote(graph) with { InkColor = Unknown<NoteInkColor>() }],
        ["CK_map_note_offset"] = graph => [OtherNote(graph) with { OffsetX = 0, OffsetY = 0 }],
        ["CK_map_note_version"] = graph => [OtherNote(graph) with { Version = 0 }],
        ["CK_map_attachment_content_bytes"] = graph => [OtherAttachment(graph) with { ContentBytes = 0 }],
        ["CK_map_attachment_deletion"] = graph => [OtherAttachment(graph) with { DeletionBatchId = graph.Batch.Id }],
        ["CK_map_attachment_height_px"] = graph => [OtherAttachment(graph) with { HeightPx = 0 }],
        ["CK_map_attachment_kind"] = graph => [OtherAttachment(graph) with { Kind = Unknown<AttachmentKind>() }],
        ["CK_map_attachment_media_type"] = graph => [OtherAttachment(graph) with { MediaType = Unknown<AttachmentMediaType>() }],
        ["CK_map_attachment_version"] = graph => [OtherAttachment(graph) with { Version = 0 }],
        ["CK_map_attachment_width_px"] = graph => [OtherAttachment(graph) with { WidthPx = 0 }],
        ["CK_milestone_attachment_content_bytes"] = graph => [OtherCitation(graph, 'c', 0)],
        ["CK_project_tool_version"] = graph => [graph.Tool with { Id = Guid.CreateVersion7(), Version = 0 }],
        ["CK_step_sheet_version_translation_field_rank"] = graph => [OtherDeposit(graph, TranslationField.Actor, 0)],
        ["CK_step_sheet_version_translation_source"] = graph => [OtherDeposit(graph, TranslationField.Text, 0) with { Source = Unknown<TranslationSource>() }],
    };

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_on_the_bounds_of_its_offset_is_accepted_and_one_beyond_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherStepNote(graph) with { OffsetX = -600, OffsetY = 600 },
            OtherStepNote(graph) with { StepId = null, FlowId = graph.LiveFlow.Id, OffsetX = 600, OffsetY = -600 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OtherStepNote(graph) with { OffsetX = 601 });
    }

    /// <summary>
    /// Review before the freeze of the forms: the offset of a note of a step or of a flow is a whole couple or none. A
    /// CHECK whose column is NULL passes, so the constraint names both columns as set or both as absent.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_note_with_a_whole_offset_or_none_is_accepted_and_one_with_half_an_offset_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        MapNote OnFlow() => OtherStepNote(graph) with { StepId = null, FlowId = graph.LiveFlow.Id };
        await Refusals.SaveAsync(database, OtherStepNote(graph), OtherStepNote(graph) with { OffsetX = null, OffsetY = null },
            OnFlow() with { OffsetX = 0, OffsetY = 0 }, OnFlow() with { OffsetX = null, OffsetY = null });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OtherStepNote(graph) with { OffsetX = 100, OffsetY = null });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OtherStepNote(graph) with { OffsetX = null, OffsetY = 100 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OnFlow() with { OffsetX = 0, OffsetY = null });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OnFlow() with { OffsetX = null, OffsetY = 0 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_note_offset", OtherNote(graph) with { OffsetX = null, OffsetY = 0 });
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_content_of_1_byte_and_of_10_mib_is_accepted_and_one_byte_more_is_refused(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherAttachment(graph) with { ContentBytes = 1 },
            OtherAttachment(graph) with { ContentBytes = AttachmentRules.ContentBytesMax },
            OtherCitation(graph, 'd', 1), OtherCitation(graph, 'e', AttachmentRules.ContentBytesMax));
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_map_attachment_content_bytes",
            OtherAttachment(graph) with { ContentBytes = AttachmentRules.ContentBytesMax + 1 });
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_milestone_attachment_content_bytes",
            OtherCitation(graph, 'f', AttachmentRules.ContentBytesMax + 1));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_deposit_of_a_field_of_the_sheet_at_rank_minus_1_and_of_an_operation_at_ranks_0_and_49_is_accepted(EngineKind kind)
    {
        var (database, graph) = await WrittenAsync(kind);
        await Refusals.SaveAsync(database, OtherDeposit(graph, TranslationField.Purpose, StepSheetVersionTranslation.NoOperation),
            OtherDeposit(graph, TranslationField.Text, 0), OtherDeposit(graph, TranslationField.Tool, 49));
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_step_sheet_version_translation_field_rank",
            OtherDeposit(graph, TranslationField.Tool, 50));
        await Refusals.AssertRefusedAsync(database, GuardKind.Check, "CK_step_sheet_version_translation_field_rank",
            OtherDeposit(graph, TranslationField.Name, StepSheetVersionTranslation.NoOperation));
    }
}
