// Package26To27.cs
// The link of the chain from the format 2.6 to the format 2.7: no entry added nor rewritten, the 2.7 only adds two optional keys to the header of an attachment, a kind and a larger bound.

using System.Text.Json.Nodes;
using Topogenia.Interchange.Schemas;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The format 2.7 adds to the header of an attachment the optional keys <c>step</c> and <c>document</c>, the kind
/// <c>document</c>, and admits sixty headers where the 2.6 admits twenty (3.7, lot A, ADR 165). A package 2.6 has none of
/// them, so nothing is rewritten: it is checked against its own schema first, with its eleven entries and its binary
/// entries, then against the schema 2.7, which admits everything the 2.6 does. An attachment of a package 2.6 comes
/// back an attachment of its map, linked to nothing.
/// </summary>
public sealed class Package26To27 : IPackageConverter
{
    public const string Version = PackageFormat.VersionWithoutLinks;

    /// <summary>The format 2.6: its eleven entries, its five optional ones, and its own schema, kept embedded.</summary>
    public PackageDefinition From { get; } = new(Version, PackageFormat.Entries, PackageFormat.Optional, PackageSchema.For(Version));

    public string To => PackageFormat.Version;

    public void Convert(JsonObject manifest, IDictionary<string, JsonObject> content)
    {
        ArgumentNullException.ThrowIfNull(manifest);
        ArgumentNullException.ThrowIfNull(content);
    }
}
