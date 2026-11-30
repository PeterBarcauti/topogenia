// IPackageExporter.cs
// Port of the writing of the exchange package of a project (spec 7.2): who it names, its bytes, the name of its file.

using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Ports;

/// <summary>
/// What an export asks of the writer: the workspace of the project with every group, the logins of the users it names
/// (empty without the people), the option without the people (spec 5.4, AR-34), the time and the author of the export, and
/// for a target state the code of its source when it is live and the exporter may see it (Makigami M6, ADR 095), null otherwise;
/// beside them, the comments of presentation of its steps and of its flows (ADR 099) and the voices it keeps (ADR 103).
/// </summary>
public sealed record PackageRequest(
    ProjectWorkspace Workspace,
    IReadOnlyDictionary<Guid, string> Logins,
    bool WithoutPeople,
    DateTime ExportedAt,
    string ExportedBy,
    string? BaselineProjectCode)
{
    /// <summary>The comments of presentation of the steps of the project (ADR 099), kept beside the workspace: none by default.</summary>
    public IReadOnlyList<PresentationComment> Comments { get; init; } = [];

    /// <summary>The comments of presentation of the flows of the project (ADR 099, lot J10), kept beside the workspace as those of the steps: none by default.</summary>
    public IReadOnlyList<FlowPresentationComment> FlowComments { get; init; } = [];

    /// <summary>The voice the project keeps for each language that has one (ADR 103), kept beside the workspace as the comments: none by default.</summary>
    public IReadOnlyList<PresentationVoice> Voices { get; init; } = [];

    /// <summary>
    /// The frozen content of each milestone to carry, by the identifier of its header in the workspace; null carries no
    /// milestone (an export without them, a target state).
    /// </summary>
    public IReadOnlyDictionary<Guid, FrozenContent>? MilestoneContents { get; init; }
}

/// <summary>An entry of a package as a text: its path in the archive and its JSON.</summary>
public sealed record PackageText(string Path, string Content);

/// <summary>
/// A package just written: its bytes and its content fingerprint (format 2.4, ADR 128), the one
/// <see cref="IReadPackage.ContentSha256"/> gives when the same bytes are read, computed once from the manifest the writer
/// made; null when the writer does not compute it (an implementation written before the 3.5).
/// </summary>
public sealed record WrittenPackage(byte[] Content, string? ContentSha256);

/// <summary>
/// Writes the package of a project (spec 7.2). The interchange implements it (ADR 051): the application never sees the
/// format, it hands the workspace and the logins and gets the bytes back.
/// </summary>
public interface IPackageExporter
{
    /// <summary>The users that the package names with the people: the logins the writer needs.</summary>
    IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace);

    /// <summary>The bytes of the package.</summary>
    byte[] Write(PackageRequest request);

    /// <summary>
    /// The bytes of <see cref="Write"/> and their content fingerprint, without a second export nor a second reading. By
    /// default the bytes alone, for an implementation written before the 3.5.
    /// </summary>
    WrittenPackage WriteWithFingerprint(PackageRequest request) => new(Write(request), ContentSha256: null);

    /// <summary>
    /// The entries of the package of a project without the people and without its translations, as texts: the schema of the
    /// project given to the model of the assistant (spec 3.0 section 3.1, decision of the owner of the product of
    /// 29/10/2026), in the order of the archive.
    /// </summary>
    IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace);

    /// <summary>The name of the file of a package (A-1.2-16, the rule of the 1.x export): code, short name, day.</summary>
    string FileName(Project project, DateTime exportedAt);
}
