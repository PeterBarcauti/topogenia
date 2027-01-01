// PackageReader.cs
// Opens a received package with every guard of spec 5.4, before anything is written: archive, names, sizes, hashes, schema.

using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

/// <summary>The entries of a package that passed the guards: the manifest and each content entry, parsed.</summary>
internal sealed record PackageEntries(JsonObject Manifest, IReadOnlyDictionary<string, JsonObject> Content)
{
    public bool WithPeople => Content.ContainsKey(PackageFormat.Members);

    /// <summary>The content fingerprint of the package (format 2.4), from its manifest as it is in the file, before any conversion; null for a content that is not a file.</summary>
    public string? ContentSha256 { get; init; }

    /// <summary>
    /// The bytes of the contents of attachments (formats 2.6 and 2.7), by their mark, each one checked against its name,
    /// its headers and the first bytes of an image: empty for an earlier format and for the frozen content of a milestone.
    /// </summary>
    public IReadOnlyDictionary<string, byte[]> Contents { get; init; } = System.Collections.ObjectModel.ReadOnlyDictionary<string, byte[]>.Empty;
}

/// <summary>
/// The limits of a received package (spec 5.4, ADR 052): entries, manifest, each entry and the whole, uncompressed. The
/// application keeps <see cref="Default"/>; a test gives smaller ones to reach a limit without writing hundreds of megabytes.
/// 1 872 entries at most, the manifest included, whatever the version: the eleven JSON entries of the 2.6 and 2.7 and
/// one binary entry per content of attachment, at most the sixty of the live headers and the sixty of each of the
/// thirty milestones (lot 13, cadrage 5.2; sixty since the 3.7, ADR 165). A package 2.6 holds 632 at most, by its own
/// schema; the formats 2.0 to 2.5 hold ten at most, by their own entries.
/// </summary>
public sealed record PackageLimits(int MaxEntries, long Manifest, long Entry, long Total)
{
    /// <summary>The binary entries a package holds at most: the contents of the live headers and those of each milestone.</summary>
    public const int MaxContents = AttachmentRules.MaxPerProject * (MilestoneRules.MaxPerProject + 1);

    public static PackageLimits Default { get; } = new(PackageFormat.Entries.Count + 1 + MaxContents, 1024 * 1024, 200L * 1024 * 1024, 500L * 1024 * 1024);

    /// <summary>
    /// The depth of a JSON document of a package, written out as the .pmap writes its own: the deepest entry the format
    /// writes (a frozen content in milestones.json) stays far below it; one level beyond, the entry is not read (reason
    /// <c>json</c>).
    /// </summary>
    public const int MaxDepth = 64;

    /// <summary>
    /// The bytes of the archive itself, the file as it is received (120 MiB since the format 2.6, which carries up to
    /// 60 MiB of images; spec 5.4, lot 13): the single source of the bound, which the route of the import reads for its
    /// body, the writer holds so that a package it writes is always received again, and the reader holds before it opens
    /// anything.
    /// </summary>
    public const long DefaultArchive = 120L * 1024 * 1024;

    /// <summary>The bytes of the archive at most: <see cref="DefaultArchive"/> for the application, smaller in a test.</summary>
    public long Archive { get; init; } = DefaultArchive;

    /// <summary>The bytes of one binary entry at most (format 2.6): those of one content of attachment, 10 MiB.</summary>
    public long Content { get; init; } = AttachmentRules.ContentBytesMax;

    /// <summary>The bytes of the binary entries together at most (format 2.6): the volume of the attachments of a project, 60 MiB.</summary>
    public long Contents { get; init; } = AttachmentRules.VolumeBytesMax;
}

