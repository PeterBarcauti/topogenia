// MilestoneAuthorsRoutesTests.cs
// The export with the people of a project whose milestone names someone found nowhere else in it, through the whole host (independent review, M-Z1-1): an administrator who is no member, a former member; counted before, written, compatible with the 3.5, and imported again.

using System.IO.Compression;
using System.Text.Json;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class MilestoneAuthorsRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Name = "Avant l’atelier";

    /// <summary>The milestones of a package: the login of who set each and the login of who renamed it, null when nobody did.</summary>
    private static List<(string? SetBy, string? RenamedBy)> AuthorsOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var milestones = JsonDocument.Parse(archive.GetEntry("milestones.json")!.Open());
        return [.. milestones.RootElement.GetProperty("milestones").EnumerateArray().Select(milestone => (LoginOf(milestone, "createdBy"), LoginOf(milestone, "updatedBy")))];

        static string? LoginOf(JsonElement milestone, string property) => milestone.TryGetProperty(property, out var login) ? login.GetString() : null;
    }

    /// <summary>
    /// The export with the people, as a person asks for it: counted first, then written, whole and « compatible 3.5 »; each
    /// package names the same authors. Returns the whole one.
    /// </summary>
    private static async Task<byte[]> ExportedAsync(ApiProject project, (string? SetBy, string? RenamedBy) authors)
    {
        using var facilitator = project.Facilitator;
        var url = $"/api/projects/{project.Id}/export";
        var packages = new List<byte[]>();
        foreach (var compatible in new[] { false, true })
        {
            var body = new { without_people = false, with_milestones = true, compatible_35 = compatible };
            Assert.Equal(0, (await facilitator.PostAsync($"{url}/left-out", body)).Ok().GetProperty("left_out").GetProperty("milestones").GetInt32());
            var package = await facilitator.PostAsync(url, body);
            Assert.True(package.Status == 200, package.Body);
            Assert.Equal([authors], AuthorsOf(package.Bytes));
            packages.Add(package.Bytes);
        }
        return packages[0];
    }

    private static async Task<JsonElement> ImportedMilestoneAsync(ApiClient admin, byte[] package)
    {
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=true&code={ApiProject.NewCode()}", package, null)).Ok(201);
        return Assert.Single(MilestoneCalls.Of((await admin.GetAsync(MilestoneCalls.MilestonesUrl(imported.GetProperty("id").GetGuid()))).Ok()));
    }

    /// <summary>
    /// An administrator who is no member of the project sets its milestone, then renames it. The project is exported with
    /// its people, and imported where she is known: the milestone is hers again.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_set_by_an_administrator_who_is_no_member_is_exported_with_the_people_and_imported(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var olga = project.Host.As(Logins.Owner);
        var set = Assert.Single(MilestoneCalls.Of((await olga.PostAsync(MilestoneCalls.MilestonesUrl(project.Id), new { name = "Avant", note = (string?)null })).Ok()));
        var renamed = Assert.Single(MilestoneCalls.Of((await olga.PutAsync(MilestoneCalls.Milestone(project.Id, MilestoneCalls.IdOf(set)), new { name = Name, note = "Relu" },
            MilestoneCalls.VersionOf(set))).Ok()));

        var package = await ExportedAsync(project, (Logins.Owner, Logins.Owner));

        using var admin = project.Admin;
        var back = await ImportedMilestoneAsync(admin, package);
        Assert.Equal(Name, back.GetProperty("name").GetString());
        Assert.Equal(renamed.GetProperty("created_by").GetGuid(), back.GetProperty("created_by").GetGuid());
        Assert.Equal(renamed.GetProperty("updated_by").GetGuid(), back.GetProperty("updated_by").GetGuid());
    }

    /// <summary>The milestone of a member, only renamed by an administrator who is no member: the last to change it is named too.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_renamed_by_an_administrator_who_is_no_member_is_exported_with_the_people(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var olga = project.Host.As(Logins.Owner);
        var set = await MilestoneCalls.SetAsync(project, "Avant");
        (await olga.PutAsync(MilestoneCalls.Milestone(project.Id, MilestoneCalls.IdOf(set)), new { name = Name, note = (string?)null }, MilestoneCalls.VersionOf(set))).Ok();

        await ExportedAsync(project, (Logins.Facilitator, Logins.Owner));
    }

    /// <summary>
    /// A member sets a milestone, writes nothing else, and leaves the project. The package goes to another installation
    /// that never saw him: he is added to its users as every unknown author of a package, and the milestone is his.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_of_a_former_member_is_exported_with_the_people_and_imported_where_he_is_unknown(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await MembersAsync(project, Logins.Contributor);
        using (var paul = project.Contributor)
            (await paul.PostAsync(MilestoneCalls.MilestonesUrl(project.Id), new { name = Name, note = (string?)null })).Ok();
        await MembersAsync(project);

        var package = await ExportedAsync(project, (Logins.Contributor, null));

        await using var elsewhere = await ApiHost.StartAsync(kind);
        using var admin = elsewhere.As(Logins.Admin);
        var preview = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=true&code={ApiProject.NewCode()}", package, null)).Ok();
        Assert.Contains(Logins.Contributor, preview.GetProperty("unknown_logins").EnumerateArray().Select(login => login.GetString()));
        var back = await ImportedMilestoneAsync(admin, package);
        using var him = elsewhere.As(Logins.Contributor);
        Assert.Equal((await him.GetAsync("/api/me")).Ok().GetProperty("id").GetGuid(), back.GetProperty("created_by").GetGuid());
    }

    /// <summary>The members of the project replaced by its facilitator: herself, and the other facilitators given.</summary>
    private static async Task MembersAsync(ApiProject project, params string[] facilitators)
    {
        using var facilitator = project.Facilitator;
        (await facilitator.PutAsync($"/api/projects/{project.Id}/members",
            facilitators.Prepend(Logins.Facilitator).Select(login => new { login, role = "facilitator", is_sponsor = login == Logins.Facilitator }).ToArray(),
            await project.ProjectVersionAsync())).Ok();
    }
}
