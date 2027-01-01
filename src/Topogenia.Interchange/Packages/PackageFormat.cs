// PackageFormat.cs
// Fixed names of the exchange package (spec 7.2, ADR 051): format, versions, extension, entries and their order, the binary entries of the 2.6 and 2.7.

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The technical names of the exchange package. Like the namespaces and the SQL Server schema (ADR 013), they derive
/// from the root identifier of the solution and not from the displayed product name: renaming the product must not make
/// the packages already written unreadable (ADR 051).
/// </summary>
public static class PackageFormat
{
    private static readonly string Root = nameof(Topogenia).ToLowerInvariant();

    /// <summary>The <c>format</c> of the manifest.</summary>
    public static string Name { get; } = Root + "-package";

    /// <summary>
    /// The current <c>formatVersion</c> (spec 7.2): 2.7 since the link of an attachment to a step or to a document of that
    /// step, the kind <c>document</c> and sixty attachments a project (3.7, lot A, ADR 165). It is written only when the
    /// content carries one of them, and it is the last one read.
    /// </summary>
    public const string Version = "2.7";

    /// <summary>
    /// The <c>formatVersion</c> written when the content carries nothing the 3.7 adds but a note of a map, an attachment
    /// and its content, a translation of a field or a type the 2.5 does not name with its witness, a name of tool
    /// translated or a mark « to check » (3.6, lot 13): the content is then the one of the format 2.6, which the version
    /// 3.6 reads (ADR 165).
    /// </summary>
    public const string VersionWithoutLinks = "2.6";

    /// <summary>The attachments a content of the format 2.6 holds at most: one more makes it a content of the format 2.7.</summary>
    public const int AttachmentsOf26Max = 20;

    /// <summary>
    /// The <c>formatVersion</c> written when the content carries nothing the 3.6 adds but a rule set, a number of a rule
    /// or a milestone (3.5, ADR 118, 120 and 128): the content is then the one of the format 2.5, which the version 3.5
    /// reads (lot 13, cadrage 5.2).
    /// </summary>
    public const string VersionWithoutNotes = "2.5";

    /// <summary>
    /// The <c>formatVersion</c> written when the content carries neither a rule set, nor a number of a rule, nor a
    /// milestone, but a step or a flow carries a comment of presentation or the project a voice: the content is then the
    /// one of the format 2.4 (3.2, ADR 099 and 103), which the version 3.4 reads (ADR 128).
    /// </summary>
    public const string VersionWithoutRules = "2.4";

    /// <summary>
    /// The <c>formatVersion</c> written when no step nor flow carries a comment of presentation and the project no voice
    /// but the content carries a summary or a value of Makigami: the content is then the one of the format 2.3, which the
    /// version 3.1 reads (ADR 099, ADR 103).
    /// </summary>
    public const string VersionWithoutComments = "2.3";

    /// <summary>
    /// The <c>formatVersion</c> written when no map carries a summary but a flow carries a route chosen by the user: the
    /// content is then the one of the format 2.2, which the version 3.1 before the summaries reads (plan 3.1, lot R).
    /// </summary>
    public const string VersionWithoutSummaries = "2.2";

    /// <summary>
    /// The <c>formatVersion</c> written when no flow carries a route chosen by the user: the content is then the one of the
    /// format 2.1, which the version 3.0 of the application reads (ADR 091).
    /// </summary>
    public const string VersionWithoutRoutes = "2.1";

    /// <summary>
    /// The <c>schemaVersion</c>: the version of the published JSON schema that the entries follow, the one of the
    /// schema file named after it (ADR 051).
    /// </summary>
    public const string SchemaVersion = Version;

    /// <summary>The extension of a package file, with its dot.</summary>
    public static string Extension { get; } = "." + Root;

    /// <summary>The name of the published schema file, under <c>schemas/</c> at the root of the repository.</summary>
    public static string SchemaFile { get; } = Name + "-" + SchemaVersion + ".schema.json";

    public const string Manifest = "manifest.json";
    public const string Project = "project.json";
    public const string Members = "members.json";
    public const string Maps = "maps.json";
    public const string Sheets = "sheets.json";
    public const string Documents = "documents.json";
    public const string PainPoints = "painpoints.json";
    public const string Translations = "translations.json";
    public const string Rules = "rules.json";
    public const string Milestones = "milestones.json";
    public const string Notes = "notes.json";
    public const string Attachments = "attachments.json";

    /// <summary>
    /// The folder of the binary entries of the formats 2.6 and 2.7: one per content of attachment, named by its SHA-256
    /// in 64 lowercase hexadecimal digits (<c>attachments/&lt;sha256&gt;</c>), never read as JSON.
    /// </summary>
    public const string ContentFolder = "attachments/";

    /// <summary>
    /// The JSON entries of the formats 2.6 and 2.7 in the order of the archive, after the manifest: those of the 2.5, then
    /// the two of the 2.6 at the end (the 2.7 adds none); members.json, rules.json, milestones.json, notes.json and
    /// attachments.json are optional. The binary entries come after them, in the ordinal order of their names.
    /// </summary>
    public static IReadOnlyList<string> Entries { get; } =
        [Project, Members, Maps, Sheets, Documents, PainPoints, Translations, Rules, Milestones, Notes, Attachments];

    /// <summary>The content entries of the format 2.5, in the order of the archive: the two of the 2.5 at the end.</summary>
    public static IReadOnlyList<string> EntriesOf25 { get; } = [Project, Members, Maps, Sheets, Documents, PainPoints, Translations, Rules, Milestones];

    /// <summary>The content entries of the formats 2.0 to 2.4, in the order of the archive; members.json is the optional one.</summary>
    public static IReadOnlyList<string> EntriesBefore25 { get; } = [Project, Members, Maps, Sheets, Documents, PainPoints, Translations];

    /// <summary>The optional entries of the formats 2.6 and 2.7: those of the 2.5, the notes and the headers of the attachments, each absent without its content.</summary>
    public static IReadOnlyList<string> Optional { get; } = [Members, Rules, Milestones, Notes, Attachments];

    /// <summary>The optional entries of the format 2.5: the people, the rule set and the milestones, each absent without its content.</summary>
    public static IReadOnlyList<string> OptionalOf25 { get; } = [Members, Rules, Milestones];

    /// <summary>Whether a package of this version may hold binary entries: the formats 2.6 and later; an earlier one holds none.</summary>
    public static bool HoldsContents(string version) =>
        System.Version.TryParse(version, out var parsed) && parsed >= System.Version.Parse(VersionWithoutLinks);

    /// <summary>The path of the binary entry of a content of attachment, from its mark.</summary>
    public static string ContentPath(string sha256) => ContentFolder + sha256;

    /// <summary>The mark a path names when it is the path of a binary entry (the folder, then 64 lowercase hexadecimal digits); null otherwise.</summary>
    public static string? ContentMarkOf(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        if (!path.StartsWith(ContentFolder, StringComparison.Ordinal))
            return null;
        var mark = path[ContentFolder.Length..];
        return mark.Length == 64 && mark.All(digit => digit is (>= '0' and <= '9') or (>= 'a' and <= 'f')) ? mark : null;
    }
}
