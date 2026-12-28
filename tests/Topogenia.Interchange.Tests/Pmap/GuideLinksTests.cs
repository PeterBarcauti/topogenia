// GuideLinksTests.cs
// Every relative link of a guide embedded in the assistant leads to a file of the repository (F-303).

using System.Text.RegularExpressions;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed partial class GuideLinksTests
{
    /// <summary>A fenced block of a guide: nothing in it is a link (same rule as the documentation build).</summary>
    [GeneratedRegex("^(?:```|~~~)[^\n]*\n.*?^(?:```|~~~)[ \t]*$", RegexOptions.Singleline | RegexOptions.Multiline)]
    private static partial Regex Fenced();

    [GeneratedRegex(@"\[[^\]\n]+\]\((?<target>[^)\s#]+)(?:#[^)\s]*)?\)")]
    private static partial Regex Link();

    private static readonly string[] EmbeddedFolders = ["Instructions", "Formats"];

    private static IEnumerable<string> Guides() => EmbeddedFolders.SelectMany(folder =>
        Directory.GetFiles(Path.Combine(RepositoryRoot.Path, "src", "Topogenia.Assistant", folder), "*.md"));

    [Fact]
    public void Every_relative_link_of_an_embedded_guide_leads_to_a_file_of_the_repository()
    {
        var guides = Guides().ToList();
        Assert.NotEmpty(guides);
        var broken = new List<string>();
        var checkedLinks = 0;
        foreach (var guide in guides)
        {
            var prose = Fenced().Replace(File.ReadAllText(guide).ReplaceLineEndings("\n"), string.Empty);
            foreach (Match link in Link().Matches(prose))
            {
                var target = link.Groups["target"].Value;
                if (Regex.IsMatch(target, "^[a-z][a-z0-9+.-]*:", RegexOptions.IgnoreCase))
                    continue;
                checkedLinks++;
                var resolved = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(guide)!, target));
                if (!File.Exists(resolved))
                    broken.Add($"{Path.GetFileName(guide)}: {target}");
            }
        }
        Assert.True(checkedLinks > 0, "No relative link was found: the check reads nothing.");
        Assert.True(broken.Count == 0, "Links that lead to no file: " + string.Join(", ", broken));
    }
}
