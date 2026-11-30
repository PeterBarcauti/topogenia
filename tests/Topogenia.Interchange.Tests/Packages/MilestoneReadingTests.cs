// MilestoneReadingTests.cs
// The milestones at the reading (3.5, lot 3, T09, format 2.3, arbitrage of the port): milestones.json checked and rebuilt, the kept contents given back with their marks, Read and Thaw of a kept content.

using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class MilestoneReadingTests
{
    private static readonly IFrozenContents Format = new FrozenContentFormat();

    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f9");

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"29000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static Guid Id(int n) => new($"00000000-0000-0000-0000-0000000{n:x5}");

    /// <summary>The sample with milestones on the sample frozen now, origin first when asked, and the contents to carry.</summary>
    private static (SampleProject Sample, Dictionary<Guid, FrozenContent> Contents) WithMilestones(params MilestoneKind[] kinds)
    {
        var sample = new SampleProject();
        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));
        var mark = Format.Mark(content);
        var contents = new Dictionary<Guid, FrozenContent>();
        for (var n = 0; n < kinds.Length; n++)
        {
            sample.Add(new Milestone(Id(n + 1), sample.Project, "Jalon " + n, null, kinds[n], mark.Sha256, mark.Bytes, SampleProject.At(300 + n), sample.Alice, null, null, 1));
            contents[Id(n + 1)] = content;
        }
        return (sample, contents);
    }

    private static byte[] Written(SampleProject sample, IReadOnlyDictionary<Guid, FrozenContent>? contents, bool withoutPeople = false) =>
        PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(withoutPeople) { MilestoneContents = contents },
            new PackageStamp(SampleProject.At(500), null));

    private static RebuiltPackage Rebuilt(byte[] package, SampleProject sample, string? code = null)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        return importer.Rebuild(read, new ImportPlan(Context(), code ?? read.ProjectCode, login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, true));
    }

    private static DomainException Refused(Action act) => Assert.Throws<DomainException>(act);

    private static void AssertInvalid(DomainException refusal, string reason)
    {
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)reason, (object?)PackageFormat.Milestones), (refusal.Code, refusal.Details["reason"], refusal.Details["entry"]));
    }

    /// <summary>A package written with one milestone whose milestones.json is changed, the manifest following it.</summary>
    private static byte[] Changed(Action<JsonObject> change)
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Milestone);
        var files = new PackageFiles(Written(sample, contents));
        var forge = new PackageForge(sample: sample);
        return forge.Raw(PackageFormat.Milestones, files.Bytes[PackageFormat.Milestones]).Announce(PackageFormat.Milestones)
            .With(PackageFormat.Milestones, node => change(node["milestones"]![0]!.AsObject())).Bytes();
    }

    private static ContentMark MarkOf(Milestone header) => new(header.ContentSha256, header.ContentBytes);

    [Fact]
    public void Milestones_go_and_come_back_with_their_contents()
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Milestone, MilestoneKind.Origin);

        var rebuilt = Rebuilt(Written(sample, contents), sample);

        var headers = rebuilt.Records.OfType<Milestone>().ToList();
        Assert.Equal(2, headers.Count);
        Assert.Equal(new PackageImporter().Read(Written(sample, contents)).Counts.Milestones, headers.Count);
        Assert.All(headers, header => Assert.Equal(((Project)rebuilt.Records[0]).Id, header.ProjectId));
        Assert.Equal(sample.Records.OfType<Milestone>().Select(header => (header.Name, header.Kind, header.ContentSha256, header.ContentBytes, header.CreatedAt, header.CreatedBy)),
            headers.Select(header => (header.Name, header.Kind, header.ContentSha256, header.ContentBytes, header.CreatedAt, header.CreatedBy)));
        Assert.Equal(headers.Select(header => header.Id).Order(), rebuilt.MilestoneContents.Keys.Order());
        Assert.All(contents.Values.First().Documents, document => Assert.Equal(document,
            rebuilt.MilestoneContents[headers[0].Id].Documents.Single(found => found.Path == document.Path)));
    }

    [Fact]
    public void The_kept_contents_of_an_import_have_the_marks_of_their_headers()
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Milestone);

        var rebuilt = Rebuilt(Written(sample, contents), sample);

        Assert.All(rebuilt.Records.OfType<Milestone>(), header => Assert.Equal(MarkOf(header), Format.Mark(rebuilt.MilestoneContents[header.Id])));
    }

    [Fact]
    public void A_milestone_imported_goes_out_again_with_the_same_hash_and_the_same_documents()
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Milestone);
        var first = Rebuilt(Written(sample, contents), sample);
        var project = ((Project)first.Records[0]).Id;
        var workspace = new ProjectWorkspace(project, [.. first.Records, .. sample.Records.OfType<AppUser>()]);

        var again = PackageWriter.Write(workspace, sample.Logins, new PackageOptions(false) { MilestoneContents = first.MilestoneContents }, new PackageStamp(SampleProject.At(600), null));
        var second = Rebuilt(again, sample);

        var header = second.Records.OfType<Milestone>().Single();
        Assert.Equal(first.Records.OfType<Milestone>().Single().ContentSha256, header.ContentSha256);
        Assert.Equal(first.MilestoneContents.Values.Single().Documents, second.MilestoneContents[header.Id].Documents);
    }

    [Fact]
    public void A_false_hash_refuses_the_package()
    {
        var package = Changed(milestone => milestone["contentSha256"] = new string('0', 64));

        AssertInvalid(Refused(() => new PackageImporter().Read(package)), "hash");
        AssertInvalid(Refused(() => new PackageImporter().Read(Changed(milestone => milestone["content"]!["maps"]!["maps"]![0]!["name"] = "Autre"))), "hash");
    }

    [Fact]
    public void A_login_in_a_content_refuses_the_package()
    {
        var (sample, _) = WithMilestones();
        // A content frozen with the people: a login in every record, the mark right.
        var withPeople = PackageWriter.Entries(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: false))
            .Where(entry => entry.Path != PackageFormat.Members).Select(entry => new PackageText(entry.Path, Encoding.UTF8.GetString(entry.Content))).ToList();
        var content = new FrozenContent("2.5", withPeople);
        var mark = Format.Mark(content);
        sample.Add(new Milestone(Id(1), sample.Project, "Jalon", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes, SampleProject.At(300), sample.Alice, null, null, 1));

        var package = Written(sample, new Dictionary<Guid, FrozenContent> { [Id(1)] = content });

        AssertInvalid(Refused(() => new PackageImporter().Read(package)), "login");
        AssertInvalid(Refused(() => Format.Read(content, mark)), "login");
    }

    [Fact]
    public void A_content_imported_under_another_code_keeps_its_hash()
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Milestone);

        var rebuilt = Rebuilt(Written(sample, contents), sample, code: "MUSEE");

        Assert.Equal("MUSEE", ((Project)rebuilt.Records[0]).Code);
        var header = rebuilt.Records.OfType<Milestone>().Single();
        Assert.Equal(sample.Records.OfType<Milestone>().Single().ContentSha256, header.ContentSha256);
        Assert.Contains("\"CONGES\"", rebuilt.MilestoneContents[header.Id].Documents.Single(document => document.Path == PackageFormat.Project).Content, StringComparison.Ordinal);
    }

    [Fact]
    public void The_language_of_a_content_is_never_checked_against_the_installation()
    {
        // A language no installation configures: the content is read and thawed all the same.
        var content = Format.Freeze(new FreezeRequest(new SampleProject().With(record => record is Project project ? project with { SourceLanguage = "tlh" } : record)
            .Workspace(), [], [], []));

        var thawed = Format.Thaw(content, Format.Mark(content), Context());

        Assert.Equal("tlh", thawed.Workspace.Project.SourceLanguage);
        Assert.Equal("CONGES", Format.Read(content, Format.Mark(content)).ProjectCode);
    }

    [Fact]
    public void Two_origins_are_refused_by_the_core()
    {
        var (sample, contents) = WithMilestones(MilestoneKind.Origin, MilestoneKind.Origin);
        var rebuilt = Rebuilt(Written(sample, contents), sample);
        var project = ((Project)rebuilt.Records[0]).Id;

        var faults = Topogenia.Domain.Projects.ImportedRecords.Violations(new ProjectWorkspace(project, rebuilt.Records), Languages);

        Assert.Contains("milestone.kind", faults);
    }

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    [Fact]
    public void A_content_that_is_not_json_is_refused()
    {
        var content = Format.Freeze(new FreezeRequest(new SampleProject().Workspace(), [], [], []));
        var broken = content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "{\"translations\": [")] };

        var refusal = Refused(() => Format.Read(broken, Format.Mark(broken)));

        Assert.Equal(ErrorCodes.InvalidPackage, refusal.Code);
        Assert.Equal("json", refusal.Details["reason"]);
    }

    [Fact]
    public void A_kept_content_that_does_not_match_its_mark_is_refused_before_its_json_is_read()
    {
        var content = Format.Freeze(new FreezeRequest(new SampleProject().Workspace(), [], [], []));
        var broken = content with { Documents = [.. content.Documents.Take(5), new PackageText(PackageFormat.Translations, "{\"translations\": [")] };

        // The mark of the good content given for a broken one: refused on the mark, its JSON never read.
        AssertInvalid(Refused(() => Format.Read(broken, Format.Mark(content))), "hash");
        AssertInvalid(Refused(() => Format.Thaw(broken, Format.Mark(content), Context())), "hash");
    }

    [Fact]
    public void A_kept_content_read_in_another_order_is_read()
    {
        var content = Format.Freeze(new FreezeRequest(new SampleProject().Workspace(), [], [], []));
        var reversed = content with { Documents = [.. content.Documents.Reverse()] };

        var read = Format.Read(reversed, Format.Mark(content));

        Assert.Equal("CONGES", read.ProjectCode);
        Assert.Equal((false, 0, (string?)null), (read.WithPeople, read.Counts.Milestones, read.ContentSha256));
        Assert.Empty(read.Logins);
        Assert.Empty(read.Members);
        Assert.Null(read.BaselineProjectCode);
    }

    [Fact]
    public void A_thawed_content_is_a_workspace_with_new_identifiers()
    {
        var sample = new SampleProject();
        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));

        var thawed = Format.Thaw(content, Format.Mark(content), Context());

        Assert.NotEqual(sample.Project, thawed.Workspace.ProjectId);
        Assert.Equal("CONGES", thawed.Workspace.Project.Code);
        Assert.Empty(thawed.Workspace.All<ProjectMember>());
        Assert.DoesNotContain(thawed.Workspace.All<Step>(), step => sample.Steps.ContainsValue(step.Id));
        Assert.Equal(sample.Workspace().All<Step>().Count(step => step.DeletedAt is null), thawed.Workspace.All<Step>().Count(step => step.DeletedAt is null));
    }

    [Fact]
    public void A_frozen_content_read_as_a_package_rebuilds_as_an_import()
    {
        var sample = new SampleProject();
        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));
        var importer = new PackageImporter();

        var read = Format.Read(content, Format.Mark(content));
        var rebuilt = importer.Rebuild(read, new ImportPlan(Context(), "MUSEE", _ => null, WithMembers: false));

        var exported = new PackageImporter().Read(PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(WithoutPeople: true), new PackageStamp(SampleProject.At(500), null)));
        Assert.Equal(exported.Counts, read.Counts);
        Assert.Equal("MUSEE", ((Project)rebuilt.Records[0]).Code);
    }

    [Fact]
    public void A_thaw_refuses_a_frozen_version_that_is_not_json_a_bounds_order_inverted_and_a_field_beyond_its_bound()
    {
        static FrozenContent Rewritten(Func<JsonNode, JsonNode> sheets)
        {
            var content = Format.Freeze(new FreezeRequest(new SampleProject().Workspace(), [], [], []));
            var node = JsonNode.Parse(content.Documents.Single(document => document.Path == PackageFormat.Sheets).Content)!;
            var text = Encoding.UTF8.GetString(Topogenia.Interchange.Json.CanonicalJson.Write(sheets(node)));
            return content with { Documents = [.. content.Documents.Select(document => document.Path == PackageFormat.Sheets ? document with { Content = text } : document)] };
        }

        FrozenContent[] faulty =
        [
            Rewritten(node => { node["sheets"]![0]!["versions"]!.AsArray().Add(new JsonObject { ["number"] = 9, ["content"] = "{not json", ["validatedAt"] = "2026-09-01T07:30:00.0000000Z" }); return node; }),
            Rewritten(node => { node["sheets"]![0]!["durationMinMinutes"] = 30; node["sheets"]![0]!["durationMaxMinutes"] = 10; return node; }),
            Rewritten(node => { node["sheets"]![0]!["procedure"]!.AsArray().Add(new JsonObject { ["position"] = 49, ["text"] = new string('a', 4001) }); return node; }),
        ];

        foreach (var content in faulty)
        {
            var mark = Format.Mark(content);
            var refusal = Refused(() => Format.Thaw(content, mark, Context()));
            Assert.Equal(ErrorCodes.InvalidPackage, refusal.Code);
            Assert.Equal(PackageFormat.Milestones, refusal.Details.GetValueOrDefault("entry"));
        }
    }
}