/// <summary>
/// The guards of a received package, in the order of ADR 052 (section 3), the size of the body being the host's: a ZIP
/// archive of a limited number of entries, each of a known name; the manifest first, 1 MB at most, of this format and version,
/// following the schema, its version read before the names of the entries; each entry announced and each announced entry present; the uncompressed size counted while it
/// is read, never beyond what the manifest announces nor the limits (<see cref="PackageLimits"/>); the SHA-256 of the manifest;
/// each entry following its definition of the schema. A package of an earlier format follows the schema of its own
/// format, then goes through the chain of converters (ADR 053), each output checked against the schema of the next format.
/// Every refusal is PAQUET_INVALIDE with its reason and entry, or PAQUET_TROP_RECENT, and nothing is read beyond the first
/// fault.
/// </summary>
internal static class PackageReader
{
    public static PackageEntries Read(byte[] package, PackageLimits limits, PackageChain chain)
    {
        ArgumentNullException.ThrowIfNull(package);
        ArgumentNullException.ThrowIfNull(limits);
        ArgumentNullException.ThrowIfNull(chain);
        if (package.LongLength > limits.Archive)
            throw Invalid("size");
        using var archive = Open(package);
        var (entries, total, manifest, definition, links, fingerprint) = ReadManifest(archive, limits, chain);
        var announced = Announced(manifest);
        var content = new Dictionary<string, JsonObject>(StringComparer.Ordinal);
        foreach (var path in definition.Entries.Where(announced.ContainsKey))
        {
            var (size, sha256) = announced[path];
            var bytes = Content(entries[path], Math.Min(size, limits.Entry), total, path);
            if (bytes.LongLength != size)
                throw Invalid("size", path);
            if (!string.Equals(PackageWriter.Sha256(bytes), sha256, StringComparison.Ordinal))
                throw Invalid("hash", path);
            content[path] = Parse(path, bytes);
            Validate(definition, path, bytes);
        }
        var contents = Contents(entries, announced, limits, total);
        foreach (var link in links)
            Convert(link, manifest, content, chain.DefinitionOf(link.To));
        AttachmentContents26.Ensure(content, contents);
        return new PackageEntries(manifest, content) { ContentSha256 = fingerprint, Contents = contents };
    }

    /// <summary>
    /// The binary entries (formats 2.6 and 2.7), in the ordinal order of their names, each read in a stream bounded by the size its
    /// manifest announces and by 10 MiB, the whole of them by 60 MiB: its name is the SHA-256 the manifest announces and
    /// the SHA-256 of its bytes (reason <c>hash</c>). Never read as JSON. Whether each one is cited, and is the image its
    /// headers say, is checked once the JSON entries are read (<see cref="AttachmentContents26"/>).
    /// </summary>
    private static Dictionary<string, byte[]> Contents(Dictionary<string, ZipArchiveEntry> entries, Dictionary<string, (long Size, string Sha256)> announced,
        PackageLimits limits, Total total)
    {
        var contents = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        long volume = 0;
        foreach (var path in announced.Keys.Where(path => PackageFormat.ContentMarkOf(path) is not null).Order(StringComparer.Ordinal))
        {
            var (size, sha256) = announced[path];
            var mark = PackageFormat.ContentMarkOf(path)!;
            if (!string.Equals(mark, sha256, StringComparison.Ordinal))
                throw Invalid("hash", path);
            if (size > limits.Content || (volume += size) > limits.Contents)
                throw Invalid("size", path);
            var bytes = Content(entries[path], size, total, path);
            if (bytes.LongLength != size)
                throw Invalid("size", path);
            if (!string.Equals(PackageWriter.Sha256(bytes), sha256, StringComparison.Ordinal))
                throw Invalid("hash", path);
            contents[mark] = bytes;
        }
        return contents;
    }

    /// <summary>
    /// The content fingerprint of a package read up to its manifest only (lot 7, ADR 129): the same guards as
    /// <see cref="Read"/> for what it reads (the archive, its entries by name, the manifest, its format and its schema, the
    /// entries it announces against those of the archive), the same fingerprint, and no other entry decompressed.
    /// </summary>
    public static string Fingerprint(byte[] package, PackageLimits limits, PackageChain chain)
    {
        ArgumentNullException.ThrowIfNull(package);
        ArgumentNullException.ThrowIfNull(limits);
        ArgumentNullException.ThrowIfNull(chain);
        using var archive = Open(package);
        return ReadManifest(archive, limits, chain).Fingerprint;
    }

    /// <summary>
    /// The guards of the archive and of its manifest, in the order of ADR 052: the entries by name, the manifest first and
    /// bounded, its format, its schema, then its entries against those of the archive; the content fingerprint is taken on
    /// the manifest as the file holds it, before any conversion rewrites it (constat P0-2).
    /// </summary>
    private static (Dictionary<string, ZipArchiveEntry> Entries, Total Total, JsonObject Manifest, PackageDefinition Definition,
        IReadOnlyList<IPackageConverter> Links, string Fingerprint) ReadManifest(ZipArchive archive, PackageLimits limits, PackageChain chain)
    {
        var entries = Entries(archive);
        var total = new Total(limits.Total);
        var manifestBytes = Content(entries[PackageFormat.Manifest], limits.Manifest, total);
        var manifest = Parse(PackageFormat.Manifest, manifestBytes);
        // The version before the number and the names of the entries (lot 13, cadrage 5.2): a package of a later format
        // may hold entries this reader does not know, and is told that it is too recent, never that a file is too many.
        var (definition, links) = EnsureFormat(manifest, chain);
        EnsureKnown(entries.Keys, limits.MaxEntries, chain.KnownEntries);
        Validate(definition, PackageFormat.Manifest, manifestBytes);
        var fingerprint = ContentMarks.PackageFingerprint(manifestBytes);
        EnsureSameEntries(entries.Keys, Announced(manifest).Keys, manifest, definition);
        return (entries, total, manifest, definition, links, fingerprint);
    }

