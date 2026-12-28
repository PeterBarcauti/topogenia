// MilestoneDeletionStoreTests.cs
// The deletion of a milestone through the real command template on both engines (3.5, ADR 127, point 4): its content erased by the hook before its header goes, and without the hook the foreign key refuses the deletion and nothing is written; its links and the bytes of the attachments it alone cited go with it (3.6).

using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Maps;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Persistence.Attachments;
using Topogenia.Persistence.Loading;
using Topogenia.Persistence.Milestones;
using Topogenia.Persistence.Presentation;
using Topogenia.Persistence.Tests.Commands;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;

namespace Topogenia.Persistence.Tests.Milestones;

/// <summary>The deletion of a milestone as a command that forgot the hook would write it: the header alone, its content left.</summary>
[RequiresRole(MemberRole.Facilitator)]
internal sealed class DeleteMilestoneWithoutHook(Guid projectId, Guid milestoneId) : ProjectCommand<Guid>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Milestones;

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => MilestoneRules.DeleteWithContents(workspace, milestoneId, out _).Id;
}

/// <summary>The formats are never asked by a deletion: any call is a fault of the test.</summary>
internal sealed class NoFrozenContents : IFrozenContents
{
    public FrozenContent Freeze(FreezeRequest request) => throw new NotSupportedException();

    public ContentMark Mark(FrozenContent content) => throw new NotSupportedException();

    public IReadPackage Read(FrozenContent content, ContentMark mark) => throw new NotSupportedException();

    public ThawedContent Thaw(FrozenContent content, ContentMark mark, OperationContext context) => throw new NotSupportedException();
}

