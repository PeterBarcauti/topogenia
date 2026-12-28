// GrantedBody.cs
// The JSON body of a route read only once the right on its target is granted: nobody makes the host read a large body they may not send.

using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Domain.Errors;

namespace Topogenia.Host.Api;

/// <summary>
/// The JSON body of a route whose body may be large, read only once the right that its request declares is granted on its
/// target (independent reviews of the 3.3 and of the rights of the 3.6, M-DD-1): a reader, a contributor or a stranger is
/// refused before a byte of the body is read. A body bound by the framework would be read whole, and turned into objects,
/// before the first line of the route. A body that is not JSON is REQUETE_INVALIDE, as the binding of a body says it. The
/// request checks the right again in its own reading.
/// </summary>
public static class GrantedBody
{
    /// <summary>The body of a route on a target of a project: the right that <paramref name="request"/> declares, checked on it.</summary>
    public static Task<TBody> ReadAsync<TBody>(HttpRequest http, QueryRunner queries, Type request, AccessTarget target, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(queries);
        return ReadAsync<TBody>(http, () => queries.DemandAsync(request, target, cancellationToken), cancellationToken);
    }

    /// <summary>The body of a route without a target (a project yet to create): its right is the one <paramref name="demand"/> checks, which throws when it is not granted.</summary>
    public static async Task<TBody> ReadAsync<TBody>(HttpRequest http, Func<Task> demand, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(demand);
        if (!http.HasJsonContentType())
            throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
        await demand();
        return await http.ReadFromJsonAsync<TBody>(cancellationToken) ?? throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
    }
}
