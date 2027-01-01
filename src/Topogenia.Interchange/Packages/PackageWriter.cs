// PackageWriter.cs
// Writes the exchange package of a project (spec 7.2): canonical JSON entries, the manifest with their SHA-256, a ZIP file.

using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

/// <summary>An entry of a package: its path in the archive and its bytes.</summary>
public sealed record PackageEntry(string Path, byte[] Content);

/// <summary>
/// The JSON entries of a package as written, the scope that wrote them (what they carry of the format 2.6, what an export
/// the 3.5 reads left out, the contents of attachments they cite) and their nodes by path, cleaned as they were written.
/// </summary>
internal sealed record BuiltEntries(IReadOnlyList<PackageEntry> Entries, ExportScope Scope, IReadOnlyDictionary<string, JsonObject> Nodes);

/// <summary>
/// The package of one project (spec 7.1: a package holds one project). The workspace must hold every group of the
/// project (structure, sheets, documents, translations, members) and <c>logins</c> the login of every user that the
/// exported records name (<see cref="UsersNamedBy"/>). Two exports of the same state give the same entries byte for byte
/// (spec 7.2); only the manifest carries the time and the author of the export.
/// </summary>
public static class PackageWriter
{
    /// <summary>
    /// The users named by the records that an export with people would write: the logins it needs. The milestones are
    /// counted from their headers, whether the export carries them or not: their contents, read beside the workspace, name nobody.
    /// </summary>
    public static IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace)
    {
        var collector = new HashSet<Guid>();
        var people = new People(id =>
        {
            collector.Add(id);
            return "";
        }, hidden: false);
        _ = Entries(workspace, people, withMembers: true, new PackageOptions(WithoutPeople: false));
        MilestoneEntries.NameAuthors(workspace, people);
        return collector;
    }

    /// <summary>The JSON entries, in the order of the archive (members.json only with the people); the binary entries of the 2.6 and 2.7 are the archive's.</summary>
    public static IReadOnlyList<PackageEntry> Entries(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options) =>
        Built(workspace, logins, options).Entries;

    /// <summary>The JSON entries and the scope that wrote them: what they carry of the format 2.6, what they left out, the contents they cite.</summary>
    internal static BuiltEntries Built(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);
        return Entries(workspace, new People(logins, options.WithoutPeople), withMembers: !options.WithoutPeople, options);
    }

    /// <summary>The whole package: the manifest first, then the entries, in a ZIP archive.</summary>
    public static byte[] Write(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options, PackageStamp stamp) =>
        Written(workspace, logins, options, stamp, PackageLimits.Default).Content;

    /// <summary>
    /// The whole package and its content fingerprint (format 2.4, ADR 128), from the manifest it writes, without reading
    /// the archive again. A package written is always readable again (ADR 128, point 8, constat P0-4): an entry, the
    /// manifest, the whole or the archive itself beyond the limits of the reader and of the route of the import
    /// (<paramref name="limits"/>, the application's <see cref="PackageLimits.Default"/>) is never written,
    /// FICHIER_TROP_GROS with <c>max</c>, the bound passed in MiB; the contents of attachments it cites (format 2.6) are
    /// held to the guard of the reader (<see cref="AttachmentContents26"/>), each one given by the options.
    /// </summary>
    public static WrittenPackage Written(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options, PackageStamp stamp,
        PackageLimits limits)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(stamp);
        ArgumentNullException.ThrowIfNull(limits);
        var built = Built(workspace, logins, options);
        var entries = built.Entries;
        var contents = ContentsOf(built, options);
        var version = VersionOf(built);
        var manifest = new PackageEntry(PackageFormat.Manifest, CanonicalJson.Write(Manifest(workspace, options, stamp, [.. entries, .. contents], version)));
        EnsureReadable(manifest, entries, contents, limits);
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in new[] { manifest }.Concat(entries))
                Add(archive, entry, CompressionLevel.Optimal);
            // An image is compressed already: its bytes are stored as they are.
            foreach (var entry in contents)
                Add(archive, entry, CompressionLevel.NoCompression);
        }
        if (stream.Length > limits.Archive)
            throw TooLarge(limits.Archive);
        return new WrittenPackage(stream.ToArray(), ContentMarks.PackageFingerprint(manifest.Content))
        {
            LeftOutTranslations = built.Scope.LeftOut.Translations, LeftOut = built.Scope.LeftOut, FormatVersion = version,
        };
    }

    private static void Add(ZipArchive archive, PackageEntry entry, CompressionLevel level)
    {
        var item = archive.CreateEntry(entry.Path, level);
        ZipEntryTime.Fix(item);
        using var content = item.Open();
        content.Write(entry.Content);
    }

    /// <summary>
    /// The binary entries (formats 2.6 and 2.7): one per content the JSON entries cite, in the ordinal order of their names, its
    /// bytes those the options give. A cited content that is not given (its bytes are no longer in the store), one whose
    /// bytes are not those of its mark, or not the image its headers say, is refused as the reader would refuse the package:
    /// PAQUET_INVALIDE, the same reason and the same entry (<c>entries</c>, <c>hash</c>, <c>image</c>).
    /// </summary>
    private static List<PackageEntry> ContentsOf(BuiltEntries built, PackageOptions options)
    {
        var contents = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        foreach (var mark in built.Scope.CitedContents.Keys)
        {
            if (!options.AttachmentContents.TryGetValue(mark, out var bytes))
                throw PackageReader.Invalid("entries", PackageFormat.ContentPath(mark));
            if (!string.Equals(Sha256(bytes), mark, StringComparison.Ordinal))
                throw PackageReader.Invalid("hash", PackageFormat.ContentPath(mark));
            contents[mark] = bytes;
        }
        if (contents.Count > 0)
            AttachmentContents26.Ensure(built.Nodes, contents);
        return [.. contents.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => new PackageEntry(PackageFormat.ContentPath(pair.Key), pair.Value))];
    }

    /// <summary>The bounds of the reader held at the writing, the single source of them (<see cref="PackageLimits"/>).</summary>
    private static void EnsureReadable(PackageEntry manifest, IReadOnlyList<PackageEntry> entries, IReadOnlyList<PackageEntry> contents, PackageLimits limits)
    {
        if (entries.Count + contents.Count + 1 > limits.MaxEntries)
            throw new InvalidOperationException("A package holds the entries of its format: never more than the reader reads.");
        if (manifest.Content.LongLength > limits.Manifest)
            throw TooLarge(limits.Manifest);
        if (entries.FirstOrDefault(entry => entry.Content.LongLength > limits.Entry) is not null)
            throw TooLarge(limits.Entry);
        if (contents.FirstOrDefault(entry => entry.Content.LongLength > limits.Content) is not null)
            throw TooLarge(limits.Content);
        if (contents.Sum(entry => entry.Content.LongLength) > limits.Contents)
            throw TooLarge(limits.Contents);
        if (manifest.Content.LongLength + entries.Sum(entry => entry.Content.LongLength) + contents.Sum(entry => entry.Content.LongLength) > limits.Total)
            throw TooLarge(limits.Total);
    }

    private static DomainException TooLarge(long bound) =>
        new(ErrorCodes.FileTooLarge, RefusalKind.Invalid, new Dictionary<string, object?> { ["max"] = Megabytes(bound) });

    /// <summary>A bound in whole mebibytes, as the messages give it (200 for an entry, 500 for the whole).</summary>
    public static long Megabytes(long bytes) => bytes / (1024 * 1024);

    /// <summary>
    /// The format of the content, the oldest that holds it: the current one, 2.7, when an entry carries something the 3.7
    /// adds (the link of an attachment to a step or to a document, the kind <c>document</c>, more than twenty
    /// attachments, a milestone whose content follows the 2.7; ADR 165); the format 2.6, which the version 3.6 reads,
    /// when an entry carries something the 3.6
    /// adds (a note, an attachment, a name of tool translated, a mark « to check », a translation of a field or of a type the 2.5
    /// does not name, a witness « to review », a language or a deposit of a validated version, a milestone whose content
    /// follows the 2.6; lot 13, cadrage 5.2); the format 2.5, which the version 3.5 reads, when the package writes
    /// rules.json or milestones.json, or a sheet cites a rule, in its draft or in a frozen version (format 4, rule 2,
    /// ADR 128); the format
    /// 2.4, which the version 3.4 reads, when a step or a flow carries a comment of presentation (ADR 099) or the project a
    /// voice (ADR 103); the format 2.3 when a map carries a summary (plan 3.1, lot R), a step a value class or a
    /// document a medium (Makigami M1, M3), the project a photo or the source of a target state (Makigami M6, M8), a sheet
    /// the bounds of its duration or a pain point its action plan (Makigami M5, M7); the format 2.2 when a flow carries a
    /// route chosen by the user (ADR 091), the format 2.1 otherwise, whose content is the same and which the version 3.0
    /// reads.
    /// </summary>
    internal static string VersionOf(BuiltEntries built)
    {
        ArgumentNullException.ThrowIfNull(built);
        return VersionOf(built.Scope) ?? VersionOf(built.Entries);
    }

    /// <summary>
    /// The version the scope of an export says by what its entries wrote: 2.7, 2.6, or null when they wrote nothing the
    /// 3.6 nor the 3.7 adds. One function for the package and for the frozen content of a milestone (ADR 165).
    /// </summary>
    internal static string? VersionOf(ExportScope scope)
    {
        ArgumentNullException.ThrowIfNull(scope);
        return scope.Carries27 ? PackageFormat.Version : scope.Carries26 ? PackageFormat.VersionWithoutLinks : null;
    }

    private static string VersionOf(IReadOnlyList<PackageEntry> entries)
    {
        var project = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Project)?.Content;
        var maps = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Maps)?.Content;
        var documents = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Documents)?.Content;
        var sheets = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Sheets)?.Content;
        if (entries.Any(entry => entry.Path is PackageFormat.Rules or PackageFormat.Milestones) || (sheets is not null && ContentEntries.CarriesRules(sheets)))
            return PackageFormat.VersionWithoutNotes;
        if ((maps is not null && StructureEntries.CarriesComments(maps)) || (project is not null && StructureEntries.CarriesVoices(project)))
            return PackageFormat.VersionWithoutRules;
        if (project is not null && SnapshotEntries.Carried(project))
            return PackageFormat.VersionWithoutComments;
        if (maps is not null && (StructureEntries.CarriesSummaries(maps) || StructureEntries.CarriesValueClasses(maps)))
            return PackageFormat.VersionWithoutComments;
        if (documents is not null && JsonNode.Parse(documents) is { } content && StructureEntries.HasKey(content, "medium"))
            return PackageFormat.VersionWithoutComments;
        var painPoints = entries.FirstOrDefault(entry => entry.Path == PackageFormat.PainPoints)?.Content;
        if ((sheets is not null && ContentEntries.CarriesDurationBounds(sheets)) || (painPoints is not null && ContentEntries.CarriesActionPlans(painPoints)))
            return PackageFormat.VersionWithoutComments;
        return maps is not null && StructureEntries.CarriesRoutes(maps) ? PackageFormat.VersionWithoutSummaries : PackageFormat.VersionWithoutRoutes;
    }

    /// <summary>The lower-case hexadecimal SHA-256 of an entry, as the manifest gives it.</summary>
    public static string Sha256(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>The version of the application, without the build metadata.</summary>
    public static string ApplicationVersion { get; } =
        (typeof(PackageWriter).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "").Split('+')[0];

    private static BuiltEntries Entries(ProjectWorkspace workspace, People people, bool withMembers, PackageOptions options)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var scope = new ExportScope(workspace, options.Comments, options.FlowComments, options.Voices, people) { Compatible = options.Compatible35 };
        var content = new List<(string Path, JsonObject Node)>
        {
            (PackageFormat.Project, StructureEntries.Project(scope, people, options.BaselineProjectCode)),
        };
        if (withMembers)
            content.Add((PackageFormat.Members, StructureEntries.Members(scope, people)));
        content.Add((PackageFormat.Maps, StructureEntries.Maps(scope, people)));
        content.Add((PackageFormat.Sheets, ContentEntries.Sheets(scope, people, options.WithoutRules)));
        content.Add((PackageFormat.Documents, ContentEntries.Documents(scope, people)));
        content.Add((PackageFormat.PainPoints, ContentEntries.PainPoints(scope, people)));
        content.Add((PackageFormat.Translations, TranslationEntries.Translations(scope, people)));
        // The two entries of the 2.5, each absent without its content (format 2.4); neither describes the project to the
        // assistant.
        if (!options.WithoutRules && RuleEntries.RuleSet(scope, people) is { } rules)
            content.Add((PackageFormat.Rules, rules));
        if (MilestoneEntries.Milestones(scope, people, options.MilestoneContents) is { } milestones)
            content.Add((PackageFormat.Milestones, milestones));
        // The two entries of the 2.6, at the end, each absent without its content (lot 13, cadrage 5.2).
        if (NoteEntries.Notes(scope, people) is { } notes)
            content.Add((PackageFormat.Notes, notes));
        if (NoteEntries.Attachments(scope, people) is { } attachments)
            content.Add((PackageFormat.Attachments, attachments));
        var cleaned = content.Select(item => (item.Path, Node: Cleaned(item.Path, item.Node))).ToList();
        return new BuiltEntries([.. cleaned.Select(item => new PackageEntry(item.Path, CanonicalJson.Write(item.Node)))], scope,
            cleaned.ToDictionary(item => item.Path, item => item.Node, StringComparer.Ordinal));
    }

    /// <summary>
    /// The last step of every entry, in every version written (format 2.5, ADR 128): its live texts without the dropped
    /// characters, then the orders made on texts made again on the cleaned texts (constat P0-3C).
    /// </summary>
    private static JsonObject Cleaned(string path, JsonObject node)
    {
        if (LiveTexts.Clean(path, node))
            ContentEntries.Reorder(path, node);
        return node;
    }

    private static JsonObject Manifest(ProjectWorkspace workspace, PackageOptions options, PackageStamp stamp, IReadOnlyList<PackageEntry> entries, string version)
    {
        var manifest = new JsonObject
        {
            ["format"] = PackageFormat.Name,
            ["formatVersion"] = version,
            ["appVersion"] = ApplicationVersion,
            ["schemaVersion"] = version,
            ["exportedAt"] = CanonicalJson.Date(stamp.ExportedAt),
            ["projectCode"] = workspace.Project.Code,
            ["options"] = new JsonObject { ["withoutPeople"] = options.WithoutPeople },
            ["entries"] = new JsonArray([.. entries.Select(entry => (JsonNode)new JsonObject
            {
                ["path"] = entry.Path,
                ["size"] = entry.Content.LongLength,
                ["sha256"] = Sha256(entry.Content),
            })]),
        };
        if (!options.WithoutPeople && stamp.ExportedBy is { } author)
            manifest["exportedBy"] = author;
        return manifest;
    }
}
