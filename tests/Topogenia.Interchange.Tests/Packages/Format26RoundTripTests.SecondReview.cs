// Format26RoundTripTests.SecondReview.cs
// The defects the second review of the critical path named on the package 2.6 (lot 13), each replayed here: documents that nothing but their address tells apart, the translations of the remainder of a dissolved step, a deposited text longer than a field of a sheet.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format26RoundTripTests
{
    private static Translation English(TranslationObject type, Guid id, TranslationField field, string text, ReopeningProject project) =>
        new(type, id, field, "en", text, TranslationSource.Manual, SampleProject.At(95), project.Sample.Alice);

    /// <summary>
    /// M-PAQ-4: two documents of the same step, the same instant and the same name, told apart by their address only, each
    /// translated its own way. The file is the same whatever the order of the records and whatever their identifiers.
    /// </summary>
    [Fact]
    public void Documents_of_the_same_name_keep_their_own_translation_whatever_the_order_and_the_identifiers_of_the_base()
    {
        var project = new ReopeningProject();
        var model = project.Document;
        // The identifiers are set so that their order is the reverse of the order of the addresses.
        var first = model with { Id = Guid.Parse("26500000-0000-0000-0000-0000000000ff"), Name = "Bordereau", Location = "https://exemple.test/a", LocationType = LocationType.Url };
        var second = model with { Id = Guid.Parse("26500000-0000-0000-0000-000000000001"), Name = "Bordereau", Location = "https://exemple.test/b", LocationType = LocationType.Url };
        project.Sample.Add(first).Add(second);
        project.Sample.Add(English(TranslationObject.Document, first.Id, TranslationField.Name, "Slip of the address a", project));
        project.Sample.Add(English(TranslationObject.Document, second.Id, TranslationField.Name, "Slip of the address b", project));

        var written = Write(project);
        var shuffled = Write(project.Sample.ShuffledWorkspace(), project.Sample.Logins, Options(project));

        Assert.Equal(written.ContentSha256, shuffled.ContentSha256);
        var (again, contents) = Imported(written.Content, project.Sample);
        var back = Write(again, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = contents }, minutes: 900);
        var (files, others) = (new PackageFiles(written.Content), new PackageFiles(back.Content));
        foreach (var path in files.Paths.Where(path => path.EndsWith(".json", StringComparison.Ordinal) && path != PackageFormat.Manifest))
            Assert.Equal(files.Text(path), others.Text(path));
        Assert.Equal(written.ContentSha256, back.ContentSha256);
        // Each document came back with its own translation.
        foreach (var (address, text) in new[] { ("https://exemple.test/a", "Slip of the address a"), ("https://exemple.test/b", "Slip of the address b") })
        {
            var document = Assert.Single(again.All<Document>(), found => found.Location == address);
            Assert.Equal(text, Assert.Single(again.All<Translation>(), found => found.ObjectType == TranslationObject.Document && found.ObjectId == document.Id).Text);
        }
    }

    /// <summary>
    /// M-PAQ-5: the remainder of a step dissolved in an open frame (its sheet, its document, its pain point) is exported;
    /// its translations go with it.
    /// </summary>
    [Fact]
    public void The_translations_of_the_remainder_of_a_dissolved_step_are_carried()
    {
        var project = new ReopeningProject();
        var sample = project.Sample;
        var dissolved = sample.Records.OfType<Step>().Single(step => step.Code.EndsWith("E012", StringComparison.Ordinal));
        Assert.NotNull(dissolved.DeletedAt);
        var sheet = sample.Records.OfType<StepSheet>().Single(found => found.StepId == dissolved.Id);
        var document = sample.Records.OfType<Document>().First(found => found.StepId == dissolved.Id);
        var painPoint = sample.Records.OfType<PainPoint>().First(found => found.StepId == dissolved.Id);
        sample.With(record => record is StepSheet found && found.Id == sheet.Id ? found with { Actor = "Comptable" } : record);
        sample.Add(English(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "Accountant", project));
        sample.Add(English(TranslationObject.Document, document.Id, TranslationField.Name, "Statement of the balances", project));
        sample.Add(English(TranslationObject.PainPoint, painPoint.Id, TranslationField.Description, "The balance is read twice", project));

        var written = Write(project);

        Assert.Equal(PackageLeftOut.None, written.LeftOut);
        var texts = new PackageFiles(written.Content).Json(PackageFormat.Translations)["translations"]!.AsArray().Select(node => (string?)node!["text"]).ToList();
        Assert.Contains("Accountant", texts);
        Assert.Contains("Statement of the balances", texts);
        Assert.Contains("The balance is read twice", texts);
        // And the export the 3.5 reads counts them among what it leaves out, as the others.
        Assert.Equal(13, Write(project, compatible35: true).LeftOut!.Translations);
    }

    /// <summary>
    /// M-PAQ-6: the tools of a validated version are deposited as one text, longer than a field of a sheet may be; the
    /// package the writer makes of it is read again.
    /// </summary>
    [Fact]
    public void A_deposited_text_of_tools_longer_than_a_field_of_a_sheet_is_written_and_read_again()
    {
        var project = new ReopeningProject();
        var tools = string.Join(", ", Enumerable.Range(0, 200).Select(n => "Outil " + n.ToString("D4", System.Globalization.CultureInfo.InvariantCulture) + " " + new string('x', 290)));
        Assert.InRange(tools.Length, 30_001, 604_000);
        project.Sample.Add(new StepSheetVersionTranslation(project.Version.Id, TranslationField.Tools, StepSheetVersionTranslation.NoOperation, "en", tools, TranslationSource.Manual, false));

        var written = Write(project);

        var (again, _) = Imported(written.Content, project.Sample);
        Assert.Contains(again.All<StepSheetVersionTranslation>(), deposit => deposit.Field == TranslationField.Tools && deposit.Text == tools);
    }
}
