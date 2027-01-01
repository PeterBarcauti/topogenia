// SourceChangedMeanwhileRoutesTests.cs
// What a source does between the instant it is read and the one the new project, or the reference, is written (3.6, lot 13, E-1): gone, raised in classification, replaced, a photo purged, the code taken; and the writing run again from what was read once.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Ports;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Exchange;

/// <summary>
/// The source is read before the unit of work, without a lock: nothing keeps it as it was until the unit writes. Another
/// person acts at that very moment, through the routes; the unit then decides on what it reads itself.
/// </summary>
public sealed class SourceChangedMeanwhileRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// The unit of work of a variant of the host: lets <paramref name="before"/> happen once, just before the unit begins,
    /// and gives up the first <paramref name="failures"/> attempts at their end, as a busy base does.
    /// </summary>
    private sealed class Interrupted(IUnitOfWork inner, Func<Task> before, int failures) : IUnitOfWork
    {
        private int left = failures;

        public Task BeginAsync(CancellationToken cancellationToken) => inner.BeginAsync(cancellationToken);

        public Task<int> LockProjectAsync(Guid projectId, CancellationToken cancellationToken) => inner.LockProjectAsync(projectId, cancellationToken);

        public Task<int> HoldProjectAsync(Guid projectId, CancellationToken cancellationToken) => inner.HoldProjectAsync(projectId, cancellationToken);

        public Task CommitAsync(CancellationToken cancellationToken) => inner.CommitAsync(cancellationToken);

        public async Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> work, CancellationToken cancellationToken)
        {
            await before();
            return await inner.RunAsync(async token =>
            {
                var result = await work(token);
                return Interlocked.Decrement(ref left) >= 0 ? throw new SimulatedEngineFailure() : result;
            }, cancellationToken);
        }

        public ValueTask DisposeAsync() => inner.DisposeAsync();
    }

    /// <summary>Each engine with each gesture that makes a project from another one.</summary>
    public static TheoryData<EngineKind, string> EveryBirth()
    {
        var cases = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            foreach (var gesture in Births.All)
                cases.Add(kind.Data, gesture);
        }
        return cases;
    }

    private async Task<ApiProject> SourceAsync(EngineKind kind)
    {
        var source = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        var (receive, handle) = (await source.AddStepAsync(0, "Recevoir"), await source.AddStepAsync(1, "Traiter"));
        await source.AddFlowAsync(receive.Id, handle.Id);
        return source;
    }

    /// <summary>
    /// Runs the gesture of the administrator, <paramref name="meanwhile"/> done once by others between its reading and its
    /// unit; gives its answer.
    /// </summary>
    private static async Task<ApiResponse> InterruptedAsync(ApiHost host, Func<Task> meanwhile, Func<ApiClient, Task<ApiResponse>> gesture, string login = Logins.Admin, int failures = 0)
    {
        ApiResponse? answer = null;
        var done = 0;
        async Task OnceAsync()
        {
            if (Interlocked.Exchange(ref done, 1) == 0)
                await meanwhile();
        }
        await host.WithServicesAsync(services =>
        {
            services.RemoveAll<StoreSession>();
            services.AddScoped(provider => new StoreSession(provider.GetRequiredService<DatabaseEngine>(), new ScriptedDialect(provider.GetRequiredService<EngineDialect>(), StoreErrorKind.Busy)));
            services.RemoveAll<IUnitOfWork>();
            services.AddScoped<IUnitOfWork>(provider => new Interrupted(new UnitOfWork(provider.GetRequiredService<StoreSession>()), OnceAsync, failures));
        }, login, async client => answer = await gesture(client));
        Assert.True(done == 1, "The gesture wrote nothing: no unit of work began.");
        return answer!;
    }

    private static async Task<string> ProjectsAsync(ApiClient admin) => (await admin.GetAsync("/api/projects")).Ok().GetRawText();

    private static async Task DeleteAsync(ApiProject source)
    {
        using var facilitator = source.Facilitator;
        (await facilitator.DeleteAsync($"/api/projects/{source.Id}?confirmation={source.Code}", await source.ProjectVersionAsync())).Ok(204);
    }

    [Theory]
    [MemberData(nameof(EveryBirth))]
    public async Task A_source_put_in_the_trash_since_it_was_read_is_not_found_and_nothing_is_born(EngineKind kind, string gesture)
    {
        var source = await SourceAsync(kind);
        var birth = await Births.OfAsync(source, gesture);
        using var admin = source.Admin;
        var code = ApiProject.NewCode();
        var left = "";

        var answer = await InterruptedAsync(source.Host, async () =>
        {
            await DeleteAsync(source);
            left = await ProjectsAsync(admin);
        }, client => birth(client, code));

        answer.Refused(404, "INTROUVABLE");
        Assert.Equal(left, await ProjectsAsync(admin));
    }

    [Theory]
    [MemberData(nameof(EveryBirth))]
    public async Task A_source_raised_in_classification_since_it_was_read_gives_its_new_level(EngineKind kind, string gesture)
    {
        var source = await SourceAsync(kind);
        var birth = await Births.OfAsync(source, gesture);
        using var facilitator = source.Facilitator;
        using var admin = source.Admin;

        var answer = await InterruptedAsync(source.Host, async () =>
            (await facilitator.PutAsync($"/api/projects/{source.Id}/classification", new { classification = "strictly_confidential" }, await source.ProjectVersionAsync())).Ok(),
            client => birth(client, ApiProject.NewCode()));

        var born = answer.Ok(201).GetProperty("id").GetGuid();
        Assert.Equal("strictly_confidential", (await admin.GetAsync($"/api/projects/{born}")).Ok().GetProperty("classification").GetString());
    }

    [Theory]
    [MemberData(nameof(EveryBirth))]
    public async Task A_code_taken_since_the_source_was_read_is_refused_as_any_code_taken(EngineKind kind, string gesture)
    {
        var source = await SourceAsync(kind);
        var birth = await Births.OfAsync(source, gesture);
        using var admin = source.Admin;
        var code = ApiProject.NewCode();
        var left = "";

        var answer = await InterruptedAsync(source.Host, async () =>
        {
            (await admin.PostAsync("/api/projects", new { code, name = "Arrivé le premier" })).Ok(201);
            left = await ProjectsAsync(admin);
        }, client => birth(client, code));

        var before = await birth(admin, code);
        Assert.Equal((before.Status, before.Json.GetProperty("code").GetString()), (answer.Status, answer.Json.GetProperty("code").GetString()));
        Assert.Equal((409, "PROJET_CODE_EXISTANT"), (answer.Status, answer.Json.GetProperty("code").GetString()));
        Assert.Equal(left, await ProjectsAsync(admin));
    }

    /// <summary>A unit that a busy base gives up at its end runs again from what was read once: one project, whole.</summary>
    [Theory]
    [MemberData(nameof(EveryBirth))]
    public async Task A_unit_given_up_by_a_busy_base_runs_again_and_one_project_is_born(EngineKind kind, string gesture)
    {
        var source = await SourceAsync(kind);
        var birth = await Births.OfAsync(source, gesture);
        using var admin = source.Admin;
        var code = ApiProject.NewCode();
        var count = (await admin.GetAsync("/api/projects")).Ok().GetArrayLength();

        var answer = await InterruptedAsync(source.Host, () => Task.CompletedTask, client => birth(client, code), failures: 1);

        var born = answer.Ok(201).GetProperty("root_map_id").GetGuid();
        Assert.Equal(count + 1, (await admin.GetAsync("/api/projects")).Ok().GetArrayLength());
        var map = (await admin.GetAsync($"/api/maps/{born}")).Ok().GetProperty("map");
        Assert.Equal((2, 1), (map.GetProperty("steps").GetArrayLength(), map.GetProperty("flows").GetArrayLength()));
    }

    /// <summary>
    /// The only photo of the source, taken away for good by others: a target state and a milestone opened copy its bytes in
    /// their unit. The base changed meanwhile, and the refusal says so; the milestone, gone with its photo, is not told damaged.
    /// </summary>
    [Theory]
    [MemberData(nameof(EveryBirth))]
    public async Task A_photo_gone_since_the_source_was_read_is_a_conflict_of_the_moment_or_is_not_copied(EngineKind kind, string gesture)
    {
        var source = await SourceAsync(kind);
        using var facilitator = source.Facilitator;
        using var admin = source.Admin;
        var photo = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{source.RootMapId}/attachments?kind=photo", CapturePhotos.Png(40, 30), null,
            ("X-File-Name", Uri.EscapeDataString("tableau.png")))).Ok().GetProperty("id").GetGuid();
        var birth = await Births.OfAsync(source, gesture);
        var projects = await ProjectsAsync(admin);

        var answer = await InterruptedAsync(source.Host, async () =>
        {
            foreach (var milestone in Of((await facilitator.GetAsync(MilestonesUrl(source.Id))).Ok()))
                Assert.InRange((await facilitator.DeleteAsync(Milestone(source.Id, IdOf(milestone)), VersionOf(milestone))).Status, 200, 204);
            (await facilitator.DeleteAsync($"/api/attachments/{photo}", 1)).Ok();
            Assert.NotEmpty((await CoreGestures.PurgeAsync(source.Host, 400)).Purged);
        }, client => birth(client, ApiProject.NewCode()));

        // A duplicate and a proposal carry no image (AR-10).
        if (gesture is Births.Duplicate or Births.Proposal)
        {
            answer.Ok(201);
            return;
        }
        answer.Refused(409, "CONFLIT_INTEGRITE");
        Assert.Equal(projects, await ProjectsAsync(admin));
    }

    /// <summary>What becomes of the source of a target state while its reference is read again on it.</summary>
    public static TheoryData<EngineKind, string> Fates()
    {
        var cases = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            foreach (var fate in new[] { "deleted", "replaced", "closed to the person" })
                cases.Add(kind.Data, fate);
        }
        return cases;
    }

    /// <summary>
    /// The reference is kept as it was, with a conflict of the moment; asked again, the gesture answers for the state the
    /// source is in then: gone, out of the projects of the person, or replaced by a project whose reference is read.
    /// </summary>
    [Theory]
    [MemberData(nameof(Fates))]
    public async Task A_source_gone_since_it_was_read_leaves_the_reference_as_it_was(EngineKind kind, string fate)
    {
        var source = await SourceAsync(kind);
        using var admin = source.Admin;
        using var facilitator = source.Facilitator;
        var target = (await admin.PostAsync($"/api/projects/{source.Id}/target", new { code = ApiProject.NewCode(), name = "Cible", label = "Au départ" })).Ok(201).GetProperty("id").GetGuid();
        var package = (await admin.PostAsync($"/api/projects/{source.Id}/export", new { without_people = false })).Bytes;
        Task<ApiResponse> RefreshAsync(ApiClient client) => client.PostAsync($"/api/projects/{target}/baseline", new { label = "Relue" });
        async Task<string> ReferenceAsync() => (await admin.GetAsync($"/api/projects/{target}/snapshots")).Ok().GetProperty("baseline").GetRawText();
        var reference = await ReferenceAsync();

        var answer = await InterruptedAsync(source.Host, async () =>
        {
            if (fate == "deleted")
                await DeleteAsync(source);
            else if (fate == "replaced")
                (await admin.SendAsync(HttpMethod.Post, $"/api/projects/{source.Id}/import?with_members=true", package, await source.ProjectVersionAsync())).Ok(201);
            else
                (await admin.PutAsync($"/api/projects/{source.Id}/members", new object[] { new { login = Logins.Admin, role = "facilitator", is_sponsor = false } }, await source.ProjectVersionAsync())).Ok();
        }, RefreshAsync, Logins.Facilitator);

        answer.Refused(409, "CONFLIT_INTEGRITE");
        Assert.Equal(reference, await ReferenceAsync());
        var again = await RefreshAsync(facilitator);
        if (fate == "deleted")
            again.Refused(400, "VALEUR_INVALIDE");
        else if (fate == "replaced")
            Assert.Equal("Relue", again.Ok().GetProperty("baseline").GetProperty("label").GetString());
        else
            again.Refused(403, "ACCES_REFUSE");
    }
}
