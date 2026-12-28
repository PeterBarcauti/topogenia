// SampleProjectRoutesTests.cs
// The sample project of the first launch: imported from a package of the samples for the user of the desktop mode, by the chain of every import, written in the language of the interface when the host embeds one in it, else in its fallback language (ADR 145), under the first free code once its own is taken (ADR 111); nothing in server mode (spec 6.1, 7.3); its milestone « Avant l'atelier », an older state read by every role (ADR 156).

using System.IO.Compression;
using System.Text.Json;
using Topogenia.Application.Audit;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Desktop;

/// <summary>
/// SQLite runs the desktop mode and SQL Server the server mode (`ApiHost`); the tests of the class share one base per
/// engine, but those that need a user without a language of his own, or the codes they create, have a base of their own.
/// </summary>
public sealed class SampleProjectRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Route = "/api/desktop/sample-project";

    /// <summary>The packages of samples/ and the language each is written in: one embedded resource each (ADR 145).</summary>
    private static readonly (string File, string Language)[] Samples = [("conges", "fr"), ("leave", "en"), ("kyuka", "ja")];

    private static byte[] SampleFile(string name) => File.ReadAllBytes(RepositoryPaths.Of("samples", name + ".topogenia"));

    /// <summary>An entry of a package, read as JSON without the code under test.</summary>
    private static JsonElement Entry(byte[] package, string path)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var stream = archive.GetEntry(path)!.Open();
        using var document = JsonDocument.Parse(stream);
        return document.RootElement.Clone();
    }

    /// <summary>The name of the project of a package of samples/.</summary>
    private static string? NameOf(string sample) => Entry(SampleFile(sample), "project.json").GetProperty("project").GetProperty("name").GetString();

    /// <summary>The resources of the host whose name is that of a sample.</summary>
    private static List<string> SampleResources() =>
        [.. typeof(SampleProjectApi).Assembly.GetManifestResourceNames().Where(name => name.StartsWith(SampleProjectApi.ResourcePrefix, StringComparison.Ordinal))];

    [Fact]
    public void The_packages_embedded_in_the_host_are_the_files_of_the_samples_themselves()
    {
        Assert.Equal(Samples.Select(sample => SampleProjectApi.ResourcePrefix + sample.Language).Order(StringComparer.Ordinal),
            SampleResources().Order(StringComparer.Ordinal));
        foreach (var (file, language) in Samples)
            Assert.Equal(SampleFile(file), SampleProjectApi.Package(SampleProjectApi.ResourcePrefix + language));
    }

    [Fact]
    public void Each_embedded_sample_is_written_in_the_language_its_resource_names()
    {
        var resources = SampleResources();

        Assert.NotEmpty(resources);
        Assert.All(resources, resource => Assert.Equal(resource[SampleProjectApi.ResourcePrefix.Length..],
            Entry(SampleProjectApi.Package(resource), "project.json").GetProperty("project").GetProperty("sourceLanguage").GetString()));
    }

    /// <summary>The code, the name and the language of a sample created, read back from the host.</summary>
    private static async Task<(string? Code, string? Name, string? Language)> WrittenAsync(ApiClient admin, ApiResponse reply)
    {
        var detail = (await admin.GetAsync($"/api/projects/{reply.Ok(201).GetProperty("id").GetGuid()}")).Ok();
        return (detail.GetProperty("code").GetString(), detail.GetProperty("name").GetString(), detail.GetProperty("source_language").GetString());
    }

    /// <summary>Gives the profile of <paramref name="admin"/> a language of its own, in a base of the test.</summary>
    private static async Task SetProfileLanguageAsync(ApiClient admin, string language)
    {
        var version = (await admin.GetAsync("/api/me")).Ok().GetProperty("version").GetInt32();
        (await admin.PatchAsync("/api/me", new { language }, version)).Ok();
    }

    /// <summary>
    /// Under a Japanese interface, the sample is the one written in Japanese (KYUKA), its name and its lanes those of
    /// samples/kyuka.topogenia, translated into English: the translations the host lists are those of the package. A base
    /// of its own: the codes it finds are those it creates.
    /// </summary>
    [Fact]
    public async Task A_japanese_interface_gets_the_sample_written_in_japanese_with_its_english_translations()
    {
        var package = SampleFile("kyuka");
        var lanes = Entry(package, "maps.json").GetProperty("maps")[0].GetProperty("lanes").EnumerateArray()
            .Select(lane => lane.GetProperty("name").GetString()).Order(StringComparer.Ordinal).ToList();
        var translations = Entry(package, "translations.json").GetProperty("translations").EnumerateArray().ToList();
        var english = translations.Select(item => item.GetProperty("text").GetString()).ToHashSet(StringComparer.Ordinal);
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        await SetProfileLanguageAsync(admin, "ja");

        var reply = await admin.PostAsync(Route);

        var created = reply.Ok(201);
        Assert.Equal(("KYUKA", NameOf("kyuka"), "ja"), await WrittenAsync(admin, reply));
        var map = (await admin.GetAsync($"/api/maps/{created.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
        Assert.Equal(lanes, map.GetProperty("lanes").EnumerateArray().Select(lane => lane.GetProperty("name").GetString()).Order(StringComparer.Ordinal));
        // Every text of the workbook has its English translation, the one of the package: the maps, and since the 3.6 the
        // description, the sheets, their operations, their documents, the pain points and the names of tools (ADR 161).
        var listed = (await TextsAsync(admin, created.GetProperty("id").GetGuid(), "all", "en"))
            .Select(text => (Type: text.GetProperty("type").GetString()!, Field: text.GetProperty("field").GetString(),
                English: text.GetProperty("translations").TryGetProperty("en", out var translated) ? translated.GetString() : null)).ToList();
        Assert.All(translations, item => Assert.Equal("en", item.GetProperty("language").GetString()));
        Assert.All(listed, text => Assert.Contains(text.English, english));
        foreach (var field in new[] { "name", "description" })
        {
            Assert.Equal(translations.Single(item => (item.GetProperty("object").GetString(), item.GetProperty("field").GetString()) == ("project", field)).GetProperty("text").GetString(),
                listed.Single(text => text.Type == "project" && text.Field == field).English);
        }
    }

    /// <summary>The texts of the workbook of a project in a scope, for one language.</summary>
    private static async Task<List<JsonElement>> TextsAsync(ApiClient client, Guid projectId, string scope, string language) =>
        [.. (await client.GetAsync($"/api/projects/{projectId}/translations?scope={scope}&languages={language}")).Ok().GetProperty("texts").EnumerateArray()];

    public static TheoryData<string, string> SamplesByLanguage => new(Samples.Select(sample => (sample.File, sample.Language)));

    /// <summary>
    /// The sample a person opens then reads in its second language is translated whole (ADR 145 revised): created by the
    /// route of the home page, it leaves no text to translate into that language, its sheets included, nor any « to
    /// review ». The rules of the product take each of its translations as an original: that language becomes the language
    /// of origin of the project, which one text missing, one too long, a name of tool with a separator or two tools of one
    /// name would refuse; the former originals are then its translations.
    /// </summary>
    [Theory]
    [MemberData(nameof(SamplesByLanguage))]
    public async Task Each_sample_offered_leaves_no_text_to_translate_into_its_second_language_which_may_become_its_language_of_origin(string file, string language)
    {
        var second = Assert.Single(Entry(SampleFile(file), "translations.json").GetProperty("translations").EnumerateArray()
            .Select(item => item.GetProperty("language").GetString()!).Distinct());
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        await SetProfileLanguageAsync(admin, language);
        var id = (await admin.PostAsync(Route)).Ok(201).GetProperty("id").GetGuid();

        var texts = await TextsAsync(admin, id, "all", second);
        Assert.Empty((await TextsAsync(admin, id, "missing", second)).Select(text => text.GetProperty("original").GetString()));
        Assert.All(texts, text => Assert.Empty(text.GetProperty("stale").EnumerateArray()));
        // Every type of the workbook but the maps, which bear the names of their steps, and the notes, which the sample has none of.
        Assert.Equal(["document", "flow", "lane", "operation", "pain_point", "project", "sheet", "step", "summary", "tool"],
            texts.Select(text => text.GetProperty("type").GetString()).Distinct().Order(StringComparer.Ordinal));

        var version = (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync($"/api/projects/{id}/origin-language", new { language = second }, version)).Ok();

        Assert.Equal(second, (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("source_language").GetString());
        var exchanged = await TextsAsync(admin, id, "all", language);
        Assert.Equal(PairsOf(texts, second), PairsOf(exchanged, language).Select(pair => (pair.Translation, pair.Original)).Order());
    }

    /// <summary>Each text listed and its translation into a language, in the ordinal order of both.</summary>
    private static IEnumerable<(string? Original, string? Translation)> PairsOf(IEnumerable<JsonElement> texts, string language) =>
        texts.Select(text => (Original: text.GetProperty("original").GetString(), Translation: text.GetProperty("translations").GetProperty(language).GetString())).Order();

    /// <summary>A user without a language of his own takes that of his browser (AR-51): `ja-JP` reads `ja`, which has its sample.</summary>
    [Fact]
    public async Task A_browser_asking_ja_JP_without_a_profile_language_gets_the_japanese_sample()
    {
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var browser = ("Accept-Language", "ja-JP,ja;q=0.9,en;q=0.8");
        var me = (await admin.SendAsync(HttpMethod.Get, "/api/me", null, null, browser)).Ok();
        Assert.Equal((JsonValueKind.Null, "ja"), (me.GetProperty("language").ValueKind, me.GetProperty("effective_language").GetString()));

        var written = await WrittenAsync(admin, await admin.SendAsync(HttpMethod.Post, Route, null, null, browser));

        Assert.Equal(("KYUKA", NameOf("kyuka"), "ja"), written);
    }

    /// <summary>
    /// A language without a sample of its own gets the one of the fallback language of the host, English: German from the
    /// profile, Chinese from the browser of a user without a language of his own.
    /// </summary>
    [Fact]
    public async Task A_language_without_its_own_sample_gets_the_english_one()
    {
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);

        var chinese = await WrittenAsync(admin, await admin.SendAsync(HttpMethod.Post, Route, null, null, ("Accept-Language", "zh-CN")));
        await SetProfileLanguageAsync(admin, "de");
        var german = await WrittenAsync(admin, await admin.PostAsync(Route));

        Assert.Equal(("LEAVE", NameOf("leave"), "en"), chinese);
        Assert.Equal(("LEAVEA", NameOf("leave"), "en"), german);
    }

    /// <summary>
    /// French keeps the sample written in French, from the profile as from the default language of the configuration (French
    /// in the tests): a language of the profile comes before the browser.
    /// </summary>
    [Fact]
    public async Task A_french_interface_and_the_default_language_keep_the_french_sample()
    {
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var me = (await admin.GetAsync("/api/me")).Ok();
        Assert.Equal((JsonValueKind.Null, "fr"), (me.GetProperty("language").ValueKind, me.GetProperty("effective_language").GetString()));

        var byDefault = await WrittenAsync(admin, await admin.PostAsync(Route));
        await SetProfileLanguageAsync(admin, "fr");
        var chosen = await WrittenAsync(admin, await admin.SendAsync(HttpMethod.Post, Route, null, null, ("Accept-Language", "ja-JP")));

        Assert.Equal(("CONGES", NameOf("conges"), "fr"), byDefault);
        Assert.Equal(("CONGEA", NameOf("conges"), "fr"), chosen);
    }

    [Fact]
    public async Task An_interface_in_another_language_than_french_gets_the_sample_written_in_english()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var me = (await admin.GetAsync("/api/me")).Ok();
        // The profile may hold no language of its own (the default of the application, French here): it is given French back.
        var french = me.GetProperty("language").GetString() is { Length: > 0 } own ? own : "fr";
        (await admin.PatchAsync("/api/me", new { language = "en" }, me.GetProperty("version").GetInt32())).Ok();
        try
        {
            var created = (await admin.PostAsync(Route)).Ok(201);
            Assert.Equal("LEAVE", created.GetProperty("code").GetString());
            var detail = (await admin.GetAsync($"/api/projects/{created.GetProperty("id").GetGuid()}")).Ok();
            Assert.Equal(("Leave request", "en", "HR team"),
                (detail.GetProperty("name").GetString(), detail.GetProperty("source_language").GetString(), detail.GetProperty("sharing_group_label").GetString()));
            var map = (await admin.GetAsync($"/api/maps/{detail.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
            Assert.Contains(map.GetProperty("steps").EnumerateArray(), step => step.GetProperty("label").GetString() == "Approve the request");
        }
        finally
        {
            var back = (await admin.GetAsync("/api/me")).Ok();
            (await admin.PatchAsync("/api/me", new { language = french }, back.GetProperty("version").GetInt32())).Ok();
        }
    }

    [Fact]
    public async Task The_administrator_of_the_desktop_mode_creates_the_sample_project_as_its_only_facilitator_and_the_import_is_audited()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var reply = await admin.PostAsync(Route);
        var created = reply.Ok(201);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal(($"/api/projects/{id}", "CONGES"), (reply.Location!.OriginalString, created.GetProperty("code").GetString()));
        Assert.Empty(created.GetProperty("created_user_ids").EnumerateArray());
        var detail = (await admin.GetAsync($"/api/projects/{id}")).Ok();
        Assert.Equal(("Demande de congés", "confidential", "Équipe RH", created.GetProperty("root_map_id").GetGuid()),
            (detail.GetProperty("name").GetString(), detail.GetProperty("classification").GetString(), detail.GetProperty("sharing_group_label").GetString(),
                detail.GetProperty("root_map_id").GetGuid()));
        var member = Assert.Single(detail.GetProperty("members").EnumerateArray());
        Assert.Equal((Logins.Admin, "facilitator"), (member.GetProperty("login").GetString(), member.GetProperty("role").GetString()));
        Assert.True((await admin.GetAsync($"/api/maps/{detail.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map").GetProperty("steps").GetArrayLength() > 0);
        var audit = Assert.Single((await admin.GetAsync($"/api/admin/audit?project_id={id}")).Ok().EnumerateArray());
        Assert.Equal(AuditKinds.ProjectImported, audit.GetProperty("kind").GetString());
    }

    /// <summary>The code, the name and the labels of the steps of the root map of a sample created, read back from the host.</summary>
    private static async Task<(string? Code, string? Name, IReadOnlyList<string?> Steps)> OpenedAsync(ApiClient admin, ApiResponse reply)
    {
        var created = reply.Ok(201);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal($"/api/projects/{id}", reply.Location!.OriginalString);
        var detail = (await admin.GetAsync($"/api/projects/{id}")).Ok();
        // The reply names the root map that the interface opens: the one of the project, readable at once.
        var rootMap = created.GetProperty("root_map_id").GetGuid();
        Assert.Equal(rootMap, detail.GetProperty("root_map_id").GetGuid());
        var steps = (await admin.GetAsync($"/api/maps/{rootMap}")).Ok().GetProperty("map").GetProperty("steps").EnumerateArray()
            .Select(step => step.GetProperty("label").GetString()).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(created.GetProperty("code").GetString(), detail.GetProperty("code").GetString());
        return (detail.GetProperty("code").GetString(), detail.GetProperty("name").GetString(), steps);
    }

    /// <summary>
    /// ADR 111 point 6 (3.4, lot 3): the sample stays offered once projects exist; its code taken, it takes the first free
    /// code of the rule of the trash (CONGES, then CONGEA, CONGEB), and its map opens like the first. A base of its own:
    /// the codes it finds are those it creates.
    /// </summary>
    [Fact]
    public async Task A_second_sample_takes_the_next_free_code_and_opens_like_the_first()
    {
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var first = await OpenedAsync(admin, await admin.PostAsync(Route));
        var second = await OpenedAsync(admin, await admin.PostAsync(Route));
        var third = await OpenedAsync(admin, await admin.PostAsync(Route));

        Assert.Equal(("CONGES", "CONGEA", "CONGEB"), (first.Code, second.Code, third.Code));
        Assert.NotEmpty(first.Steps);
        foreach (var other in new[] { second, third })
        {
            Assert.Equal(first.Name, other.Name);
            Assert.Equal(first.Steps, other.Steps);
        }
        Assert.Equal(["CONGEA", "CONGEB", "CONGES"],
            (await admin.GetAsync("/api/projects")).Ok().EnumerateArray().Select(item => item.GetProperty("code").GetString()).Order(StringComparer.Ordinal));
        Assert.Equal(3, (await admin.GetAsync($"/api/admin/audit?kind={AuditKinds.ProjectImported}")).Ok().GetArrayLength());
    }

    /// <summary>A project in the trash keeps its code (restorable 30 days): the sample takes the next free one, the trashed project is not brought back.</summary>
    [Fact]
    public async Task A_sample_whose_code_is_in_the_trash_takes_the_next_free_code()
    {
        await using var host = await ApiHost.StartAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var created = (await admin.PostAsync(Route)).Ok(201);
        var id = created.GetProperty("id").GetGuid();
        var version = (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("version").GetInt32();
        (await admin.DeleteAsync($"/api/projects/{id}?confirmation=CONGES", version)).Ok(204);

        var again = await OpenedAsync(admin, await admin.PostAsync(Route));
        Assert.Equal(("CONGEA", "Demande de congés"), (again.Code, again.Name));
        Assert.NotEmpty(again.Steps);
        Assert.Equal(["CONGEA"], (await admin.GetAsync("/api/projects")).Ok().EnumerateArray().Select(item => item.GetProperty("code").GetString()));
        (await admin.GetAsync($"/api/projects/{id}")).Refused(404, "INTROUVABLE");
    }

    [Fact]
    public async Task In_desktop_mode_the_sample_project_needs_the_session_and_the_right_of_the_administrator_and_a_refusal_creates_nothing()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        using var anonymous = host.As(null);
        using var facilitator = host.As(Logins.Facilitator);
        Assert.Equal(401, (await anonymous.PostAsync(Route)).Status);
        (await facilitator.PostAsync(Route)).Refused(403, "ACCES_REFUSE");
        Assert.Empty((await facilitator.GetAsync("/api/projects")).Ok().EnumerateArray());
    }

    [Fact]
    public async Task The_server_mode_offers_no_sample_project_even_to_an_administrator()
    {
        var host = await hosts.OfAsync(EngineKind.SqlServer);
        using var admin = host.As(Logins.Admin);
        (await admin.PostAsync(Route)).Refused(404, "INTROUVABLE");
        Assert.DoesNotContain((await admin.GetAsync("/api/projects")).Ok().EnumerateArray(), item => item.GetProperty("code").GetString() == "CONGES");
        Assert.False((await admin.GetAsync("/api/me")).Ok().GetProperty("desktop").GetBoolean());
    }

    /// <summary>
    /// The sample carries its milestone « Avant l'atelier » (3.6, lot 6, ADR 156 point 15), an older state than the present.
    /// The facilitator, a contributor and a reader each list it and read its comparison with the present by their role:
    /// one step removed since; its pain point I004 (« Lost paper » in English) read before, open, on its step, with its hours
    /// and its action plan (action, owner, due date: what the summary sheet prints for a pain point removed), and in no line
    /// after, every other line kept; the workload of the root map higher before, complete on both sides for the
    /// facilitator. Desktop mode (SQLite): the sample the host offers, on a base of its own. Server mode (SQL Server), which
    /// offers none: the same package of samples/, imported by the administrator.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_sample_offered_carries_its_milestone(EngineKind kind)
    {
        await using var own = kind == EngineKind.Sqlite ? await ApiHost.StartAsync(kind) : null;
        var host = own ?? await hosts.OfAsync(kind);
        var id = await SampleWithMembersAsync(host);

        foreach (var (role, login) in new[] { ("facilitator", Logins.Admin), ("contributor", Logins.Contributor), ("reader", Logins.Reader) })
        {
            using var member = host.As(login);
            var milestone = Assert.Single((await member.GetAsync($"/api/projects/{id}/milestones")).Ok().GetProperty("milestones").EnumerateArray());
            Assert.Equal(("Avant l'atelier", "milestone"), (milestone.GetProperty("name").GetString(), milestone.GetProperty("kind").GetString()));
            var state = milestone.GetProperty("id").GetGuid().ToString();
            var compared = (await member.GetAsync($"/api/projects/{id}/comparison?before={state}&after=current")).Ok();
            Assert.Equal(role, compared.GetProperty("role").GetString());
            Assert.Contains(compared.GetProperty("difference").GetProperty("counts").EnumerateArray(), count =>
                (count.GetProperty("object").GetString(), count.GetProperty("nature").GetString(), count.GetProperty("count").GetInt32()) == ("step", "removed", 1));
            var before = LinesOf(compared.GetProperty("before_pain_points"));
            Assert.Equal<(int?, bool, int?, double?)>((4, true, 15, 1.5), Assert.Single(before, line => line.Number == 4));
            Assert.Equal(before.Where(line => line.Number != 4), LinesOf(compared.GetProperty("after_pain_points")));
            var closed = compared.GetProperty("before_pain_points").EnumerateArray().Single(line => NumberOf(line.GetProperty("number")) == 4);
            Assert.Equal(("Supprimer l'archivage papier", "Service RH", "2026-10-15"),
                (closed.GetProperty("action").GetString(), closed.GetProperty("owner").GetString(), closed.GetProperty("due_date").GetString()));
            var (was, now) = (await TotalsAsync(member, id, state), await TotalsAsync(member, id, "current"));
            Assert.True(was.Charge > now.Charge, $"{role}: {was.Charge} before, {now.Charge} after");
            Assert.True(role != "facilitator" || (was.Complete && now.Complete), $"{role}: the workload of the facilitator is complete on both sides");
        }
    }

    /// <summary>The sample created in the mode of the host, then its members: the administrator as facilitator, a contributor, a reader.</summary>
    private static async Task<Guid> SampleWithMembersAsync(ApiHost host)
    {
        using var admin = host.As(Logins.Admin);
        var reply = host.Kind == EngineKind.Sqlite ? await admin.PostAsync(Route)
            : await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", SampleFile("conges"), null);
        var id = reply.Ok(201).GetProperty("id").GetGuid();
        var version = (await admin.GetAsync($"/api/projects/{id}")).Ok().GetProperty("version").GetInt32();
        (await admin.PutAsync($"/api/projects/{id}/members", new object[]
        {
            new { login = Logins.Admin, role = "facilitator", is_sponsor = true },
            new { login = Logins.Contributor, role = "contributor", is_sponsor = false },
            new { login = Logins.Reader, role = "reader", is_sponsor = false },
        }, version)).Ok();
        return id;
    }

    /// <summary>The pain points of one side of a comparison: the number of each code, open or not, the number of its step, its hours lost a month.</summary>
    private static List<(int? Number, bool Open, int? Step, double? Hours)> LinesOf(JsonElement lines) =>
    [
        .. lines.EnumerateArray().Select(line => (NumberOf(line.GetProperty("number")), line.GetProperty("open").GetBoolean(),
            line.GetProperty("step").ValueKind == JsonValueKind.Null ? null : NumberOf(line.GetProperty("step").GetProperty("number")),
            line.GetProperty("lost_hours_per_month").ValueKind == JsonValueKind.Null ? (double?)null : line.GetProperty("lost_hours_per_month").GetDouble())),
    ];

    private static int? NumberOf(JsonElement number) => number.ValueKind == JsonValueKind.Null ? null : number.GetInt32();

    /// <summary>The workload of the root map of one state and whether it is complete, as the member reads it (`comparison/map` without `parent_step`).</summary>
    private static async Task<(double Charge, bool Complete)> TotalsAsync(ApiClient member, Guid projectId, string state)
    {
        var totals = (await member.GetAsync($"/api/projects/{projectId}/comparison/map?state={state}")).Ok()
            .GetProperty("view").GetProperty("value_stream").GetProperty("totals");
        return (totals.GetProperty("charge_hours").GetDouble(), totals.GetProperty("charge_complete").GetBoolean());
    }
}
