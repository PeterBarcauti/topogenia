// MilestoneConfigurations.cs
// Tables of the milestones of a project (3.5, ADR 120 and 127): the header of each milestone, versioned, one origin at most, and its frozen content beside it, one row per document, never updated.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Topogenia.Application.Milestones;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;

namespace Topogenia.Persistence.Model;

/// <summary>
/// `milestone`: the header of a milestone as the core holds it, one row per milestone; its project and its authors by
/// foreign keys without cascade, the origin unique in its project (a partial index), the mark of its content in an ASCII
/// column of exactly 64 characters, the version as the concurrency token.
/// </summary>
internal sealed class MilestoneConfiguration : IEntityTypeConfiguration<Milestone>
{
    /// <summary>The width of the code of the kind (`milestone`, `origin`).</summary>
    public const int KindLength = 9;

    /// <summary>The width of the SHA-256 of a content, in hexadecimal digits.</summary>
    public const int Sha256Length = 64;

    public void Configure(EntityTypeBuilder<Milestone> builder)
    {
        builder.ToTable(TableNames.Milestone);
        builder.KeyGivenByTheApplication(milestone => milestone.Id);
        builder.References<Milestone, Project>(milestone => milestone.ProjectId);
        builder.HasIndex(milestone => milestone.ProjectId, IndexNames.OriginOfProject).IsUnique();
        builder.HasIndex(milestone => milestone.ProjectId, "IX_milestone_project_id");
        builder.Text(milestone => milestone.Name, MilestoneRules.NameMax);
        builder.Text(milestone => milestone.Note, MilestoneRules.NoteMax);
        builder.Code(milestone => milestone.Kind, KindLength);
        builder.Ascii(milestone => milestone.ContentSha256, Sha256Length).IsFixedLength();
        builder.AuditedBy(milestone => milestone.CreatedBy, milestone => milestone.UpdatedBy);
        builder.Versioned();
    }
}

/// <summary>
/// `milestone_content`: one row per document of the frozen content of a milestone, its key the milestone and the path of
/// the entry; the version of the format in ASCII; the exact canonical text of the entry, unbounded. Its milestone by a
/// foreign key without cascade: the rows go before their header. Written and erased by its store only, never updated.
/// </summary>
internal sealed class MilestoneDocumentConfiguration : IEntityTypeConfiguration<MilestoneDocument>
{
    /// <summary>The width of the path of an entry (`translations.json`).</summary>
    public const int EntryLength = 32;

    /// <summary>The width of a version of the format (`2.5`).</summary>
    public const int FormatVersionLength = 16;

    public void Configure(EntityTypeBuilder<MilestoneDocument> builder)
    {
        builder.ToTable(TableNames.MilestoneContent);
        builder.KeyGivenByTheApplication(document => new { document.MilestoneId, document.Entry });
        builder.References<MilestoneDocument, Milestone>(document => document.MilestoneId);
        builder.Ascii(document => document.Entry, EntryLength);
        builder.Ascii(document => document.FormatVersion, FormatVersionLength);
        builder.Text(document => document.Content, null);
    }
}
