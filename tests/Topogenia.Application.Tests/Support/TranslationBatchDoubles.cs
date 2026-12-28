// TranslationBatchDoubles.cs
// Doubles of a translation by batches (lot 13, cadrage 6.1): a model that translates each batch it reads, told to reply wrong, to drop texts, to truncate, to be stopped or to hold an exchange as a slow provider does; a rendering of the prompt for the copy and paste; a project of many steps with their sheets and every kind of text.

using System.Text.Json;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Support;

/// <summary>
/// A model that reads the batch of each exchange and translates every entry as `[target] text`, never over the network.
/// Told so, it replies a text that is no JSON, drops texts, gives a wrong text, truncates a batch of more texts than a
/// bound, stops the run (the person who cancels) at an exchange, quits the application during one, or holds one until the
/// test lets it reply (review L).
/// </summary>
public sealed class BatchTranslator(AssistantConnector kind = AssistantConnector.Bedrock) : IAssistantConnector
{
    public AssistantConnector Kind => kind;

    /// <summary>The prompts of the exchanges, in order.</summary>
    public List<AssistantPrompt> Prompts { get; } = [];

    /// <summary>The exchanges (counted from 1) whose reply is no reply (a text without JSON).</summary>
    public HashSet<int> MalformedAt { get; } = [];

    /// <summary>The exchanges (counted from 1) whose reply is in another form.</summary>
    public HashSet<int> OtherFormAt { get; } = [];

    /// <summary>The texts (by their original) left out of the next reply that holds them, once each.</summary>
    public HashSet<string> Dropped { get; } = new(StringComparer.Ordinal);

    /// <summary>Wrong translations given for texts (by their original), as many times as told, then the right one.</summary>
    public Dictionary<string, Queue<string>> Wrong { get; } = new(StringComparer.Ordinal);

    /// <summary>A batch of more entries than this is truncated by the bound of the output.</summary>
    public int? TruncatedAbove { get; set; }

    /// <summary>An entry whose text holds this is truncated even alone.</summary>
    public string? AlwaysTruncated { get; set; }

    /// <summary>The number of the exchange (counted from 1) during which the person stops the run.</summary>
    public int? StopAt { get; set; }

    /// <summary>What the person cancels.</summary>
    public CancellationTokenSource Stop { get; } = new();

    /// <summary>The number of the exchange (counted from 1) during which the application quits: the exchange is cut.</summary>
    public int? QuitAt { get; set; }

    /// <summary>What the application cancels as it quits.</summary>
    public CancellationTokenSource Quit { get; } = new();

    /// <summary>A failure of the provider returned at an exchange (counted from 1).</summary>
    public (int Exchange, string Failure)? FailAt { get; set; }

    /// <summary>The number of the exchange (counted from 1) that the provider holds until <see cref="Release"/>, as a slow provider does: no stop of the person cuts it.</summary>
    public int? HoldAt { get; set; }

