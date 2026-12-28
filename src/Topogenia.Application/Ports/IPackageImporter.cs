// IPackageImporter.cs
// Port of the reading of a received exchange package (spec 7.3, 5.4): its guards, what it holds, the records it rebuilds.

using System.Collections.ObjectModel;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Ports;

/// <summary>A member of a package: his login and the name the package gives him.</summary>
public sealed record PackageMember(string Login, string DisplayName);

/// <summary>What a package holds, counted for the preview (spec 7.3).</summary>
public sealed record PackageCounts(int Maps, int Lanes, int Steps, int Flows, int Sheets, int Documents, int PainPoints, int Translations)
{
    /// <summary>The rules of the rule set of its project (format 2.5): none by default, and none in a package of an earlier format.</summary>
    public int Rules { get; init; }

    /// <summary>The milestones of its project, the origin counted (format 2.5): none by default, and none in a package of an earlier format.</summary>
    public int Milestones { get; init; }

    /// <summary>
    /// The comments of presentation of its steps and of its flows, one a language (format 2.4), as the preview counts them
    /// (F-146): none by default; the reader of a package leaves it to the application.
    /// </summary>
    public int PresentationComments { get; init; }

    /// <summary>Among <see cref="PresentationComments"/>, those the import leaves out, in a language this installation does not configure (AR-119).</summary>
    public int IgnoredComments { get; init; }

    /// <summary>The notes of its maps (format 2.6): none by default, and none in a package of an earlier format.</summary>
    public int Notes { get; init; }

    /// <summary>The attachments of its maps, by header (format 2.6): none by default, and none in a package of an earlier format.</summary>
    public int Attachments { get; init; }
}

/// <summary>
/// A package that passed every guard (ADR 052, section 3) and is consistent in itself: what the application decides on
/// before anything is written. The interchange gives it; the application never sees the format.
/// </summary>
public interface IReadPackage
{
    /// <summary>The code of the exported project, the prefix of every readable code of the package.</summary>
    string ProjectCode { get; }

    /// <summary>True when the package carries the people: its members and the logins of its authors.</summary>
    bool WithPeople { get; }

    /// <summary>Every login the package names (members, authors, holders), each once, case ignored.</summary>
    IReadOnlyList<string> Logins { get; }

    /// <summary>The members of the package, in its order; empty without the people.</summary>
    IReadOnlyList<PackageMember> Members { get; }

    PackageCounts Counts { get; }

    /// <summary>
    /// The code of the project a target state was created from (Makigami M6, ADR 095), null for any other project: the
    /// application links it again to a live project of that code that the importer may see, or leaves it unlinked.
    /// </summary>
    string? BaselineProjectCode { get; }

    /// <summary>
    /// The content fingerprint of the package (format 2.4, ADR 128): the SHA-256 of the lines `path sha256` of its manifest
    /// as it is in the file, before any conversion, in 64 lowercase hexadecimal digits; the same for two exports of an
    /// unchanged project. Null when the reader does not compute it (an implementation written before the 3.5).
    /// </summary>
    string? ContentSha256 => null;

    /// <summary>
    /// The bytes of the contents of attachments the package carries (format 2.6, lot 13), by their mark: each one checked
    /// by the reader (its name is its SHA-256, its first bytes are those of an image of the type its headers say, with
    /// their size in bytes and in pixels) and each one cited by a header or by a milestone of the package. Empty for a
    /// package without attachment, for an earlier format and for the frozen content of a milestone, which cites its
    /// contents by mark only: their bytes stay beside the core, with the project that keeps the milestone.
    /// </summary>
    IReadOnlyDictionary<string, byte[]> AttachmentContents => ReadOnlyDictionary<string, byte[]>.Empty;
}

/// <summary>
/// How a read package is rebuilt: the context of the import (its actor is the importer and the author of whatever has no
/// author in the package), the code of the new project (the code of the package, or another one: every readable code is
/// rewritten under it), the user of a login (asked only for the logins the rebuilt records name; null leaves the author
/// to the importer) and whether the members are taken (spec 7.3).
/// </summary>
public sealed record ImportPlan(OperationContext Context, string ProjectCode, Func<string, Guid?> User, bool WithMembers);

/// <summary>
/// The records of a package rebuilt (<see cref="IPackageImporter.Build"/>) and the comments of presentation of its live
/// steps (format 2.4, ADR 099), under the same new identifiers: each written by the actor of the plan, at its time, in
/// version 1. They are not records of the closed core: the application writes them beside the steps.
/// </summary>
public sealed record RebuiltPackage(IReadOnlyList<IRecord> Records, IReadOnlyList<PresentationComment> Comments)
{
    /// <summary>The comments of presentation of its flows (format 2.4, ADR 099, lot J10), rebuilt as those of its steps and written beside the flows: none by default.</summary>
    public IReadOnlyList<FlowPresentationComment> FlowComments { get; init; } = [];

    /// <summary>
    /// The voices its project keeps (format 2.4, ADR 103), rebuilt on the new project as the comments on its steps and
    /// written beside it: none by default.
    /// </summary>
    public IReadOnlyList<PresentationVoice> Voices { get; init; } = [];

    /// <summary>
    /// The frozen content of each milestone of the package, by the new identifier of its header among the records, as it
    /// is to be kept: none by default.
    /// </summary>
    public IReadOnlyDictionary<Guid, FrozenContent> MilestoneContents { get; init; } = ReadOnlyDictionary<Guid, FrozenContent>.Empty;
}

/// <summary>
/// Reads a received package (spec 7.3, 5.4). The interchange implements it (ADR 052): every refusal is
/// `PAQUET_INVALIDE` (or `PAQUET_TROP_RECENT`) and comes before anything is written.
/// </summary>
public interface IPackageImporter
{
    /// <summary>Checks the archive, its entries, sizes, hashes and schema, then the references of its content.</summary>
    IReadPackage Read(byte[] content);

    /// <summary>
    /// The content fingerprint of a package (lot 7, ADR 129), the one <see cref="IReadPackage.ContentSha256"/> gives, read
    /// up to its manifest only with the same guards for what it reads: nothing else is decompressed nor rebuilt. By
    /// default the whole reading, for an implementation written before the 3.5.
    /// </summary>
    string? Fingerprint(byte[] content) => Read(content).ContentSha256;

    /// <summary>
    /// The records of the project the package describes, under new identifiers: the project first, then every other
    /// record in an order where each one comes after what it names.
    /// </summary>
    IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan);

    /// <summary>
    /// The records of <see cref="Build"/> and, beside them, the comments of presentation of the steps and of the flows they
    /// rebuild (ADR 099) and the voices of their project (ADR 103).
    /// </summary>
    RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan);
}
