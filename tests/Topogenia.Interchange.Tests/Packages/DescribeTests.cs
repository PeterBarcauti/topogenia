// DescribeTests.cs
// What the assistant receives of a package (consigne 2.06, P0-S1, ADR 128 point 5): neither the rule set, nor a text or a number of a rule, nor a milestone, while the export of the same project carries them.

using System.Text;
using System.Text.Json;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class DescribeTests
{
    private const string Title = "Prêt d'une oeuvre sous constat";

    private const string RuleText = "Toute sortie d'une oeuvre demande un constat d'état signé.";

    private const string MilestoneName = "Avant l'atelier de novembre";

    private static readonly string MilestoneHash = new('a', 64);

    private static RuleText Text(string language, string text) => new([new RuleTextEntry(language, text)]);

    /// <summary>
    /// The sample with a rule set of one rule, PRET-001; the validated sheet of E004 cites it in its latest version and its
    /// draft cites PRET-002; and a milestone of the project, kept by its header.
    /// </summary>
    private static SampleProject Ruled()
    {
        var sample = new SampleProject();
        var sheet = sample.Records.OfType<StepSheet>().Single(found => found.StepId == sample.Steps["E004"]).Id;
        var latest = sample.Records.OfType<StepSheetVersion>().Where(version => version.SheetId == sheet).Max(version => version.VersionNumber);
        sample = sample.With(record => record switch
        {
            StepSheetVersion version when version.SheetId == sheet && version.VersionNumber == latest =>
                version with { ContentJson = SheetJson.Freeze(SheetJson.Thaw(version.ContentJson).Content with { RuleIds = ["PRET-001"] }) },
            StepSheet found when found.Id == sheet => found with { RuleIds = "PRET-002" },
            var other => other,
        });
        sample.Add(new RuleSet(sample.Project, SampleProject.At(200), sample.Alice) { DefaultLanguage = "fr", SourceName = "regles-musee.json" });
        sample.Add(new Rule(sample.Project, "PRET-001", Text("fr", Title), Text("fr", RuleText), RuleStatus.Approved));
        sample.Add(new Milestone(Guid.Parse("00000000-0000-0000-0000-00000000a001"), sample.Project, MilestoneName, "Une note du jalon",
            MilestoneKind.Milestone, MilestoneHash, 1000, SampleProject.At(210), sample.Alice, null, null, 1));
        return sample;
    }

    private static IReadOnlyList<PackageText> Described(SampleProject sample) => new PackageExporter().Describe(sample.Workspace());

    [Fact]
    public void Describe_carries_no_rule_text_number_nor_milestone()
    {
        var sample = Ruled();
        // The export of the same project carries the rule set and the numbers: what the description leaves out is there.
        var exported = PackageWriter.Entries(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: true));
        Assert.Contains(exported, entry => entry.Path == PackageFormat.Rules && Encoding.UTF8.GetString(entry.Content).Contains("PRET-001", StringComparison.Ordinal));

        var described = Described(sample);

        Assert.DoesNotContain(described, entry => entry.Path is PackageFormat.Rules or PackageFormat.Milestones or PackageFormat.Translations);
        Assert.All(described, entry =>
        {
            foreach (var secret in new[] { "PRET-001", "PRET-002", Title, RuleText, "regles-musee.json", MilestoneName, MilestoneHash, "\"rules\"", "milestones" })
                Assert.DoesNotContain(secret, entry.Content, StringComparison.Ordinal);
        });
        Assert.Equal([PackageFormat.Project, PackageFormat.Maps, PackageFormat.Sheets, PackageFormat.Documents, PackageFormat.PainPoints],
            described.Select(entry => entry.Path));
    }

    [Fact]
    public void A_frozen_version_given_to_the_assistant_has_no_rules_key()
    {
        var sample = Ruled();
        var frozen = sample.Records.OfType<StepSheetVersion>().Single(version => version.ContentJson.Contains("PRET-001", StringComparison.Ordinal)).ContentJson;

        using var sheets = JsonDocument.Parse(Described(sample).Single(entry => entry.Path == PackageFormat.Sheets).Content);
        var contents = sheets.RootElement.GetProperty("sheets").EnumerateArray()
            .SelectMany(sheet => sheet.GetProperty("versions").EnumerateArray()).Select(version => version.GetProperty("content").GetString()!).ToList();

        Assert.NotEmpty(contents);
        Assert.All(contents, content =>
        {
            using var form = JsonDocument.Parse(content);
            Assert.False(form.RootElement.TryGetProperty("rules", out _), content);
        });
        Assert.Contains(SheetJson.WithoutRules(frozen), contents);
        Assert.DoesNotContain(frozen, contents);
    }
}
