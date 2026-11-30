// ReplacementAllOrNothingRoutesTests.cs
// The replacement of a project by a package through the whole host on both databases, all or nothing: a refusal raised while the package is written, after the replaced project went to the trash, leaves the replaced project live and nothing of the package written.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Audit;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Errors;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class ReplacementAllOrNothingRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// The store of the voices refuses what an import adds: the last write of `PackageImportReplies.WriteAsync`, after the
    /// replaced project went to the trash with its audit event and after the records of the package.
    /// </summary>
    public sealed class RefusingVoices : IPresentationVoiceStore
    {
        public Task<IReadOnlyList<PresentationVoice>> OfProjectAsync(Guid projectId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<PresentationVoice>>([]);

        public Task WriteAsync(VoiceWrite write, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task AddAsync(IReadOnlyList<PresentationVoice> voices, CancellationToken cancellationToken) =>
            throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_refusal_while_the_package_is_written_leaves_the_replaced_project_live_and_nothing_of_the_package(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var export = await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = false });
        Assert.True(export.Status == 200, export.Body);
        var version = await project.ProjectVersionAsync();

        await project.Host.WithServicesAsync(services => services.AddScoped<IPresentationVoiceStore, RefusingVoices>(), Logins.Facilitator, async refused =>
            (await refused.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=true", export.Bytes, version)).Refused(400, "REQUETE_INVALIDE"));

        var detail = (await facilitator.GetAsync($"/api/projects/{project.Id}")).Ok();
        Assert.Equal((project.Code, version), (detail.GetProperty("code").GetString(), detail.GetProperty("version").GetInt32()));
        // The package takes the code of the replaced project: one project only bears it, the replaced one, never trashed.
        var bearing = (await facilitator.GetAsync("/api/projects")).Ok().EnumerateArray().Where(entry => entry.GetProperty("code").GetString() == project.Code).ToList();
        Assert.Equal(project.Id, Assert.Single(bearing).GetProperty("id").GetGuid());
        Assert.Empty((await admin.GetAsync($"/api/admin/audit?project_id={project.Id}&kind={AuditKinds.ProjectTrashed}")).Ok().EnumerateArray());
        (await facilitator.GetAsync($"/api/maps/{project.RootMapId}")).Ok();
    }
}
