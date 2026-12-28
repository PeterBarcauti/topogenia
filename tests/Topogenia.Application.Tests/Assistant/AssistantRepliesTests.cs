// AssistantRepliesTests.cs
// The reply of the model read as data: its four forms, a reply pasted with words or a fence around it, a .pmap alone, the texts and lists bounded, the replies refused, the sheet proposed read as its object; the rules of a request; the cost estimated (spec 3.0 sections 3.4, 5, 6).

using System.Text.Json;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;

namespace Topogenia.Application.Tests.Assistant;

public sealed class AssistantRepliesTests
{
    private static AssistantReply Read(string text) => AssistantReplyReader.Read(text, out var reason) ?? throw new InvalidOperationException(reason);

    [Fact]
    public void An_answer_is_read_with_its_codes_and_its_json_kept_as_written()
    {
        const string text = """{"form":"answer","message":"  Deux étapes : FAC-E001 et FAC-E002.  ","cited":["FAC-E001","FAC-E001","FAC-E002"],"questions":[],"findings":[],"pmap":null}""";
        var reply = Read(text);
        Assert.Equal((AssistantForm.Answer, "Deux étapes : FAC-E001 et FAC-E002.", (string?)null, text), (reply.Form, reply.Message, reply.Pmap, reply.Raw));
        Assert.Equal(["FAC-E001", "FAC-E002"], reply.Cited);
    }