    /// <summary>
    /// One link of the chain: the converter rewrites the content, then the manifest takes the next version, the entries
    /// are announced again (size and SHA-256 of their canonical writing, in the order of the next format) and everything
    /// is checked against the schema of the next format, as a package written in it would be. The binary entries of a
    /// package 2.6 are no JSON and are never rewritten: they stay announced as they were, after the JSON entries (ADR 165).
    /// </summary>
    private static void Convert(IPackageConverter link, JsonObject manifest, Dictionary<string, JsonObject> content, PackageDefinition next)
    {
        link.Convert(manifest, content);
        manifest["formatVersion"] = next.Version;
        manifest["schemaVersion"] = next.Version;
        if (content.Keys.FirstOrDefault(path => !next.Entries.Contains(path, StringComparer.Ordinal)) is { } unknown)
            throw Invalid("entries", unknown);
        var written = next.Entries.Where(content.ContainsKey).ToDictionary(path => path, path => CanonicalJson.Write(content[path]), StringComparer.Ordinal);
        var binary = manifest["entries"]!.AsArray().OfType<JsonObject>()
            .Where(item => PackageFormat.ContentMarkOf(item["path"]!.GetValue<string>()) is not null).Select(item => item.DeepClone()).ToList();
        manifest["entries"] = new JsonArray([.. written.Select(pair => (JsonNode)new JsonObject
        {
            ["path"] = pair.Key,
            ["size"] = pair.Value.LongLength,
            ["sha256"] = PackageWriter.Sha256(pair.Value),
        }), .. binary]);
        Validate(next, PackageFormat.Manifest, CanonicalJson.Write(manifest));
        var announced = Announced(manifest).Keys;
        EnsureSameEntries(announced, announced, manifest, next);
        foreach (var (path, bytes) in written)
            Validate(next, path, bytes);
    }

    /// <summary>
    /// The documents of a frozen content whose mark is known good (format 2.3), read as the entries of its own version
    /// (2.5, 2.6 or 2.7, which its mark has checked): each one strict JSON of a bounded depth, then checked against the
    /// definition of that version; then brought to the current format by the chain of converters, as a package is, each
    /// output checked against the schema of the next format (lot 13, cadrage 5.2: a milestone set by the version 3.5
    /// stays readable). A fault is on the entry milestones.json. Its code is the one of its project, never the one of a
    /// manifest, and it carries no people nor any content of attachment: it cites them by mark.
    /// </summary>
    public static PackageEntries ReadContent(FrozenContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        var chain = PackageChain.Application;
        var links = chain.Links(content.FormatVersion) ?? throw Invalid("format", PackageFormat.Milestones);
        var definition = chain.DefinitionOf(content.FormatVersion);
        var parsed = new Dictionary<string, JsonObject>(StringComparer.Ordinal);
        foreach (var document in content.Documents)
        {
            if (!definition.Entries.Contains(document.Path, StringComparer.Ordinal))
                throw Invalid("schema", PackageFormat.Milestones);
            var bytes = System.Text.Encoding.UTF8.GetBytes(document.Content);
            parsed[document.Path] = Parse(PackageFormat.Milestones, bytes);
            Validate(definition, document.Path, bytes, PackageFormat.Milestones);
        }
        var code = new ImportJson(PackageFormat.Milestones).Text(parsed[PackageFormat.Project]["project"]!, "code");
        var manifest = new JsonObject { ["projectCode"] = code, ["options"] = new JsonObject { ["withoutPeople"] = true } };
        foreach (var link in links)
        {
            link.Convert(manifest, parsed);
            var next = chain.DefinitionOf(link.To);
            foreach (var (path, node) in parsed)
            {
                if (!next.Entries.Contains(path, StringComparer.Ordinal))
                    throw Invalid("schema", PackageFormat.Milestones);
                Validate(next, path, CanonicalJson.Write(node), PackageFormat.Milestones);
            }
        }
        return new PackageEntries(manifest, parsed);
    }

