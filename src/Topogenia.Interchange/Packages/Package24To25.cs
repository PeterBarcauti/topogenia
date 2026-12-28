// Package24To25.cs
// The link of the chain from the format 2.4 to the format 2.5: no entry added, the 2.5 only adds the optional rule set, numbers of the rules and milestones; the removal of the dropped characters from the live texts comes with it (format 2.5).

using System.Text.Json.Nodes;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Schemas;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The format 2.5 adds the optional entries rules.json and milestones.json and the optional numbers of the rules a sheet
/// cites (3.5, ADR 118, 120 and 128). A package 2.4 has none of them, so that no entry is added; it is checked against its
/// own schema first, with its seven entries, as every earlier format. The live texts of a package 2.4 may still carry a
/// character that the 2.5 refuses: the conversion removes it (format 2.5, the dropped characters).
/// </summary>
public sealed class Package24To25 : IPackageConverter
{
    public const string Version = "2.4";

    /// <summary>The format 2.4: its seven entries, which the 2.5 keeps, and its own schema, kept embedded.</summary>
    public PackageDefinition From { get; } = new(Version, PackageFormat.EntriesBefore25, PackageSchema.For(Version));

    public string To => Package25To26.Version;

    public void Convert(JsonObject manifest, IDictionary<string, JsonObject> content)
    {
        ArgumentNullException.ThrowIfNull(manifest);
        ArgumentNullException.ThrowIfNull(content);
        // The live texts lose their dropped characters before the check against the schema 2.5; the frozen versions are
        // not live texts and stay as they are. A refusal is PAQUET_INVALIDE, reason values, with its field (consigne 3.03).
        foreach (var (path, entry) in content)
            LiveTexts.CleanReceived(path, entry);
    }
}
