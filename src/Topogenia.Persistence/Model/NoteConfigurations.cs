// NoteConfigurations.cs
// Table of the notes of the maps (3.6, lot 13 cadrage 2.7 to 2.9): a text anchored on a map, a step or a flow, deleted logically like a step.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;

namespace Topogenia.Persistence.Model;

/// <summary>
/// `map_note`: one row per note, its project, its anchor (map, step or flow, exactly one, a guard) and its deletion batch
/// by foreign keys without cascade; a text of 2 000 characters at most; the offset to its anchor null for a note of the
/// header and bounded otherwise (a guard); the colour of the marker a code of its closed list; versioned.
/// </summary>
internal sealed class MapNoteConfiguration : IEntityTypeConfiguration<MapNote>
{
    /// <summary>The width of the code of the colour of the marker (`orange`, `purple`, `yellow`).</summary>
    public const int InkColorLength = 8;

    public void Configure(EntityTypeBuilder<MapNote> builder)
    {
        builder.ToTable(TableNames.MapNote);
        builder.KeyGivenByTheApplication(note => note.Id);
        builder.References<MapNote, Project>(note => note.ProjectId);
        builder.References<MapNote, ProcessMap>(note => note.MapId);
        builder.References<MapNote, Step>(note => note.StepId);
        builder.References<MapNote, Flow>(note => note.FlowId);
        builder.Text(note => note.Text, MapNoteRules.TextMax);
        builder.Language(note => note.SourceLanguage);
        builder.Code(note => note.InkColor, InkColorLength);
        builder.AuditedBy(note => note.CreatedBy, note => note.UpdatedBy);
        builder.References<MapNote, DeletionBatch>(note => note.DeletionBatchId);
        builder.HasIndex(note => note.ProjectId);
        builder.HasIndex(note => note.MapId);
        builder.HasIndex(note => note.StepId);
        builder.HasIndex(note => note.FlowId);
        builder.HasIndex(note => note.DeletionBatchId);
        builder.Versioned();
    }
}
