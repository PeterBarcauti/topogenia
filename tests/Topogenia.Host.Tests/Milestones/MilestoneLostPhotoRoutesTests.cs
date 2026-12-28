// MilestoneLostPhotoRoutesTests.cs
// The opening of a milestone one photo of which the store no longer holds, or holds damaged, through the whole host (3.6, lot 13): JALON_ILLISIBLE on that milestone, nothing written, the project and its other milestones as they were.

using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Persistence.Tests.Infrastructure;
using static Topogenia.Host.Tests.Milestones.MilestoneCalls;

namespace Topogenia.Host.Tests.Milestones;

/// <summary>
/// The content a milestone keeps cites its photos by mark; their bytes are kept beside it, once per project. A base
/// restored in part can hold the milestone and miss a photo: the milestone still compares (its content reads whole), and
/// its opening, which needs the bytes, is refused as the one of any milestone that cannot be read again. So is the one of
/// a photo whose bytes are no longer those of its mark: opened, the new project would refuse to be exported later.
/// </summary>
public sealed class MilestoneLostPhotoRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static string Mark(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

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

    private static async Task<ProjectWorkspace> WorkspaceAsync(ApiHost host, Guid projectId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All, Token))!;
    }

    private static async Task<IReadOnlyDictionary<string, byte[]>> BytesAsync(ApiHost host, Guid projectId, params string[] marks)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAttachmentsAsync(projectId, marks, Token);
    }

    /// <summary>The photos set on the root map of the project, their bytes beside them, as an import writes them.</summary>
    private static async Task PhotosAsync(ApiProject project, IReadOnlyList<byte[]> photos)
    {
        var source = (await WorkspaceAsync(project.Host, project.Id)).Project;
        var headers = photos.Select((photo, rank) => new MapAttachment(Guid.NewGuid(), project.Id, project.RootMapId, AttachmentKind.Photo, $"tableau-{rank}.png",
            AttachmentMediaType.Png, Mark(photo), photo.Length, 640, 480, source.CreatedAt, source.CreatedBy, null, null, null, null, 1)).ToList();
        await InUnitAsync(project.Host, async (services, token) =>
        {
            await services.GetRequiredService<IWorkspaceStore>().SaveAsync(new ChangeSet([.. headers.Select(header => new RecordChange(ChangeKind.Created, null, header))]), token);
            await services.GetRequiredService<IMilestoneContentStore>().AddAttachmentsAsync(project.Id, photos.ToDictionary(Mark), token);
        });
    }

    /// <summary>The bytes the project keeps for a mark replaced by others, in the base, where no gesture of the application does it.</summary>
    private static Task ReplaceAsync(ApiProject project, string mark, byte[] content) => InUnitAsync(project.Host, async (services, token) =>
    {
        var store = services.GetRequiredService<IMilestoneContentStore>();
        await store.EraseAttachmentsAsync(project.Id, [mark], token);
        await store.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [mark] = content }, token);
    });

    /// <summary>
    /// Whoever may not open a milestone is refused the same way on the one that cannot be read and on any other, even one
    /// that does not exist: the refusal of the right comes first, and tells nothing of the state of a content.
    /// </summary>
    private static async Task AssertNoOtherRoleLearnsOfItAsync(ApiProject project, Guid unreadable, Guid other)
    {
        using var facilitator = project.Facilitator;
        using var contributor = project.Contributor;
        using var reader = project.Reader;
        foreach (var client in new[] { facilitator, contributor, reader })
        {
            var refusals = new List<string>();
            foreach (var milestone in new[] { unreadable, other })
            {
                var refused = await client.PostAsync(Open(project.Id, milestone), new { code = ApiProject.NewCode() });
                refused.Refused(403, "ACCES_REFUSE");
                refusals.Add($"{refused.Json.GetProperty("message")} {refused.Json.GetProperty("details")}");
            }
            Assert.Equal(refusals[1], refusals[0]);
            Assert.DoesNotContain(unreadable.ToString(), refusals[0], StringComparison.OrdinalIgnoreCase);
        }
    }

    private static async Task<string> ProjectsAsync(ApiClient admin) => (await admin.GetAsync("/api/projects")).Ok().GetRawText();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_one_photo_of_which_is_lost_is_refused_at_its_opening_and_nothing_is_written(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await project.AddStepAsync(0, "Mesurer");
        var sound = IdOf(await SetAsync(project, "Avant les photos"));
        // The bytes are copied in the order of their marks: the lost photo is the last one, so that another one is copied before it is missed.
        byte[][] photos = [.. new[] { CapturePhotos.Png(640, 480), CapturePhotos.Png(640, 480, CapturePhotos.Chunk("tEXt", 1)) }.OrderBy(Mark, StringComparer.Ordinal)];
        await PhotosAsync(project, photos);
        var damaged = IdOf(await SetAsync(project, "Avec les photos"));
        var (kept, lost) = (Mark(photos[0]), Mark(photos[1]));
        await InUnitAsync(project.Host, (services, token) => services.GetRequiredService<IMilestoneContentStore>().EraseAttachmentsAsync(project.Id, [lost], token));
        using var admin = project.Admin;
        using var reader = project.Reader;
        var (projects, version) = (await ProjectsAsync(admin), await project.ProjectVersionAsync());
        var before = await WorkspaceAsync(project.Host, project.Id);
        var code = ApiProject.NewCode();

        var refused = await admin.PostAsync(Open(project.Id, damaged), new { code });

        Assert.Equal(damaged, refused.Refused(409, "JALON_ILLISIBLE").GetProperty("milestone").GetGuid());
        await AssertNoOtherRoleLearnsOfItAsync(project, damaged, sound);
        // Nothing is written: no project more, the one of the milestone as it was, its records, its version and the bytes it still has.
        Assert.Equal(projects, await ProjectsAsync(admin));
        Assert.Equal(version, await project.ProjectVersionAsync());
        var after = await WorkspaceAsync(project.Host, project.Id);
        Assert.Equal(before.Project, after.Project);
        Assert.Equal(before.All<MapAttachment>().OrderBy(header => header.Id), after.All<MapAttachment>().OrderBy(header => header.Id));
        Assert.Equal(before.All<Milestone>().OrderBy(milestone => milestone.Id), after.All<Milestone>().OrderBy(milestone => milestone.Id));
        Assert.Equal([kept], (await BytesAsync(project.Host, project.Id, kept, lost)).Keys);
        // The milestone still compares, for its content reads whole; the other milestone opens, under the code refused just before.
        (await reader.GetAsync(Comparison(project.Id, damaged.ToString(), "current"))).Ok();
        var opened = (await admin.PostAsync(Open(project.Id, sound), new { code })).Ok(201);
        Assert.Equal(code, opened.GetProperty("code").GetString());
        // The bytes given back, the same milestone opens with its two photos.
        await InUnitAsync(project.Host, (services, token) =>
            services.GetRequiredService<IMilestoneContentStore>().AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [lost] = photos[1] }, token));
        var whole = (await admin.PostAsync(Open(project.Id, damaged), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();
        var bytes = await BytesAsync(project.Host, whole, kept, lost);
        Assert.Equal(photos[0], bytes[kept]);
        Assert.Equal(photos[1], bytes[lost]);
    }

    /// <summary>What a damaged base leaves of a photo: its bytes cut short, or one of them changed, its size and its header still those of the photo.</summary>
    public static TheoryData<EngineKind, string> Damages()
    {
        var data = new TheoryData<EngineKind, string>();
        foreach (var kind in Engines.All)
        {
            foreach (var damage in new[] { "cut", "changed" })
                data.Add(kind.Data, damage);
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(Damages))]
    public async Task A_milestone_one_photo_of_which_is_damaged_is_refused_at_its_opening_and_nothing_is_written(EngineKind kind, string damage)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        await project.AddStepAsync(0, "Mesurer");
        // The damaged photo is the last one in the order of the marks: the other one is copied before it is met.
        byte[][] photos = [.. new[] { CapturePhotos.Png(640, 480), CapturePhotos.Png(640, 480, CapturePhotos.Chunk("tEXt", 1)) }.OrderBy(Mark, StringComparer.Ordinal)];
        await PhotosAsync(project, photos);
        var milestone = IdOf(await SetAsync(project, "Avec les photos"));
        var (sound, damaged) = (Mark(photos[0]), Mark(photos[1]));
        var left = damage == "cut" ? photos[1][..^8] : [.. photos[1][..^1], (byte)(photos[1][^1] ^ 1)];
        await ReplaceAsync(project, damaged, left);
        using var admin = project.Admin;
        using var reader = project.Reader;
        var (projects, version) = (await ProjectsAsync(admin), await project.ProjectVersionAsync());
        var code = ApiProject.NewCode();

        var refused = await admin.PostAsync(Open(project.Id, milestone), new { code });

        Assert.Equal(milestone, refused.Refused(409, "JALON_ILLISIBLE").GetProperty("milestone").GetGuid());
        await AssertNoOtherRoleLearnsOfItAsync(project, milestone, Guid.NewGuid());
        // Nothing is written: no project more, the one of the milestone as it was, its photos as they are, never repaired in silence.
        Assert.Equal(projects, await ProjectsAsync(admin));
        Assert.Equal(version, await project.ProjectVersionAsync());
        var bytes = await BytesAsync(project.Host, project.Id, sound, damaged);
        Assert.Equal(photos[0], bytes[sound]);
        Assert.Equal(left, bytes[damaged]);
        // The milestone still compares, for its content reads whole.
        (await reader.GetAsync(Comparison(project.Id, milestone.ToString(), "current"))).Ok();
        // The bytes given back, the same milestone opens under the code refused just before, with its two photos.
        await ReplaceAsync(project, damaged, photos[1]);
        var whole = (await admin.PostAsync(Open(project.Id, milestone), new { code })).Ok(201).GetProperty("id").GetGuid();
        var copied = await BytesAsync(project.Host, whole, sound, damaged);
        Assert.Equal(photos[0], copied[sound]);
        Assert.Equal(photos[1], copied[damaged]);
    }
}