    /// <summary>PAQUET_INVALIDE with its reason and, when there is one, the entry at fault.</summary>
    public static DomainException Invalid(string reason, string? entry = null, IReadOnlyList<string>? paths = null)
    {
        var details = new Dictionary<string, object?> { ["reason"] = reason };
        if (entry is not null)
            details["entry"] = entry;
        if (paths is not null)
            details["paths"] = paths;
        return new DomainException(ErrorCodes.InvalidPackage, RefusalKind.Invalid, details);
    }

    private static ZipArchive Open(byte[] package)
    {
        try
        {
            return new ZipArchive(new MemoryStream(package, writable: false), ZipArchiveMode.Read);
        }
        catch (InvalidDataException)
        {
            throw Invalid("archive");
        }
    }

    /// <summary>
    /// The entries by name, each name once, never a path that leaves the archive, the manifest among them. Their number
    /// and their names are checked once the version of the package is known (<see cref="EnsureKnown"/>).
    /// </summary>
    private static Dictionary<string, ZipArchiveEntry> Entries(ZipArchive archive)
    {
        IReadOnlyList<ZipArchiveEntry> all;
        try
        {
            all = archive.Entries;
        }
        catch (InvalidDataException)
        {
            throw Invalid("archive");
        }
        var entries = new Dictionary<string, ZipArchiveEntry>(StringComparer.Ordinal);
        foreach (var entry in all)
        {
            var name = entry.FullName;
            if (IsDangerous(name))
                throw Invalid("path", name);
            if (!entries.TryAdd(name, entry))
                throw Invalid("entries", name);
        }
        return entries.ContainsKey(PackageFormat.Manifest) ? entries : throw Invalid("entries", PackageFormat.Manifest);
    }

    /// <summary>
    /// The entries of a package this reader reads: no more than the limit, each a known name (a JSON entry of the current
    /// format or of a format of the chain) or the name of a binary entry of the formats 2.6 and 2.7, the folder then 64 lowercase
    /// hexadecimal digits; any other name is refused, in the order of the archive.
    /// </summary>
    private static void EnsureKnown(IReadOnlyCollection<string> names, int maxEntries, IReadOnlyList<string> known)
    {
        if (names.Count > maxEntries)
            throw Invalid("entries");
        foreach (var name in names)
        {
            if (name != PackageFormat.Manifest && !known.Contains(name, StringComparer.Ordinal) && PackageFormat.ContentMarkOf(name) is null)
                throw Invalid("entries", name);
        }
    }

    /// <summary>A path that climbs (`..`), starts at a root (`/`, `\`) or names a drive (`C:`).</summary>
    internal static bool IsDangerous(string name) =>
        name.Length == 0 || name[0] is '/' or '\\' || name.Contains(':', StringComparison.Ordinal)
        || name.Replace('\\', '/').Split('/').Any(part => part == "..");

    /// <summary>The bytes of an entry, read in a stream that stops at the first byte beyond its limit or beyond the total.</summary>
    private static byte[] Content(ZipArchiveEntry entry, long limit, Total total, string? path = null)
    {
        var name = path ?? entry.FullName;
        try
        {
            using var stream = entry.Open();
            using var copy = new MemoryStream();
            var buffer = new byte[81920];
            int read;
            while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
            {
                total.Read += read;
                if (copy.Length + read > limit || total.Read > total.Limit)
                    throw Invalid("size", name);
                copy.Write(buffer, 0, read);
            }
            return copy.ToArray();
        }
        catch (InvalidDataException)
        {
            throw Invalid("archive", name);
        }
    }

    /// <summary>The uncompressed bytes read so far from the whole archive, against its limit.</summary>
    private sealed class Total(long limit)
    {
        public long Limit { get; } = limit;

        public long Read { get; set; }
    }

