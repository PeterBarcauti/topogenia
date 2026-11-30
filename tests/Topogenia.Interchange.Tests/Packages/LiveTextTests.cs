// LiveTextTests.cs
// The removal of the dropped characters from the live texts of a package (3.5, lot 3, T06, consignes 3.01 to 3.03): in every version written, at the conversion of a 2.4, never in a frozen version nor a login, the field named as the core names it.

using System.Reflection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class LiveTextTests
{
    private const string Rlo = "‮";

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f6");

    /// <summary>
    /// The strings of a record that are not live texts: codes, languages, logins, the frozen form of a version, the numbers
    /// of the rules, the colour of a lane, the key of a translation, the fingerprint of a summary, what the log keeps.
    /// </summary>
    private static readonly HashSet<string> NotLive = new(StringComparer.Ordinal)
    {
        "Code", "SourceLanguage", "Language", "Login", "LoginNormalized", "Email", "ContentJson", "RuleIds", "Color", "Fingerprint",
        "Kind", "ForwardJson", "InverseJson", "TouchedJson",
    };

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"26000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static byte[] Written(SampleProject sample, bool withoutPeople = false) =>
        PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(withoutPeople), new PackageStamp(SampleProject.At(500), null));

    /// <summary>Every string property of the record that is a live text receives the character at its head, by reflection.</summary>
    private static IRecord Poisoned(IRecord record)
    {
        var copy = (IRecord)record.GetType().GetMethod("<Clone>$")!.Invoke(record, null)!;
        foreach (var property in record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (property.PropertyType == typeof(string) && property.CanWrite && !NotLive.Contains(property.Name)
                && property.GetValue(copy) is string text)
                property.SetValue(copy, Rlo + text);
        }
        return copy;
    }

    private static SampleProject Changed(Func<IRecord, IRecord> change) => new SampleProject().With(change);

    private static DomainException Refused(SampleProject sample) => Assert.Throws<DomainException>(() => Written(sample));

    private static bool Carries(string text) =>
        text.Contains(Rlo, StringComparison.Ordinal) || text.Contains("\\u202E", StringComparison.OrdinalIgnoreCase);

    [Theory]
    [InlineData(true, false)]
    [InlineData(true, true)]
    [InlineData(false, false)]
    public void Every_text_of_an_old_base_leaves_without_a_dropped_character_in_every_version(bool valueStream, bool withoutPeople)
    {
        var sample = new SampleProject(valueStream).With(Poisoned);

        var package = new PackageFiles(Written(sample, withoutPeople));

        Assert.All(package.Paths, path => Assert.False(Carries(package.Text(path)), path));
        // The package is read again by the application that wrote it.
        Assert.Equal(sample.Prefix, new PackageImporter().Read(Written(sample, withoutPeople)).ProjectCode);
    }

    [Fact]
    public void A_frozen_version_keeps_its_characters()
    {
        var sample = new SampleProject();
        var version = sample.Records.OfType<StepSheetVersion>().First(found => found.ContentJson.StartsWith("{\"fields\":{}", StringComparison.Ordinal));
        var frozen = version.ContentJson.Replace("{\"fields\":{}", "{\"fields\":{\"actor\":{\"text\":\"" + Rlo + "Manager\"}}", StringComparison.Ordinal);
        sample.With(record => record is StepSheetVersion found && found.Id == version.Id ? found with { ContentJson = frozen } : record);

        var sheets = new PackageFiles(Written(sample)).Json(PackageFormat.Sheets)["sheets"]!.AsArray();

        var contents = sheets.SelectMany(sheet => sheet!["versions"]!.AsArray()).Select(item => item!["content"]!.GetValue<string>());
        Assert.Contains(frozen, contents);
        Assert.Contains(Rlo, frozen, StringComparison.Ordinal);
    }

    [Fact]
    public void A_required_text_emptied_refuses_the_file_and_names_the_field()
    {
        var sample = Changed(record => record is Step step && step.Code.EndsWith("E004", StringComparison.Ordinal) ? step with { Label = Rlo } : record);

        var refusal = Refused(sample);

        Assert.Equal((ErrorCodes.RequiredField, (object?)"step.label"), (refusal.Code, refusal.Details["field"]));
        var lane = Changed(record => record is Lane found ? found with { Name = " " + Rlo + " " } : record);
        Assert.Equal((ErrorCodes.RequiredField, (object?)"lane.name"), (Refused(lane).Code, Refused(lane).Details["field"]));
    }

    [Fact]
    public void An_optional_text_emptied_is_left_out()
    {
        var sample = Changed(record => record is Project project ? project with { Description = Rlo } : record);

        var project = new PackageFiles(Written(sample)).Json(PackageFormat.Project)["project"]!.AsObject();

        Assert.False(project.ContainsKey("description"));
        Assert.True(new PackageFiles(Written(new SampleProject())).Json(PackageFormat.Project)["project"]!.AsObject().ContainsKey("description"));
    }

    [Fact]
    public void A_tag_revealed_by_the_removal_is_refused()
    {
        var sample = Changed(record => record is Step step && step.Code.EndsWith("E004", StringComparison.Ordinal) ? step with { Label = "<" + Rlo + "b>Valider" } : record);

        var refusal = Refused(sample);

        Assert.Equal((ErrorCodes.HtmlForbidden, (object?)"step.label"), (refusal.Code, refusal.Details["field"]));
    }

    [Fact]
    public void An_address_reduced_by_the_removal_to_an_invalid_one_is_refused()
    {
        var sample = Changed(record => record is Document { Location: not null } document ? document with { Location = "\\\\" + Rlo } : record);

        var refusal = Refused(sample);

        Assert.Equal((ErrorCodes.InvalidAddress, (object?)"document.location"), (refusal.Code, refusal.Details["field"]));
    }

    [Fact]
    public void A_login_is_never_cleaned()
    {
        var sample = Changed(record => record is AppUser user ? user with { Login = user.Login + Rlo } : record);

        var package = new PackageFiles(Written(sample));

        var members = package.Json(PackageFormat.Members)["members"]!.AsArray().Select(member => member!["login"]!.GetValue<string>()).ToList();
        Assert.NotEmpty(members);
        Assert.All(members, login => Assert.EndsWith(Rlo, login, StringComparison.Ordinal));
        // An author of a record is a login too: kept as it is.
        var project = package.Json(PackageFormat.Project)["project"]!;
        Assert.EndsWith(Rlo, project["createdBy"]!.GetValue<string>(), StringComparison.Ordinal);
    }

    [Fact]
    public void The_order_of_two_documents_is_that_of_their_cleaned_texts()
    {
        // Two documents of one step created at the same instant: their order is that of their texts, cleaned.
        static SampleProject Two(string first, string second)
        {
            var sample = new SampleProject();
            var step = sample.Steps["E004"];
            sample.Add(new Document(Guid.Parse("00000000-0000-0000-0000-00000000d0c1"), step, DocumentDirection.Input, first, null, null, null, false, "fr",
                SampleProject.At(90), sample.Alice, null, null, 1));
            sample.Add(new Document(Guid.Parse("00000000-0000-0000-0000-00000000d0c2"), step, DocumentDirection.Input, second, null, null, null, false, "fr",
                SampleProject.At(90), sample.Alice, null, null, 1));
            return sample;
        }

        var poisoned = new PackageFiles(Written(Two("Beta", Rlo + "Alpha"))).Text(PackageFormat.Documents);
        var clean = new PackageFiles(Written(Two("Beta", "Alpha"))).Text(PackageFormat.Documents);

        Assert.Equal(clean, poisoned);
    }

    private static PackageForge Forge(string version, string label) => new PackageForge().With(PackageFormat.Maps, node =>
        node["maps"]![0]!["steps"]![0]!["label"] = label).Manifest(manifest =>
        {
            manifest["formatVersion"] = version;
            manifest["schemaVersion"] = version;
        });

    [Fact]
    public void A_package_2_4_with_dropped_characters_is_read_cleaned()
    {
        var label = new PackageForge().Json(PackageFormat.Maps)["maps"]![0]!["steps"]![0]!["label"]!.GetValue<string>();
        var importer = new PackageImporter();
        var read = importer.Read(Forge("2.4", Rlo + label).Bytes());

        var steps = importer.Build(read, new ImportPlan(Context(), read.ProjectCode, _ => null, WithMembers: false)).OfType<Step>().ToList();

        Assert.Contains(steps, step => step.Label == label);
        Assert.DoesNotContain(steps, step => step.Label.Contains(Rlo, StringComparison.Ordinal));
        // Emptied by the removal, a required text of a package 2.4 refuses it with its field.
        var refusal = Assert.Throws<DomainException>(() => importer.Read(Forge("2.4", Rlo).Bytes()));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"values"), (refusal.Code, refusal.Details["reason"]));
        Assert.Equal(["step.label"], (IReadOnlyList<string>)refusal.Details["fields"]!);
    }

    [Fact]
    public void A_package_2_5_with_a_dropped_character_is_refused()
    {
        var label = new PackageForge().Json(PackageFormat.Maps)["maps"]![0]!["steps"]![0]!["label"]!.GetValue<string>();

        var refusal = Assert.Throws<DomainException>(() => new PackageImporter().Read(Forge(PackageFormat.Version, label + Rlo).Bytes()));

        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"schema", (object?)PackageFormat.Maps), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
        Assert.Equal("CONGES", new PackageImporter().Read(Forge(PackageFormat.Version, label).Bytes()).ProjectCode);
    }
}
