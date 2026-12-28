// MapViewBuilder.cs
// Builds the view of a map from a workspace with the rules of the domain, without any rule of its own (annex A 2.4).

using System.Collections.ObjectModel;
using Topogenia.Application.Attachments;
using Topogenia.Application.Commands;
using Topogenia.Application.Notes;
using Topogenia.Application.Ports;
using Topogenia.Application.Sheets;
using Topogenia.Domain.Dissolutions;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Layout;
using Topogenia.Domain.Maps;
using Topogenia.Domain.Model;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.SubMaps;
using Topogenia.Domain.Summaries;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Maps;

/// <summary>
/// The view of a map (annex A 2.4): lanes in their order, steps in reading order with their path, sub-map, sheet summary
/// as the viewer sees it and markers, flows with the documents they carry, layout warnings (RG-C08), visible RACI and its
/// letters, rights, breadcrumb from the root map, and the open dissolution frame with its remainder and the sheet of the
/// remainder as the viewer may see it. Every value comes
/// from a rule of the domain (`ReadingPaths`, `SheetVisibility`, `MapMarkers`, `LayoutWarnings`, `RaciRules`, `Frames`).
/// </summary>
public sealed class MapViewBuilder : IMapViewBuilder
{
    private readonly AppSettings settings;

    public MapViewBuilder(AppSettings settings)
    {
        this.settings = settings;
    }

