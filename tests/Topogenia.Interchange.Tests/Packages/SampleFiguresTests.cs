// SampleFiguresTests.cs
// The lesson of the sample of the leave request read on the core (lot 14, K6): ten minutes of work for a case and more than four working days of lead time, the validation done at each case in both its readings, the shipped samples admitted by the import.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

/// <summary>
/// The sample says short work and a long lead time: as the panel « Analysis » of its facilitator reads it on the core, a
/// case holds ten minutes of work (its work and its waste, the parts of the lead time) for more than four working days of
/// lead time. The step that validates the request is done at each case, in its draft and in its validated version, so
/// that the work of a case counts it once, and its bounds frame its duration in both readings. The shipped samples pass
/// what the application checks before it writes an imported project.
/// </summary>
public sealed class SampleFiguresTests
{
    /// <summary>The languages of the samples, each with its shipped package (<see cref="SampleProjectLanguages"/>).</summary>
    public static TheoryData<string> Languages => [.. SampleProjectLanguages.All.Select(row => row.Language)];

    /// <summary>The languages of the samples configured, so that a sample in any of them is admitted with its translations.</summary>
    private static readonly LanguageSettings Settings =
        new([.. SampleProjectLanguages.All.Select(row => row.Language)], "fr", SampleProjectLanguages.All.ToDictionary(row => row.Language, _ => "-"));

    [Theory]
    [MemberData(nameof(Languages))]
    public void A_case_of_the_sample_holds_ten_minutes_of_work_for_more_than_four_working_days_of_lead_time(string language)
    {
        var sample = new SampleProject(language: language);
        var workspace = sample.Workspace();

        var stream = ValueStream.Compute(workspace, workspace.RootMap.Id, step => StreamFacts.Of(workspace, step, MemberRole.Facilitator, sample.Alice));

        var lead = Assert.IsType<LeadParts>(stream.Analysis.Lead);
        Assert.Equal(10d, (lead.WorkHours + lead.WasteWorkHours) * 60d, 9);
        Assert.True(stream.Totals.ExpectedLeadHours / (double)stream.WorkTime.WorkdayHours > 4d);
    }

    [Fact]
    public void The_validation_of_the_request_is_done_at_each_case_in_its_draft_and_in_its_validated_version_within_its_bounds()
    {
        var sample = new SampleProject();
        var sheet = sample.Records.OfType<StepSheet>().Single(candidate => candidate.StepId == sample.Steps["E004"]);
        var version = SheetJson.Thaw(sample.Records.OfType<StepSheetVersion>().Single(candidate => candidate.SheetId == sheet.Id && candidate.VersionNumber == 2).ContentJson).Content;

        Assert.Equal((Frequency.PerCase, Frequency.PerCase), (sheet.Frequency, version.Frequency));
        Assert.InRange(sheet.DurationMinutes!.Value, sheet.DurationMinMinutes!.Value, sheet.DurationMaxMinutes!.Value);
        Assert.InRange(version.DurationMinutes!.Value, version.DurationMinMinutes!.Value, version.DurationMaxMinutes!.Value);
        // Two readings: the facilitator sees the draft, a reader the validated version, and they differ.
        Assert.NotEqual(sheet.DurationMinutes, version.DurationMinutes);
    }

    [Theory]
    [MemberData(nameof(Languages))]
    public void The_shipped_sample_passes_what_the_application_checks_before_it_writes_an_imported_project(string language)
    {
        var row = SampleProjectLanguages.Of(language);
        var importer = new PackageImporter();
        var context = new OperationContext(Guid.Parse("00000000-0000-0000-0000-0000000000f6"), SampleProject.At(1000), "fr", AppSettings.Default);
        var package = File.ReadAllBytes(Path.Combine(RepositoryRoot.Path, "samples", row.Package + PackageFormat.Extension));
        var records = importer.Build(importer.Read(package), new ImportPlan(context, row.Code, _ => null, false));
        var workspace = new ProjectWorkspace(((Project)records[0]).Id, records);
        ImportedRecords.IgnoreTranslations(workspace, Settings);

        Assert.Empty(ImportedRecords.Violations(workspace, Settings));
        Assert.Empty(ImportedProjects.Violations(workspace));
    }
}
