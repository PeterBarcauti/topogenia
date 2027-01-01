// ActorMirrorPackageTests.cs
// The translation of an actor that only copies the one of the lane it is named after stays out of the package and of the frozen content of a milestone (3.6, lot 13): the project keeps a format the 3.5 reads, and what opens the file writes the line again; any other translation of an actor is written.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

/// <summary>
/// The actor of a sheet is filled with the name of its lane by default, and follows its translations by real lines
/// (<see cref="TranslationRules.FollowLane"/>): a project of the 3.5 whose lanes are translated takes such a line at the
/// first save of a sheet. The sample carries a rule on a sheet, which makes it a package 2.5.
/// </summary>
public sealed class ActorMirrorPackageTests
{
    private const string LaneName = "Manager";

    /// <summary>An import by the facilitator of the sample, so that the project imported has the same members.</summary>
    private static OperationContext Context(SampleProject sample) => new(sample.Alice, SampleProject.At(1000), "fr", AppSettings.Default, Guid.CreateVersion7);

    /// <summary>The sample whose sheet of the step E004 bears the name of its lane, C02, that lane translated, and the translation of the actor as given.</summary>
    private static SampleProject Sample(TranslationSource source = TranslationSource.Manual, Func<Translation, Translation?>? actor = null, Func<StepSheet, StepSheet>? sheet = null,
        Func<Translation, Translation?>? lane = null)
    {
        var sample = new SampleProject();
        var owner = SheetOf(sample.Workspace());
        var (laneId, ofLane) = (sample.Lanes["C02"], sample.Records.OfType<Translation>().Single(line => line.ObjectId == sample.Lanes["C02"]));
        var translated = new Translation(TranslationObject.Lane, laneId, TranslationField.Name, "en", "Line manager", source, SampleProject.At(91), sample.Alice);
        sample.With(record => ReferenceEquals(record, ofLane) ? lane is null ? translated : lane(translated) ?? translated with { Language = "de" }
            : record is StepSheet found && found.Id == owner.Id ? (sheet ?? (same => same))(found with { Actor = LaneName, RuleIds = "PRET-001" })
            : record);
        var copy = new Translation(TranslationObject.Sheet, owner.Id, TranslationField.Actor, "en", "Line manager", source, SampleProject.At(92), sample.Bruno);
        if ((actor is null ? copy : actor(copy)) is { } line)
            sample.Add(line);
        return sample;
    }

    private static StepSheet SheetOf(ProjectWorkspace workspace) =>
        workspace.All<StepSheet>().Single(sheet => workspace.Step(sheet.StepId)!.Code.EndsWith("-E004", StringComparison.Ordinal));

    private static WrittenPackage Write(ProjectWorkspace workspace, SampleProject sample, bool compatible35 = false) =>
        PackageWriter.Written(workspace, sample.Logins, new PackageOptions(false) { Compatible35 = compatible35 }, new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

    /// <summary>The translations of actors the package writes, each with the code of its step.</summary>
    private static IReadOnlyList<(string Step, string Text)> Written(WrittenPackage package) =>
        [.. new PackageFiles(package.Content).Json(PackageFormat.Translations)["translations"]!.AsArray()
            .Where(node => (string?)node!["object"] == "sheet" && (string?)node["field"] == "actor").Select(node => ((string)node!["step"]!, (string)node["text"]!))];

    /// <summary>The package opened as an import opens it: rebuilt, then settled.</summary>
    private static ProjectWorkspace Imported(byte[] package, SampleProject sample)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var context = Context(sample);
        var rebuilt = importer.Rebuild(read, new ImportPlan(context, read.ProjectCode, login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        var workspace = new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. sample.Records.OfType<AppUser>()]);
        ImportedProjects.Settle(workspace, context);
        return workspace;
    }

    private static (string Text, TranslationSource Source, bool Stale)? ActorOf(ProjectWorkspace workspace, StepSheet sheet) =>
        TranslationRules.Of(workspace, TranslationObject.Sheet, sheet.Id, TranslationField.Actor).TryGetValue("en", out var line) ? (line.Text, line.Source, line.Stale) : null;

    [Theory]
    [InlineData(TranslationSource.Manual)]
    [InlineData(TranslationSource.Auto)]
    public void A_project_whose_only_translation_of_an_actor_copies_its_lane_is_a_package_the_3_5_reads_and_the_actor_comes_back_translated(TranslationSource source)
    {
        var sample = Sample(source);

        var written = Write(sample.Workspace(), sample);

        Assert.Equal(PackageFormat.VersionWithoutNotes, written.FormatVersion);
        Assert.Empty(Written(written));
        Assert.Equal(PackageLeftOut.None, written.LeftOut);
        // Nothing is lost by the export the 3.5 reads either: it leaves no translation out, since the opening gives this one back.
        Assert.Equal(PackageLeftOut.None, Write(sample.Workspace(), sample, compatible35: true).LeftOut);
        var again = Imported(written.Content, sample);
        Assert.Equal(("Line manager", source, false), ActorOf(again, SheetOf(again)));
        // Exported in its turn, the project gives the same content.
        Assert.Equal(written.ContentSha256, Write(again, sample).ContentSha256);
    }

