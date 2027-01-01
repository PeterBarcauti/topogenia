// AttachmentConfigurations.cs
// Tables of the attachments of the maps (3.6, lot 13 cadrage 2.10): the header of each attachment, with the step and the document it is linked to (3.7, lot A), the contents a milestone cites by their mark, the contents themselves beside the core, once by mark and by project, and the thumbnail of a content, a cache beside it (3.7, lot A).

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Persistence.Attachments;

namespace Topogenia.Persistence.Model;

/// <summary>
/// `map_attachment`: the header of an attachment, its project, its map and its deletion batch by foreign keys without
/// cascade; what it shows and its media type codes of their closed lists; the cleaned file name of 200 characters at
/// most; the mark of its content (SHA-256 in an ASCII column of exactly 64 characters, size from 1 byte to 10 MiB); its
/// size in pixels, positive (guards); versioned. Since the 3.7 (lot A, cadrage C1), the step it is shown under and the
/// document of the sheet it shows, both optional, by foreign keys without cascade, each with its index: never a document
/// without its step (a guard). The purge removes a header before its step and before its document.
/// </summary>
internal sealed class MapAttachmentConfiguration : IEntityTypeConfiguration<MapAttachment>
{
    /// <summary>The width of the code of what an attachment shows (`diagram`, `photo`, `document`).</summary>
    public const int KindLength = 8;

    /// <summary>The width of the code of a media type (`png`, `jpeg`, `webp`).</summary>
    public const int MediaTypeLength = 4;

    public void Configure(EntityTypeBuilder<MapAttachment> builder)
    {
        builder.ToTable(TableNames.MapAttachment);
        builder.KeyGivenByTheApplication(attachment => attachment.Id);
        builder.References<MapAttachment, Project>(attachment => attachment.ProjectId);
        builder.References<MapAttachment, ProcessMap>(attachment => attachment.MapId);
        builder.Code(attachment => attachment.Kind, KindLength);
        builder.Text(attachment => attachment.Name, AttachmentRules.NameMax);
        builder.Code(attachment => attachment.MediaType, MediaTypeLength);
        builder.Ascii(attachment => attachment.ContentSha256, MilestoneConfiguration.Sha256Length).IsFixedLength();
        builder.AuditedBy(attachment => attachment.CreatedBy, attachment => attachment.UpdatedBy);
        builder.References<MapAttachment, DeletionBatch>(attachment => attachment.DeletionBatchId);
        builder.References<MapAttachment, Step>(attachment => attachment.StepId);
        builder.References<MapAttachment, Document>(attachment => attachment.DocumentId);
        builder.HasIndex(attachment => attachment.ProjectId);
        builder.HasIndex(attachment => attachment.MapId);
        builder.HasIndex(attachment => attachment.DeletionBatchId);
        builder.HasIndex(attachment => attachment.StepId);
        builder.HasIndex(attachment => attachment.DocumentId);
        builder.Versioned();
    }
}

/// <summary>
/// `milestone_attachment`: a milestone cites a content by its mark; its key the milestone and the SHA-256, its milestone by
/// a foreign key without cascade (the rows go before their milestone), the size of the content from 1 byte to 10 MiB.
/// Written with its milestone and removed with it, never modified.
/// </summary>
internal sealed class MilestoneAttachmentConfiguration : IEntityTypeConfiguration<MilestoneAttachment>
{
    public void Configure(EntityTypeBuilder<MilestoneAttachment> builder)
    {
        builder.ToTable(TableNames.MilestoneAttachment);
        builder.KeyGivenByTheApplication(citation => new { citation.MilestoneId, citation.ContentSha256 });
        builder.References<MilestoneAttachment, Milestone>(citation => citation.MilestoneId);
        builder.Ascii(citation => citation.ContentSha256, MilestoneConfiguration.Sha256Length).IsFixedLength();
    }
}

/// <summary>
/// `attachment_content`: the bytes of a content of attachment, once by mark and by project, beside the core which never
/// reads them; its key the project and the SHA-256, its project by a foreign key without cascade. The first binary column
/// of the schema, unbounded in the database, 10 MiB at most by the bound of the core.
/// </summary>
internal sealed class AttachmentContentConfiguration : IEntityTypeConfiguration<AttachmentContentRow>
{
    public void Configure(EntityTypeBuilder<AttachmentContentRow> builder)
    {
        builder.ToTable(TableNames.AttachmentContent);
        builder.KeyGivenByTheApplication(content => new { content.ProjectId, content.ContentSha256 });
        builder.References<AttachmentContentRow, Project>(content => content.ProjectId);
        builder.Ascii(content => content.ContentSha256, MilestoneConfiguration.Sha256Length).IsFixedLength();
        builder.Property(content => content.Content);
    }
}

/// <summary>
/// `attachment_thumbnail`: the thumbnail of a content of attachment (3.7, lot A cadrage C8, R8), a cache beside the core
/// which no package, milestone nor target state carries; its key the project and the SHA-256 of the content it reduces,
/// so one thumbnail per content however many headers cite it; that content by a foreign key without cascade (the
/// thumbnail is erased before its content); its media type a code among `jpeg` and `webp`, its size in bytes and its
/// sides in pixels within the bounds of <see cref="AttachmentThumbnailRow"/> (guards).
/// </summary>
internal sealed class AttachmentThumbnailConfiguration : IEntityTypeConfiguration<AttachmentThumbnailRow>
{
    public void Configure(EntityTypeBuilder<AttachmentThumbnailRow> builder)
    {
        builder.ToTable(TableNames.AttachmentThumbnail);
        builder.KeyGivenByTheApplication(thumbnail => new { thumbnail.ProjectId, thumbnail.ContentSha256 });
        builder.HasOne<AttachmentContentRow>().WithMany().HasForeignKey(thumbnail => new { thumbnail.ProjectId, thumbnail.ContentSha256 })
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_attachment_thumbnail_content");
        builder.Ascii(thumbnail => thumbnail.ContentSha256, MilestoneConfiguration.Sha256Length).IsFixedLength();
        builder.Code(thumbnail => thumbnail.MediaType, MapAttachmentConfiguration.MediaTypeLength);
        builder.Property(thumbnail => thumbnail.Content);
    }
}
