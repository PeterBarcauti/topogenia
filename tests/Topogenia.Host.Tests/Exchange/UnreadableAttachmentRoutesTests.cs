// UnreadableAttachmentRoutesTests.cs
// The export of a project and its target state refused for an image of a live attachment the base no longer reads: the sentence names the image and says what to do, which is enough to go on; the race of a target state keeps the conflict of a base that changed meanwhile (3.6, lot 13, independent review of the fixes, m-DD-2).

using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Host.Tests.Exchange;

public sealed class UnreadableAttachmentRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Name = "tableau.png";

    private static readonly byte[] Photo = CapturePhotos.Png(640, 480);

    private static readonly string Mark = Convert.ToHexStringLower(SHA256.HashData(Photo));

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Export(ApiProject project) => $"/api/projects/{project.Id}/export";

    private static string TargetOf(ApiProject project) => $"/api/projects/{project.Id}/target";

    private static object Target() => new { code = ApiProject.NewCode(), name = "Etat cible", label = "Etat actuel" };

    /// <summary>An operation of the core on the attachments of the project, written with its bytes in one unit: no route of the API gives it yet.</summary>
    private static async Task<T> OperateAsync<T>(ApiProject project, Func<ProjectWorkspace, OperationContext, T> operation,
        Func<IMilestoneContentStore, CancellationToken, Task>? beside = null)
    {
        await using var scope = project.Host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        return await services.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            var store = services.GetRequiredService<IWorkspaceStore>();
            var workspace = (await store.LoadAsync(project.Id, WorkspaceContent.All, token))!;
            var context = new OperationContext(workspace.Project.CreatedBy, DateTime.UtcNow, "fr", AppSettings.Default);
            var given = operation(workspace, context);
            await store.SaveAsync(workspace.Commit(context), token);
            if (beside is not null)
                await beside(services.GetRequiredService<IMilestoneContentStore>(), token);
            return given;
        }, Token);
    }

    /// <summary>A project with a step and a photo on its root map, its bytes beside it when <paramref name="kept"/>.</summary>
    private static async Task<(ApiProject Project, Guid Attachment)> ProjectAsync(ApiHost host, bool kept)
    {
        var project = await ApiProject.CreateAsync(host);
        await project.AddStepAsync(0, "Mesurer");
        var attachment = await OperateAsync(project,
            (workspace, context) => AttachmentOperations.Attach(workspace, context,
                new AttachRequest(project.RootMapId, "photo", Name, "image/png", Mark, Photo.Length, 640, 480)).Id,
            (contents, token) => kept ? contents.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [Mark] = Photo }, token) : Task.CompletedTask);
        return (project, attachment);
    }

    /// <summary>
    /// The person reads which image is at fault and what to do, in the language asked for, at the export as at the target
    /// state; the image removed from its map as the sentence says, both are made.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_that_no_longer_reads_is_named_and_the_export_is_made_once_it_is_removed_from_its_map(EngineKind kind)
    {
        var (project, attachment) = await ProjectAsync(await hosts.OfAsync(kind), kept: false);
        using var admin = project.Admin;
        var sentences = new Dictionary<string, string>
        {
            ["fr"] = "L'image « tableau.png » ne peut pas être relue : elle a peut-être été abîmée. Retirez-la ou remplacez-la sur sa carte pour continuer.",
            ["en"] = "The image “tableau.png” cannot be read: it may have been damaged. Remove or replace it on its map to continue.",
        };
        foreach (var (language, sentence) in sentences)
        {
            foreach (var (url, body) in new[] { (Export(project), new { without_people = true }), (TargetOf(project), Target()) })
            {
                var refused = await admin.SendAsync(HttpMethod.Post, url, body, null, ("Accept-Language", language));
                var details = refused.Refused(409, "PIECE_JOINTE_ILLISIBLE");
                Assert.Equal((attachment, Name), (details.GetProperty("attachment").GetGuid(), details.GetProperty("name").GetString()));
                Assert.Equal(sentence, refused.Json.GetProperty("message").GetString());
            }
        }

        await OperateAsync(project, (workspace, context) => AttachmentOperations.Remove(workspace, context, attachment));

        var package = await admin.PostAsync(Export(project), new { without_people = true });
        Assert.True(package.Status == 200, package.Body);
        (await admin.PostAsync(TargetOf(project), Target())).Ok(201);
    }

    /// <summary>
    /// The image goes between the package of a target state and the copy of its bytes: nothing is damaged, the base changed
    /// meanwhile, and the refusal says so without an image to blame; nothing is written, and the next request makes it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_gone_while_the_target_state_is_made_stays_the_conflict_of_a_base_that_changed(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(await hosts.OfAsync(kind), kept: true);
        using var admin = project.Admin;
        var projects = (await admin.GetAsync("/api/projects")).Ok().GetRawText();

        await project.Host.WithServicesAsync(services =>
        {
            services.RemoveAll<IMilestoneContentStore>();
            services.AddScoped<IMilestoneContentStore>(provider => new ErasedBeforeCopyStore(new MilestoneContentStore(provider.GetRequiredService<StoreSession>())));
        }, Logins.Admin, async racing =>
        {
            var refused = await racing.PostAsync(TargetOf(project), Target());
            var details = refused.Refused(409, "CONFLIT_INTEGRITE");
            Assert.False(details.TryGetProperty("attachment", out _) || details.TryGetProperty("name", out _), refused.Body);
            Assert.Equal("La carte a changé entre-temps : l'action n'a pas été faite. Recharger la carte.", refused.Json.GetProperty("message").GetString());
        });

        Assert.Equal(projects, (await admin.GetAsync("/api/projects")).Ok().GetRawText());
        (await admin.PostAsync(TargetOf(project), Target())).Ok(201);
    }

    /// <summary>The store of the host, the bytes of the source erased just before they are copied.</summary>
    private sealed class ErasedBeforeCopyStore(IMilestoneContentStore inner) : IMilestoneContentStore
    {
        public async Task CopyAttachmentsAsync(Guid sourceProjectId, Guid targetProjectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
        {
            await inner.EraseAttachmentsAsync(sourceProjectId, marks, cancellationToken);
            await inner.CopyAttachmentsAsync(sourceProjectId, targetProjectId, marks, cancellationToken);
        }

        public Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken) => inner.ReadAsync(milestoneId, cancellationToken);

        public Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken) =>
            inner.OfMilestonesAsync(milestoneIds, cancellationToken);

        public Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken) => inner.AddAsync(milestoneId, content, cancellationToken);

        public Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken) => inner.AddAsync(contents, cancellationToken);

        public Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken) => inner.EraseAsync(milestoneIds, cancellationToken);

        public Task EraseAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
            inner.EraseAttachmentsAsync(projectId, marks, cancellationToken);

        public Task<IReadOnlyDictionary<string, byte[]>> ReadAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
            inner.ReadAttachmentsAsync(projectId, marks, cancellationToken);

        public Task AddAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.AddAttachmentsAsync(projectId, contents, cancellationToken);

        public Task WriteAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.WriteAttachmentsAsync(projectId, contents, cancellationToken);
    }
}
