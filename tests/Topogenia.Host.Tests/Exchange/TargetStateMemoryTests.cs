// TargetStateMemoryTests.cs
// The creation of the target state of a project with photos, through the whole host: the bytes read from the source, the package written in memory and the bytes read back from it are let go before the target is written, so that the writes never hold the volume of the photos three times (3.6, lot 13, independent review of the rights and of the data, M-DD-2).

using System.Runtime.CompilerServices;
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

namespace Topogenia.Host.Tests.Exchange;

public sealed class TargetStateMemoryTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const int Photos = 4;

    private const int PhotoBytes = 4 * 1024 * 1024;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>What the host still holds of the contents at the moment the target copies them: how many arrays of each origin are alive.</summary>
    private sealed class Witness
    {
        private readonly List<(string Origin, WeakReference Bytes)> followed = [];

        /// <summary>The arrays alive when the copy began, by origin; null while no copy began.</summary>
        public IReadOnlyList<string>? AtTheCopy { get; private set; }

        /// <summary>The managed memory in use when the copy began, once collected.</summary>
        public long MemoryAtTheCopy { get; private set; }

        [MethodImpl(MethodImplOptions.NoInlining)]
        public void Follow(string origin, IEnumerable<byte[]> contents) => followed.AddRange(contents.Select(content => (origin, new WeakReference(content))));

        public void Look()
        {
            for (var round = 0; round < 3; round++)
            {
                GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, blocking: true);
                GC.WaitForPendingFinalizers();
            }
            MemoryAtTheCopy = GC.GetTotalMemory(forceFullCollection: true);
            AtTheCopy = [.. followed.Where(item => item.Bytes.IsAlive).Select(item => item.Origin)];
        }
    }

    /// <summary>A photo of the size given: the picture of the captures, then bytes nothing compresses.</summary>
    private static byte[] Photo()
    {
        var picture = CapturePhotos.Png(640, 480);
        return [.. picture, .. RandomNumberGenerator.GetBytes(PhotoBytes - picture.Length)];
    }

    private static async Task<ApiProject> ProjectAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host);
        await project.AddStepAsync(0, "Mesurer");
        await using var scope = host.Services.CreateAsyncScope();
        var (unit, store, contents) = (scope.ServiceProvider.GetRequiredService<IUnitOfWork>(), scope.ServiceProvider.GetRequiredService<IWorkspaceStore>(),
            scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>());
        await unit.RunAsync(async token =>
        {
            var source = (await store.LoadAsync(project.Id, WorkspaceContent.None, token))!.Project;
            for (var index = 0; index < Photos; index++)
            {
                var photo = Photo();
                var mark = Convert.ToHexStringLower(SHA256.HashData(photo));
                var header = new MapAttachment(Guid.NewGuid(), project.Id, project.RootMapId, AttachmentKind.Photo, $"tableau {index}.png", AttachmentMediaType.Png, mark,
                    photo.Length, 640, 480, source.CreatedAt, source.CreatedBy, null, null, null, null, 1);
                await store.SaveAsync(new ChangeSet([new RecordChange(ChangeKind.Created, null, header)]), token);
                await contents.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [mark] = photo }, token);
            }
            return true;
        }, Token);
        return project;
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_photos_read_written_and_read_back_are_let_go_before_the_target_is_written(EngineKind kind)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ProjectAsync(host);
        var witness = new Witness();

        await host.WithServicesAsync(services =>
        {
            services.RemoveAll<IMilestoneContentStore>();
            services.AddScoped<IMilestoneContentStore>(provider => new WatchedStore(new MilestoneContentStore(provider.GetRequiredService<StoreSession>()), witness));
            var (exporter, importer) = (services.Last(service => service.ServiceType == typeof(IPackageExporter)), services.Last(service => service.ServiceType == typeof(IPackageImporter)));
            services.Replace(ServiceDescriptor.Describe(typeof(IPackageExporter), provider => new WatchedExporter((IPackageExporter)Made(provider, exporter), witness), exporter.Lifetime));
            services.Replace(ServiceDescriptor.Describe(typeof(IPackageImporter), provider => new WatchedImporter((IPackageImporter)Made(provider, importer), witness), importer.Lifetime));
        }, Logins.Admin, async admin =>
            (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Etat cible", label = "Etat actuel" })).Ok(201));

        TestContext.Current.SendDiagnosticMessage($"Managed memory when the copy began: {witness.MemoryAtTheCopy / (1024 * 1024)} MiB, for {Photos * PhotoBytes / (1024 * 1024)} MiB of photos.");
        Assert.NotNull(witness.AtTheCopy);
        Assert.Empty(witness.AtTheCopy);
    }

    private static object Made(IServiceProvider provider, ServiceDescriptor service) =>
        service.ImplementationInstance ?? service.ImplementationFactory?.Invoke(provider) ?? ActivatorUtilities.CreateInstance(provider, service.ImplementationType!);

    /// <summary>The writer of the host, the bytes of each package followed.</summary>
    private sealed class WatchedExporter(IPackageExporter inner, Witness witness) : IPackageExporter
    {
        public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => inner.UsersNamedBy(workspace);

        public byte[] Write(PackageRequest request)
        {
            var written = inner.Write(request);
            witness.Follow("package written", [written]);
            return written;
        }

        public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace) => inner.Describe(workspace);

        public string FileName(Project project, DateTime exportedAt) => inner.FileName(project, exportedAt);
    }

    /// <summary>The reader of the host, the contents of each package read followed.</summary>
    private sealed class WatchedImporter(IPackageImporter inner, Witness witness) : IPackageImporter
    {
        public IReadPackage Read(byte[] content)
        {
            var package = inner.Read(content);
            witness.Follow("contents read back", package.AttachmentContents.Values);
            return package;
        }

        public IReadOnlyList<IRecord> Build(IReadPackage package, ImportPlan plan) => inner.Build(package, plan);

        public RebuiltPackage Rebuild(IReadPackage package, ImportPlan plan) => inner.Rebuild(package, plan);
    }

    /// <summary>The store of the host: the contents read from the source followed, what is still alive counted when the copy begins.</summary>
    private sealed class WatchedStore(IMilestoneContentStore inner, Witness witness) : IMilestoneContentStore
    {
        public Task<FrozenContent?> ReadAsync(Guid milestoneId, CancellationToken cancellationToken) => inner.ReadAsync(milestoneId, cancellationToken);

        public Task<IReadOnlyDictionary<Guid, FrozenContent>> OfMilestonesAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken) =>
            inner.OfMilestonesAsync(milestoneIds, cancellationToken);

        public Task AddAsync(Guid milestoneId, FrozenContent content, CancellationToken cancellationToken) => inner.AddAsync(milestoneId, content, cancellationToken);

        public Task AddAsync(IReadOnlyDictionary<Guid, FrozenContent> contents, CancellationToken cancellationToken) => inner.AddAsync(contents, cancellationToken);

        public Task EraseAsync(IReadOnlyCollection<Guid> milestoneIds, CancellationToken cancellationToken) => inner.EraseAsync(milestoneIds, cancellationToken);

        public Task EraseAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken) =>
            inner.EraseAttachmentsAsync(projectId, marks, cancellationToken);

        public Task CopyAttachmentsAsync(Guid sourceProjectId, Guid targetProjectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
        {
            witness.Look();
            return inner.CopyAttachmentsAsync(sourceProjectId, targetProjectId, marks, cancellationToken);
        }

        public async Task<IReadOnlyDictionary<string, byte[]>> ReadAttachmentsAsync(Guid projectId, IReadOnlyCollection<string> marks, CancellationToken cancellationToken)
        {
            var contents = await inner.ReadAttachmentsAsync(projectId, marks, cancellationToken);
            witness.Follow("contents of the source", contents.Values);
            return contents;
        }

        public Task AddAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.AddAttachmentsAsync(projectId, contents, cancellationToken);

        public Task WriteAttachmentsAsync(Guid projectId, IReadOnlyDictionary<string, byte[]> contents, CancellationToken cancellationToken) =>
            inner.WriteAttachmentsAsync(projectId, contents, cancellationToken);
    }
}
