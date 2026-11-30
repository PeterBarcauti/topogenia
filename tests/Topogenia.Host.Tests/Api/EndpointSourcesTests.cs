// EndpointSourcesTests.cs
// The HTTP entry points name no namespace of the domain in their sources (F-150): a constant of the domain is copied into the IL, out of reach of the rule on the types, so the directives are read in the text; the warning of a cut copy comes from PmapApi.

using System.Text.RegularExpressions;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

public sealed partial class EndpointSourcesTests
{
    /// <summary>A directive or a qualified name of the domain: `using Topogenia.Domain…`, `using static …`, an alias, `global::`.</summary>
    [GeneratedRegex(@"^[ \t]*(global[ \t]+)?using[ \t]+(static[ \t]+)?(\w+[ \t]*=[ \t]*)?(global::)?Topogenia\.Domain\b|global::Topogenia\.Domain\b", RegexOptions.Multiline)]
    private static partial Regex DomainName();

    /// <summary>The places of a source that name the domain, as `file:line`.</summary>
    private static List<string> DomainNames(string text, string file) =>
        [.. DomainName().Matches(text).Select(match => $"{file}:{text[..match.Index].Count(character => character == '\n') + 1}")];

    [Fact]
    public void No_source_of_the_entry_points_names_the_domain()
    {
        var folder = RepositoryPaths.Of("src", "Topogenia.Host", "Endpoints");
        var files = Directory.GetFiles(folder, "*.cs", SearchOption.AllDirectories).Order(StringComparer.Ordinal).ToList();
        Assert.True(files.Count >= 5, $"{files.Count} sources under {folder}");
        Assert.Empty(files.SelectMany(file => DomainNames(File.ReadAllText(file).ReplaceLineEndings("\n"), Path.GetFileName(file))));
    }

    [Fact]
    public void The_detector_sees_every_form_of_a_directive_of_the_domain_and_lets_the_others_pass()
    {
        const string named = "using Topogenia.Domain.Errors;\n  using static Topogenia.Domain.Errors.WarningCodes;\nusing Codes = Topogenia.Domain.Errors.ErrorCodes;\n"
            + "global using Topogenia.Domain;\nvar a = global::Topogenia.Domain.Errors.WarningCodes.PmapDepthTruncated;\n";
        Assert.Equal(["x.cs:1", "x.cs:2", "x.cs:3", "x.cs:4", "x.cs:5"], DomainNames(named, "x.cs"));
        Assert.Empty(DomainNames("using Topogenia.Host.Api.Exchange;\nusing Topogenia.DomainTools;\n// using Topogenia.Domain in a sentence\n", "y.cs"));
    }

    [Fact]
    public void The_warning_of_a_copy_cut_at_the_depth_limit_is_the_code_of_the_domain_exposed_by_the_routes_of_the_pmap()
    {
        Assert.Equal("PMAP_PROFONDEUR_COUPEE", PmapApi.DepthTruncatedWarning);
        Assert.Equal(global::Topogenia.Domain.Errors.WarningCodes.PmapDepthTruncated, PmapApi.DepthTruncatedWarning);
    }
}
