// PackageRulesTests.cs
// The rule set in the package 2.5 (3.5, lot 3, T07, format 2.2): rules.json written and read back whole, its orders, its texts as the source wrote them, its people, what is refused before the core and what the core names.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class PackageRulesTests
{
    private static readonly Guid Importer = Guid.Parse("00000000-0000-0000-0000-0000000000f7");

    private static readonly DateTime LoadedAt = new(2026, 11, 25, 9, 12, 0, DateTimeKind.Utc);

    private static readonly LanguageSettings Languages =
        new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    private static long next;

    private static OperationContext Context() =>
        new(Importer, SampleProject.At(1000), "fr", AppSettings.Default, () => new Guid($"27000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static RuleText Text(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    private static Rule Loan(Guid project, string id) =>
        new(project, id, Text(("fr", "Prêt d’une œuvre"), ("en", "Loan of a work")), Text(("fr", "Toute sortie d’une œuvre demande un constat d’état.")), RuleStatus.Approved)
        {
            Example = Text(("fr", "Un tableau prêté à un musée voisin.")),
            SourceVersion = 3,
            ApprovedBy = "Direction des collections",
            ApprovedOn = new DateOnly(2026, 11, 2),
            UpdatedOn = new DateOnly(2026, 11, 20),
            Url = "https://contoso.example/regles?id=" + id,
        };

    /// <summary>The sample with a rule set loaded by alice: a header and its rules, as the core keeps them.</summary>
    private static SampleProject WithRules(params Rule[] rules)
    {
        var sample = new SampleProject();
        sample.Add(new RuleSet(sample.Project, LoadedAt, sample.Alice)
        {
            DefaultLanguage = "fr", GeneratedAt = "2026-11-24T08:00:00+02:00", SourceName = "regles-musee.json",
        });
        foreach (var rule in rules.Length == 0 ? [Loan(sample.Project, "PRET-001")] : rules)
            sample.Add(rule);
        return sample;
    }

    private static byte[] Written(SampleProject sample, bool withoutPeople = false) =>
        PackageWriter.Write(sample.Workspace(), sample.Logins, new PackageOptions(withoutPeople), new PackageStamp(SampleProject.At(500), null));

    private static JsonObject RuleSetOf(byte[] package) => new PackageFiles(package).Json(PackageFormat.Rules)["ruleSet"]!.AsObject();

    private static IReadOnlyList<IRecord> Rebuilt(byte[] package, SampleProject sample)
    {
        var importer = new PackageImporter();
        var read = importer.Read(package);
        var users = sample.Records.OfType<AppUser>().ToDictionary(user => user.LoginNormalized, user => user.Id);
        return importer.Build(read, new ImportPlan(Context(), read.ProjectCode, login => users.TryGetValue(Login.Normalize(login), out var id) ? id : null, true));
    }

    private static PackageForge Forged(Action<JsonObject> change)
    {
        var sample = WithRules();
        var forge = new PackageForge(sample: sample);
        var files = new PackageFiles(Written(sample));
        return forge.Raw(PackageFormat.Rules, files.Bytes[PackageFormat.Rules]).Announce(PackageFormat.Rules)
            .With(PackageFormat.Rules, node => change(node["ruleSet"]!.AsObject()));
    }

    [Fact]
    public void The_rule_set_goes_and_comes_back_whole()
    {
        var project = new SampleProject().Project;
        var sample = WithRules(Loan(project, "PRET-001"), Loan(project, "PRET-002") with { Example = default, SourceVersion = null, Url = null, ApprovedOn = null });
        var package = Written(sample);

        var records = Rebuilt(package, sample);

        var rebuilt = ((Project)records[0]).Id;
        var header = records.OfType<RuleSet>().Single();
        Assert.Equal(sample.Records.OfType<RuleSet>().Single() with { ProjectId = rebuilt }, header);
        Assert.Equal(sample.Records.OfType<Rule>().Select(rule => rule with { ProjectId = rebuilt }), records.OfType<Rule>());
        Assert.Equal(PackageFormat.VersionWithoutNotes, new PackageFiles(package).Json(PackageFormat.Manifest)["formatVersion"]!.GetValue<string>());
        Assert.Equal(2, new PackageImporter().Read(package).Counts.Rules);
        // The core accepts the rule set the reader rebuilt.
        Assert.DoesNotContain(ImportedRecords.Violations(new ProjectWorkspace(rebuilt, records), Languages), field => field.StartsWith("rule", StringComparison.Ordinal));
    }

    [Fact]
    public void Texts_with_lt_gt_leading_spaces_and_points_beyond_the_basic_plane_come_back_as_they_are()
    {
        var odd = Loan(new SampleProject().Project, "PRET-001") with
        {
            Title = Text(("fr", "  <b> & \U0001D11E titre ")),
            Text = Text(("fr", " a < b > c\n\tsuite \U0001F600 ")),
            ApprovedBy = " <Direction> ",
        };
        var rules = WithRules(odd);

        var rule = Rebuilt(Written(rules), rules).OfType<Rule>().Single();

        Assert.Equal((odd.Title, odd.Text, odd.ApprovedBy), (rule.Title, rule.Text, rule.ApprovedBy));
    }

    [Fact]
    public void Languages_are_written_in_ordinal_order_without_case()
    {
        var sample = new SampleProject();
        var rule = Loan(sample.Project, "PRET-001") with { Title = Text(("fr", "Prêt"), ("en-US", "Loan"), ("en-au", "Loan"), ("de", "Leihe")) };

        var title = RuleSetOf(Written(WithRules(rule)))["rules"]![0]!["title"]!.AsArray();

        Assert.Equal(["de", "en-au", "en-US", "fr"], title.Select(entry => entry!["language"]!.GetValue<string>()));
    }

    [Fact]
    public void Rules_are_written_in_ordinal_order_of_their_numbers()
    {
        var sample = new SampleProject();

        var rules = RuleSetOf(Written(WithRules(Loan(sample.Project, "b-1"), Loan(sample.Project, "a-1"), Loan(sample.Project, "A-2"))))["rules"]!.AsArray();

        Assert.Equal(["A-2", "a-1", "b-1"], rules.Select(rule => rule!["id"]!.GetValue<string>()));
    }

    [Fact]
    public void Approved_by_stays_without_the_people_and_loaded_by_goes()
    {
        var sample = WithRules();

        var without = RuleSetOf(Written(sample, withoutPeople: true));
        var with = RuleSetOf(Written(sample));

        Assert.False(without.ContainsKey("loadedBy"));
        Assert.Equal("Direction des collections", without["rules"]![0]!["approvedBy"]!.GetValue<string>());
        Assert.Equal(sample.Logins[sample.Alice], with["loadedBy"]!.GetValue<string>());
        // Without the people, the importer is the author of the load.
        Assert.Equal(Importer, Rebuilt(Written(sample, withoutPeople: true), sample).OfType<RuleSet>().Single().LoadedBy);
        Assert.Equal(sample.Alice, Rebuilt(Written(sample), sample).OfType<RuleSet>().Single().LoadedBy);
    }

    [Fact]
    public void Loaded_at_and_generated_at_are_kept()
    {
        var sample = WithRules();

        var set = RuleSetOf(Written(sample));
        var header = Rebuilt(Written(sample), sample).OfType<RuleSet>().Single();

        Assert.Equal(("2026-11-25T09:12:00.0000000Z", "2026-11-24T08:00:00+02:00"), (set["loadedAt"]!.GetValue<string>(), set["generatedAt"]!.GetValue<string>()));
        Assert.Equal((LoadedAt, DateTimeKind.Utc, "2026-11-24T08:00:00+02:00"), (header.LoadedAt, header.LoadedAt.Kind, header.GeneratedAt));
    }

    [Fact]
    public void A_missing_number_or_an_impossible_day_is_refused_before_the_core()
    {
        static DomainException Refused(PackageForge forge) => Assert.Throws<DomainException>(() => new PackageImporter().Read(forge.Bytes()));

        var day = Refused(Forged(set => set["rules"]![0]!["approvedOn"] = "2026-02-30"));
        var missing = Refused(Forged(set => set["rules"]![0]!.AsObject().Remove("id")));
        var twice = Refused(Forged(set => set["rules"]!.AsArray().Add(set["rules"]![0]!.DeepClone())));

        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"schema", (object?)PackageFormat.Rules), (day.Code, day.Details["reason"], day.Details["entry"]));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"schema", (object?)PackageFormat.Rules), (missing.Code, missing.Details["reason"], missing.Details["entry"]));
        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"reference", (object?)PackageFormat.Rules), (twice.Code, twice.Details["reason"], twice.Details["entry"]));
    }

    [Fact]
    public void A_rule_refused_by_the_core_names_its_field()
    {
        // Two codes equal but for the case of a subtag: the schema cannot say it, the core refuses the title.
        var forge = Forged(set => set["rules"]![0]!["title"] = new JsonArray(
            new JsonObject { ["language"] = "fr-CA", ["text"] = "Prêt" }, new JsonObject { ["language"] = "fr-ca", ["text"] = "Prêt" }));
        var importer = new PackageImporter();
        var read = importer.Read(forge.Bytes());

        var records = importer.Build(read, new ImportPlan(Context(), read.ProjectCode, _ => null, WithMembers: false));

        Assert.Contains("rule.title", ImportedRecords.Violations(new ProjectWorkspace(((Project)records[0]).Id, records), Languages));
    }

    [Fact]
    public void No_rule_set_writes_no_entry()
    {
        var package = Written(new SampleProject());

        Assert.DoesNotContain(PackageFormat.Rules, new PackageFiles(package).Paths);
        Assert.Equal(0, new PackageImporter().Read(package).Counts.Rules);
        Assert.Empty(Rebuilt(package, new SampleProject()).OfType<RuleSet>());
    }
}
