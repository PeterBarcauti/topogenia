// CoreGestures.cs
// A gesture of the core run through the template of the commands with no request, for the scenes of the tests, and the daily purge run as if some days had passed.

using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Maintenance;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Users;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// A scene that needs a gesture of the core in one step (a note with its translations, an image of a given name) runs it here,
/// never by hand in the base: the right, the lock, the unit of work, the domain, the batch of a removal and the writing are
/// those of a command. The routes of the notes and of the images (task 13.22) are tested by their own classes.
/// </summary>
public static class CoreGestures
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>The gesture, and what it writes beside the core in the same unit.</summary>
    [RequiresRole(MemberRole.Facilitator)]
    private sealed class CoreGesture(Guid projectId, Func<ProjectWorkspace, OperationContext, Guid> gesture, Func<CancellationToken, Task>? beside)
        : ProjectCommand<Guid>(AccessTarget.Project(projectId))
    {
        public override WorkspaceContent Content => WorkspaceContent.All;

        public override Guid? MapOf(ProjectWorkspace workspace) => null;

        public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => gesture(workspace, context);

        public override Task WriteBesideAsync(BesidePorts ports, CancellationToken cancellationToken) => beside?.Invoke(cancellationToken) ?? Task.CompletedTask;
    }

    /// <summary>The mark of a content, as an attachment cites it.</summary>
    public static string MarkOf(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>Runs the gesture as the facilitator, the bytes of <paramref name="photo"/> kept beside the core in its unit; gives what it answers.</summary>
    public static async Task<Guid> RunAsync(ApiProject project, Func<ProjectWorkspace, OperationContext, Guid> gesture, byte[]? photo = null)
    {
        ArgumentNullException.ThrowIfNull(project);
        ArgumentNullException.ThrowIfNull(gesture);
        await using var scope = project.Host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        services.GetRequiredService<RequestUser>().User = await services.GetRequiredService<UserRunner>().SignInAsync(Logins.Facilitator, null, Token);
        var contents = services.GetRequiredService<IMilestoneContentStore>();
        Func<CancellationToken, Task>? beside = photo is null ? null
            : token => contents.AddAttachmentsAsync(project.Id, new Dictionary<string, byte[]> { [MarkOf(photo)] = photo }, token);
        return (await services.GetRequiredService<CommandRunner>().RunAsync(new CoreGesture(project.Id, gesture, beside), Token)).Result;
    }

    /// <summary>What a hand on the base does beside the core, in one unit of work.</summary>
    public static async Task InUnitAsync(ApiHost host, Func<IServiceProvider, CancellationToken, Task> work)
    {
        ArgumentNullException.ThrowIfNull(host);
        await using var scope = host.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            await work(scope.ServiceProvider, token);
            return true;
        }, Token);
    }

    /// <summary>The clock of the host moved by some days.</summary>
    private sealed class LaterClock(int days) : IClock
    {
        public DateTime UtcNow => DateTime.UtcNow.AddDays(days);
    }

    /// <summary>The daily purge of the host, run as if <paramref name="days"/> days had passed: it takes every batch then expired of the base, and none may fail.</summary>
    public static async Task<PurgeReport> PurgeAsync(ApiHost host, int days)
    {
        ArgumentNullException.ThrowIfNull(host);
        await using var scope = host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var purge = new ExpiredPurge(new LaterClock(days), services.GetRequiredService<ITrashPurge>(), services.GetRequiredService<IWorkspaceStore>(),
            services.GetRequiredService<AppSettings>(), services.GetRequiredService<IAuditStore>());
        var report = await purge.RunAsync(Token);
        Assert.Empty(report.Failures);
        return report;
    }
}
