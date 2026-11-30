// ProjectGraph.Milestones.cs
// The milestones of the fictitious project (3.5, ADR 120 and 127): a milestone renamed once and the origin of the target state, each with the documents of its frozen content.

using System.Security.Cryptography;
using System.Text;
using Topogenia.Application.Milestones;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Persistence.Tests.Infrastructure;

public sealed partial class ProjectGraph
{
    /// <summary>A milestone set by the owner and renamed by the contributor: every optional field given.</summary>
    public Milestone Milestone { get; private set; } = null!;

    /// <summary>The origin the project keeps as a target state (it names a source in a graph of the value stream).</summary>
    public Milestone Origin { get; private set; } = null!;

    /// <summary>The documents of the frozen contents of <see cref="Milestone"/> and <see cref="Origin"/>, after their headers.</summary>
    public IReadOnlyList<MilestoneDocument> MilestoneDocuments { get; private set; } = [];

    /// <summary>
    /// The two milestones and their documents; none in a graph of an earlier version (<see cref="BeforeGlossary"/>): the
    /// versions before the 3.5 could not hold them, and the ways down of the migrations drop them.
    /// </summary>
    private void Milestones()
    {
        if (!valueStream)
            return;
        var documents = new List<MilestoneDocument>();
        Milestone = Add(Header(MilestoneKind.Milestone, $"Avant la revue {Astral}", "Écrit avant la revue des achats.", 21, documents)
            with { UpdatedAt = At(22), UpdatedBy = Contributor.Id, Version = 2 });
        Origin = Add(Header(MilestoneKind.Origin, "État d'origine", null, 23, documents));
        foreach (var document in documents)
            Add(document);
        MilestoneDocuments = documents;
    }

    /// <summary>A header whose mark is the one of its documents (the SHA-256 of their lines, their UTF-8 bytes), the documents added to the list.</summary>
    private Milestone Header(MilestoneKind kind, string name, string? note, int minute, List<MilestoneDocument> documents)
    {
        var id = Guid.CreateVersion7();
        var rows = new[]
        {
            new MilestoneDocument(id, "project.json", "2.5", $$"""{"code":"{{Code}}","name":"{{name}}"}""" + "\n"),
            new MilestoneDocument(id, "maps.json", "2.5", """{"maps":[{"name":"Étape’"}]}""" + "\n"),
        };
        documents.AddRange(rows);
        var lines = string.Concat(rows.OrderBy(row => row.Entry, StringComparer.Ordinal).Select(row => $"{row.Entry} {Sha256(row.Content)}\n"));
        return new Milestone(id, Project.Id, name, note, kind, Sha256(lines), rows.Sum(row => (long)Encoding.UTF8.GetByteCount(row.Content)), At(minute),
            Owner.Id, null, null, 1);
    }

    private static string Sha256(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
}
