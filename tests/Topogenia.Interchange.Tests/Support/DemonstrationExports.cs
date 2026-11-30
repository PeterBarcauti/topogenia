// DemonstrationExports.cs
// Whether the export of a demonstration, kept with the working documents of the holder (docs/recette), is in this repository: the public repository receives the samples only (ADR 074).

namespace Topogenia.Interchange.Tests.Support;

/// <summary>The export of a demonstration written by the 2.0.0, read by the guards of the compatibility where it is kept.</summary>
public static class DemonstrationExports
{
    /// <summary>The name of the export of the demonstration.</summary>
    public const string Name = "NDF_Notes-de-frais_2026-10-29.topogenia";

    /// <summary>
    /// True in the repository of the holder, which keeps docs/recette (the export must then be there); false in the public
    /// repository, which leaves the working documents out.
    /// </summary>
    public static bool ArePresent { get; } = Directory.Exists(Path.Combine(RepositoryRoot.Path, "docs", "recette"));
}