    /// <summary>Sheets for the summaries and the autonomous flows, documents for the markers, translations for the texts.</summary>
    public WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public MapView Build(ProjectWorkspace workspace, Guid mapId, MapViewer viewer)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(viewer);
        var map = workspace.LiveMap(mapId);
        var stream = ValueStream.Compute(workspace, mapId, step => StreamFacts.Of(workspace, step, viewer.Role, viewer.UserId));
        var breadcrumb = SubMapRules.Breadcrumb(workspace, mapId)
            .Select(item => new BreadcrumbView(item.Id, item.Name, item.SourceLanguage, Texts(workspace, TranslationObject.Map, item.Id))).ToList();
        var frame = Frames.OpenFrameOf(workspace, mapId);
        var name = Named(workspace, TranslationObject.Map, map.Id, viewer);
        return new MapView(map.Id, workspace.ProjectId, workspace.Project.Code, map.Name, map.SourceLanguage,
            name.Texts, map.ParentStepId, workspace.Depth(mapId), settings.EffectiveRecommendedDepth,
            breadcrumb, Lanes(workspace, mapId, viewer), Steps(workspace, mapId, viewer), Flows(workspace, mapId, viewer),
            LayoutWarnings.Of(workspace, mapId).Select(warning => new WarningView(warning.StepId, warning.Code)).ToList(),
            Raci(workspace, mapId), RaciRules.Letters(settings), new MapRightsView(viewer.Role >= MemberRole.Facilitator, viewer.Role),
            map.Version, workspace.Project.StructureVersion, frame, RemainderSheet(workspace, mapId, viewer),
            Languages(workspace, viewer))
        {
            ValueStream = stream,
            StreamSubjects = StreamSubjects(workspace, stream),
            Summary = SummaryView(workspace, mapId),
            DissolutionLanguages = RemainderLanguages(workspace, frame),
            Notes = NoteViews.OfMap(workspace, mapId, viewer),
            Attachments = AttachmentViews.OfMap(workspace, mapId),
            Stale = name.Stale,
        };
    }

    /// <summary>
    /// The languages of the texts of the remainder of an open frame (decision 148, B8), read on the workspace by the
    /// identifiers the frame gives: the dissolved step, the documents it produced and those it used, its pain points.
    /// </summary>
    private static RemainderLanguagesView? RemainderLanguages(ProjectWorkspace workspace, FrameView? frame)
    {
        if (frame is null)
            return null;
        var documents = new Dictionary<Guid, string>();
        foreach (var id in frame.Documents.Select(document => document.Id).Concat(frame.Usages.Select(usage => usage.DocumentId)))
        {
            if (workspace.Document(id) is { } document)
                documents.TryAdd(id, document.SourceLanguage);
        }
        var painPoints = frame.PainPoints.Select(point => PainPointRules.Find(workspace, point.Id)).OfType<PainPoint>()
            .ToDictionary(point => point.Id, point => point.SourceLanguage);
        return new RemainderLanguagesView(DissolvedStep(workspace, frame.StepId).SourceLanguage, documents, painPoints);
    }

    /// <summary>The dissolved step of an open frame, deleted but kept with its texts (annex A 2.9).</summary>
    private static Step DissolvedStep(ProjectWorkspace workspace, Guid stepId) => workspace.Step(stepId) ?? throw DomainException.NotFound();

    /// <summary>The summary of a map with its translations, stale when the content of the map changed since it was written (plan 3.1, lot R).</summary>
    private static MapSummaryView? SummaryView(ProjectWorkspace workspace, Guid mapId) =>
        workspace.SummaryOf(mapId) is { } summary
            ? new MapSummaryView(summary.Text, summary.SourceLanguage, Texts(workspace, TranslationObject.Summary, mapId), summary.Origin, summary.Model,
                summary.UpdatedAt ?? summary.CreatedAt, !string.Equals(summary.Fingerprint, MapFingerprint.Of(workspace, mapId), StringComparison.Ordinal),
                summary.Version)
            : null;

    /// <summary>
    /// The objects the completeness check names, each once: a step or a lane by its code and label; a map by the step it
    /// details (the nearest of its parent steps), the root map by the code of the project and its name.
    /// </summary>
    private static Dictionary<Guid, StreamSubjectView> StreamSubjects(ProjectWorkspace workspace, MapStream stream)
    {
        var subjects = new Dictionary<Guid, StreamSubjectView>();
        foreach (var issue in stream.Issues)
        {
            if (issue.StepId is { } stepId && workspace.Step(stepId) is { } step)
                subjects.TryAdd(stepId, new StreamSubjectView(step.Code, step.Label, step.SourceLanguage, step.MapId));
            else if (issue.LaneId is { } laneId && workspace.Lane(laneId) is { } lane)
                subjects.TryAdd(laneId, new StreamSubjectView(lane.Code, lane.Name, lane.SourceLanguage, lane.MapId));
            else if (!subjects.ContainsKey(issue.MapId))
                subjects.Add(issue.MapId, MapSubject(workspace, issue.MapId));
        }
        return subjects;
    }

    private static StreamSubjectView MapSubject(ProjectWorkspace workspace, Guid mapId)
    {
        var map = workspace.LiveMap(mapId);
        return workspace.ParentSteps(mapId) is [var detailed, ..]
            ? new StreamSubjectView(detailed.Code, detailed.Label, detailed.SourceLanguage, mapId)
            : new StreamSubjectView(workspace.Project.Code, map.Name, map.SourceLanguage, mapId);
    }

    /// <summary>
    /// The language of origin of the project and the coverage of each language (ADR 083). The total is the part of the maps,
    /// the texts the 3.5 counted, so that a project wholly translated then does not seem to lose its translation; the
    /// sheets, the notes and the witnesses « to review » come beside it (lot 13, cadrage 3.2), counted as this viewer reads
    /// the sheets step by step: the view of a map is served to every role, never a count of a draft he does not see.
    /// </summary>
    private static ProjectLanguagesView Languages(ProjectWorkspace workspace, MapViewer viewer)
    {
        var coverage = SheetCoverage.For(workspace, step => SheetRights.ViewerOf(workspace, step, viewer.Role, viewer.UserId));
        return new ProjectLanguagesView(workspace.TextLanguage, coverage.Map.Total, coverage.Map.Written)
        {
            Sheets = new LanguageCountsView(coverage.Sheets.Total, coverage.Sheets.Written),
            Notes = new LanguageCountsView(coverage.Notes.Total, coverage.Notes.Written),
            Stale = coverage.Stale,
        };
    }

    /// <summary>The sheet of the remainder of the open frame of the map, as the viewer may see it; null without an open frame.</summary>
    private static RemainderSheetView? RemainderSheet(ProjectWorkspace workspace, Guid mapId, MapViewer viewer)
    {
        if (DissolutionGuards.OpenOn(workspace, mapId) is not { } open)
            return null;
        var reader = new SheetViewer(false, viewer.Role >= MemberRole.Facilitator);
        var visible = SheetVisibility.ForRemainder(workspace, open, reader);
        var validated = visible.Version is { } version ? new SheetVersionView(version.VersionNumber, version.ValidatedAt, version.ValidatedBy) : null;
        return new RemainderSheetView(visible.Status, visible.Content, visible.IsDraft, validated, visible.ClarificationRequest)
        {
            Language = SheetProjection.LanguageOf(visible, DissolvedStep(workspace, open.StepId).SourceLanguage),
            Translations = SheetTranslationProjection.OfRemainder(workspace, open, reader, visible),
        };
    }

    private static List<LaneView> Lanes(ProjectWorkspace workspace, Guid mapId, MapViewer viewer) =>
        workspace.LanesOf(mapId).Select(lane =>
        {
            var name = Named(workspace, TranslationObject.Lane, lane.Id, viewer);
            return new LaneView(lane.Id, lane.Code, lane.Name, lane.SourceLanguage, name.Texts, lane.LaneType, lane.Color, lane.SortOrder,
                lane.ActorUserId, lane.Version)
            {
                Headcount = lane.Headcount,
                NeedsReview = lane.NeedsReview,
                Stale = name.Stale,
            };
        }).ToList();

    /// <summary>
    /// The document markers of a step, each with the medium of its document (ADR 101), its language (decision 148) and its
    /// translations (3.6): the core gives the markers, the document the rest.
    /// </summary>
    private static List<DocumentMarkerView> DocumentMarkers(ProjectWorkspace workspace, IReadOnlyList<DocumentMarker>? markers) =>
        [.. (markers ?? []).Select(marker => MarkerOf(workspace, marker, workspace.Document(marker.DocumentId)))];

    private static DocumentMarkerView MarkerOf(ProjectWorkspace workspace, DocumentMarker marker, Document? document) =>
        new(marker.DocumentId, marker.Name, marker.Direction)
        {
            Medium = document?.Medium is { } medium ? Codes.Of(medium) : null,
            Language = document?.SourceLanguage,
            Translations = document is null ? ReadOnlyDictionary<string, string>.Empty : Texts(workspace, TranslationObject.Document, document.Id),
        };

    /// <summary>The markers of a step: its documents, and its pain points with the language and the translations of each (decision 148, 3.6), the marker of the core kept as it is.</summary>
    private static StepMarkersView StepMarkers(ProjectWorkspace workspace, IReadOnlyList<DocumentMarker>? documents, IReadOnlyList<PainPointMarker>? painPoints) =>
        new(DocumentMarkers(workspace, documents), painPoints ?? [])
        {
            PainPointLanguages = (painPoints ?? []).Select(marker => PainPointRules.Find(workspace, marker.PainPointId)).OfType<PainPoint>()
                .ToDictionary(point => point.Id, point => point.SourceLanguage),
            PainPointTranslations = (painPoints ?? []).Select(marker => (Id: marker.PainPointId, Texts: Texts(workspace, TranslationObject.PainPoint, marker.PainPointId)))
                .Where(point => point.Texts.Count > 0).DistinctBy(point => point.Id)
                .ToDictionary(point => point.Id, IReadOnlyDictionary<string, string> (point) => point.Texts),
        };

    private static List<StepView> Steps(ProjectWorkspace workspace, Guid mapId, MapViewer viewer)
    {
        var paths = ReadingPaths.Paths(workspace, mapId);
        var documents = MapMarkers.DocumentsOf(workspace, mapId);
        var painPoints = MapMarkers.PainPointsOf(workspace, mapId);
        return workspace.ReadingOrder(mapId).Select(step =>
        {
            var subMap = workspace.SubMapOf(step.Id);
            var sheet = SheetVisibility.SummaryFor(workspace, step.Id, SheetRights.ViewerOf(workspace, step, viewer.Role, viewer.UserId));
            var markers = StepMarkers(workspace, documents.GetValueOrDefault(step.Id), painPoints.GetValueOrDefault(step.Id));
            var label = Named(workspace, TranslationObject.Step, step.Id, viewer);
            return new StepView(step.Id, step.Code, step.Label, step.SourceLanguage, step.StepType, step.LaneId, step.Column, step.Row,
                // As the 1.x `sous_carte_vide`: true only for a live sub-map without a live step; a step without sub-map is false.
                paths[step.Id], subMap?.Id, subMap is not null && workspace.IsEmptyMap(subMap.Id), step.AssigneeUserId, step.AutomationStatus,
                step.UpdatedAt ?? step.CreatedAt, sheet, step.Version, label.Texts, markers)
            {
                Volume = step.VolumeQuantity is { } quantity && step.VolumePeriod is { } period ? new IncomingVolume(quantity, period) : null,
                // The class of a step whose detail has steps sleeps: its detail is classified (ADR 095 point 9, audit 3.1 V2 4.5.3).
                ValueClass = subMap is not null && !workspace.IsEmptyMap(subMap.Id) ? null : step.ValueClass,
                NeedsReview = step.NeedsReview,
                Stale = label.Stale,
            };
        }).ToList();
    }

    private static List<FlowView> Flows(ProjectWorkspace workspace, Guid mapId, MapViewer viewer)
    {
        var documents = MapMarkers.FlowDocumentsOf(workspace, mapId);
        return workspace.FlowsOf(mapId).Select(flow =>
        {
            var carried = documents.GetValueOrDefault(flow.Id) ?? [];
            // A label emptied keeps the translations written by hand for its return (cadrage 2.4): a flow without label shows none, nor any to review.
            var label = flow.Label is null ? NamedTexts.None : Named(workspace, TranslationObject.Flow, flow.Id, viewer);
            return new FlowView(flow.Id, flow.SourceStepId, flow.TargetStepId, flow.Label, carried.Select(document => document.Name).ToList(), flow.Version, label.Texts)
            {
                DocumentTranslations = [.. carried.Select(document => Texts(workspace, TranslationObject.Document, document.DocumentId))],
                SharePercent = flow.SharePercent,
                Route = RouteOf(flow),
                NeedsReview = flow.NeedsReview,
                Stale = label.Stale,
            };
        }).ToList();
    }

    /// <summary>The route chosen by the user (ADR 091), null without any part.</summary>
    private static FlowRouteView? RouteOf(Flow flow)
    {
        var via = flow.HasPassage ? new FlowPassageView(flow.ViaAisle, flow.ViaColumn, flow.ViaLaneId, flow.ViaRow, flow.ViaEdge) : null;
        return flow.SourceSide is null && flow.TargetSide is null && via is null ? null : new FlowRouteView(flow.SourceSide, flow.TargetSide, via);
    }

    /// <summary>The visible roles in reading order of the steps, each step in the order of its lanes.</summary>
    private static List<RaciView> Raci(ProjectWorkspace workspace, Guid mapId)
    {
        var visible = RaciRules.VisibleOnMap(workspace, mapId);
        return workspace.ReadingOrder(mapId)
            .SelectMany(step => visible[step.Id].Roles.Select(role => new RaciView(role.StepId, role.LaneId, role.Role))).ToList();
    }

    private static Dictionary<string, string> Texts(ProjectWorkspace workspace, TranslationObject type, Guid id) =>
        TextsOf(TranslationRules.Of(workspace, type, id));

    private static Dictionary<string, string> TextsOf(IReadOnlyDictionary<string, Translation> translations) =>
        translations.ToDictionary(pair => pair.Key, pair => pair.Value.Text, StringComparer.Ordinal);

    /// <summary>
    /// The translations of a name of the map and its languages « to review », both of one read of the workspace. The
    /// facilitator alone translates these names: nobody else is told what only he may confirm.
    /// </summary>
    private static NamedTexts Named(ProjectWorkspace workspace, TranslationObject type, Guid id, MapViewer viewer)
    {
        var translations = TranslationRules.Of(workspace, type, id);
        return new NamedTexts(TextsOf(translations), viewer.Role < MemberRole.Facilitator
            ? []
            : [.. translations.Values.Where(translation => translation.Stale).Select(translation => translation.Language).Order(StringComparer.Ordinal)]);
    }

    /// <summary>A name in the other languages, and those of them to review.</summary>
    private sealed record NamedTexts(IReadOnlyDictionary<string, string> Texts, IReadOnlyList<string> Stale)
    {
        public static NamedTexts None { get; } = new(ReadOnlyDictionary<string, string>.Empty, []);
    }
}
