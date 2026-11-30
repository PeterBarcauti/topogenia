// DescribeWithoutRulesTests.cs
// The package described to the assistant carries no number of a rule (consigne 2.06, lot 2 A2-T10, carried by lot 3 T05): the frozen versions are rewritten without their numbers, the draft writes none, the export keeps them all.

using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class DescribeWithoutRulesTests
{
    /// <summary>
    /// The sample whose validated sheet of E004 cites PRET-001 in its latest version and PRET-002 in its draft: a number
    /// the assistant must never receive, by either road.
    /// </summary>
    private static SampleProject Citing()
    {
        var sample = new SampleProject();
        var sheet = sample.Records.OfType<StepSheet>().Single(found => found.StepId == sample.Steps["E004"]).Id;
        var latest = sample.Records.OfType<StepSheetVersion>().Where(version => version.SheetId == sheet).Max(version => version.VersionNumber);
        return sample.With(record => record switch
        {
            StepSheetVersion version when version.SheetId == sheet && version.VersionNumber == latest =>
                version with { ContentJson = SheetJson.Freeze(SheetJson.Thaw(version.ContentJson).Content with { RuleIds = ["PRET-001"] }) },
            StepSheet found when found.Id == sheet => found with { RuleIds = "PRET-002" },
            var other => other,
        });
    }

    private static string Described(SampleProject sample, string path) =>
        new PackageExporter().Describe(sample.Workspace()).Single(entry => entry.Path == path).Content;

    [Fact]
    public void The_description_carries_no_number_that_a_validated_version_cites()
    {
        var described = new PackageExporter().Describe(Citing().Workspace());

        Assert.All(described, entry =>
        {
            Assert.DoesNotContain("PRET-001", entry.Content, StringComparison.Ordinal);
            Assert.DoesNotContain("PRET-002", entry.Content, StringComparison.Ordinal);
            Assert.DoesNotContain("\"rules\"", entry.Content, StringComparison.Ordinal);
        });
        Assert.DoesNotContain(described, entry => entry.Path is PackageFormat.Rules or PackageFormat.Milestones);
        // The version is kept, rewritten without its numbers: the assistant still reads what the sheet said.
        Assert.Contains("filled_count", Described(Citing(), PackageFormat.Sheets), StringComparison.Ordinal);
    }

    [Fact]
    public void A_version_that_cites_no_rule_is_described_to_the_byte()
    {
        var sample = new SampleProject();
        var exported = PackageWriter.Entries(sample.Workspace(), new Dictionary<Guid, string>(), new PackageOptions(WithoutPeople: true))
            .Single(entry => entry.Path == PackageFormat.Sheets);

        Assert.Equal(System.Text.Encoding.UTF8.GetString(exported.Content), Described(sample, PackageFormat.Sheets));
    }

    [Fact]
    public void The_export_still_carries_the_numbers_of_the_versions()
    {
        var sample = Citing();
        var sheets = PackageWriter.Entries(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: false))
            .Single(entry => entry.Path == PackageFormat.Sheets);
        var text = System.Text.Encoding.UTF8.GetString(sheets.Content);

        Assert.Contains("PRET-001", text, StringComparison.Ordinal);
        Assert.Contains("PRET-002", text, StringComparison.Ordinal);
        Assert.False(new PackageOptions(WithoutPeople: false).WithoutRules);
    }
}
