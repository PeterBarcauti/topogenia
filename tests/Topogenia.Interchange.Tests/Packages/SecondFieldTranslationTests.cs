// SecondFieldTranslationTests.cs
// A translation of a field that is not the field by default of its type (lot 13, key by field) is carried by the package 2.6 and by the frozen content 2.6 of a milestone; the export compatible with the 3.5 leaves it out and counts it.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class SecondFieldTranslationTests
{
    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f8");

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"13000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    /// <summary>The sample whose description has a manual English translation, beside the translation of its name.</summary>
    private static SampleProject WithDescriptionTranslated()
    {
        var sample = new SampleProject();
        return sample.Add(new Translation(TranslationObject.Project, sample.Project, TranslationField.Description, "en",
            "From the need of the employee to the record in the payroll.", TranslationSource.Manual, SampleProject.At(95), sample.Alice));
    }

    /// <summary>The translations of the project, by field.</summary>
    private static IReadOnlyList<TranslationField> FieldsOfTheProject(ProjectWorkspace workspace) =>
        [.. workspace.All<Translation>().Where(translation => translation.ObjectType == TranslationObject.Project).Select(translation => translation.Field)];

    private static WrittenPackage Written(SampleProject sample, bool compatible35) =>
        PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: false) { Compatible35 = compatible35 },
            new PackageStamp(SampleProject.At(500), null), PackageLimits.Default);

    private static ProjectWorkspace Rebuilt(SampleProject sample, WrittenPackage written)
    {
        var importer = new PackageImporter();
        var read = importer.Read(written.Content);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        return new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. sample.Records.OfType<AppUser>()]);
    }

    [Fact]
    public void A_package_of_a_project_whose_description_is_translated_carries_it_in_2_6()
    {
        var sample = WithDescriptionTranslated();

        var written = Written(sample, compatible35: false);

        // The format 2.6 carries the translation of every translated field: nothing is left out, and the version says it.
        Assert.Equal((0, PackageLeftOut.None, PackageFormat.VersionWithoutLinks), (written.LeftOutTranslations, written.LeftOut, written.FormatVersion));
        var workspace = Rebuilt(sample, written);
        Assert.Equal([TranslationField.Name, TranslationField.Description], FieldsOfTheProject(workspace).Order());
        var description = workspace.All<Translation>().Single(translation => translation.Field == TranslationField.Description);
        Assert.Equal(("en", "From the need of the employee to the record in the payroll.", TranslationSource.Manual, workspace.ProjectId),
            (description.Language, description.Text, description.Source, description.ObjectId));
        Assert.Empty(ImportedProjects.Violations(workspace));
    }

    [Fact]
    public void The_core_admits_the_project_such_a_package_rebuilds()
    {
        var sample = WithDescriptionTranslated();

        var workspace = Rebuilt(sample, Written(sample, compatible35: false));

        Assert.Empty(ImportedRecords.Violations(workspace, Languages));
        Assert.Empty(ImportedProjects.Violations(workspace));
    }

    [Fact]
    public void A_package_compatible_with_the_3_5_leaves_the_description_out_counts_it_and_is_admitted_again()
    {
        var sample = WithDescriptionTranslated();

        var written = Written(sample, compatible35: true);

        // The translation left out is counted, for the message of the export, and the package stays one the 3.5 reads.
        Assert.Equal((1, 1, 1), (written.LeftOutTranslations, written.LeftOut.Translations, written.LeftOut.Total));
        Assert.True(Version.Parse(written.FormatVersion!) <= Version.Parse(PackageFormat.VersionWithoutNotes), written.FormatVersion);
        var workspace = Rebuilt(sample, written);
        Assert.Empty(ImportedRecords.Violations(workspace, Languages));
        Assert.Empty(ImportedProjects.Violations(workspace));
        // The name keeps its translation; the description stays in the source project only.
        Assert.Equal([TranslationField.Name], FieldsOfTheProject(workspace));
    }

    [Fact]
    public void A_package_without_a_translation_the_format_cannot_carry_counts_none_left_out()
    {
        var sample = new SampleProject();

        var written = PackageWriter.Written(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: true), new PackageStamp(SampleProject.At(500), null),
            PackageLimits.Default);

        Assert.Equal(0, written.LeftOutTranslations);
    }

    [Fact]
    public void A_milestone_set_on_such_a_project_is_frozen_in_2_6_with_the_description()
    {
        var sample = WithDescriptionTranslated();

        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));

        Assert.Equal(PackageFormat.VersionWithoutLinks, content.FormatVersion);
        Assert.Contains("From the need of the employee", content.Documents.Single(document => document.Path == PackageFormat.Translations).Content, StringComparison.Ordinal);
        // The content read as a package, the path of the export of a milestone, is read.
        Assert.Equal("CONGES", Format.Read(content, Format.Mark(content)).ProjectCode);
        // The same project without that translation freezes a content the 3.5 reads.
        Assert.Equal(PackageFormat.VersionWithoutNotes, Format.Freeze(new FreezeRequest(new SampleProject().Workspace(), [], [], [])).FormatVersion);
    }

    [Fact]
    public void A_milestone_set_on_such_a_project_opens_again()
    {
        var sample = WithDescriptionTranslated();

        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));
        var thawed = Format.Thaw(content, Format.Mark(content), Context());

        Assert.Equal("CONGES", thawed.Workspace.Project.Code);
        Assert.Equal([TranslationField.Name, TranslationField.Description], FieldsOfTheProject(thawed.Workspace).Order());
        Assert.Equal("CONGES", Format.Read(content, Format.Mark(content)).ProjectCode);
    }
}
