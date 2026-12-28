// PackageOptions.cs
// Options and stamp of an export (spec 7.2, 5.4): with or without the members and the authors, the code of the source of a target state, the comments of presentation of the steps and of the flows, the voices of the project, the frozen contents of its milestones, time and author of the export.

using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The options of an export. WithoutPeople leaves out the members (members.json) and every login of the package: the
/// authors of the contributions, the actor of a lane, the assignee of a step, the author of the export (spec 5.4, 7.2).
/// The interface ticks it by default; the API and the command line require it, never a silent default (AR-34).
/// </summary>
public sealed record PackageOptions(bool WithoutPeople)
{
    /// <summary>
    /// The code of the project a target state was created from, when it is live and the exporter may see it (Makigami M6,
    /// ADR 095), read by the application outside the workspace, as the comments of presentation. Null otherwise.
    /// </summary>
    public string? BaselineProjectCode { get; init; }

    /// <summary>
    /// The comments of presentation of the steps (ADR 099), kept beside the workspace and read by the application: each one
    /// of a live exported step goes into the package with its step, the others are left out.
    /// </summary>
    public IReadOnlyList<PresentationComment> Comments { get; init; } = [];

    /// <summary>
    /// The comments of presentation of the flows (ADR 099, lot J10), kept beside the workspace and read by the application
    /// as those of the steps: each one of an exported flow goes into the package with its flow, the others are left out.
    /// </summary>
    public IReadOnlyList<FlowPresentationComment> FlowComments { get; init; } = [];

    /// <summary>
    /// The voices the project keeps for its presentation (ADR 103), kept beside the workspace and read by the application
    /// as the comments: those of the exported project go on it, with or without the people, the others are left out.
    /// </summary>
    public IReadOnlyList<PresentationVoice> Voices { get; init; } = [];

    /// <summary>
    /// The frozen content of each milestone to carry (format 2.5, ADR 120), by the identifier of its header in the workspace,
    /// kept beside the core and read by the application; null carries no milestone, whatever headers the workspace holds.
    /// </summary>
    public IReadOnlyDictionary<Guid, FrozenContent>? MilestoneContents { get; init; }

    /// <summary>
    /// For the description given to the assistant: no number of a rule, no rule set (consigne 2.06, ADR 118 point 15). A
    /// sheet writes no number and each frozen version is written by <c>SheetJson.WithoutRules</c>; lot 3 holds it for
    /// rules.json and the draft. False for every export.
    /// </summary>
    public bool WithoutRules { get; init; }

    /// <summary>
    /// The bytes of the contents of attachments of the project (format 2.6, lot 13), by their mark, kept beside the core
    /// and read by the application: the writer takes those the entries cite, each one checked as the reader checks it.
    /// </summary>
    public IReadOnlyDictionary<string, byte[]> AttachmentContents { get; init; } = System.Collections.ObjectModel.ReadOnlyDictionary<string, byte[]>.Empty;

    /// <summary>
    /// « Compatible 3.5 »: nothing the format 2.6 adds is written, each thing left out is counted
    /// (<c>WrittenPackage.LeftOut</c>); the package is then one the version 3.5 reads. False for the standard export, which
    /// writes the oldest format that holds the whole content.
    /// </summary>
    public bool Compatible35 { get; init; }
}

/// <summary>When and by whom the package was exported (manifest metadata, outside the compared content, spec 7.4).</summary>
public sealed record PackageStamp(DateTime ExportedAt, string? ExportedBy);
