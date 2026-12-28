// AssistantSheetNotesTests.cs
// The sheet proposed by the practice `notes` read section by section (3.6, lot 6 bis, ADR 143, point 9): the procedure line by line, a line left out with its rank and its code, a simple field refused left out and named whatever its code, a tag copied from the notes spaced with its line breaks kept, a section of a type not expected left out, a sheet without anything read, every script read alike.

using System.Text.Json;
using Topogenia.Application.Assistant;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Assistant;

public sealed class AssistantSheetNotesTests
{
    private static AssistantSheetReading Read(object sheet)
    {
        using var document = JsonDocument.Parse(sheet as string ?? JsonSerializer.Serialize(sheet));
        return AssistantSheetNotes.Read(document.RootElement);
    }

    private static object Line(object? text, string? tool = null, string? nature = null) => new { text, tool, nature };

    private static (string Field, string Code)[] Fields(AssistantSheetReading reading) =>
        [.. reading.DroppedFields.Select(field => (field.Field, field.Code)).OrderBy(field => field.Field, StringComparer.Ordinal)];

    [Fact]
    public void Each_line_of_the_procedure_is_read_alone_and_a_line_without_text_refused_or_past_fifty_is_left_out_with_its_rank_and_its_code()
    {
        var lines = new List<object>
        {
            Line("Ouvrir le dossier", "Compta"),
            Line("   "),
            Line("", "Excel"),
            Line("Relancer le client", nature: "phone"),
            Line(new string('a', SheetContentReader.TaskTextMax + 1)),
            Line("Vérifier le montant", nature: "check"),
            "Signer",
        };
        // Forty-eight lines more: fifty kept with the two above; the next one keepable is past fifty, a blank one is still a line without text.
        lines.AddRange(Enumerable.Range(1, 48).Select(index => Line($"Tâche {index}")));
        lines.Add(Line("Classer le dossier"));
        lines.Add(Line(" \t ", "Compta", "file"));

        var reading = Read(new { procedure = lines });

        Assert.Equal(SheetContentReader.ProcedureMax, reading.Proposed.Procedure.Count);
        Assert.Equal(new ProcedureTask("Ouvrir le dossier", "Compta", null), reading.Proposed.Procedure[0]);
        Assert.Equal(new ProcedureTask("Vérifier le montant", null, OperationNature.Check), reading.Proposed.Procedure[1]);
        Assert.Equal(new ProcedureTask("Tâche 48", null, null), reading.Proposed.Procedure[^1]);
        Assert.Equal([(2, ErrorCodes.RequiredField), (3, ErrorCodes.RequiredField), (4, ErrorCodes.InvalidValue), (5, ErrorCodes.TextTooLong),
            (7, ErrorCodes.InvalidValue), (56, ErrorCodes.InvalidValue), (57, ErrorCodes.RequiredField)], reading.DroppedLines.Select(line => (line.Rank, line.Code)));
        Assert.Empty(reading.DroppedFields);
    }

    [Fact]
    public void A_simple_field_refused_is_left_out_and_named_whatever_the_code_and_the_reading_goes_on()
    {
        var reading = Read(new
        {
            actor = "Le gestionnaire",
            purpose = new string('p', SheetContentReader.TextMax + 1),
            // A direction control between the bracket and the letter: the bracket is not spaced, the cleaning takes the control out, a tag is left.
            tools = "<‪script>",
            frequency = "sometimes",
            duration_minutes = 30,
            duration_min_minutes = 40,
            duration_max_minutes = 60,
            lead_time = new { value = 2, unit = "week" },
            procedure = new[] { Line("Saisir la facture") },
        });

        Assert.Equal([("duration_min_minutes", ErrorCodes.InvalidValue), ("frequency", ErrorCodes.InvalidValue), ("lead_time", ErrorCodes.InvalidValue),
            ("purpose", ErrorCodes.TextTooLong), ("tools", ErrorCodes.HtmlForbidden)], Fields(reading));
        var proposed = reading.Proposed;
        Assert.Equal<(string?, string?, string?, Frequency?)>(("Le gestionnaire", null, null, null), (proposed.Actor, proposed.Purpose, proposed.Tools, proposed.Frequency));
        Assert.Equal<(decimal?, decimal?, decimal?, LeadTime?)>((30m, null, 60m, null),
            (proposed.DurationMinutes, proposed.DurationMinMinutes, proposed.DurationMaxMinutes, proposed.LeadTime));
        Assert.Equal([new ProcedureTask("Saisir la facture", null, null)], proposed.Procedure);
        Assert.Empty(reading.DroppedLines);
    }

    [Fact]
    public void A_tag_copied_from_the_notes_is_spaced_and_keeps_its_section_and_its_line_breaks()
    {
        var reading = Read(new
        {
            purpose = "Exporter le <CSV> puis fermer </CSV>\n\tet noter <?> ou <!-- -->",
            tools = "Excel <Macro>",
            procedure = new[] { Line("Copier la ligne <b>\nvers le tableau", "<Outil>") },
            documents = new[] { "<Bon de commande>" },
            pain_points = new[] { "Ressaisie a<1 fois" },
            uncertainties = new[] { "Le délai\n\test-il <i>connu</i> ?" },
        });

        Assert.Equal("Exporter le < CSV> puis fermer < /CSV>\n\tet noter < ?> ou < !-- -->", reading.Proposed.Purpose);
        Assert.Equal("Excel < Macro>", reading.Proposed.Tools);
        Assert.Equal([new ProcedureTask("Copier la ligne < b>\nvers le tableau", "< Outil>", null)], reading.Proposed.Procedure);
        Assert.Equal(["< Bon de commande>"], reading.Documents);
        Assert.Equal(["Ressaisie a<1 fois"], reading.PainPoints);
        Assert.Equal(["Le délai\n\test-il < i>connu< /i> ?"], reading.Uncertainties);
        Assert.Empty(reading.DroppedFields);
        Assert.Empty(reading.DroppedLines);
    }