    /// <summary>Done once the exchange held has begun.</summary>
    public TaskCompletionSource Held { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>What lets the exchange held reply.</summary>
    public TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task<AssistantTestOutcome> TestAsync(AssistantConnection connection, CancellationToken cancellationToken) =>
        Task.FromResult(new AssistantTestOutcome(true, "fake", 1, 1, 1, null, null));

    public async Task<AssistantExchangeOutcome> ExchangeAsync(AssistantConnection connection, AssistantPrompt prompt, IProgress<AssistantProgress> progress,
        CancellationToken cancellationToken)
    {
        int number;
        lock (Prompts)
        {
            Prompts.Add(prompt);
            number = Prompts.Count;
        }
        if (HoldAt == number)
        {
            Held.TrySetResult();
            await Release.Task;
        }
        return Answer(prompt, number, progress, cancellationToken);
    }

    private AssistantExchangeOutcome Answer(AssistantPrompt prompt, int number, IProgress<AssistantProgress> progress, CancellationToken cancellationToken)
    {
        progress.Report(new AssistantProgress(AssistantPhase.Writing, null, 10));
        if (StopAt == number)
        {
            Stop.Cancel();
            cancellationToken.ThrowIfCancellationRequested();
        }
        if (QuitAt == number)
        {
            Quit.Cancel();
            cancellationToken.ThrowIfCancellationRequested();
        }
        if (FailAt is { } fail && fail.Exchange == number)
            return new AssistantExchangeOutcome(false, "fake", null, AssistantUsage.None, 10, fail.Failure, "provider says no");
        var batch = prompt.TranslationBatch ?? throw new InvalidOperationException("A batch was expected.");
        if (TruncatedAbove is { } bound && batch.Entries.Count > bound
            || AlwaysTruncated is { } marker && batch.Entries.Any(entry => entry.Text.Contains(marker, StringComparison.Ordinal)))
            return new AssistantExchangeOutcome(false, "fake", null, new AssistantUsage(10, 0, 0, 10), 10, AssistantFailures.Truncated, null);
        if (MalformedAt.Contains(number))
            return Reply("I am sorry, here are the translations: T0001 = ...");
        if (OtherFormAt.Contains(number))
            return Reply("""{"form":"answer","message":"Nothing to translate.","cited":[]}""");
        var entries = new List<object>();
        foreach (var entry in batch.Entries)
        {
            if (Dropped.Remove(entry.Text))
                continue;
            var text = Wrong.TryGetValue(entry.Text, out var wrong) && wrong.Count > 0 ? wrong.Dequeue() : Translated(batch.Target, entry.Text);
            entries.Add(new { key = entry.Key, text });
        }
        return Reply(JsonSerializer.Serialize(new { form = "translations", message = "", cited = Array.Empty<string>(), translations = entries }));
    }

    /// <summary>The translation this model gives of a text: each paragraph marked with the language.</summary>
    public static string Translated(string target, string text) =>
        string.Join("\n\n", text.ReplaceLineEndings("\n").Split("\n\n").Select(paragraph => $"[{target}] {paragraph}"));

    public static AssistantExchangeOutcome Reply(string text) => new(true, "claude-opus-5-5", text, new AssistantUsage(100, 0, 0, 50), 20, null, null);
}

/// <summary>The prompt of the copy and paste rendered as the batch it holds (the instruction itself is that of the assistant, tested beside it).</summary>
public sealed class BatchRendering : IAssistantInstructions
{
    public string Render(AssistantPrompt prompt) =>
        "BATCH\n" + JsonSerializer.Serialize(prompt.TranslationBatch ?? throw new InvalidOperationException("A batch was expected."));
}

/// <summary>
/// A project of many steps for a translation by batches, every text in one language of origin: the project, its root map
/// and a detailed map, lanes, steps with their sheets (actor, purpose, free text) and two operations each, documents, pain
/// points, notes, labelled flows and comments of presentation of steps and of flows.
/// </summary>
public sealed class TranslationProject
{
    public TranslationProject(int steps, string origin = "fr")
    {
        Origin = origin;
        var database = Project.Database;
        var facilitator = Project.Facilitator.Id;
        database.Add(Project.Project with { SourceLanguage = origin, Description = "Le processus des achats, de la demande au paiement." });
        database.Add(database.Get<ProcessMap>(ProcessMap.KeyOf(Project.RootMapId)) with { SourceLanguage = origin });
        database.Add(database.Get<Lane>(Lane.KeyOf(Project.LaneId)) with { SourceLanguage = origin, Name = "Acheteur" });
        for (var index = 0; index < steps; index++)
        {
            var id = Project.Step(index);
            database.Add(database.Get<Step>(Step.KeyOf(id)) with { SourceLanguage = origin, Label = $"Vérifier la commande {index}" });
            Steps.Add(id);
            var sheet = new StepSheet(Project.NextId(), id, SheetStatus.Draft, $"Acheteur {index}", $"Garantir la commande {index}.", null, null, null,
                $"Première ligne de la fiche {index}.\nDeuxième ligne.\n\nUn second paragraphe.", origin, null, TestProject.Now, facilitator, null, null, 1);
            database.Add(sheet);
            Sheets.Add(sheet.Id);
            for (var position = 0; position < 2; position++)
            {
                var operation = new SheetOperation(Project.NextId(), sheet.Id, position, $"Ouvrir le dossier {index}.{position}", null, null);
                database.Add(operation);
                Operations.Add(operation.Id);
            }
            if (index % 10 == 0)
            {
                var document = new Document(Project.NextId(), id, DocumentDirection.Input, $"Bon de commande {index}", null, null, null, false, origin,
                    TestProject.Now, facilitator, null, null, 1);
                database.Add(document);
                Documents.Add(document.Id);
            }
            if (index % 20 == 0)
            {
                var point = new PainPoint(Project.NextId(), Project.ProjectId, id, $"PRJ-P{index:D3}", $"Saisie en double {index}.", origin, null,
                    PainPointStatus.Reported, TestProject.Now, facilitator, null, null, 1) { Action = $"Supprimer la double saisie {index}." };
                database.Add(point);
                PainPoints.Add(point.Id);
            }
            if (index % 25 == 0)
            {
                var note = new MapNote(Project.NextId(), Project.ProjectId, null, id, null, $"Note de l'atelier {index}.", origin, null, null, 0,
                    false, null, TestProject.Now, facilitator, null, null, null, null, 1);
                database.Add(note);
                Notes.Add(note.Id);
            }
            if (index % 30 == 0)
                database.AddComment(new PresentationComment(id, $"Ici l'acheteur vérifie la commande {index}.", origin, CommentSource.Manual, 1, TestProject.Now, facilitator));
        }
        for (var index = 1; index < steps; index++)
        {
            var flow = Project.Flow(Steps[index - 1], Steps[index]);
            if (index % 15 == 0)
            {
                database.Add(database.Get<Flow>(Flow.KeyOf(flow)) with { Label = $"Commande {index} complète" });
                LabelledFlows.Add(flow);
                database.AddFlowComment(new FlowPresentationComment(flow, $"La commande {index} passe à la suite.", origin, CommentSource.Manual, 1, TestProject.Now, facilitator));
            }
        }
        var (subMap, subLane) = Project.SubMap(Steps[0], origin);
        database.Add(database.Get<Lane>(Lane.KeyOf(subLane)) with { SourceLanguage = origin });
        SubMap = subMap;
        for (var index = 0; index < 3; index++)
        {
            var id = Project.Step(index, laneId: subLane, mapId: subMap);
            database.Add(database.Get<Step>(Step.KeyOf(id)) with { SourceLanguage = origin, Label = $"Contrôler le détail {index}" });
            DetailSteps.Add(id);
        }
    }

