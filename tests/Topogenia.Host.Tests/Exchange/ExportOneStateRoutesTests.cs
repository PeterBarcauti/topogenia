// ExportOneStateRoutesTests.cs
// The export of a project and the creation of its target state through the whole host, against what changes or is lost meanwhile: every read of an export sees one state of the base, a milestone deleted between two of them included, and a content of an attachment the base no longer keeps, or keeps damaged, is a conflict of this base, never the refusal of a file received (3.6, lot 13, independent review of the rights and of the data, M-DD-2).

using System.IO.Compression;
using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Exchange;

public sealed class ExportOneStateRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Mark(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    private static string Export(ApiProject project) => $"/api/projects/{project.Id}/export";

    private static object Target() => new { code = ApiProject.NewCode(), name = "Etat cible", label = "Etat actuel" };

    /// <summary>Work on the stores of the host, in one unit as a request does.</summary>
    private static async Task InUnitAsync(ApiHost host, Func<IServiceProvider, CancellationToken, Task> work)
    {
        await using var scope = host.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            await work(scope.ServiceProvider, token);
            return true;
        }, Token);
    }

    /// <summary>A project with a step and a photo on its root map, its bytes beside it; the header of the photo and its bytes.</summary>
    private static async Task<(ApiProject Project, MapAttachment Header, byte[] Photo)> ProjectAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        await project.AddStepAsync(0, "Mesurer");
        var photo = CapturePhotos.Png(640, 480);
        var header = new MapAttachment(Guid.NewGuid(), project.Id, project.RootMapId, AttachmentKind.Photo, "tableau.png", AttachmentMediaType.Png, Mark(photo),
            photo.Length, 640, 480, default, default, null, null, null, null, 1);
        await InUnitAsync(host, async (services, token) =>
        {
            var source = (await services.GetRequiredService<IWorkspaceStore>().LoadAsync(project.Id, WorkspaceContent.None, token))!.Project;
            header = header with { CreatedAt = source.CreatedAt, CreatedBy = source.CreatedBy };
            await services.GetRequiredService<IWorkspaceStore>().SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Created, null, header)]), token);
            await services.GetRequiredService<IMilestoneContentStore>().AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [header.ContentSha256] = photo }, token);
        });
        return (project, header, photo);
    }

    /// <summary>The header of the photo gone from the map for good, as a purge leaves it: a milestone alone cites its bytes.</summary>
    private static Task WithoutHeaderAsync(ApiProject project, MapAttachment header) => InUnitAsync(project.Host, (services, token) =>
        services.GetRequiredService<IWorkspaceStore>().SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Removed, header, null)]), token));

    private static IReadOnlyList<string> EntriesOf(ApiResponse package)
    {
        using var archive = new ZipArchive(new MemoryStream(package.Bytes));
        return [.. archive.Entries.Select(entry => entry.FullName)];
    }

    /// <summary>What another request does while an export is between two of its reads.</summary>
    public static TheoryData<EngineKind, string> Moments()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "before the contents of the milestones");
            data.Add(kind.Data, "before the contents of the attachments");
        }
        return data;
    }

    /// <summary>
    /// A milestone that alone cites a photo is deleted by another person between two reads of the export, its bytes with it:
    /// the export gives the state it began with, the milestone and its photo whole; the next one gives the state after.
    /// </summary>
    [Theory]
    [MemberData(nameof(Moments))]
    public async Task An_export_gives_the_state_it_began_with_whatever_goes_between_two_of_its_reads(EngineKind kind, string moment)
    {
        var host = await hosts.OfAsync(kind);
        var (project, header, _) = await ProjectAsync(host);
        var milestone = await SetAsync(project, "Avant le tri");
        await WithoutHeaderAsync(project, header);
        using var facilitator = project.Facilitator;
        var deleted = 0;
        async Task DeleteAsync(string now)
        {
            if (now == moment && Interlocked.Exchange(ref deleted, 1) == 0)
                Assert.InRange((await facilitator.DeleteAsync(Milestone(project.Id, IdOf(milestone)), VersionOf(milestone))).Status, 200, 204);
        }

        await host.WithServicesAsync(services =>
        {
            services.RemoveAll<IMilestoneContentStore>();
            services.AddScoped<IMilestoneContentStore>(provider => new InterruptedStore(new MilestoneContentStore(provider.GetRequiredService<StoreSession>()), DeleteAsync));
        }, Logins.Facilitator, async exporter =>
        {
            var package = await exporter.PostAsync(Export(project), new { without_people = true, with_milestones = true });
            Assert.True(package.Status == 200, package.Body);
            var entries = EntriesOf(package);
            Assert.Contains("milestones.json", entries);
            Assert.Contains(entries, entry => entry.Contains(header.ContentSha256, StringComparison.Ordinal));
        });

        Assert.Equal(1, deleted);
        Assert.Empty(Of((await facilitator.GetAsync(MilestonesUrl(project.Id))).Ok()));
        var after = await facilitator.PostAsync(Export(project), new { without_people = true, with_milestones = true });
        Assert.Equal(200, after.Status);
        Assert.DoesNotContain(EntriesOf(after), entry => entry.Contains(header.ContentSha256, StringComparison.Ordinal));
    }

    /// <summary>What a base restored in part, or a damaged disk, leaves of the photo.</summary>
    public static TheoryData<EngineKind, string> Losses()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "lost");
            data.Add(kind.Data, "cut");
            data.Add(kind.Data, "changed");
        }
        return data;
    }

    /// <summary>The bytes the base keeps of a photo, damaged as told, or none.</summary>
    private static Task DamageAsync(ApiProject project, string mark, byte[] photo, string loss) => InUnitAsync(project.Host, async (services, token) =>
    {
        var store = services.GetRequiredService<IMilestoneContentStore>();
        await store.EraseAttachmentsAsync(project.Id, [mark], token);
        if (loss != "lost")
        {
            byte[] left = loss == "cut" ? photo[..^8] : [.. photo[..^1], (byte)(photo[^1] ^ 1)];
            await store.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [mark] = left }, token);
        }
    });

    /// <summary>
    /// The photo of a live map is lost or damaged in the base: the export and the target state are refused as a conflict of
    /// this base that names the file, without a word of a package received; nothing is written, and the photo given back,
    /// both are made.
    /// </summary>
    [Theory]
    [MemberData(nameof(Losses))]
    public async Task A_photo_the_base_lost_or_damaged_is_a_conflict_that_names_it_never_a_package_refused(EngineKind kind, string loss)
    {
        var (project, header, photo) = await ProjectAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        await DamageAsync(project, header.ContentSha256, photo, loss);
        var projects = (await admin.GetAsync("/api/projects")).Ok().GetRawText();

        foreach (var refused in new[]
        {
            await facilitator.PostAsync(Export(project), new { without_people = false }), await admin.PostAsync($"/api/projects/{project.Id}/target", Target()),
        })
        {
            var details = refused.Refused(409, "PIECE_JOINTE_ILLISIBLE");
            Assert.Equal((header.Id, header.Name), (details.GetProperty("attachment").GetGuid(), details.GetProperty("name").GetString()));
            // What the person reads, as the ADR 162 tells it.
            Assert.Equal("L'image « tableau.png » ne peut pas être relue : elle a peut-être été abîmée. Retirez-la ou remplacez-la sur sa carte pour continuer.",
                refused.Json.GetProperty("message").GetString());
        }
        Assert.Equal(projects, (await admin.GetAsync("/api/projects")).Ok().GetRawText());

        await InUnitAsync(project.Host, async (services, token) =>
        {
            var store = services.GetRequiredService<IMilestoneContentStore>();
            await store.EraseAttachmentsAsync(project.Id, [header.ContentSha256], token);
            await store.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [header.ContentSha256] = photo }, token);
        });
        Assert.Equal(200, (await facilitator.PostAsync(Export(project), new { without_people = false })).Status);
        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", Target())).Ok(201).GetProperty("id").GetGuid();
        await using var scope = project.Host.Services.CreateAsyncScope();
        var copied = await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAttachmentsAsync(target, [header.ContentSha256], Token);
        Assert.Equal(photo, copied[header.ContentSha256]);
    }

    /// <summary>The photo a milestone alone cites is lost: that milestone no longer reads whole, and it is the one the refusal names; the export without the milestones is made.</summary>
    [Theory]
    [MemberData(nameof(Losses))]
    public async Task A_photo_a_milestone_alone_cites_lost_or_damaged_is_told_on_that_milestone(EngineKind kind, string loss)
    {
        var (project, header, photo) = await ProjectAsync(await hosts.OfAsync(kind));
        var milestone = await SetAsync(project, "Avant le tri");
        await WithoutHeaderAsync(project, header);
        await DamageAsync(project, header.ContentSha256, photo, loss);
        using var facilitator = project.Facilitator;

        var refused = await facilitator.PostAsync(Export(project), new { without_people = true });

        Assert.Equal(IdOf(milestone), refused.Refused(409, "JALON_ILLISIBLE").GetProperty("milestone").GetGuid());
        Assert.Equal("Le contenu de ce jalon ne peut pas être relu : il a peut-être été abîmé. Les autres jalons restent utilisables.",
            refused.Json.GetProperty("message").GetString());
        Assert.Equal(200, (await facilitator.PostAsync(Export(project), new { without_people = true, with_milestones = false })).Status);
    }

    /// <summary>The store of the host, another request let through before the reads of an export that follow the one of the project.</summary>
    private sealed class InterruptedStore(IMilestoneContentStore inner, Func<string, Task> before) : IMilestoneContentStore
    {
        public Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken) => inner.ReadAsync(milestoneId, cancellationToken);

        public async Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken)
        {
            await before("before the contents of the milestones");
            return await inner.OfMilestonesAsync(milestoneIds, cancellationToken);
        }

        public Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken) => inner.AddAsync(milestoneId, content, cancellationToken);

        public Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken) => inner.AddAsync(contents, cancellationToken);

        public Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken) => inner.EraseAsync(milestoneIds, cancellationToken);

        public Task EraseAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
            inner.EraseAttachmentsAsync(projectId, marks, cancellationToken);

        public Task CopyAttachmentsAsync(Guid sourceProjectId, Guid targetProjectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
            inner.CopyAttachmentsAsync(sourceProjectId, targetProjectId, marks, cancellationToken);

        public async Task<IReadOnlyDictionary<string, byte[]>> ReadAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
        {
            await before("before the contents of the attachments");
            return await inner.ReadAttachmentsAsync(projectId, marks, cancellationToken);
        }

        public Task AddAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.AddAttachmentsAsync(projectId, contents, cancellationToken);

        public Task WriteAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.WriteAttachmentsAsync(projectId, contents, cancellationToken);
    }
}