    private static JsonObject Parse(string path, byte[] bytes)
    {
        try
        {
            // A key written twice in an object is not JSON that the package can mean (the second one would be lost), nor
            // a text that does not read as one (half of a surrogate pair). The search of the keys written twice reads
            // each name while it parses: a name that does not read fails there, before the texts are read.
            var options = new JsonDocumentOptions { AllowDuplicateProperties = false, MaxDepth = PackageLimits.MaxDepth };
            using (var document = JsonDocument.Parse(bytes, options))
            {
                if (!JsonText.Reads(document.RootElement))
                    throw Invalid("json", path);
            }
            return JsonNode.Parse(bytes, null, options) as JsonObject ?? throw Invalid("schema", path);
        }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException)
        {
            throw Invalid("json", path);
        }
    }

    private static void Validate(PackageDefinition definition, string path, byte[] bytes, string? entry = null)
    {
        using var document = JsonDocument.Parse(bytes, new JsonDocumentOptions { MaxDepth = PackageLimits.MaxDepth });
        var errors = definition.Validate(path, document.RootElement);
        if (errors.Count > 0)
            throw Invalid("schema", entry ?? path, [.. errors.Take(10).Select(error => error.Path)]);
    }

    /// <summary>
    /// The format first, before the schema of the manifest: a package of a later version may well not follow the
    /// schema of this one, and must be told so (spec 7.3), not that it is invalid. Gives the definition the package
    /// follows and the links that convert it, none for the current format; an earlier version that no link converts is
    /// refused.
    /// </summary>
    private static (PackageDefinition Definition, IReadOnlyList<IPackageConverter> Links) EnsureFormat(JsonObject manifest, PackageChain chain)
    {
        var format = manifest["format"] is JsonValue name && name.TryGetValue<string>(out var text) ? text : null;
        if (!string.Equals(format, PackageFormat.Name, StringComparison.Ordinal))
            throw Invalid("format", PackageFormat.Manifest);
        var version = manifest["formatVersion"] is JsonValue value && value.TryGetValue<string>(out var given) ? given : null;
        if (version is not null && chain.Links(version) is { } links)
            return (chain.DefinitionOf(version), links);
        if (Version.TryParse(version, out var parsed) && parsed > Version.Parse(PackageFormat.Version))
            throw new DomainException(ErrorCodes.PackageTooRecent, RefusalKind.Invalid, new Dictionary<string, object?>
            {
                ["version"] = version,
                ["supported"] = PackageFormat.Version,
            });
        throw Invalid("format", PackageFormat.Manifest);
    }

    /// <summary>The size and SHA-256 that the manifest announces for each entry (the schema forbids a duplicate path).</summary>
    private static Dictionary<string, (long Size, string Sha256)> Announced(JsonObject manifest)
    {
        var announced = new Dictionary<string, (long, string)>(StringComparer.Ordinal);
        foreach (var item in manifest["entries"]!.AsArray().OfType<JsonObject>())
        {
            var path = item["path"]!.GetValue<string>();
            if (!announced.TryAdd(path, (item["size"]!.GetValue<long>(), item["sha256"]!.GetValue<string>())))
                throw Invalid("entries", path);
        }
        return announced;
    }

    /// <summary>
    /// The archive holds the manifest and exactly the announced entries of its format, every one but the optional ones of
    /// its version being required (members.json up to 2.4; with rules.json and milestones.json in 2.5, format 2.4); an entry
    /// foreign to the version is refused; members.json is there exactly when the export kept the people.
    /// </summary>
    private static void EnsureSameEntries(IEnumerable<string> present, IEnumerable<string> announced, JsonObject manifest,
        PackageDefinition definition)
    {
        var inArchive = present.Where(name => name != PackageFormat.Manifest).ToHashSet(StringComparer.Ordinal);
        var named = announced.ToHashSet(StringComparer.Ordinal);
        foreach (var path in definition.Entries)
        {
            var required = !definition.Optional.Contains(path, StringComparer.Ordinal);
            if (inArchive.Contains(path) != named.Contains(path) || (required && !named.Contains(path)))
                throw Invalid("entries", path);
        }
        // A binary entry (formats 2.6 and 2.7) is in the archive exactly when the manifest announces it; an earlier
        // format has none. The version is the one the package says, never the current one alone: a package 2.6 with its
        // images is still read once the current format is the 2.7 (ADR 165).
        var binary = PackageFormat.HoldsContents(definition.Version);
        var foreign = inArchive.Concat(named).Except(definition.Entries, StringComparer.Ordinal).Order(StringComparer.Ordinal)
            .FirstOrDefault(path => !binary || PackageFormat.ContentMarkOf(path) is null || inArchive.Contains(path) != named.Contains(path));
        if (foreign is not null)
            throw Invalid("entries", foreign);
        var withoutPeople = manifest["options"]?["withoutPeople"]?.GetValue<bool>() ?? true;
        if (withoutPeople == named.Contains(PackageFormat.Members))
            throw Invalid("entries", PackageFormat.Members);
    }
}
