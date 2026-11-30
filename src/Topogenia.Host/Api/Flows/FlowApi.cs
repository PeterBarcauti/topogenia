// FlowApi.cs
// The routes of the flows turned into their commands: create, relabel, share, route, reverse, move of an end, delete, command bar, manual translations (annex A 1 liens, A 2.6, AR-155, ADR 119).

using Topogenia.Application.Commands;
using Topogenia.Application.Flows;
using Topogenia.Application.Translations;
using Topogenia.Domain.Flows;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Api.Flows;

/// <summary>`POST /api/maps/{id}/flows` (1.x `LienCreation`: `source_etape_id`, `cible_etape_id`, `libelle`).</summary>
public sealed record CreateFlowBody(Guid? SourceStepId, Guid? TargetStepId, string? Label);

/// <summary>`PATCH /api/flows/{id}` (1.x `libelle`): the label, a null or blank label removes it.</summary>
public sealed record RelabelFlowBody(string? Label);

/// <summary>`PUT /api/flows/{id}/share` (3.0, ADR 085): the share of the cases of an exit, in percent, or null to clear it.</summary>
public sealed record ShareFlowBody(decimal? Share);

/// <summary>
/// `PUT /api/flows/{id}/route` (3.1, ADR 091): the whole route chosen for a flow, its two sides and its passage, null for
/// each part left to the drawing.
/// </summary>
public sealed record FlowRouteBody(FlowSide? SourceSide, FlowSide? TargetSide, FlowPassageBody? Via);

/// <summary>
/// A passage, one of: an aisle (the one right of the column, −1 before the column 0), the middle of a column, or a row of a
/// lane, along the band at its edge (top or bottom) or through its middle (no edge).
/// </summary>
public sealed record FlowPassageBody(int? Aisle, int? Column, Guid? LaneId, int? Row, FlowSide? Edge);

/// <summary>
/// `POST /api/flows/{id}/reconnect` (3.5, ADR 119): the end that moves, `source` or `target` (a code read by the domain,
/// VALEUR_INVALIDE on `end` otherwise), and the step of the same map it goes to.
/// </summary>
public sealed record ReconnectFlowBody(string? End, Guid? StepId);

/// <summary>`POST /api/maps/{id}/routes/auto` (3.1, plan L2 C): the flows of the map whose drawing is given back.</summary>
public sealed record AutoRoutesBody(IReadOnlyList<Guid>? Flows);

/// <summary>`POST /api/maps/{id}/command` (1.x `CommandeDemande`: `texte`).</summary>
public sealed record CommandBarBody(string? Text);

/// <summary>`PUT /api/flows/{id}/translations` (new in 2.0): the label by language, a null text deletes the translation.</summary>
public sealed record FlowTranslationsBody(Dictionary<string, string?>? Translations);

/// <summary>Reads the bodies of the flow routes into the requests of the domain and runs their commands.</summary>
public sealed class FlowApi
{
    private readonly CommandRunner runner;
    private readonly LanguageSettings languages;

    public FlowApi(CommandRunner runner, LanguageSettings languages)
    {
        this.runner = runner;
        this.languages = languages;
    }

    public async Task<StructureReply> CreateAsync(Guid mapId, CreateFlowBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var request = new CreateFlowRequest(mapId, ApiInput.Required(body.SourceStepId, "source_step_id"),
            ApiInput.Required(body.TargetStepId, "target_step_id"), body.Label);
        var outcome = await runner.RunAsync(new CreateFlowCommand(request), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Id);
    }

    public async Task<StructureReply> RelabelAsync(Guid flowId, RelabelFlowBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var request = new RelabelFlowRequest(flowId, body.Label);
        var outcome = await runner.RunAsync(RelabelFlowCommand.WithVersion(request, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Flow.Id);
    }

    /// <summary>`PUT /api/flows/{id}/share`: `id` is the flow, the share of its cases set or cleared (ADR 085).</summary>
    public async Task<StructureReply> ShareAsync(Guid flowId, ShareFlowBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var outcome = await runner.RunAsync(ShareFlowCommand.WithVersion(new ShareFlowRequest(flowId, body.Share), ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Id);
    }

    /// <summary>`PUT /api/flows/{id}/route`: `id` is the flow, its route chosen (ADR 091).</summary>
    public async Task<StructureReply> RouteAsync(Guid flowId, FlowRouteBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var via = body.Via is { } passage ? new FlowPassage(passage.Aisle, passage.LaneId, passage.Row, passage.Edge) { Column = passage.Column } : null;
        var request = new SetFlowRouteRequest(flowId, body.SourceSide, body.TargetSide, via);
        var outcome = await runner.RunAsync(SetFlowRouteCommand.WithVersion(request, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Id);
    }

    /// <summary>`POST /api/maps/{id}/routes/auto`: `id` is the map, `ids` the flows given back to the drawing, one operation.</summary>
    public async Task<StructureReply> AutoRoutesAsync(Guid mapId, AutoRoutesBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var outcome = await runner.RunAsync(new ResetFlowRoutesCommand(mapId, ApiInput.Required(body.Flows, "flows")), cancellationToken);
        return StructureReply.Of(outcome, ids: [.. outcome.Result.Select(flow => flow.Id)]);
    }

    /// <summary>`POST /api/flows/{id}/reverse`: `id` is the flow, the same in the other direction (AR-155).</summary>
    public async Task<StructureReply> ReverseAsync(Guid flowId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await runner.RunAsync(ReverseFlowCommand.WithVersion(flowId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Id);
    }

    /// <summary>
    /// `POST /api/flows/{id}/reconnect`: `id` is the flow, one of its ends moved (ADR 119). The request is read in this
    /// order: the end, the step, then If-Match; the same step gives no operation.
    /// </summary>
    public async Task<StructureReply> ReconnectAsync(Guid flowId, ReconnectFlowBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var request = new ReconnectFlowRequest(flowId, FlowRules.ParseEnd(body.End), ApiInput.Required(body.StepId, "step_id"));
        var outcome = await runner.RunAsync(ReconnectFlowCommand.WithVersion(request, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, outcome.Result.Id);
    }

    /// <summary>`DELETE /api/flows/{id}`: `id` is the deleted flow (its batch is taken back by undo, AR-50).</summary>
    public async Task<StructureReply> DeleteAsync(Guid flowId, string? ifMatch, CancellationToken cancellationToken)
    {
        var outcome = await runner.RunAsync(DeleteFlowCommand.WithVersion(flowId, ApiInput.Version(ifMatch)), cancellationToken);
        return StructureReply.Of(outcome, flowId);
    }

    /// <summary>`POST /api/maps/{id}/command`: `ids` are the flows drawn, in the order of the lines.</summary>
    public async Task<StructureReply> CommandAsync(Guid mapId, CommandBarBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var outcome = await runner.RunAsync(new ApplyCommandBarCommand(mapId, body.Text), cancellationToken);
        return StructureReply.Of(outcome, mapId, ids: outcome.Result.FlowIds);
    }

    public async Task<StructureReply> TranslateAsync(Guid flowId, FlowTranslationsBody body, string? ifMatch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var command = UpdateFlowTranslationsCommand.WithVersion(flowId, body.Translations, languages, ApiInput.Version(ifMatch));
        var outcome = await runner.RunAsync(command, cancellationToken);
        return StructureReply.Of(outcome, flowId);
    }
}
