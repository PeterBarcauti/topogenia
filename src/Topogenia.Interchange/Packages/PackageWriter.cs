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
/// The package of one project (spec 7.1: a package holds one project). The workspace must hold every group of the
/// project (structure, sheets, documents, translations, members) and <c>logins</c> the login of every user that the
/// exported records name (<see cref="UsersNamedBy"/>). Two exports of the same state give the same entries byte for byte
/// (spec 7.2); only the manifest carries the time and the author of the export.
/// </summary>
public static class PackageWriter
{
    /// <summary>The users named by the records that an export with people would write: the logins it needs.</summary>
    public static IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace)
    {
        var collector = new HashSet<Guid>();
        _ = Entries(workspace, new People(id =>
        {
            collector.Add(id);
            return "";
        }, hidden: false), withMembers: true, new PackageOptions(WithoutPeople: false));
        return collector;
    }

    /// <summary>The content entries, in the order of the archive (members.json only with the people).</summary>
    public static IReadOnlyList<PackageEntry> Entries(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options)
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
    /// FICHIER_TROP_GROS with <c>max</c>, the bound passed in MiB.
    /// </summary>
    public static WrittenPackage Written(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, PackageOptions options, PackageStamp stamp,
        PackageLimits limits)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(stamp);
        ArgumentNullException.ThrowIfNull(limits);
        var entries = Entries(workspace, logins, options);
        var manifest = new PackageEntry(PackageFormat.Manifest, CanonicalJson.Write(Manifest(workspace, options, stamp, entries)));
        EnsureReadable(manifest, entries, limits);
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in new[] { manifest }.Concat(entries))
            {
                var item = archive.CreateEntry(entry.Path, CompressionLevel.Optimal);
                ZipEntryTime.Fix(item);
                using var content = item.Open();
                content.Write(entry.Content);
            }
        }
        if (stream.Length > limits.Archive)
            throw TooLarge(limits.Archive);
        return new WrittenPackage(stream.ToArray(), ContentMarks.PackageFingerprint(manifest.Content));
    }

    /// <summary>The bounds of the reader held at the writing, the single source of them (<see cref="PackageLimits"/>).</summary>
    private static void EnsureReadable(PackageEntry manifest, IReadOnlyList<PackageEntry> entries, PackageLimits limits)
    {
        if (entries.Count + 1 > limits.MaxEntries)
            throw new InvalidOperationException("A package holds the entries of its format: never more than the reader reads.");
        if (manifest.Content.LongLength > limits.Manifest)
            throw TooLarge(limits.Manifest);
        if (entries.FirstOrDefault(entry => entry.Content.LongLength > limits.Entry) is not null)
            throw TooLarge(limits.Entry);
        if (manifest.Content.LongLength + entries.Sum(entry => entry.Content.LongLength) > limits.Total)
            throw TooLarge(limits.Total);
    }

    private static DomainException TooLarge(long bound) =>
        new(ErrorCodes.FileTooLarge, RefusalKind.Invalid, new Dictionary<string, object?> { ["max"] = Megabytes(bound) });

    /// <summary>A bound in whole mebibytes, as the messages give it (200 for an entry, 500 for the whole).</summary>
    public static long Megabytes(long bytes) => bytes / (1024 * 1024);

    /// <summary>
    /// The format of the content, the oldest that holds it: the current one when the package writes rules.json or
    /// milestones.json, or a sheet cites a rule, in its draft or in a frozen version (format 4, rule 2, ADR 128); the format
    /// 2.4, which the version 3.4 reads, when a step or a flow carries a comment of presentation (ADR 099) or the project a
    /// voice (ADR 103); the format 2.3 when a map carries a summary (plan 3.1, lot R), a step a value class or a
    /// document a medium (Makigami M1, M3), the project a photo or the source of a target state (Makigami M6, M8), a sheet
    /// the bounds of its duration or a pain point its action plan (Makigami M5, M7); the format 2.2 when a flow carries a
    /// route chosen by the user (ADR 091), the format 2.1 otherwise, whose content is the same and which the version 3.0
    /// reads.
    /// </summary>
    private static string VersionOf(IReadOnlyList<PackageEntry> entries)
    {
        var project = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Project)?.Content;
        var maps = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Maps)?.Content;
        var documents = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Documents)?.Content;
        var sheets = entries.FirstOrDefault(entry => entry.Path == PackageFormat.Sheets)?.Content;
        if (entries.Any(entry => entry.Path is PackageFormat.Rules or PackageFormat.Milestones) || (sheets is not null && ContentEntries.CarriesRules(sheets)))
            return PackageFormat.Version;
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

    private static List<PackageEntry> Entries(ProjectWorkspace workspace, People people, bool withMembers, PackageOptions options)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var scope = new ExportScope(workspace, options.Comments, options.FlowComments, options.Voices);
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
        // The two entries of the 2.5, at the end, each absent without its content (format 2.4); neither describes the
        // project to the assistant.
        if (!options.WithoutRules && RuleEntries.RuleSet(scope, people) is { } rules)
            content.Add((PackageFormat.Rules, rules));
        if (MilestoneEntries.Milestones(scope, people, options.MilestoneContents) is { } milestones)
            content.Add((PackageFormat.Milestones, milestones));
        return content.Select(item => new PackageEntry(item.Path, CanonicalJson.Write(Cleaned(item.Path, item.Node)))).ToList();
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

    private static JsonObject Manifest(ProjectWorkspace workspace, PackageOptions options, PackageStamp stamp, IReadOnlyList<PackageEntry> entries)
    {
        var manifest = new JsonObject
        {
            ["format"] = PackageFormat.Name,
            ["formatVersion"] = VersionOf(entries),
            ["appVersion"] = ApplicationVersion,
            ["schemaVersion"] = VersionOf(entries),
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
