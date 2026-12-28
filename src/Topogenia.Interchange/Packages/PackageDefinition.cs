// PackageDefinition.cs
// One version of the package format: its number, its entries and those of them that are optional, and its JSON schema, which a package of that version follows.

using System.Text.Json;
using Topogenia.Interchange.Schemas;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The shape of a version of the format (ADR 053): the <c>formatVersion</c>, the content entries in the order of the
/// archive, those of them that a package may leave out (members.json, the people, up to 2.4; with rules.json and
/// milestones.json from 2.5, format 2.4; with notes.json and attachments.json from 2.6), and the schema published for it, whose root describes the manifest and whose
/// definition named after each entry describes that entry. A later format keeps the definition of each earlier one, so
/// that its packages are checked against their own schema before they are converted.
/// </summary>
public sealed class PackageDefinition
{
    private readonly SchemaValidator schema;

    /// <summary>A version whose only optional entry is members.json, when it has one: the formats 2.0 to 2.4.</summary>
    public PackageDefinition(string version, IReadOnlyList<string> entries, SchemaValidator schema)
        : this(version, entries, entries is not null && entries.Contains(PackageFormat.Members, StringComparer.Ordinal) ? [PackageFormat.Members] : [], schema)
    {
    }

    public PackageDefinition(string version, IReadOnlyList<string> entries, IReadOnlyList<string> optional, SchemaValidator schema)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(version);
        ArgumentNullException.ThrowIfNull(entries);
        ArgumentNullException.ThrowIfNull(optional);
        ArgumentNullException.ThrowIfNull(schema);
        if (!System.Version.TryParse(version, out _))
            throw new ArgumentException($"{version} is not a version number.", nameof(version));
        if (entries.Contains(PackageFormat.Manifest, StringComparer.Ordinal) || entries.Distinct(StringComparer.Ordinal).Count() != entries.Count)
            throw new ArgumentException("The entries are the content entries, each once, the manifest left out.", nameof(entries));
        if (optional.Except(entries, StringComparer.Ordinal).Any() || optional.Distinct(StringComparer.Ordinal).Count() != optional.Count)
            throw new ArgumentException("The optional entries are entries of the version, each once.", nameof(optional));
        Version = version;
        Entries = entries;
        Optional = optional;
        this.schema = schema;
    }

    /// <summary>The format written and read by this application: <see cref="PackageFormat"/> and the schema embedded with it.</summary>
    public static PackageDefinition Current { get; } = new(PackageFormat.Version, PackageFormat.Entries, PackageFormat.Optional, PackageSchema.Validator);

    public string Version { get; }

    public IReadOnlyList<string> Entries { get; }

    /// <summary>The entries a package of this version may leave out; every other entry is required.</summary>
    public IReadOnlyList<string> Optional { get; }

    /// <summary>The errors of an entry of this version against its definition, the manifest against the root of the schema.</summary>
    public IReadOnlyList<SchemaError> Validate(string path, JsonElement content)
    {
        if (path == PackageFormat.Manifest)
            return schema.Validate(content);
        if (!Entries.Contains(path, StringComparer.Ordinal))
            throw new ArgumentException($"{path} is not an entry of the format {Version}.", nameof(path));
        return schema.Validate(content, path[..^".json".Length]);
    }
}