    public TestProject Project { get; } = new();

    /// <summary>The runs by a model under way, shared by every request on this project as the host shares them (review L).</summary>
    public AssistantTranslationRuns Runs { get; } = new() { Hold = TimeSpan.FromMilliseconds(100) };

    public string Origin { get; }

    public List<Guid> Steps { get; } = [];

    public List<Guid> DetailSteps { get; } = [];

    public List<Guid> Sheets { get; } = [];

    public List<Guid> Operations { get; } = [];

    public List<Guid> Documents { get; } = [];

    public List<Guid> PainPoints { get; } = [];

    public List<Guid> Notes { get; } = [];

    public List<Guid> LabelledFlows { get; } = [];

    public Guid SubMap { get; }

    /// <summary>The translations of the project into a language, by object and field.</summary>
    public Dictionary<(TranslationObject, Guid, TranslationField), Translation> TranslationsInto(string language) =>
        Project.Database.All<Translation>().Where(translation => translation.Language == language)
            .ToDictionary(translation => (translation.ObjectType, translation.ObjectId, translation.Field));

    /// <summary>The run of a translation by batches on this project, with a model configured (or the copy and paste).</summary>
    public AssistantTranslations Translations(BatchTranslator model, bool configured = true, TranslationRunBudget? budget = null)
    {
        var doubles = new AssistantDoubles(Project.Database);
        doubles.Store.Stored = new StoredAssistantSettings(AssistantSettings.Default with
        {
            Connector = configured ? model.Kind : AssistantConnector.CopyPaste, Model = "fake-model",
        }, null);
        var ports = new AssistantPorts(doubles.Store, doubles.Protector, [model]);
        return new AssistantTranslations(Project.Queries, Project.Runner, ports, new InMemoryAuditStore(Project.Database), Project.Clock, Project.CurrentUser,
            new BatchRendering(), Languages, Runs, budget ?? TranslationRunBudget.Default);
    }

    public static LanguageSettings Languages { get; } =
        new(["fr", "en", "ja"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur 1", ["en"] = "Actor 1", ["ja"] = "担当者 1" });
}
