// LiveText26Tests.cs
// The removal of the dropped characters from the live texts the format 2.6 adds (lot 13, constat M1 of the review): the field of a refusal named as the core names it, the orders made on texts kept once the texts are cleaned, a name of tool made a duplicate refused.

using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class LiveText26Tests
{
    private const string Rlo = "‮";

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000fc");

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"26200000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static WrittenPackage Write(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, string> logins, IReadOnlyDictionary<string, byte[]> contents, int minutes = 500) =>
        PackageWriter.Written(workspace, logins, new PackageOptions(false) { AttachmentContents = contents }, new PackageStamp(SampleProject.At(minutes), "EXEMPLE\\alice"), PackageLimits.Default);

    private static WrittenPackage Write(ReopeningProject project) => Write(project.Sample.Workspace(), project.Sample.Logins, project.Contents);

    private static DomainException Refused(ReopeningProject project) => Assert.Throws<DomainException>(() => Write(project));

    private static ReopeningProject Changed(Func<ReopeningProject, IRecord, IRecord> change)
    {
        var project = new ReopeningProject();
        project.Sample.With(record => change(project, record));
        return project;
    }

    /// <summary>The package written, imported, then written again from what the import rebuilt.</summary>
    private static WrittenPackage WrittenAgain(ReopeningProject project, WrittenPackage first)
    {
        var importer = new PackageImporter();
        var read = importer.Read(first.Content);
        var users = project.Sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), read.ProjectCode,
            login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, WithMembers: true));
        var workspace = new ProjectWorkspace(((Project)rebuilt.Records[0]).Id, [.. rebuilt.Records, .. project.Sample.Records.OfType<AppUser>()]);
        return Write(workspace, project.Sample.Logins, read.AttachmentContents, minutes: 900);
    }

    private static void AssertSameEntries(WrittenPackage first, WrittenPackage second)
    {
        var files = new PackageFiles(first.Content);
        var again = new PackageFiles(second.Content);
        foreach (var path in files.Paths.Where(path => path != PackageFormat.Manifest))
            Assert.Equal(files.Text(path), again.Text(path));
        Assert.Equal(first.ContentSha256, second.ContentSha256);
    }

    private static List<string?> Texts(WrittenPackage package, string path, string array, string key) =>
        [.. new PackageFiles(package.Content).Json(path)[array]!.AsArray().Select(node => (string?)node![key])];

    [Fact]
    public void A_text_of_the_2_6_emptied_or_showing_a_tag_refuses_with_its_field_named_as_the_core_names_it()
    {
        var note = Refused(Changed((project, record) => record is MapNote found && found.Id == project.MapNote.Id ? found with { Text = Rlo } : record));
        Assert.Equal((ErrorCodes.RequiredField, (object?)"note.text"), (note.Code, note.Details["field"]));
        var tagged = Refused(Changed((project, record) => record is MapNote found && found.Id == project.StepNote.Id ? found with { Text = "<" + Rlo + "b>Valider" } : record));
        Assert.Equal((ErrorCodes.HtmlForbidden, (object?)"note.text"), (tagged.Code, tagged.Details["field"]));
        var attachment = Refused(Changed((_, record) => record is MapAttachment { Name: "schema.png" } found ? found with { Name = "<" + Rlo + "b>.png" } : record));
        Assert.Equal((ErrorCodes.HtmlForbidden, (object?)"attachment.name"), (attachment.Code, attachment.Details["field"]));
        var tool = Refused(Changed((_, record) => record is ProjectTool { Name: "Formulaire" } found ? found with { Name = "<" + Rlo + "b>Formulaire" } : record));
        Assert.Equal((ErrorCodes.HtmlForbidden, (object?)"tool.name"), (tool.Code, tool.Details["field"]));
        var deposit = Refused(Changed((_, record) => record is StepSheetVersionTranslation found ? found with { Text = "<" + Rlo + "b>Grant" } : record));
        Assert.Equal((ErrorCodes.HtmlForbidden, (object?)"sheet.versions.translations.text"), (deposit.Code, deposit.Details["field"]));
    }

    [Fact]
    public void Notes_that_only_their_text_orders_are_written_in_the_order_of_their_cleaned_texts_and_come_back_the_same()
    {
        var project = new ReopeningProject();
        // Same anchor, same rank, same date: the text alone decides. As entered, "Beta" is before the character then "Alpha".
        var beta = project.SecondStepNote with { Id = Guid.Parse("26300000-0000-0000-0000-000000000001"), Text = "Beta", SortOrder = 7 };
        var alpha = beta with { Id = Guid.Parse("26300000-0000-0000-0000-000000000002"), Text = Rlo + "Alpha" };
        project.Sample.Add(beta).Add(alpha);
        // Each translated, so that the file gives each its local identifier.
        foreach (var (note, text) in new[] { (beta, "Beta in English"), (alpha, "Alpha in English") })
            project.Sample.Add(new Translation(TranslationObject.Note, note.Id, TranslationField.Text, "en", text, TranslationSource.Manual, SampleProject.At(80), project.Sample.Alice));

        var first = Write(project);

        var texts = Texts(first, PackageFormat.Notes, "notes", "text");
        Assert.DoesNotContain(texts, text => text!.Contains(Rlo, StringComparison.Ordinal));
        Assert.Equal(texts.IndexOf("Alpha") + 1, texts.IndexOf("Beta"));
        AssertSameEntries(first, WrittenAgain(project, first));
    }

    [Fact]
    public void Headers_and_names_of_tools_that_their_text_orders_keep_their_order_once_cleaned()
    {
        var project = new ReopeningProject();
        var header = project.Sample.Records.OfType<MapAttachment>().Single(found => found.Name == "schema.png");
        project.Sample.Add(header with { Id = Guid.Parse("26300000-0000-0000-0000-000000000003"), Name = Rlo + "a-premier.png" });
        project.Sample.Add(header with { Id = Guid.Parse("26300000-0000-0000-0000-000000000004"), Name = "z-dernier.png" });
        var agenda = project.Tool with { Id = Guid.Parse("26300000-0000-0000-0000-000000000005"), Name = Rlo + "Agenda" };
        project.Sample.Add(agenda);
        project.Sample.Add(new Translation(TranslationObject.Tool, agenda.Id, TranslationField.Name, "en", "Calendar", TranslationSource.Manual, SampleProject.At(81), project.Sample.Alice));

        var first = Write(project);

        Assert.Equal(["Agenda", "Formulaire", "Messagerie"], new PackageFiles(first.Content).Json(PackageFormat.Project)["project"]!["tools"]!.AsArray().Select(node => (string?)node!["name"]));
        var translated = new PackageFiles(first.Content).Json(PackageFormat.Translations)["translations"]!.AsArray()
            .Where(node => node!["tool"] is not null).Select(node => (string?)node!["tool"]);
        Assert.Equal(["Agenda", "Messagerie"], translated);
        Assert.DoesNotContain(Texts(first, PackageFormat.Attachments, "attachments", "name"), name => name!.Contains(Rlo, StringComparison.Ordinal));
        AssertSameEntries(first, WrittenAgain(project, first));
    }

    /// <summary>The same name is the same whatever its case, as the core holds the names of the tools of a project: a package written is always read again.</summary>
    [Theory]
    [InlineData("Messagerie")]
    [InlineData("messagerie")]
    [InlineData("MESSAGERIE")]
    public void Two_names_of_tools_the_cleaning_makes_the_same_refuse_the_export_and_name_the_field(string name)
    {
        var project = new ReopeningProject();
        project.Sample.Add(project.Tool with { Id = Guid.Parse("26300000-0000-0000-0000-000000000006"), Name = Rlo + name });

        var refusal = Refused(project);

        Assert.Equal((ErrorCodes.InvalidValue, (object?)"tool.name"), (refusal.Code, refusal.Details["field"]));
    }

    /// <summary>The same by the comparison of the core, which finds a name by it: an accent written in one character or in two is one name.</summary>
    [Fact]
    public void Two_names_of_tools_the_cleaning_leaves_and_the_core_takes_for_one_refuse_the_export_and_name_the_field()
    {
        var project = new ReopeningProject();
        project.Sample.Add(project.Tool with { Id = Guid.Parse("26300000-0000-0000-0000-000000000007"), Name = "Relev\u00E9" });
        project.Sample.Add(project.Tool with { Id = Guid.Parse("26300000-0000-0000-0000-000000000008"), Name = Rlo + "releve\u0301" });

        var refusal = Refused(project);

        Assert.Equal((ErrorCodes.InvalidValue, (object?)"tool.name"), (refusal.Code, refusal.Details["field"]));
    }
}
