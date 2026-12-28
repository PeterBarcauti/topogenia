// WholeProjectJourneyTests.cs
// The journey of a whole project through the host on a real base (lot 13, the proof of the reopening): built in three languages, frozen as a milestone, changed, exported and imported, its milestone opened, compared, given a target state, duplicated, copied as a .pmap opened again; what each link keeps is said and compared.

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// One project goes through every link in a row, each one starting from what the one before gave: a loss anywhere is seen
/// where it happens. Only the notes and the photos are written and read without a route (task 13.22): written by the
/// template of the commands, read in the base.
/// </summary>
public sealed partial class WholeProjectJourneyTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Milestone = "Avant la reprise";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_whole_project_goes_through_every_link_and_loses_nothing_that_is_not_said(EngineKind kind) =>
        await JourneyAsync(await SceneAsync(await hosts.OfAsync(kind)));

    /// <summary>The links in a row from the project just built; gives the project imported with its people, and what it holds.</summary>
    private static async Task<(Guid Imported, Seen Held)> JourneyAsync(Scene scene)
    {
        var host = scene.Project.Host;
        using var admin = scene.Project.Admin;
        var before = await SeenAsync(host, scene.Project.Id);
        Assert.Equal((3, 7, 2, 10, 3, 3), (before.Maps.Count, before.Sheets.Count, before.Versions.Count, before.Notes.Count, before.Photos.Count, before.Tools.Count));

        await MilestoneCalls.SetAsync(scene.Project, Milestone, "Avec la première version des fiches.");
        await ChangeAsync(scene);
        var after = await SeenAsync(host, scene.Project.Id);
        // Changed since: a note written again and one gone, a photo gone and one taken, a second version of two sheets, the translations deposited for the first ones.
        Assert.Equal((9, 3), (after.Notes.Count, after.Photos.Count));
        Assert.Equal(["Vu avec l’équipe", "Deux cotes à reprendre", "Au pied à coulisse"], after.Notes.Where(note => note.StartsWith("Mesurer la pièce|", StringComparison.Ordinal)).Select(note => note.Split('|')[1]));
        Assert.Contains("sheet of Mesurer la pièce v1|ja|Purpose|-1|部品の寸法を記録する|Auto|False", after.Versions);
        Assert.Contains("sheet of Poser la cale v1|fr|Purpose|-1|Contrôler le pied à coulisse.|Auto|False", after.Versions);

        AssertSame(WithoutPeople(after), await SeenAsync(host, await ImportedAsync(scene.Project, people: false)));
        var imported = await ImportedAsync(scene.Project, people: true);
        AssertSame(after, await SeenAsync(host, imported));
        Assert.Equal(await MilestonesAsync(host, scene.Project.Id), await MilestonesAsync(host, imported));

        await MilestoneOpensAsync(admin, host, imported, before);
        await ComparedAsync(admin, imported);
        await TargetAsync(admin, host, imported, after);
        await DuplicatedAsync(admin, host, imported, after);
        await CopiedAsync(admin, host, imported, after);
        // No link wrote anything on the project it started from.
        AssertSame(after, await SeenAsync(host, imported));
        AssertSame(after, await SeenAsync(host, scene.Project.Id));
        return (imported, after);
    }
}
