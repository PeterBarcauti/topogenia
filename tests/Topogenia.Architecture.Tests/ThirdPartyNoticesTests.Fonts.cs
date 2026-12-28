// ThirdPartyNoticesTests.Fonts.cs
// ADR 139 (points 3 and 6): every font file of the built interface comes from a package the notices ship, with the text of its licence.

using System.Text.Json;
using System.Text.RegularExpressions;

namespace Topogenia.Architecture.Tests;

public sealed partial class ThirdPartyNoticesTests
{
    /// <summary>The extensions of a font file.</summary>
    private static readonly HashSet<string> FontExtensions = new([".ttf", ".otf", ".woff", ".woff2"], StringComparer.OrdinalIgnoreCase);

    /// <summary>A package shipped in the notices, with the folder the lock installs it in.</summary>
    private sealed record ShippedPackage(string Id, string Version, string Folder);

    /// <summary>
    /// ADR 139 (points 3 and 6): each font file of the built interface (`src/Topogenia.Host/wwwroot`), its name read as
    /// served or without the hash the build adds to it, is the name of a font file of a package the notices ship, and
    /// the section of the texts carries, under the entry of that package, each licence file the package holds. A font
    /// reduced at the build is a file of no package as it is: its name alone ties it to its package, and an inscription
    /// left out leaves its package unshipped. The interface is read where it was built, like the rule of the files a
    /// build compiles: a repository just cloned has none yet; built, it always carries a font (Inter).
    /// </summary>
    [Fact]
    public void Every_font_file_of_the_built_interface_comes_from_a_shipped_package_with_its_licence_text()
    {
        var pages = Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host", "wwwroot");
        if (!Directory.Exists(pages) || !Directory.EnumerateFiles(pages, "*", SearchOption.AllDirectories).Any())
            return;
        var served = Directory.EnumerateFiles(pages, "*", SearchOption.AllDirectories)
            .Where(file => FontExtensions.Contains(Path.GetExtension(file)))
            .Select(file => Path.GetFileName(file))
            .ToList();
        Assert.NotEmpty(served);
        var text = File.ReadAllText(Path.Combine(RepositoryFiles.Root, "THIRD-PARTY-NOTICES.md")).Replace("\r\n", "\n", StringComparison.Ordinal);
        var at = text.IndexOf("\n## Textes des licences\n", StringComparison.Ordinal);
        Assert.True(at > 0, "THIRD-PARTY-NOTICES.md has no section of the texts of the licences");
        var section = text[at..];
        var fonts = ShippedFontFiles();
        var offenders = served
            .Select(file => (File: file, Packages: NamesOf(file).SelectMany(name => fonts.TryGetValue(name, out var packages) ? packages : []).ToList()))
            .Select(font => font.Packages.Count == 0
                ? $"{font.File}: no font file of a package the notices ship has this name"
                : font.Packages.Any(package => CarriesItsLicence(section, package)) ? null
                : $"{font.File}: {string.Join(", ", font.Packages.Select(package => $"{package.Id} {package.Version}"))} without the text of its licence")
            .OfType<string>()
            .ToList();
        Assert.Empty(offenders);
    }

    /// <summary>The names a served file may have in its package: as served, and without the hash the build adds (`name-hash.ext`).</summary>
    private static IEnumerable<string> NamesOf(string file)
    {
        yield return file;
        var hashed = HashedNamePattern().Match(file);
        if (hashed.Success)
            yield return hashed.Groups[1].Value + hashed.Groups[2].Value;
    }

    [GeneratedRegex(@"^(.+)-[A-Za-z0-9_-]{8}(\.[A-Za-z0-9]+)$")]
    private static partial Regex HashedNamePattern();