    [Fact]
    public void A_field_of_a_type_the_form_does_not_expect_is_left_out_and_named()
    {
        var reading = Read("""
            {"actor":"Le comptable","purpose":42,"tools":"Compta","frequency":["daily"],"duration_minutes":"15 min","duration_max_minutes":20,
             "lead_time":"2 jours","procedure":"Saisir puis valider","documents":"Facture","pain_points":["Double saisie",3,null,"Double saisie"],
             "uncertainties":[{"text":"?"}]}
            """);

        Assert.Equal([("documents", ErrorCodes.InvalidValue), ("duration_minutes", ErrorCodes.InvalidValue), ("frequency", ErrorCodes.InvalidValue),
            ("lead_time", ErrorCodes.InvalidValue), ("procedure", ErrorCodes.InvalidValue), ("purpose", ErrorCodes.InvalidValue)], Fields(reading));
        Assert.Equal<(string?, string?, decimal?, decimal?)>(("Le comptable", "Compta", null, 20m), (reading.Proposed.Actor, reading.Proposed.Tools,
            reading.Proposed.DurationMinutes, reading.Proposed.DurationMaxMinutes));
        Assert.Empty(reading.Proposed.Procedure);
        Assert.Empty(reading.Documents);
        Assert.Equal(["Double saisie"], reading.PainPoints);
        Assert.Empty(reading.Uncertainties);
    }

    [Fact]
    public void A_reply_whose_sections_are_all_empty_is_read()
    {
        foreach (var sheet in new[]
        {
            """{"actor":null,"purpose":null,"tools":null,"frequency":null,"duration_minutes":null,"duration_min_minutes":null,"duration_max_minutes":null,"lead_time":null,"procedure":[],"documents":[],"pain_points":[],"uncertainties":[]}""",
            """{"purpose":"  ","lead_time":{"value":null,"unit":null},"procedure":[]}""",
            "{}",
        })
        {
            var reply = AssistantReplyReader.Read(
                $$"""{"form":"sheet","message":"Rien à ranger.","cited":[],"questions":[],"findings":[],"pmap":null,"sheet":{{sheet}}}""", out var reason);
            Assert.True(reply is { Form: AssistantForm.Sheet, Sheet: not null }, reason);
            var reading = AssistantSheetNotes.Read(reply.Sheet!.Value);
            var proposed = reading.Proposed;
            Assert.True(proposed is { Actor: null, Purpose: null, Tools: null, Frequency: null, DurationMinutes: null, DurationMinMinutes: null,
                DurationMaxMinutes: null, LeadTime: null, Procedure.Count: 0 }, sheet);
            Assert.Empty(reading.Documents);
            Assert.Empty(reading.PainPoints);
            Assert.Empty(reading.Uncertainties);
            Assert.Empty(reading.DroppedLines);
            Assert.Empty(reading.DroppedFields);
        }
    }

    [Theory]
    [InlineData("Le comptable", "Vérifier la facture et approuver le paiement", "Ouvrir la facture", "Contrôler le montant", "Facture fournisseur", "Double saisie",
        "La demi-journée comptée pour quatre heures.")]
    [InlineData("Accountant", "Check the invoice and approve the payment", "Open the invoice", "Check the amount", "Supplier invoice", "Entered twice",
        "Half a day counted as four hours.")]
    [InlineData("経理担当", "請求書を確認して支払いを承認する", "請求書を開く", "金額を確認する", "仕入先請求書", "二重入力", "`半日`は4時間として計算した。")]
    [InlineData("财务人员", "核对发票并批准付款", "打开发票", "核对金额", "供应商发票", "重复录入", "`半天`按四小时计算。")]
    public void A_proposed_sheet_in_Japanese_or_Chinese_is_read_as_a_French_one(string actor, string purpose, string first, string second, string document,
        string pain, string uncertainty)
    {
        var reading = Read(new
        {
            actor, purpose, tools = "Compta", frequency = "month_end_close", duration_minutes = 30, duration_min_minutes = 20, duration_max_minutes = 45,
            lead_time = new { value = 0.5, unit = "day" },
            procedure = new[] { Line(first, "Compta", "extract"), Line(second, null, "check") },
            documents = new[] { document }, pain_points = new[] { pain }, uncertainties = new[] { uncertainty },
        });

        var proposed = reading.Proposed;
        Assert.Equal<(string?, string?, string?, Frequency?)>((actor, purpose, "Compta", Frequency.MonthEndClose), (proposed.Actor, proposed.Purpose, proposed.Tools,
            proposed.Frequency));
        Assert.Equal<(decimal?, decimal?, decimal?, LeadTime?)>((30m, 20m, 45m, new LeadTime(0.5m, LeadTimeUnit.Day)),
            (proposed.DurationMinutes, proposed.DurationMinMinutes, proposed.DurationMaxMinutes, proposed.LeadTime));
        Assert.Equal([new ProcedureTask(first, "Compta", OperationNature.Extract), new ProcedureTask(second, null, OperationNature.Check)], proposed.Procedure);
        Assert.Equal([document], reading.Documents);
        Assert.Equal([pain], reading.PainPoints);
        Assert.Equal([uncertainty], reading.Uncertainties);
        Assert.Empty(reading.DroppedLines);
        Assert.Empty(reading.DroppedFields);
    }
}
