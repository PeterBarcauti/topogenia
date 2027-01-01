// PackageAuthorsTests.cs
// The people a package names and the ones its writer announces (independent review, M-Z1-1): one set, whatever record bears the author, the headers of the milestones included, in the standard export and in the one compatible with the 3.5.

using System.Reflection;
using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class PackageAuthorsTests
{
    private static readonly IFrozenContents Format = new FrozenContentFormat();

    /// <summary>The start of the login of the users of <see cref="WithItsOwnAuthors"/>: no login of the sample begins so.</summary>
    private const string Marked = "EXEMPLE\\auteur-";

    /// <summary>The records nothing of which goes into a package, whoever they name.</summary>
    private static bool StaysInTheBase(IRecord record) => record is DeletionBatch or OperationLogEntry or AuditEvent;

    /// <summary>The header of a milestone whose content is the sample given frozen now, written then renamed by two users.</summary>
    private static (Milestone Header, FrozenContent Content) MilestoneOf(SampleProject sample, SampleProject frozen, int rank)
    {
        var content = Format.Freeze(new FreezeRequest(frozen.Workspace(), [], [], []));
        var mark = Format.Mark(content);
        return (new Milestone(new Guid($"27000000-0000-0000-0000-{rank:x12}"), sample.Project, $"Jalon {rank}", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
            SampleProject.At(200 + rank), sample.Alice, SampleProject.At(300 + rank), sample.Bruno, 2), content);
    }

    /// <summary>
    /// A project that has something in every entry of a package: the sample with what the 3.6 adds, a rule set, and two
    /// milestones, one whose content a version 3.5 reads and one that follows the format 2.6.
    /// </summary>
    private static (SampleProject Sample, PackageOptions Options) Complete(bool compatible35)
    {
        var project = new ReopeningProject();
        var sample = project.Sample;
        sample.Add(new RuleSet(sample.Project, SampleProject.At(80), sample.Alice) { SourceName = "regles-musee.json" });
        sample.Add(new Rule(sample.Project, "PRET-001", Text("Prêt entre musées"), Text("Un prêt se signe avant le départ."), RuleStatus.Approved));
        var contents = new Dictionary<Guid, FrozenContent>();
        foreach (var (frozen, rank) in new[] { (new SampleProject(), 1), (new ReopeningProject().Sample, 2) })
        {
            var (header, content) = MilestoneOf(sample, frozen, rank);
            sample.Add(header);
            contents[header.Id] = content;
        }
        Assert.Equal([PackageFormat.VersionWithoutNotes, PackageFormat.VersionWithoutLinks], contents.Values.Select(content => content.FormatVersion));
        return (sample, new PackageOptions(WithoutPeople: false) { MilestoneContents = contents, AttachmentContents = project.Contents, Compatible35 = compatible35 });

        static RuleText Text(string french) => new([new RuleTextEntry("fr", french)]);
    }

    /// <summary>
    /// The same records, each of their fields that names a person naming one of its own: a record whose author the writer
    /// does not announce is then found by its name alone, no other record naming the same person. Returns the logins.
    /// </summary>
    private static Dictionary<Guid, string> WithItsOwnAuthors(SampleProject sample)
    {
        var logins = new Dictionary<Guid, string>();
        sample.With(record =>
        {
            var fields = record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(field => NamesSomeone(field, record)).ToList();
            if (fields.Count == 0 || StaysInTheBase(record))
                return record;
            var copy = (IRecord)record.GetType().GetMethod("<Clone>$")!.Invoke(record, null)!;
            foreach (var field in fields)
            {
                var user = new Guid($"28000000-0000-0000-0000-{logins.Count + 1:x12}");
                logins[user] = $"{Marked}{record.GetType().Name}-{field.Name}-{logins.Count + 1}";
                field.SetValue(copy, user);
            }
            return copy;
        });
        return logins;
    }

    /// <summary>A field that names a person: an author, given or not, the actor of a lane, the assignee of a step. The member a role is given to is written from its own record.</summary>
    private static bool NamesSomeone(PropertyInfo field, IRecord record) =>
        (Nullable.GetUnderlyingType(field.PropertyType) ?? field.PropertyType) == typeof(Guid) && field.CanWrite
        && (field.Name is nameof(Lane.ActorUserId) or nameof(Step.AssigneeUserId) or "CreatedBy" or "UpdatedBy"
            || (field.Name.EndsWith("By", StringComparison.Ordinal) && field.GetValue(record) is not null));

    /// <summary>The logins of <see cref="WithItsOwnAuthors"/> written anywhere in an entry.</summary>
    private static IEnumerable<string> LoginsIn(JsonNode? node) => node switch
    {
        JsonObject found => found.SelectMany(pair => LoginsIn(pair.Value)),
        JsonArray list => list.SelectMany(LoginsIn),
        JsonValue value when value.TryGetValue<string>(out var text) && text.StartsWith(Marked, StringComparison.Ordinal) => [text],
        _ => [],
    };

    private static Dictionary<string, HashSet<string>> LoginsByEntry(byte[] package)
    {
        var files = new PackageFiles(package);
        return files.Paths.Where(path => path.EndsWith(".json", StringComparison.Ordinal) && path != PackageFormat.Manifest)
            .ToDictionary(path => path, path => LoginsIn(files.Json(path)).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
    }

    /// <summary>
    /// The writer given only the logins it announced writes every entry of a project that has them all, each naming
    /// someone, and names nobody it did not announce. The only ones announced and never written are authors of
    /// translations of what stays in the trash: the order of two twin notes is read from every translation of the project.
    /// </summary>
    [Fact]
    public void The_users_a_package_names_are_the_ones_its_writer_announces_in_every_entry()
    {
        var (sample, options) = Complete(compatible35: false);
        var logins = WithItsOwnAuthors(sample);
        var workspace = sample.Workspace();

        var announced = PackageWriter.UsersNamedBy(workspace);
        var package = PackageWriter.Write(workspace, logins.Where(pair => announced.Contains(pair.Key)).ToDictionary(), options, new PackageStamp(SampleProject.At(500), null));

        var written = LoginsByEntry(package);
        Assert.Equal(new[]
        {
            PackageFormat.Project, PackageFormat.Members, PackageFormat.Maps, PackageFormat.Sheets, PackageFormat.Documents, PackageFormat.PainPoints,
            PackageFormat.Translations, PackageFormat.Rules, PackageFormat.Milestones, PackageFormat.Notes, PackageFormat.Attachments,
        }.Order(StringComparer.Ordinal), written.Where(entry => entry.Value.Count > 0).Select(entry => entry.Key).Order(StringComparer.Ordinal));
        var asked = announced.Select(user => logins[user]).ToHashSet(StringComparer.Ordinal);
        var named = written.Values.SelectMany(names => names).ToHashSet(StringComparer.Ordinal);
        Assert.Subset(asked, named);
        Assert.All(asked.Except(named), login => Assert.StartsWith(Marked + nameof(Translation) + "-", login, StringComparison.Ordinal));
        // Two milestones, each set by one person and renamed by another.
        Assert.Equal(4, written[PackageFormat.Milestones].Count);
    }

    /// <summary>
    /// The export compatible with the 3.5 leaves things out with the people who wrote them: the logins announced are enough
    /// for what it keeps, the milestone a version 3.5 reads included.
    /// </summary>
    [Fact]
    public void An_export_compatible_with_the_3_5_names_nobody_its_writer_did_not_announce()
    {
        var (sample, options) = Complete(compatible35: true);
        var logins = WithItsOwnAuthors(sample);
        var workspace = sample.Workspace();

        var announced = PackageWriter.UsersNamedBy(workspace);
        var written = LoginsByEntry(PackageWriter.Write(workspace, logins.Where(pair => announced.Contains(pair.Key)).ToDictionary(), options,
            new PackageStamp(SampleProject.At(500), null)));

        Assert.Subset(announced.Select(user => logins[user]).ToHashSet(StringComparer.Ordinal), written.Values.SelectMany(names => names).ToHashSet(StringComparer.Ordinal));
        Assert.Equal(2, written[PackageFormat.Milestones].Count);
    }

    /// <summary>What a package leaves out names nobody: the users of the trash alone and of the journal are not asked for.</summary>
    [Fact]
    public void The_users_of_the_trash_and_of_the_journal_are_not_announced()
    {
        var (sample, _) = Complete(compatible35: false);
        var logins = WithItsOwnAuthors(sample);
        var workspace = sample.Workspace();

        var announced = PackageWriter.UsersNamedBy(workspace);

        var deleted = workspace.All<Lane>().Where(lane => lane.DeletedAt is not null).Select(lane => lane.CreatedBy).ToList();
        Assert.NotEmpty(deleted);
        Assert.Empty(deleted.Intersect(announced));
        Assert.NotEmpty(workspace.All<OperationLogEntry>());
        Assert.All(announced, user => Assert.Contains(user, logins.Keys));
    }

    /// <summary>
    /// The logins of the milestones of a package are among those its reading asks for, so that a user the base does not know
    /// follows the rule of every other author (invited, or replaced by the person who imports when no user is given).
    /// </summary>
    [Fact]
    public void The_authors_of_the_milestones_come_back_and_an_unknown_one_follows_the_rule_of_every_author()
    {
        var sample = new SampleProject();
        var content = Format.Freeze(new FreezeRequest(sample.Workspace(), [], [], []));
        var mark = Format.Mark(content);
        var (olga, nina) = (new Guid("29000000-0000-0000-0000-000000000001"), new Guid("29000000-0000-0000-0000-000000000002"));
        var header = new Milestone(new Guid("29000000-0000-0000-0000-0000000000a1"), sample.Project, "Avant l’atelier", null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes,
            SampleProject.At(200), olga, SampleProject.At(210), nina, 2);
        sample.Add(header);
        var workspace = sample.Workspace();
        var known = new Dictionary<Guid, string>(sample.Logins) { [olga] = "EXEMPLE\\olga", [nina] = "EXEMPLE\\nina" };

        var logins = PackageWriter.UsersNamedBy(workspace).ToDictionary(user => user, user => known[user]);
        var package = PackageWriter.Write(workspace, logins, new PackageOptions(WithoutPeople: false) { MilestoneContents = new Dictionary<Guid, FrozenContent> { [header.Id] = content } },
            new PackageStamp(SampleProject.At(500), null));

        var importer = new PackageImporter();
        var read = importer.Read(package);
        Assert.Contains("EXEMPLE\\olga", read.Logins);
        Assert.Contains("EXEMPLE\\nina", read.Logins);
        var importing = new Guid("29000000-0000-0000-0000-0000000000fb");
        var rebuilt = importer.Rebuild(read, new ImportPlan(new OperationContext(importing, SampleProject.At(1000), "fr", AppSettings.Default), read.ProjectCode,
            login => login == "EXEMPLE\\olga" ? olga : (Guid?)null, WithMembers: false));
        var milestone = Assert.Single(rebuilt.Records.OfType<Milestone>());
        Assert.Equal((olga, (Guid?)importing), (milestone.CreatedBy, milestone.UpdatedBy));
    }
}
