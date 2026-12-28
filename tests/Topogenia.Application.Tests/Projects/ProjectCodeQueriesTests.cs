// ProjectCodeQueriesTests.cs
// The code proposed from a name and the free code of a project (3.4, lot 3, ADR 111 points 6 and 7; 3.6, decision 137): the rule of the trash called, PROC made free by it, one read, no writing, the administrator alone.

using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Projects;
using Topogenia.Application.Tests.Support;
using Topogenia.Application.Tests.Users;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Projects;

public sealed class ProjectCodeQueriesTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The administrator acting, with projects of the given codes, live or in the trash.</summary>
    private static UsersFixture Administrator(bool inTrash, params string[] codes)
    {
        var fixture = new UsersFixture();
        foreach (var code in codes)
            fixture.OtherProject(code, fixture.Project.Reader, MemberRole.Facilitator, inTrash);
        return fixture.ActingAs(fixture.Project.Admin);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_code_taken_live_or_in_the_trash_gives_the_next_free_one_by_the_rule_of_the_trash(bool inTrash)
    {
        var fixture = Administrator(inTrash, "ACHATS");
        Assert.Equal("ACHATA", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("Achats"), Token)).Code);
        Assert.Equal("ACHATA", await fixture.Runner.RunAsync(new FreeProjectCodeQuery("ACHATS"), Token));

        fixture.OtherProject("ACHATA", fixture.Project.Reader, MemberRole.Facilitator, !inTrash);
        Assert.Equal("ACHATB", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("Achats"), Token)).Code);
        Assert.Equal("ACHATB", await fixture.Runner.RunAsync(new FreeProjectCodeQuery("ACHATS"), Token));
        Assert.Equal(ProjectCodeRules.TrashCode("ACHATS", ["ACHATS", "ACHATA"]), await fixture.Runner.RunAsync(new FreeProjectCodeQuery("ACHATS"), Token));

        var sample = Administrator(inTrash, "CONGES");
        Assert.Equal("CONGEA", await sample.Runner.RunAsync(new FreeProjectCodeQuery("CONGES"), Token));
    }

    /// <summary>
    /// ERGO-04, essai 3: the code of the sample project and every code the rule of the trash derives from it taken (CONGEA to
    /// CONGEZ, CONGAA to CONGZZ, here in the trash), the free code is refused PROJET_CODES_CORBEILLE_EPUISES, a conflict that
    /// names the code and the start of its derived codes, never PROJET_CODE_EXISTANT (the person chose no code); one derived
    /// code freed, it is given as before.
    /// </summary>
    [Fact]
    public async Task The_codes_of_the_trash_used_up_are_refused_with_their_own_code_and_one_freed_is_given()
    {
        const string letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        var derived = letters.Select(letter => $"CONGE{letter}").Concat(letters.SelectMany(first => letters.Select(second => $"CONG{first}{second}"))).ToList();
        var fixture = Administrator(true, ["CONGES", .. derived.Where(code => code != "CONGES")]);
        var refusal = await Assert.ThrowsAsync<DomainException>(() => fixture.Runner.RunAsync(new FreeProjectCodeQuery("CONGES"), Token));
        Assert.Equal(("PROJET_CODES_CORBEILLE_EPUISES", RefusalKind.Conflict), (refusal.Code, refusal.Kind));
        Assert.Equal([("code", (object?)"CONGES"), ("prefix", "CONG")], refusal.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => (pair.Key, pair.Value)));

        Assert.Equal(1, fixture.Database.RemoveWhere<Project>(project => project.Code == "CONGQR"));
        Assert.Equal("CONGQR", await fixture.Runner.RunAsync(new FreeProjectCodeQuery("CONGES"), Token));
    }

    /// <summary>A code no project holds is given back unchanged, even when codes of the same start are taken (only the code itself counts).</summary>
    [Fact]
    public async Task A_free_code_is_given_back_as_it_is()
    {
        var fixture = Administrator(false, "CONGEA", "ACHATA", "GDAA");
        Assert.Equal("CONGES", await fixture.Runner.RunAsync(new FreeProjectCodeQuery("CONGES"), Token));
        Assert.Equal("LEAVE", await fixture.Runner.RunAsync(new FreeProjectCodeQuery(" LEAVE "), Token));
        Assert.Equal("ACHATS", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("Achats"), Token)).Code);
        Assert.Equal("GDA", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("Gestion des achats"), Token)).Code);
        Assert.Equal("TDFF", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("Traitement des factures fournisseurs"), Token)).Code);
        // Decision 137: a name in another script receives PROC, free here.
        Assert.Equal("PROC", (await fixture.Runner.RunAsync(new ProposeProjectCodeQuery("発注"), Token)).Code);
    }

    /// <summary>
    /// Decision 137, point 3: PROC passes through the rule of the trash as any proposal, among the live projects and the
    /// trash: PROC, then PROCA, then PROCB, its codes read once by its four letters. Its four letters are all kept: the series
    /// is PROC, PROCA to PROCZ, PROCAA to PROCZZ, 703 codes; every one taken, the refusal of the codes of the trash used up,
    /// with PROC and its start; one freed, it is given.
    /// </summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task PROC_is_made_free_by_the_rule_of_the_trash(bool inTrash)
    {
        var fixture = Administrator(inTrash);
        var (runner, reads) = Counting(fixture);
        Assert.Equal("PROC", (await runner.RunAsync(new ProposeProjectCodeQuery("発注"), Token)).Code);
        Assert.Equal(["PROC"], reads);

        fixture.OtherProject("PROC", fixture.Project.Reader, MemberRole.Facilitator, inTrash);
        Assert.Equal("PROCA", (await runner.RunAsync(new ProposeProjectCodeQuery("Закупки"), Token)).Code);
        fixture.OtherProject("PROCA", fixture.Project.Reader, MemberRole.Facilitator, !inTrash);
        Assert.Equal("PROCB", (await runner.RunAsync(new ProposeProjectCodeQuery("IT資産管理"), Token)).Code);
        Assert.Equal(ProjectCodeRules.TrashCode("PROC", ["PROC", "PROCA"]), (await runner.RunAsync(new ProposeProjectCodeQuery("采购"), Token)).Code);
        // A name the rule of the 3.4 reads keeps its own code; a Latin name too short still reads nothing.
        Assert.Equal("ACHATS", (await runner.RunAsync(new ProposeProjectCodeQuery("発注 Achats"), Token)).Code);
        reads.Clear();
        Assert.Null((await runner.RunAsync(new ProposeProjectCodeQuery("rh"), Token)).Code);
        Assert.Empty(reads);

        const string letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        var series = letters.Select(letter => $"PROC{letter}").Concat(letters.SelectMany(first => letters.Select(second => $"PROC{first}{second}"))).ToList();
        Assert.Equal(703, series.Prepend("PROC").Distinct(StringComparer.Ordinal).Count());
        var full = Administrator(inTrash, ["PROC", .. series]);
        var refusal = await Assert.ThrowsAsync<DomainException>(() => full.Runner.RunAsync(new ProposeProjectCodeQuery("発注"), Token));
        Assert.Equal(("PROJET_CODES_CORBEILLE_EPUISES", RefusalKind.Conflict), (refusal.Code, refusal.Kind));
        Assert.Equal([("code", (object?)"PROC"), ("prefix", "PROC")], refusal.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => (pair.Key, pair.Value)));
        Assert.Equal(1, full.Database.RemoveWhere<Project>(project => project.Code == "PROCQR"));
        Assert.Equal("PROCQR", (await full.Runner.RunAsync(new ProposeProjectCodeQuery("発注"), Token)).Code);
    }

    [Fact]
    public async Task The_queries_read_the_codes_once_and_write_nothing()
    {
        var fixture = Administrator(true, "ACHATS");
        var (runner, reads) = Counting(fixture);
        var before = fixture.Database.All<IRecord>().Count();

        Assert.Equal("ACHATA", (await runner.RunAsync(new ProposeProjectCodeQuery("Achats"), Token)).Code);
        Assert.Equal(["ACHA"], reads);
        reads.Clear();
        Assert.Equal("CONGES", await runner.RunAsync(new FreeProjectCodeQuery("CONGES"), Token));
        Assert.Equal(["CONG"], reads);
        reads.Clear();
        Assert.Null((await runner.RunAsync(new ProposeProjectCodeQuery("2026"), Token)).Code);
        Assert.Null((await runner.RunAsync(new ProposeProjectCodeQuery("RH"), Token)).Code);
        Assert.Empty(reads);

        Assert.Equal(0, fixture.Database.Commits);
        Assert.DoesNotContain("save", fixture.Database.Calls);
        Assert.DoesNotContain("lock", fixture.Database.Calls);
        Assert.Empty(fixture.Database.Entries);
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
    }

    [Fact]
    public async Task A_user_who_is_not_administrator_is_refused()
    {
        var fixture = Administrator(false, "ACHATS");
        var (runner, reads) = Counting(fixture);
        foreach (var user in new[] { fixture.Project.Facilitator, fixture.Project.Contributor, fixture.Project.Reader, fixture.Project.Stranger })
        {
            fixture.ActingAs(user);
            Assert.Equal(ErrorCodes.AccessDenied, (await Assert.ThrowsAsync<DomainException>(() =>
                runner.RunAsync(new ProposeProjectCodeQuery("Achats"), Token))).Code);
            Assert.Equal(ErrorCodes.AccessDenied, (await Assert.ThrowsAsync<DomainException>(() =>
                runner.RunAsync(new FreeProjectCodeQuery("ACHATS"), Token))).Code);
        }
        Assert.Empty(reads);
        Assert.Empty(fixture.Database.Calls);
    }

    [Fact]
    public async Task A_name_longer_than_200_characters_is_refused()
    {
        var fixture = Administrator(false);
        var (runner, reads) = Counting(fixture);
        var refusal = await Assert.ThrowsAsync<DomainException>(() =>
            runner.RunAsync(new ProposeProjectCodeQuery(new string('a', ProposeProjectCodeQuery.NameMax + 1)), Token));
        Assert.Equal((ErrorCodes.InvalidValue, (object?)ProposeProjectCodeQuery.NameField), (refusal.Code, refusal.Details["field"]));
        Assert.Equal((200, "name"), (ProposeProjectCodeQuery.NameMax, ProposeProjectCodeQuery.NameField));
        Assert.Empty(reads);
        Assert.Equal("AAAAAA", (await runner.RunAsync(new ProposeProjectCodeQuery(new string('a', ProposeProjectCodeQuery.NameMax)), Token)).Code);
    }

    /// <summary>A runner of the fixture whose reads across the projects note the prefix of each read of the codes, and refuse any other read.</summary>
    private static (UserRunner Runner, List<string> Reads) Counting(UsersFixture fixture)
    {
        var reads = new List<string>();
        var ports = fixture.Ports with { Projects = new CodeReads(fixture.Projects, reads) };
        var runner = new UserRunner(fixture.Project.Unit, new InMemoryAccessReader(fixture.Database), ports, fixture.Project.CurrentUser,
            fixture.Project.Clock, AppSettings.Default, UsersFixture.Languages, fixture.Project.Versions, fixture.SignedIn, fixture.Snapshot);
        return (runner, reads);
    }

    private sealed class CodeReads(IProjectReader inner, List<string> reads) : IProjectReader
    {
        public Task<IReadOnlyList<string>> CodesStartingWithAsync(string prefix, CancellationToken cancellationToken)
        {
            reads.Add(prefix);
            return inner.CodesStartingWithAsync(prefix, cancellationToken);
        }

        public Task<IReadOnlyList<ProjectListRow>> LiveProjectsAsync(ProjectVisibility visibility, CancellationToken cancellationToken) => throw Unexpected();

        public Task<IReadOnlyList<TrashRow>> TrashAsync(ProjectVisibility visibility, CancellationToken cancellationToken) => throw Unexpected();

        public Task<IReadOnlyList<ExistingProjectCode>> CodesAsync(string code, CancellationToken cancellationToken) => throw Unexpected();

        public Task<Classification?> ClassificationOfCodeAsync(string code, CancellationToken cancellationToken) => throw Unexpected();

        public Task<string?> LiveCodeAsync(Guid projectId, ProjectVisibility visibility, CancellationToken cancellationToken) => throw Unexpected();

        public Task<Guid?> LiveIdAsync(string code, ProjectVisibility visibility, CancellationToken cancellationToken) => throw Unexpected();

        public Task<IReadOnlyList<Guid>> TargetsOfAsync(Guid sourceId, CancellationToken cancellationToken) => throw Unexpected();

        private static InvalidOperationException Unexpected() => new("The queries of the code read the codes only.");
    }
}
