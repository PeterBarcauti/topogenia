// AttachmentContentRow.cs
// A row of `attachment_content`: the bytes of a content of attachment, once by mark and by project, beside the core (3.6, lot 13 cadrage 2.10).

namespace Topogenia.Persistence.Attachments;

/// <summary>
/// A row of `attachment_content`, a record of the persistence like `schema_history` (the closed core never reads bytes):
/// the content of an attachment of a project, named by its SHA-256 in lowercase hexadecimal, kept once however many
/// headers and milestones of the project cite it. Written once, never updated; erased when nothing of the project cites
/// it any more, or with its project purged whole.
/// </summary>
public sealed record AttachmentContentRow(Guid ProjectId, string ContentSha256, byte[] Content);
