// ProjectGraph.Rules.cs
// The rule set of the fictitious project (plan 3.5, ADR 118): its header, three rules of a museum (every field, no example, a number that differs by case) and a sheet that cites them.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Persistence.Tests.Infrastructure;

public sealed partial class ProjectGraph
{
    /// <summary>A character outside the basic plane (U+20BB7), two UTF-16 units.</summary>
    public const string Astral = "\U00020BB7";

    /// <summary>Who approved the first rule, as its source wrote it: with a trailing space, which the database keeps.</summary>
    public const string ApprovedWithSpace = "Conservation ";

    /// <summary>The numbers the cited sheet keeps: a rule of the set and a number the set does not hold.</summary>
    public const string CitedNumbers = "PRET-001,INCONNU-9";

    /// <summary>The header of the rule set, loaded by the owner: every optional text given.</summary>
    public RuleSet RuleSet { get; private set; } = null!;

    /// <summary>
    /// `PRET-001` with every field, its title in two languages and its example of 200 characters outside the basic plane;
    /// `PRET-002` without example nor optional field; `pret-002`, another rule, retired.
    /// </summary>
    public IReadOnlyList<Rule> BusinessRules { get; private set; } = [];

    /// <summary>The sheet of the graph that cites <see cref="CitedNumbers"/>; the other sheets cite none.</summary>
    public StepSheet CitingSheet { get; private set; } = null!;

    /// <summary>A text of a rule made of its entries.</summary>
    public static RuleText RuleTextOf(params (string Language, string Text)[] entries) =>
        new(entries.Select(entry => new RuleTextEntry(entry.Language, entry.Text)));

    /// <summary>
    /// The rule set and the numbers of a sheet; none in a graph of an earlier version (<see cref="BeforeGlossary"/>): the
    /// versions before the 3.5 could not hold them, and the ways down of the migrations drop them.
    /// </summary>
    private void Rules()
    {
        if (!valueStream)
            return;
        RuleSet = Add(new RuleSet(Project.Id, At(18), Owner.Id)
        {
            DefaultLanguage = "sl-rozaj-biske",
            GeneratedAt = "2026-11-24T10:00:00.125+02:00",
            SourceName = "règles des prêts.json",
        });
        BusinessRules =
        [
            Add(new Rule(Project.Id, "PRET-001", RuleTextOf(("fr", "Prêt d'une œuvre"), ("en", "Loan of a work")),
                RuleTextOf(("fr", "Une œuvre ne sort qu'avec son constat d'état.\nLe constat est signé par les deux parties.")), RuleStatus.Approved)
            {
                Example = RuleTextOf(("ja", string.Concat(Enumerable.Repeat(Astral, 200))), ("fr", "Le prêt de la statue au musée voisin.")),
                SourceVersion = 3,
                ApprovedBy = ApprovedWithSpace,
                ApprovedOn = new DateOnly(2026, 11, 2),
                UpdatedOn = new DateOnly(2026, 11, 20),
                Url = "https://intranet.example.invalid/rules/PRET-001",
            }),
            Add(new Rule(Project.Id, "PRET-002", RuleTextOf(("fr", "Retour d'une œuvre")), RuleTextOf(("fr", "Une œuvre revient dans sa caisse.")),
                RuleStatus.Proposed)),
            Add(new Rule(Project.Id, "pret-002", RuleTextOf(("fr", "Retour d'une œuvre, ancienne règle")),
                RuleTextOf(("fr", "Une œuvre revient par transporteur.")), RuleStatus.Retired) { SourceVersion = 1 }),
        ];
        const int index = 1;
        CitingSheet = Sheets[index] with { RuleIds = CitedNumbers };
        records[records.IndexOf(Sheets[index])] = CitingSheet;
        Sheets = [.. Sheets.Select((sheet, i) => i == index ? CitingSheet : sheet)];
    }
}
