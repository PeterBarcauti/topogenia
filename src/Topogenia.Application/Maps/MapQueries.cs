// MapQueries.cs
// The read of a map with the history of the reader on it (annex A 1 `GET /api/cartes/{id}`, A 2.4, annex B 2.6).

using Topogenia.Application.Attachments;
using Topogenia.Application.Authorization;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Maps;

/// <summary>The map as the reader sees it, and what he can undo and redo on it (the history survives a reload, B-2.6-03).</summary>
public sealed record MapRead(MapView View, HistoryView History);

/// <summary>`GET /api/maps/{id}` (1.x `GET /api/cartes/{id}`, Lecteur): INTROUVABLE for a map that is not live.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetMapQuery(Guid mapId) : ProjectQuery<MapRead>(AccessTarget.Map(mapId))
{
    public override bool ReadsMapView => true;

    private IReadOnlySet<string> thumbnails = new HashSet<string>(StringComparer.Ordinal);

    public override Guid? HistoryMap => Target.Id;

    /// <summary>The contents of the images of the map that have a thumbnail (3.7, lot A, cadrage C8), kept beside the core.</summary>
    public override async Task ReadBesideAsync(ProjectWorkspace workspace, Presentation.BesidePorts beside, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(beside);
        thumbnails = await AttachmentViews.ThumbnailsOfMapAsync(workspace, Target.Id, beside.Thumbnails, cancellationToken);
    }

    public override MapRead Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var view = context.Views.Build(workspace, Target.Id, context.Viewer);
        return new MapRead(view with { Attachments = AttachmentViews.Marked(view.Attachments, workspace, thumbnails) }, context.History!);
    }
}

/// <summary>`GET /api/maps/{id}/history` (new in 2.0, spec 3.6, Lecteur): what the reader can undo and redo on the map.</summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetHistoryQuery(Guid mapId) : ProjectQuery<HistoryView>(AccessTarget.Map(mapId))
{
    public override Guid? HistoryMap => Target.Id;

    /// <summary>INTROUVABLE for a map that is not live, as its read.</summary>
    public override HistoryView Read(ProjectWorkspace workspace, QueryContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        workspace.LiveMap(Target.Id);
        return context.History!;
    }
}
