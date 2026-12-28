// ReviewMarkApi.cs
// The routes that take off the mark « to check » turned into their commands (3.6, lot 13): of a lane, of a step, of a flow, of a whole map.

using Topogenia.Application.Commands;
using Topogenia.Application.Maps;

namespace Topogenia.Host.Api.Maps;

/// <summary>Runs the commands that take off the marks; the reply carries the map up to date.</summary>
public sealed class ReviewMarkApi
{
    private readonly CommandRunner runner;

    public ReviewMarkApi(CommandRunner runner)
    {
        this.runner = runner;
    }

    public async Task<StructureReply> ClearLaneAsync(Guid laneId, string? ifMatch, CancellationToken cancellationToken) =>
        StructureReply.Of(await runner.RunAsync(ClearLaneReviewCommand.WithVersion(laneId, ApiInput.Version(ifMatch)), cancellationToken), laneId);

    public async Task<StructureReply> ClearStepAsync(Guid stepId, string? ifMatch, CancellationToken cancellationToken) =>
        StructureReply.Of(await runner.RunAsync(ClearStepReviewCommand.WithVersion(stepId, ApiInput.Version(ifMatch)), cancellationToken), stepId);

    public async Task<StructureReply> ClearFlowAsync(Guid flowId, string? ifMatch, CancellationToken cancellationToken) =>
        StructureReply.Of(await runner.RunAsync(ClearFlowReviewCommand.WithVersion(flowId, ApiInput.Version(ifMatch)), cancellationToken), flowId);

    public async Task<StructureReply> ClearMapAsync(Guid mapId, CancellationToken cancellationToken) =>
        StructureReply.Of(await runner.RunAsync(new ClearMapReviewCommand(mapId), cancellationToken), mapId);
}
