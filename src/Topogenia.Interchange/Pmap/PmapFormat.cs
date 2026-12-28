// PmapFormat.cs
// Fixed names and limits of the .pmap format 1.7, which reads the formats 1.1 to 1.6 too (annex A 2.17, ADR 054, ADR 085, ADR 091, ADR 094, ADR 105, ADR 128, lot 13 cadrage 5.2).

using Topogenia.Domain.Notes;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Structure;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// The names and limits of the `.pmap` format. The marker <see cref="Name"/> derives from the root identifier of the
/// solution, like the names of the package (ADR 013, 051): renaming the displayed product does not make the files
/// already written unreadable.
/// </summary>
public static class PmapFormat
{
    /// <summary>The <c>format</c> of a file.</summary>
    public static string Name { get; } = nameof(Topogenia).ToLowerInvariant();

    /// <summary>
    /// The current version (1.7, 3.6, lot 13 cadrage 5.2: the notes of the maps, the mark « to check », the translations of
    /// the sheets, of their operations, documents and pain points, of the description of the project and of the names of
    /// tools, the identifier of an operation), written only when the document carries a note, a mark or one of those
    /// translations.
    /// </summary>
    public const string Version = "1.7";

    /// <summary>
    /// The version written when the document carries none of the additions of the 1.7 but a rule set or a number a sheet
    /// cites (1.6, ADR 118 and 128): its content is then the one of the 1.6, which the version 3.5 of the application reads.
    /// </summary>
    public const string VersionWithoutNotes = "1.6";

    /// <summary>
    /// The version written when the document carries no rule but an addition of a whole copy (1.5, ADR 105: the comments of
    /// presentation of the steps and the flows, the glossary of the project, the code and the status of a pain point): its
    /// content is then the one of the 1.5, which the version 3.4 of the application reads.
    /// </summary>
    public const string VersionWithoutRules = "1.5";

    /// <summary>
    /// The version written when the document carries none of the additions of the 1.5 but a map carries a summary or an
    /// element a property of the Makigami (1.4: the summary of a map, ADR 094, and the properties of the Makigami, ADR 095:
    /// value class of a step, medium of a document, bounds of the duration of a sheet, action plan of a pain point): its
    /// content is then the one of the 1.4, which the version 3.2 of the application reads.
    /// </summary>
    public const string VersionWithoutExtras = "1.4";

    /// <summary>
    /// The version written when no map carries a summary nor any element a property of the Makigami, but a flow carries a
    /// route chosen by the user (1.3, ADR 091): its content is then the one of the 1.3, which the version 3.1 before the
    /// summaries reads.
    /// </summary>
    public const string VersionWithoutSummaries = "1.3";

    /// <summary>
    /// The version written when no flow carries a route chosen by the user (1.2: the entries of the value stream, ADR 085):
    /// its content is then the one of the 1.2, which the version 3.0 of the application reads (ADR 091).
    /// </summary>
    public const string VersionWithoutRoutes = "1.2";

    /// <summary>The version before the value stream, still read (AR-93: no 1.0 file was ever published); a property of 1.2 in it is unknown.</summary>
    public const string PreviousVersion = "1.1";

    /// <summary>The versions read.</summary>
    public static IReadOnlyList<string> Versions { get; } = [PreviousVersion, VersionWithoutRoutes, VersionWithoutSummaries, VersionWithoutExtras, VersionWithoutRules, VersionWithoutNotes, Version];

    public const string Extension = ".pmap";

    /// <summary>The <c>format</c> of a template collection (ADR 114): the one of a file followed by <c>-collection</c>.</summary>
    public static string CollectionName { get; } = Name + "-collection";

    /// <summary>The version of the envelope of a collection, apart from the version of each of its processes.</summary>
    public const string CollectionVersion = "1.0";

    public const string CollectionExtension = ".pmaps";

    /// <summary>The most processes a collection holds: the list stays readable and the answer of its preview bounded.</summary>
    public const int ProcessesMax = 50;

    public const int StepsMax = 5000;
    public const int LanesMax = 200;
    public const int DepthMax = 12;
    public const int ErrorsMax = 30;
    public const int IdMax = 64;
    public const int UncertaintiesKept = 50;
    public const int UncertaintyMax = 500;
    // The lengths of the texts are those of the domain, a file writing nothing that the interface could not (A-2.18-08).
    public const int ProjectNameMax = StructureEdits.ProjectNameMax;
    public const int DescriptionMax = ProjectCreation.DescriptionMax;
    public const int LaneNameMax = StructureEdits.LaneNameMax;
    public const int StepLabelMax = StructureEdits.StepLabelMax;
    public const int FlowLabelMax = StructureEdits.FlowLabelMax;
    public const int GlossaryMax = ProjectCreation.TranslationGlossaryMax;

    /// <summary>The longest code of a pain point read (1.5): informative, `PRJ-I001` for the application, which numbers its own.</summary>
    public const int PainPointCodeMax = 32;

    /// <summary>The most notes a file carries, every map counted: the bound of a project (lot 13 cadrage 2.7), the only one a file checks.</summary>
    public const int NotesMax = MapNoteRules.MaxPerProject;

    /// <summary>The longest text of a note, the one of the domain.</summary>
    public const int NoteTextMax = MapNoteRules.TextMax;

    /// <summary>The deepest JSON read (A-4-24).</summary>
    public const int JsonDepthMax = 256;
}