    /// <summary>A line that says more than the copy the opening writes again: another text, another source, a mark « to review », a lane that gives none.</summary>
    [Theory]
    [InlineData("text")]
    [InlineData("source")]
    [InlineData("stale")]
    [InlineData("lane stale")]
    [InlineData("lane without it")]
    [InlineData("actor")]
    [InlineData("language")]
    public void A_translation_of_an_actor_that_is_not_the_copy_of_its_lane_is_written_and_makes_the_package_a_2_6(string what)
    {
        var sample = what switch
        {
            "text" => Sample(actor: copy => copy with { Text = "Supervisor" }),
            "source" => Sample(actor: copy => copy with { Source = TranslationSource.Auto }),
            "stale" => Sample(actor: copy => copy with { Stale = true }),
            "lane stale" => Sample(lane: line => line with { Stale = true }),
            "lane without it" => Sample(lane: _ => null),
            "actor" => Sample(sheet: sheet => sheet with { Actor = "manager" }),
            _ => Sample(sheet: sheet => sheet with { SourceLanguage = "de" }),
        };

        var written = Write(sample.Workspace(), sample);

        Assert.Equal(PackageFormat.VersionWithoutLinks, written.FormatVersion);
        Assert.Equal([("CONGES-E004", what == "text" ? "Supervisor" : "Line manager")], Written(written));
        Assert.Equal(1, Write(sample.Workspace(), sample, compatible35: true).LeftOut.Translations);
    }

    /// <summary>The remainder of a dissolved step comes back on the first lane of its map, where nothing would give its actor the translation again: its line is written, and comes back.</summary>
    [Fact]
    public void The_translation_of_the_actor_of_the_remainder_of_a_dissolved_step_is_written_even_when_it_copies_its_lane()
    {
        var sample = Sample(actor: _ => null);
        var sheet = sample.Records.OfType<StepSheet>().Single(found => found.StepId == sample.Steps["E012"]);
        var lane = sample.Records.OfType<Lane>().Single(found => found.Id == sample.Lanes["C03"]);
        var ofLane = sample.Records.OfType<Translation>().Single(line => line.ObjectId == lane.Id);
        sample.With(record => record is StepSheet found && found.Id == sheet.Id ? found with { Actor = lane.Name } : record);
        sample.Add(new Translation(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, ofLane.Language, ofLane.Text, ofLane.Source, SampleProject.At(92), sample.Bruno));

        var written = Write(sample.Workspace(), sample);

        Assert.Equal(PackageFormat.VersionWithoutLinks, written.FormatVersion);
        Assert.Equal([("CONGES-E012", ofLane.Text)], Written(written));
        var again = Imported(written.Content, sample);
        var remainder = again.All<StepSheet>().Single(found => again.Step(found.StepId)!.Code.EndsWith("-E012", StringComparison.Ordinal));
        Assert.NotNull(again.Step(remainder.StepId)!.DeletedAt);
        Assert.Equal((ofLane.Text, ofLane.Source, false), ActorOf(again, remainder));
        Assert.Equal(written.ContentSha256, Write(again, sample).ContentSha256);
    }

    /// <summary>
    /// The texts are compared as the package writes them, without the dropped characters: a base brought up from the 3.4 may
    /// hold one in the name of a lane, and the project imported, whose texts are clean, exports the same content.
    /// </summary>
    [Fact]
    public void A_dropped_character_in_the_name_of_the_lane_does_not_tell_the_actor_from_it()
    {
        var sample = Sample();
        sample.With(record => record is Lane lane && lane.Id == sample.Lanes["C02"] ? lane with { Name = EnrichedProject.Dropped + lane.Name } : record);

        var written = Write(sample.Workspace(), sample);

        var again = Imported(written.Content, sample);
        Assert.Equal(("Line manager", TranslationSource.Manual, false), ActorOf(again, SheetOf(again)));
        Assert.Equal(written.ContentSha256, Write(again, sample).ContentSha256);
    }

    /// <summary>A milestone is frozen by the same entries: its content stays a 2.5, and thawed it holds the translation of the actor.</summary>
    [Fact]
    public void A_milestone_of_that_project_is_frozen_in_2_5_and_thawed_with_the_translation_of_the_actor()
    {
        var sample = Sample();
        IFrozenContents format = new FrozenContentFormat();

        var content = format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));

        Assert.Equal(PackageFormat.VersionWithoutNotes, content.FormatVersion);
        var texts = JsonNode.Parse(content.Documents.Single(document => document.Path == PackageFormat.Translations).Content)!["translations"]!.AsArray();
        Assert.DoesNotContain(texts, node => (string?)node!["object"] == "sheet");
        var thawed = format.Thaw(content, format.Mark(content), Context(sample)).Workspace;
        Assert.Equal(("Line manager", TranslationSource.Manual, false), ActorOf(thawed, SheetOf(thawed)));
    }
}