    /// <summary>The font files of the npm packages the notices ship, by name, each with the packages that hold it, read in the folders the lock installs.</summary>
    private static Dictionary<string, List<ShippedPackage>> ShippedFontFiles()
    {
        using var lockFile = JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryFiles.Root, "web", "package-lock.json")));
        var shipped = Rows().Where(row => row.Usage == "livré").Select(row => $"{row.Component} {row.Version.Trim()}").ToHashSet(StringComparer.Ordinal);
        var packages = lockFile.RootElement.GetProperty("packages").EnumerateObject()
            .Where(package => package.Name.StartsWith("node_modules/", StringComparison.Ordinal))
            .Select(package => new ShippedPackage(package.Name[(package.Name.LastIndexOf("node_modules/", StringComparison.Ordinal) + "node_modules/".Length)..],
                package.Value.GetProperty("version").GetString() ?? "", Path.Combine(RepositoryFiles.Root, "web", package.Name)))
            .Where(package => shipped.Contains($"{package.Id} {package.Version}") && Directory.Exists(package.Folder))
            .ToList();
        Assert.NotEmpty(packages);
        var fonts = new Dictionary<string, List<ShippedPackage>>(StringComparer.Ordinal);
        foreach (var package in packages)
        {
            var files = Directory.EnumerateFiles(package.Folder, "*", SearchOption.AllDirectories)
                .Where(file => FontExtensions.Contains(Path.GetExtension(file)))
                .Where(file => !Path.GetRelativePath(package.Folder, file).Replace('\\', '/').Contains("node_modules/", StringComparison.Ordinal));
            foreach (var name in files.Select(file => Path.GetFileName(file)).Distinct(StringComparer.Ordinal))
            {
                if (!fonts.TryGetValue(name, out var holders))
                    fonts[name] = holders = [];
                holders.Add(package);
            }
        }
        return fonts;
    }

    /// <summary>
    /// Whether the section of the texts names the package and carries, in the text written after its entry, each licence
    /// file the package holds at its root (its line ends in LF, no space at the end of a line); a package without one fails.
    /// </summary>
    private static bool CarriesItsLicence(string section, ShippedPackage package)
    {
        var entry = TextEntryPattern().Matches(section)
            .FirstOrDefault(match => match.Groups[1].Value == package.Id && match.Groups[2].Value.Trim() == package.Version);
        if (entry is null)
            return false;
        var start = section.IndexOf("\n~~~text\n", entry.Index, StringComparison.Ordinal);
        var end = start < 0 ? -1 : section.IndexOf("\n~~~\n", start + 1, StringComparison.Ordinal);
        if (end < 0)
            return false;
        var block = section[start..end];
        var licences = Directory.EnumerateFiles(package.Folder)
            .Where(file => LicenceFilePattern().IsMatch(Path.GetFileName(file)))
            .Select(file => Cleaned(File.ReadAllText(file)))
            .Where(licence => licence.Length > 0)
            .ToList();
        return licences.Count > 0 && licences.All(licence => block.Contains(licence, StringComparison.Ordinal));
    }

    [GeneratedRegex(@"^(licen[cs]e|copying|notice)([-._][\w.-]*)?$", RegexOptions.IgnoreCase)]
    private static partial Regex LicenceFilePattern();

    /// <summary>
    /// The licence files this rule reads are the ones the generator writes into the texts (build/licence-texts.mjs): the
    /// same pattern, so a file the generator does not read (<c>licenses.json</c>) never fails the rule, and a file it copies
    /// (<c>NOTICE</c>, and <c>license-check.js</c>, which its pattern takes for a licence file) is checked.
    /// </summary>
    [Fact]
    public void The_licence_file_pattern_is_the_one_of_the_generator()
    {
        var generator = File.ReadAllText(Path.Combine(RepositoryFiles.Root, "build", "licence-texts.mjs"));
        var literal = Regex.Match(generator, @"LICENCE_FILE = /(.+)/i;");
        Assert.True(literal.Success, "build/licence-texts.mjs no longer defines LICENCE_FILE as a literal");
        Assert.Equal(literal.Groups[1].Value, LicenceFilePattern().ToString());
        foreach (var name in new[] { "LICENSE", "LICENSE.md", "LICENSE_FONT", "licence.txt", "LICENSE-MIT", "COPYING", "NOTICE", "license-check.js" })
            Assert.True(LicenceFilePattern().IsMatch(name), name);
        foreach (var name in new[] { "licenses.json", "noticeboard.md", "README.md" })
            Assert.False(LicenceFilePattern().IsMatch(name), name);
    }

    private static string Cleaned(string text) =>
        string.Join('\n', text.TrimStart('\uFEFF').Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Split('\n').Select(line => line.TrimEnd())).Trim();
}
