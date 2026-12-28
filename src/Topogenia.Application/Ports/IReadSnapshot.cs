// IReadSnapshot.cs
// Several reads of the stores seen as one: they all give the state of the base when the first one began (spec 3.4).

namespace Topogenia.Application.Ports;

/// <summary>
/// Runs several reads of the stores of the request in one consistent read, outside any unit of work: whatever another
/// request writes meanwhile, each read gives the state the first one began with. A store alone already reads one state
/// for each of its calls; a request that puts the answers of several together (the export of a project: its records, the
/// frozen contents of its milestones, the bytes of its attachments) needs one state for all of them. The work may run
/// again from its start when the engine asks for it (a busy base): it only reads, and keeps nothing between two runs. No
/// unit of work starts inside it.
/// </summary>
public interface IReadSnapshot
{
    Task<T> RunAsync<T>(Func<CancellationToken, Task<T>> read, CancellationToken cancellationToken);
}
