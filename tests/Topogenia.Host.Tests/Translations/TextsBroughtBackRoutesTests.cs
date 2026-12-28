// TextsBroughtBackRoutesTests.cs
// What a batch of the assistant or a workbook brings back as it was, through the whole host on the sample project: a translation typed by hand and « to review » that a batch says again is confirmed and stays typed by hand, and a text that mixes two ends of line is known again when its workbook comes back.

using System.Text.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Translations;

public sealed class TextsBroughtBackRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>The reply of an assistant pasted for one label translated into English; what became of it.</summary>
    private static async Task<JsonElement> PasteAsync(OpenedSample sample, string scope, Guid step, string original, string english)
    {
        var item = new { key = "TK7Q2M4-0001", type = "step", id = step, field = "label", original, context = "Carte", step_id = step, map_id = sample.MapId };
        var reply = JsonSerializer.Serialize(new { form = "translations", message = "", cited = Array.Empty<string>(), translations = new[] { new { key = item.key, text = english } } });
        return (await sample.Client.PostAsync($"/api/maps/{sample.MapId}/assistant/translations/replies", new { language = "en", scope, items = new[] { item }, reply })).Ok();
    }

    private static async Task<OpenedSample> WithAssistantAsync(ApiHost host)
    {
        var sample = await OpenedSample.OpenAsync(host);
        var version = (await sample.Client.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await sample.Client.PutAsync("/api/admin/assistant", new { connector = "copy_paste", allowed_classifications = new[] { "internal", "confidential" } }, version)).Ok();
        return sample;
    }

    /// <summary>The settings of a new installation given back to the host, which the class shares: no connector, the internal projects alone.</summary>
    private static async Task WithoutAssistantAsync(OpenedSample sample)
    {
        var version = (await sample.Client.GetAsync("/api/admin/assistant")).Ok().GetProperty("version").GetInt32();
        (await sample.Client.PutAsync("/api/admin/assistant", new { connector = "none", allowed_classifications = new[] { "internal" } }, version)).Ok();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_typed_translation_to_review_that_a_batch_says_again_is_confirmed_and_stays_typed_by_hand(EngineKind kind)
    {
        using var sample = await WithAssistantAsync(await hosts.OfAsync(kind));
        try
        {
            await sample.TranslateAsync("E002", "en", "File the request");
            await sample.RenameAsync("E002", "Saisir la demande.");
            Assert.Equal("Saisir la demande. | en = File the request manual stale", await sample.LabelAsync("E002"));
            var step = await sample.StepIdAsync("E002");

            var counted = await PasteAsync(sample, "auto", step, "Saisir la demande.", "File the request");
            Assert.Equal((1, 0), (counted.GetProperty("written").GetInt32(), counted.GetProperty("unchanged").GetInt32()));
            Assert.Equal("Saisir la demande. | en = File the request manual", await sample.LabelAsync("E002"));

            // Said once more: confirmed, it is protected as any translation typed by hand.
            counted = await PasteAsync(sample, "auto", step, "Saisir la demande.", "Submit the request");
            Assert.Equal((0, 1), (counted.GetProperty("written").GetInt32(), counted.GetProperty("kept").GetInt32()));
            Assert.Equal("Saisir la demande. | en = File the request manual", await sample.LabelAsync("E002"));

            // The next change of the original marks it, where it would have deleted an automatic one.
            await sample.RenameAsync("E002", "Saisir la demande complète");
            Assert.Equal("Saisir la demande complète | en = File the request manual stale", await sample.LabelAsync("E002"));
            // Said otherwise, it is the one of the machine.
            await PasteAsync(sample, "auto", step, "Saisir la demande complète", "Enter the whole request");
            Assert.Equal("Saisir la demande complète | en = Enter the whole request auto", await sample.LabelAsync("E002"));
        }
        finally
        {
            await WithoutAssistantAsync(sample);
        }
    }

    /// <summary>A cell of a workbook has one end of line: the text of a sheet may mix two, written by an interface or a package.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_text_that_mixes_two_ends_of_line_is_known_again_from_its_workbook_and_a_changed_one_is_not(EngineKind kind)
    {
        using var sample = await OpenedSample.OpenAsync(await hosts.OfAsync(kind));
        var sheet = await sample.SaveFreeTextAsync(await sample.StepIdAsync("E003"), "Un\r\nDeux\n\nTrois");

        var reply = await sample.ImportAsync("missing", "sheet", sheet, "free_text", "Un\nDeux\n\nTrois", "en", "One\nTwo\n\nThree");
        Assert.Equal((1, 0), (reply.GetProperty("written").GetInt32(), reply.GetProperty("ignored").GetArrayLength()));
        Assert.Equal("Un\r\nDeux\n\nTrois | en = One\nTwo\n\nThree auto", await sample.TextAsync(sheet, "free_text"));

        reply = await sample.ImportAsync("all", "sheet", sheet, "free_text", "Un\nDeux\nTrois", "en", "One\nTwo\nThree");
        Assert.Equal("TEXTE_MODIFIE", Assert.Single(reply.GetProperty("ignored").EnumerateArray()).GetProperty("reason").GetString());
        Assert.Equal(0, reply.GetProperty("written").GetInt32());
    }
}
