// IFrozenContents.cs
// Port of the frozen content of a milestone (3.5, ADR 120 and 128): the formats make it, mark it, read it and thaw it; the application keeps it beside the core, one document per row.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Ports;

/// <summary>
/// What a milestone freezes: the workspace of the project loaded with every group, and the comments and voices an export
/// writes beside it.
/// </summary>
public sealed record FreezeRequest(
    ProjectWorkspace Workspace,
    IReadOnlyList<PresentationComment> Comments,
    IReadOnlyList<FlowPresentationComment> FlowComments,
    IReadOnlyList<PresentationVoice> Voices);

/// <summary>
/// The frozen content of a milestone as it is kept: the version of the format it was written in, and each document as the
/// exact canonical text of its entry, final line feed included.
/// </summary>
public sealed record FrozenContent(string FormatVersion, IReadOnlyList<PackageText> Documents);

/// <summary>
/// A frozen content rebuilt in memory under new identifiers, with the comments and the voices rebuilt on it: for one
/// request, never written nor kept.
/// </summary>
public sealed record ThawedContent(
    ProjectWorkspace Workspace,
    IReadOnlyList<PresentationComment> Comments,
    IReadOnlyList<FlowPresentationComment> FlowComments,
    IReadOnlyList<PresentationVoice> Voices);

/// <summary>
/// Makes, marks, reads and thaws the frozen content of a milestone (format 2.3); the interchange implements it, and every
/// refusal is PAQUET_INVALIDE or PAQUET_TROP_RECENT, before anything is written.
/// </summary>
public interface IFrozenContents
{
    /// <summary>
    /// What an export without the people, without the milestones and without baselineProject writes now, entry by entry,
    /// in the current version of the format.
    /// </summary>
    FrozenContent Freeze(FreezeRequest request);

    /// <summary>
    /// The mark of a content from its kept texts alone, never by reading their JSON: the SHA-256 of the lines `name sha256`
    /// in the order of the format, and the sum of their UTF-8 bytes.
    /// </summary>
    ContentMark Mark(FrozenContent content);

    /// <summary>
    /// The content checked against the mark of its header, then as the entries of its version, every login refused, its
    /// language never checked: a read package that IPackageImporter.Rebuild accepts.
    /// </summary>
    IReadPackage Read(FrozenContent content, ContentMark mark);

    /// <summary>
    /// Read, then rebuilt in memory as an import under the code of the content, without members, by the actor and at the
    /// time of the context.
    /// </summary>
    ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context);
}
