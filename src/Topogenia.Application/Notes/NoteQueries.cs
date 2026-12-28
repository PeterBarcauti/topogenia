// NoteQueries.cs
// The read of the notes of a map alone (3.6, lot 13): what a page that already holds the map asks again after a gesture on a note.

using Topogenia.Application.Authorization;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Notes;

/// <summary>`GET /api/maps/{id}/notes` (new in 3.6, Reader): the live notes of a live map, those of its header, of its steps and of its flows.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetMapNotesQuery(Guid mapId) : ProjectQuery<IReadOnlyList<NoteView>>(AccessTarget.Map(mapId))
{
    public override WorkspaceContent Content => WorkspaceContent.Translations;

    public override IReadOnlyList<NoteView> Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        return NoteViews.OfMap(workspace, workspace.LiveMap(Target.Id).Id, context.Viewer);
    }
}
