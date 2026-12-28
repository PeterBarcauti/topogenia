// ReplayedTools.cs
// The names of tools at the undo and at the redo of an operation: they follow the sheets that cite them, not the operation that wrote them first.

using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.OperationLog;

/// <summary>
/// A name of tool belongs to no operation: the first sheet that cites it gives it its line in the project, and every sheet
/// that cites it since shares that line and its translations. The undo of an operation that had written the line used to
/// take it away from those sheets, its translations with it; the next save of a sheet wrote the name again under another
/// identifier, and the redo brought the first one back beside it: two tools of one name, which a package, a shared file or
/// a milestone writes and never reads again. A replay therefore neither takes a tool away nor brings one back under a name
/// the project has: the names are put in step with the sheets after it, by the rule of the save of a sheet
/// (<see cref="ProjectTools.Sync"/>), which also keeps for the readers what they read of a name that goes.
/// </summary>
internal static class ReplayedTools
{
    /// <summary>What an undo replays of an operation: neither the tools it created nor those it removed whose name the project has again.</summary>
    public static ChangeSet ForUndo(ProjectWorkspace workspace, ChangeSet forward) =>
        LeavingToSheets(workspace, forward, forward.Created<ProjectTool>(), forward.Removed<ProjectTool>());

    /// <summary>What a redo replays of an operation: neither the tools it removed nor those it created whose name the project has again.</summary>
    public static ChangeSet ForRedo(ProjectWorkspace workspace, ChangeSet forward) =>
        LeavingToSheets(workspace, forward, forward.Removed<ProjectTool>(), forward.Created<ProjectTool>());

    /// <summary>What a redo checks of the undo before it: no tool, since a sheet saved in between may have changed them.</summary>
    public static ChangeSet WithoutTools(ChangeSet undo) => new([.. undo.Changes.Where(change => (change.After ?? change.Before) is not ProjectTool)]);

    /// <summary>
    /// Before a redo, the tools its undo took away come back as they were, under their identifier. One whose name a sheet
    /// has written again since stays away: the answer gives, by its identifier, the tool that bears the name now.
    /// </summary>
    public static IReadOnlyDictionary<Guid, Guid> BringBack(ProjectWorkspace workspace, ChangeSet undo)
    {
        var bearers = new Dictionary<Guid, Guid>();
        foreach (var tool in undo.Removed<ProjectTool>().ToList())
        {
            if (ProjectTools.Find(workspace, tool.Name) is { } bearer)
                bearers[tool.Id] = bearer.Id;
            else
                workspace.Put(tool);
        }
        return bearers;
    }

    /// <summary>
    /// A translation of a tool that the undo took away, given back by the redo: to its tool, or to the one that bears its
    /// name now, never over a translation that one has (the rule of a file that names a tool of the project). Nothing when
    /// neither is there: no translation is left without its tool.
    /// </summary>
    public static void GiveBack(ProjectWorkspace workspace, IReadOnlyDictionary<Guid, Guid> bearers, Translation said)
    {
        var given = said with { ObjectId = bearers.TryGetValue(said.ObjectId, out var bearer) ? bearer : said.ObjectId };
        if (workspace.Find<ProjectTool>(ProjectTool.KeyOf(given.ObjectId)) is null)
            return;
        if (given.ObjectId == said.ObjectId || workspace.Find<Translation>(given.Key) is null)
            workspace.Put(given);
    }

    /// <summary>After the replay of an operation that touched a sheet or a tool: a name cited has its tool, a tool nothing cites goes with its translations.</summary>
    public static void FollowSheets(ProjectWorkspace workspace, OperationContext context, ChangeSet forward)
    {
        if (forward.Changes.Any(change => (change.After ?? change.Before) is StepSheet or SheetOperation or ProjectTool))
            ProjectTools.Sync(workspace, context);
    }

    /// <summary>
    /// The changes without the tools the replay would take away nor those it would bring back under a name taken, and
    /// without their translations; nor those of a tool that a sheet saved since has taken away, which would come back
    /// without their tool.
    /// </summary>
    private static ChangeSet LeavingToSheets(ProjectWorkspace workspace, ChangeSet changes, IEnumerable<ProjectTool> going, IEnumerable<ProjectTool> coming)
    {
        var (back, taken) = (new HashSet<Guid>(), going.Select(tool => tool.Id).ToHashSet());
        foreach (var tool in coming)
            (ProjectTools.Find(workspace, tool.Name) is null ? back : taken).Add(tool.Id);
        return new([.. changes.Changes.Where(change => (change.After ?? change.Before) switch
        {
            ProjectTool tool => !taken.Contains(tool.Id),
            Translation { ObjectType: TranslationObject.Tool } translation => back.Contains(translation.ObjectId)
                || (!taken.Contains(translation.ObjectId) && workspace.Find<ProjectTool>(ProjectTool.KeyOf(translation.ObjectId)) is not null),
            _ => true,
        })]);
    }
}
