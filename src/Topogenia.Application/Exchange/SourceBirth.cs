// SourceBirth.cs
// The classification of a project born from another one: never less strict than its source, as it was read and as it is when the project is written (CONF-01, ADR 164).

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Exchange;

/// <summary>
/// A duplicate, a proposal opened from its map of origin, a milestone opened and a target state keep the stricter of their
/// own classification and of that of their source (`ImportedProjects.KeepClassification`). The source is read before the
/// unit that writes them, and a person may raise its level in between: the level the unit reads counts too, so that no
/// project written after that gesture is less strict than it. The level alone is read again, never the records.
/// </summary>
internal static class SourceBirth
{
    public static async Task<Project> ClassifyAsync(IProjectReader projects, Project born, Project source, CancellationToken cancellationToken)
    {
        var kept = ImportedProjects.KeepClassification(born, source);
        // A live project never changes its code: only its replacement by an import does, which puts it in the trash.
        return await projects.ClassificationOfCodeAsync(source.Code, cancellationToken) is { } now
            ? kept with { Classification = ClassificationOrder.Strictest(kept.Classification, now) }
            : kept;
    }
}