public sealed class MilestoneDeletionStoreTests(MigratedDatabases databases) : IClassFixture<MigratedDatabases>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static CurrentUser UserOf(AppUser user) => new(user.Id, user.Login, user.DisplayName, "fr", user.IsAdmin);

    /// <summary>Runs a command through the template with the adapters of the persistence, its milestone ports on the same session.</summary>
    private static async Task<CommandOutcome<T>> RunAsync<T>(StoreScenario scenario, Func<MilestonePorts, ProjectCommand<T>> command)
    {
        await using var session = scenario.Database.Session();
        var ports = new MilestonePorts(new NoFrozenContents(), new MilestoneContentStore(session), new PresentationVoiceStore(session), new FixedClock(),
            AppSettings.Default);
        var runner = new CommandRunner(new UnitOfWork(session), new AccessReader(session), new WorkspaceStore(session),
            new OperationLogStore(session), new MapViewBuilder(AppSettings.Default), new SessionUser(UserOf(scenario.Actor)),
            new FixedClock(), AppSettings.Default, new VersionsRead(),
            new Application.Presentation.BesidePorts(new PresentationCommentStore(session), new FlowPresentationCommentStore(session)));
        return await runner.RunAsync(command(ports), Token);
    }

    /// <summary>A milestone of the project of the scenario, with the documents of its content.</summary>
    private static async Task<Milestone> MilestoneAsync(StoreScenario scenario)
    {
        var header = new Milestone(Guid.CreateVersion7(), scenario.ProjectId, "Avant la revue", "Une note", MilestoneKind.Milestone, new string('b', 64), 64,
            FixedClock.Time, scenario.Actor.Id, null, null, 1);
        await using (var context = scenario.Database.Context())
        {
            context.Add(header);
            await context.SaveChangesAsync(Token);
        }
        await MilestoneBench.InUnitAsync(scenario.Database, (store, token) => store.AddAsync(header.Id, MilestoneBench.Content("SCN"), token));
        return header;
    }

    private static async Task<bool> HeaderExistsAsync(StoreScenario scenario, Guid milestoneId)
    {
        await using var context = scenario.Database.Context();
        return await context.Set<Milestone>().AnyAsync(milestone => milestone.Id == milestoneId, Token);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Deleting_a_milestone_erases_its_content_first_with_the_foreign_key_active(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var milestone = await MilestoneAsync(scenario);
        var kept = await MilestoneAsync(scenario);

        var outcome = await RunAsync(scenario, ports => DeleteMilestoneCommand.WithVersion(ports, scenario.ProjectId, milestone.Id, milestone.Version));

        Assert.Equal(milestone.Id, outcome.Result);
        Assert.False(await HeaderExistsAsync(scenario, milestone.Id));
        Assert.Null(await MilestoneBench.ReadAsync(scenario.Database, milestone.Id));
        Assert.True(await HeaderExistsAsync(scenario, kept.Id));
        Assert.NotNull(await MilestoneBench.ReadAsync(scenario.Database, kept.Id));
        await using var context = scenario.Database.Context();
        // The databases of the class are shared: the other deletions of milestones write their own event, in their project.
        var audit = await context.Set<AuditEvent>().AsNoTracking().SingleAsync(item => item.Kind == AuditKinds.MilestoneDeleted && item.ProjectId == scenario.ProjectId, Token);
        Assert.Contains(milestone.Id.ToString(), audit.Details!, StringComparison.Ordinal);
        Assert.DoesNotContain(milestone.Name, audit.Details!, StringComparison.Ordinal);
    }

    /// <summary>
    /// Review of thread B, M4, points 2 and 4 (3.6): the milestone goes with its links under the lock of the command, and
    /// the bytes of the content it alone cited are erased beside the core in the same unit; a content an attachment of the
    /// map or another milestone still cites stays, and the link of the other milestone with it.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Deleting_a_milestone_erases_the_contents_of_attachments_it_alone_cited(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var milestone = await MilestoneAsync(scenario);
        var kept = await MilestoneAsync(scenario);
        var (alone, onTheMap, inAnother) = (new string('d', 64), new string('e', 64), new string('f', 64));
        var map = (await scenario.LoadAsync(WorkspaceContent.None)).All<ProcessMap>().First();
        await using (var context = scenario.Database.Context())
        {
            context.AddRange(new[] { alone, onTheMap, inAnother }.Select(mark => new AttachmentContentRow(scenario.ProjectId, mark, [1, 2, 3])));
            context.Add(new MapAttachment(Guid.CreateVersion7(), scenario.ProjectId, map.Id, AttachmentKind.Photo, "board.png", AttachmentMediaType.Png, onTheMap, 3,
                10, 10, FixedClock.Time, scenario.Actor.Id, null, null, null, null, 1));
            context.AddRange(new MilestoneAttachment(milestone.Id, alone, 3), new MilestoneAttachment(milestone.Id, onTheMap, 3),
                new MilestoneAttachment(milestone.Id, inAnother, 3), new MilestoneAttachment(kept.Id, inAnother, 3));
            await context.SaveChangesAsync(Token);
        }

        await RunAsync(scenario, ports => DeleteMilestoneCommand.WithVersion(ports, scenario.ProjectId, milestone.Id, milestone.Version));

        await using var reader = scenario.Database.Context();
        Assert.False(await HeaderExistsAsync(scenario, milestone.Id));
        Assert.Equal(new[] { inAnother }, await reader.Set<MilestoneAttachment>().AsNoTracking().Where(link => link.MilestoneId == milestone.Id || link.MilestoneId == kept.Id)
            .Select(link => link.ContentSha256).ToListAsync(Token));
        var contents = await reader.Set<AttachmentContentRow>().AsNoTracking().Where(row => row.ProjectId == scenario.ProjectId)
            .Select(row => row.ContentSha256).ToListAsync(Token);
        Assert.Equal(new[] { onTheMap, inAnother }, contents.Order(StringComparer.Ordinal));
    }

    /// <summary>The foreign key without cascade makes a command that forgets the hook fail loudly: nothing is written.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Without_the_hook_the_deletion_is_refused_by_the_foreign_key(EngineKind kind)
    {
        var scenario = await StoreScenario.CreateAsync(await databases.OfAsync(kind));
        var milestone = await MilestoneAsync(scenario);

        var refusal = await Assert.ThrowsAnyAsync<Exception>(() => RunAsync(scenario, _ => new DeleteMilestoneWithoutHook(scenario.ProjectId, milestone.Id)));

        // SQLite does not name the key it refuses: its refusal comes up as the failure of the engine, never as a success.
        Assert.True(refusal is DomainException { Code: ErrorCodes.IntegrityConflict }
            || (refusal is DbUpdateException { InnerException: { } inner }
                && (inner.Message.Contains("FK_milestone_content_milestone", StringComparison.Ordinal)
                    || inner.Message.Contains("FOREIGN KEY constraint failed", StringComparison.Ordinal))), refusal.ToString());
        Assert.True(await HeaderExistsAsync(scenario, milestone.Id));
        Assert.NotNull(await MilestoneBench.ReadAsync(scenario.Database, milestone.Id));
    }
}