    [Fact]
    public void Questions_and_findings_are_read_bounded_and_an_unknown_kind_is_another_finding()
    {
        var questions = Read("""{"form":"questions","message":"","cited":[],"questions":[{"question":"Qui valide ?","choices":["A","B"]},"Quel délai ?"],"findings":[],"pmap":null}""");
        Assert.Equal([("Qui valide ?", 2), ("Quel délai ?", 0)], questions.Questions.Select(question => (question.Question, question.Choices.Count)));
        var findings = Read("""
            {"form":"findings","message":"Deux constats.","cited":[],"questions":[],"pmap":null,
             "findings":[{"kind":"re_entry","title":"Ressaisie","detail":"La facture est ressaisie.","objects":["FAC-E002"],"suggestion":"Importer."},
                         {"kind":"invented","title":"Autre","detail":"","objects":[],"suggestion":""},{"kind":"wait","title":"","detail":"","objects":[],"suggestion":""}]}
            """);
        Assert.Equal([("re_entry", "Importer."), ("other", null)], findings.Findings.Select(finding => (finding.Kind, finding.Suggestion)));
        var many = Read($$"""{"form":"questions","message":"{{new string('x', AssistantBounds.MessageMax + 50)}}","questions":[{{string.Join(',', Enumerable.Repeat("\"Q ?\"", 30))}}]}""");
        Assert.Equal((AssistantBounds.MessageMax, AssistantBounds.QuestionsMax), (many.Message.Length, many.Questions.Count));
        Assert.EndsWith("…", many.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_reply_pasted_with_words_or_a_fence_around_it_and_a_pmap_alone_are_read()
    {
        var fenced = Read("Voici la réponse :\n```json\n{\"form\":\"answer\",\"message\":\"OK\"}\n```\nBonne journée.");
        Assert.Equal((AssistantForm.Answer, "OK"), (fenced.Form, fenced.Message));
        const string pmap = """{"format":"topogenia","version":"1.1","project":{"name":"X"},"map":{"lanes":[]}}""";
        var bare = Read(pmap);
        Assert.Equal((AssistantForm.Proposal, pmap), (bare.Form, bare.Pmap));
        var nested = Read("""{"form":"proposal","message":"Une carte.","pmap":{"format":"topogenia","version":"1.1"}}""");
        Assert.Equal("""{"format":"topogenia","version":"1.1"}""", nested.Pmap);
    }

    [Theory]
    [InlineData("Je ne sais pas.")]
    [InlineData("{pas du json}")]
    [InlineData("""{"form":"poem","message":"Ô"}""")]
    [InlineData("""{"form":"answer","message":"   "}""")]
    [InlineData("""{"form":"questions","message":"Deux points.","questions":[]}""")]
    [InlineData("""{"form":"proposal","message":"Une carte.","pmap":null}""")]
    [InlineData("[1, 2]")]
    public void A_reply_that_is_not_one_of_the_four_forms_is_refused_with_its_reason(string text)
    {
        Assert.Null(AssistantReplyReader.Read(text, out var reason));
        Assert.False(string.IsNullOrEmpty(reason));
    }

    [Theory]
    [InlineData("""{"form":"sheet","message":"Rien à ranger.","cited":[]}""")]
    [InlineData("""{"form":"sheet","message":"Rien à ranger.","cited":[],"sheet":null}""")]
    [InlineData("""{"form":"sheet","message":"Rien à ranger.","cited":[],"sheet":"actor: Comptable"}""")]
    [InlineData("""{"form":"sheet","message":"Rien à ranger.","cited":[],"sheet":[{"actor":"Comptable"}]}""")]
    public void A_sheet_reply_without_its_object_is_refused(string text)
    {
        Assert.Null(AssistantReplyReader.Read(text, out var reason));
        Assert.Equal("sheet without sheet", reason);
    }

    /// <summary>
    /// The sheet proposed is read as its object, as written (decision 143, point 9): its sections are read one by one by
    /// the reading of the sheet proposed, which leaves out and names what the sheet refuses, a value of a type the form does
    /// not expect among them. Notes in any writing read alike.
    /// </summary>
    [Theory]
    [InlineData("Comptable", "Vérifier la facture", "Facture d'achat")]
    [InlineData("Accountant", "Check the invoice", "Purchase invoice")]
    [InlineData("経理係", "領収書を確認する", "精算書")]
    [InlineData("会计", "核对发票", "报销单")]
    public void A_sheet_reply_is_read_as_its_object(string actor, string line, string document)
    {
        var sheet = $$"""{"actor":"{{actor}}","duration_minutes":"15 min","lead_time":null,"procedure":[{"text":"{{line}}","tool":null,"nature":"check"}],"documents":["{{document}}"],"other":true}""";
        var reply = Read($$"""{"form":"sheet","message":"Une fiche.","cited":["PROC-E001"],"sheet":{{sheet}}}""");
        Assert.Equal((AssistantForm.Sheet, "Une fiche.", (string?)null), (reply.Form, reply.Message, reply.Pmap));
        Assert.Equal(["PROC-E001"], reply.Cited);
        var read = Assert.NotNull(reply.Sheet);
        using var written = JsonDocument.Parse(sheet);
        Assert.True(JsonElement.DeepEquals(written.RootElement, read));
        Assert.Equal((actor, "15 min", line), (read.GetProperty("actor").GetString(), read.GetProperty("duration_minutes").GetString(),
            read.GetProperty("procedure")[0].GetProperty("text").GetString()));
        // Another form brings no sheet, even written beside it.
        Assert.Null(Read($$"""{"form":"answer","message":"Une réponse.","sheet":{{sheet}}}""").Sheet);
    }

    [Fact]
    public void A_request_is_trimmed_bounded_and_its_former_turns_and_selection_counted()
    {
        Assert.Equal("Bonjour\n\tà tous", AssistantAskRules.RequestOf("  Bonjour\u0007\n\tà tous  "));
        Assert.Equal(ErrorCodes.RequiredField, Assert.Throws<DomainException>(() => AssistantAskRules.RequestOf(" \n ")).Code);
        Assert.Equal(ErrorCodes.TextTooLong, Assert.Throws<DomainException>(() => AssistantAskRules.RequestOf(new string('a', AssistantBounds.RequestMax + 1))).Code);
        Assert.Equal((AssistantIntent.Free, AssistantIntent.Analyze), (AssistantAskRules.IntentOf(null), AssistantAskRules.IntentOf("analyze")));
        Assert.Equal(ErrorCodes.InvalidValue, Assert.Throws<DomainException>(() => AssistantAskRules.IntentOf("dance")).Code);
        Assert.Equal(["A-E001", "B-E002"], AssistantAskRules.SelectionOf([" A-E001 ", "", "A-E001", "B-E002"]));
        var turns = Enumerable.Repeat(new AssistantTurn("Q", "R"), AssistantBounds.TurnsMax + 1).ToList();
        Assert.Equal(ErrorCodes.InvalidValue, Assert.Throws<DomainException>(() => AssistantAskRules.HistoryOf(turns)).Code);
        Assert.Equal(ErrorCodes.RequiredField, Assert.Throws<DomainException>(() => AssistantAskRules.HistoryOf([new AssistantTurn("Q", " ")])).Code);
    }

    [Fact]
    public void The_cost_counts_each_kind_of_token_at_its_price_and_is_unknown_for_another_model()
    {
        // claude-opus-5-5: 4 $ in, 20 $ out, 0.20 $ read from the cache, 1.25 times the input written to it, per million tokens.
        var usage = new AssistantUsage(1_000_000, 1_000_000, 1_000_000, 1_000_000);
        Assert.Equal(4m + 0.20m + 5m + 20m, AssistantPrices.Estimate("claude-opus-5-5", usage));
        Assert.Equal(0.4728m, AssistantPrices.Estimate("claude-opus-5-5", new AssistantUsage(4309, 0, 86079, 1256)));
        Assert.Null(AssistantPrices.Estimate("claude-sonnet-9", usage));
        Assert.Null(AssistantPrices.Estimate(null, usage));
    }

    [Theory]
    [InlineData("global.anthropic.claude-sonnet-5-5", "claude-sonnet-5-5")]
    [InlineData("eu.anthropic.claude-opus-5-5", "claude-opus-5-5")]
    [InlineData("anthropic.claude-haiku-5-5-v1:0", "claude-haiku-5-5")]
    [InlineData("us.anthropic.claude-opus-5-v1", "claude-opus-5")]
    [InlineData("claude-sonnet-5-5", "claude-sonnet-5-5")]
    [InlineData("claude-sonnet-5-v2-preview", "claude-sonnet-5-v2-preview")]
    public void A_model_of_bedrock_is_estimated_as_the_model_of_the_api_it_names(string model, string named)
    {
        // The spec (section 6) shows the estimated cost of every call to the administrator, Bedrock included (audit 4.8).
        var usage = new AssistantUsage(1_000_000, 0, 0, 1_000_000);
        Assert.Equal(named, AssistantPrices.ModelOf(model));
        Assert.Equal(AssistantPrices.Estimate(named, usage), AssistantPrices.Estimate(model, usage));
    }
}
