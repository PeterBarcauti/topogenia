// Package25To26.cs
// The link of the chain from the format 2.5 to the format 2.6: no entry added nor rewritten, the 2.6 only adds optional entries and optional keys.

using System.Text.Json.Nodes;
using Topogenia.Interchange.Schemas;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The format 2.6 adds the optional entries notes.json and attachments.json, the binary entries of the contents of the
/// attachments, and optional keys in the other entries (3.6, lot 13 cadrage 5.2). A package 2.5 has none of them, so
/// nothing is rewritten: it is checked against its own schema first, with its nine entries, as every earlier format,
/// then against the schema 2.6, which admits everything the 2.5 does. An operation, a document and a version of a sheet
/// take at the rebuild what the 2.5 does not say: a new identifier, and the language of the sheet.
/// </summary>
public sealed class Package25To26 : IPackageConverter
{
    public const string Version = PackageFormat.VersionWithoutNotes;

    /// <summary>The format 2.5: its nine entries, its three optional ones, and its own schema, kept embedded.</summary>
    public PackageDefinition From { get; } = new(Version, PackageFormat.EntriesOf25, PackageFormat.OptionalOf25, PackageSchema.For(Version));

    public string To => PackageFormat.Version;

    public void Convert(JsonObject manifest, IDictionary<string, JsonObject> content)
    {
        ArgumentNullException.ThrowIfNull(manifest);
        ArgumentNullException.ThrowIfNull(content);
    }
}
