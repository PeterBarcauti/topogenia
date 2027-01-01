// PmapLaneMatchTests.cs
// The lanes read on a photo matched by their name with the lanes of the map of the step they detail (3.7, lot B, decision 168): whole copy, homonyms, unknown lanes, the provisional lane, what the file no longer writes on a matched lane, and the build without the option left as it was.

using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using LaneMatched = Topogenia.Application.Ports.PmapLaneMatch;
using LaneMatching = Topogenia.Interchange.Pmap.PmapLaneMatch;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapLaneMatchTests
{
    private static readonly Guid Holder = Guid.Parse("00000000-0000-0000-0000-0000000000a1");

    private static readonly PmapFiles Format = new();

    private static readonly IReadOnlyList<string> Tints = LaneColors.Pastels;

    private int next;

    /// <summary>A context whose identifiers are counted by the test alone, so that a build gives the same records at each run.</summary>
    private OperationContext Context() =>
        new(PmapBuildTests.Creator, new DateTime(2026, 12, 30, 9, 0, 0, DateTimeKind.Utc), "fr", AppSettings.Default with { RaciLetters = "ACI" },
            () => new Guid($"37000000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    private static string File(string lanes, string? steps = null, string language = "fr") => $$"""
        { "format": "topogenia", "version": "1.7", "project": { "name": "Lecture", "language": "{{language}}" },
          "map": { "lanes": [{{lanes}}], "steps": [{{steps ?? """{ "id": "s1", "lane": "a", "label": "Lire" }"""}}] } }
        """;

    /// <summary>A project whose root map has the lanes given, one step on the lane « HOST », each lane of people held by a person and counted.</summary>
    private (ProjectWorkspace Workspace, Step Step) Host(string lanes)
    {
        var document = Read(File(lanes, """{ "id": "h1", "lane": "HOST", "label": "Vérifier le dossier" }"""));
        var built = PmapBuild.Run(Context(), document, "LEC", "Lecture", PmapBuildTests.Inputs());
        var workspace = new ProjectWorkspace(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);
        foreach (var lane in workspace.LanesOf(workspace.RootMap.Id).Where(lane => LaneTypes.IsHuman(lane.LaneType)))
            workspace.Put(lane with { ActorUserId = Holder, Headcount = 3 + lane.SortOrder });
        return (workspace, workspace.All<Step>().Single());
    }

    private const string HostLane = """{ "id": "HOST", "name": "Comptabilité", "type": "department", "color": "#D5F0E3", "translations": { "en": "Accounting" } }""";

    private IReadOnlyList<Lane> Detailed(ProjectWorkspace workspace, Step step, string file, bool match = true)
    {
        Format.Detail(Context(), workspace, Format.ReadInsertion(file, Languages, "ACI").Document, step.Id, Languages, withSheets: true, matchLanes: match);
        return workspace.LanesOf(workspace.SubMapOf(step.Id)!.Id);
    }

    private static string? English(ProjectWorkspace workspace, Lane lane) =>
        TranslationRules.Of(workspace, TranslationObject.Lane, lane.Id).TryGetValue("en", out var found) ? found.Text : null;

    [Fact]
    public void A_lane_read_under_the_name_of_a_lane_of_the_map_is_its_whole_copy()
    {
        var (workspace, step) = Host(HostLane);
        var source = workspace.LiveLane(step.LaneId);

        var lane = Assert.Single(Detailed(workspace, step, File("""{ "id": "a", "name": "Comptabilité" }""")));

        Assert.Equal(("Comptabilité", "fr", LaneType.Department, "#D5F0E3", (Guid?)Holder, (int?)3, (Guid?)source.Id, false),
            (lane.Name, lane.SourceLanguage, lane.LaneType, lane.Color, lane.ActorUserId, lane.Headcount, lane.SourceLaneId, lane.NeedsReview));
        Assert.Equal("Accounting", English(workspace, lane));
        Assert.NotEqual(source.Code, lane.Code);
    }

    [Theory]
    [InlineData("営業1課", "営業１課")]
    [InlineData("カスタマー", "\uFF76\uFF7D\uFF80\uFF8F\uFF70")]
    [InlineData("财务部ab", "财务部ＡＢ")]
    [InlineData("財務部 二組", "財務部\\u3000二組")]
    [InlineData("Service achats", "  SERVICE \\u3000  Achats ")]
    public void Names_are_compared_in_NFKC_trimmed_spaces_folded_and_case_ignored(string onTheMap, string read)
    {
        var (workspace, step) = Host($$"""{ "id": "HOST", "name": "{{onTheMap}}" }""");

        var lane = Assert.Single(Detailed(workspace, step, File($$"""{ "id": "a", "name": "{{read}}" }""")));

        // The key only compares: the lane keeps the name of the map, written as the map writes it.
        Assert.Equal((onTheMap, (Guid?)step.LaneId, false), (lane.Name, lane.SourceLaneId, lane.NeedsReview));
    }

    [Theory]
    [InlineData("Comptabilité", "Comptabilite")]
    [InlineData("営業1課", "営業 1課")]
    [InlineData("かき", "がき")]
    [InlineData("カキ", "ガキ")]
    public void Accents_and_inner_spaces_keep_two_names_apart(string onTheMap, string read)
    {
        var (workspace, step) = Host($$"""{ "id": "HOST", "name": "{{onTheMap}}" }""");

        var lane = Assert.Single(Detailed(workspace, step, File($$"""{ "id": "a", "name": "{{read}}" }""")));

        Assert.Equal((read, null, null, true), (lane.Name, lane.SourceLaneId, lane.ActorUserId, lane.NeedsReview));
    }

    [Fact]
    public void A_lane_is_recognized_by_its_translation_in_the_language_of_the_file()
    {
        var (english, step) = Host(HostLane);
        var (french, other) = Host(HostLane);

        var matched = Assert.Single(Detailed(english, step, File("""{ "id": "a", "name": "ACCOUNTING" }""", language: "en")));
        // The same name in a file that declares French: the English translation is not a name of the lane for it.
        var unknown = Assert.Single(Detailed(french, other, File("""{ "id": "a", "name": "ACCOUNTING" }""")));

        Assert.Equal(("Comptabilité", (Guid?)step.LaneId, (Guid?)Holder, false), (matched.Name, matched.SourceLaneId, matched.ActorUserId, matched.NeedsReview));
        Assert.Equal("Accounting", English(english, matched));
        Assert.Equal(("ACCOUNTING", null, true), (unknown.Name, unknown.SourceLaneId, unknown.NeedsReview));
    }

    [Fact]
    public void Two_lanes_of_the_map_under_one_name_give_the_first_marked_without_holder_nor_headcount()
    {
        var (workspace, step) = Host("""
            { "id": "HOST", "name": "Équipe", "color": "#F8EFC8", "translations": { "en": "Team" } }, { "id": "x", "name": "Autre" }, { "id": "y", "name": "équipe " }
            """);
        var first = workspace.LiveLane(step.LaneId);
        Assert.Equal(((Guid?)Holder, (int?)3), (first.ActorUserId, first.Headcount));

        var lane = Assert.Single(Detailed(workspace, step, File("""{ "id": "a", "name": "Équipe" }""")));

        Assert.Equal(("Équipe", "#F8EFC8", (Guid?)first.Id, null, null, true), (lane.Name, lane.Color, lane.SourceLaneId, lane.ActorUserId, lane.Headcount, lane.NeedsReview));
        Assert.Equal("Team", English(workspace, lane));
    }

    [Fact]
    public void Two_lanes_read_under_one_name_match_once_and_the_second_is_made_as_read_and_marked()
    {
        var (single, step) = Host("""{ "id": "HOST", "name": "Achats" }""");
        var (twice, other) = Host("""{ "id": "HOST", "name": "Achats" }, { "id": "x", "name": "achats" }""");
        var (translated, third) = Host(HostLane);
        const string read = """{ "id": "a", "name": "Achats" }, { "id": "b", "name": "ACHATS", "type": "system" }""";

        var alone = Detailed(single, step, File(read));
        var homonyms = Detailed(twice, other, File(read));
        // A lane of the map is a source once, even under two of its names: its name, then its translation.
        var names = Detailed(translated, third, File("""{ "id": "a", "name": "Comptabilité" }, { "id": "b", "name": "Accounting" }""", language: "en"));

        Assert.Equal([("Achats", (Guid?)step.LaneId, false), ("ACHATS", null, true)], alone.Select(lane => (lane.Name, lane.SourceLaneId, lane.NeedsReview)));
        Assert.Equal(LaneType.System, alone[1].LaneType);
        // The map has two lanes of that name too: the first is taken once (marked, without its holder), the second lane read takes none.
        Assert.Equal([("Achats", (Guid?)other.LaneId, null, true), ("ACHATS", null, null, true)],
            homonyms.Select(lane => (lane.Name, lane.SourceLaneId, lane.ActorUserId, lane.NeedsReview)));
        Assert.Equal([("Comptabilité", (Guid?)third.LaneId, false), ("Accounting", null, true)], names.Select(lane => (lane.Name, lane.SourceLaneId, lane.NeedsReview)));
    }

    [Fact]
    public void An_unknown_lane_is_made_as_read_marked_in_the_first_tint_no_lane_of_the_detail_holds()
    {
        var (workspace, step) = Host($$"""{ "id": "HOST", "name": "Comptabilité", "color": "{{Tints[0]}}" }""");
        var (crowded, other) = Host("""{ "id": "HOST", "name": "Personne" }""");

        var lanes = Detailed(workspace, step, File($$"""
            { "id": "a", "name": "Comptabilité" }, { "id": "b", "name": "Client", "type": "department", "headcount": 7, "translations": { "en": "Customer" } },
            { "id": "c", "name": "Banque", "color": "{{Tints[1]}}" }, { "id": "d", "name": "Fournisseur" }
            """));
        var many = Detailed(crowded, other, File(string.Join(", ", Enumerable.Range(0, 10).Select(i => $$"""{ "id": "{{(i == 0 ? "a" : "n" + i)}}", "name": "Inconnu {{i}}" }"""))));

        // The tints of the matched lane and of the file are held first; each unknown lane then takes the first one left.
        Assert.Equal([Tints[0], Tints[2], Tints[1], Tints[3]], lanes.Select(lane => lane.Color));
        var client = lanes[1];
        Assert.Equal(("Client", LaneType.Department, (int?)7, null, null, true),
            (client.Name, client.LaneType, client.Headcount, client.SourceLaneId, client.ActorUserId, client.NeedsReview));
        Assert.Equal("Customer", English(workspace, client));
        Assert.Equal([false, true, true, true], lanes.Select(lane => lane.NeedsReview));
        // Past the eight tints, the tint of the rank.
        Assert.Equal([.. Tints, Tints[0], Tints[1]], many.Select(lane => lane.Color));
    }

    [Theory]
    [InlineData("Acteur à préciser")]
    [InlineData("Actor to be named")]
    [InlineData("担当者（未設定）")]
    [InlineData("ACTOR  TO BE NAMED ")]
    public void A_single_provisional_lane_becomes_the_copy_of_the_lane_of_the_step_and_stays_marked(string name)
    {
        const string hosts = """{ "id": "x", "name": "Accueil" }, { "id": "HOST", "name": "Contrôle", "type": "department", "color": "#EEDDF4", "translations": { "en": "Control" } }""";
        var (workspace, step) = Host(hosts);
        var (two, second) = Host(hosts);
        var (unmarked, third) = Host(hosts);
        var provisional = $$"""{ "id": "a", "name": "{{name}}", "type": "system", "color": "#F9DCE6", "needs_review": true }""";

        var lane = Assert.Single(Detailed(workspace, step, File(provisional)));
        var both = Detailed(two, second, File(provisional + """, { "id": "b", "name": "Contrôle" }"""));
        var plain = Assert.Single(Detailed(unmarked, third, File(provisional.Replace(", \"needs_review\": true", "", StringComparison.Ordinal))));

        Assert.Equal(("Contrôle", LaneType.Department, "#EEDDF4", (Guid?)Holder, (int?)4, (Guid?)step.LaneId, true),
            (lane.Name, lane.LaneType, lane.Color, lane.ActorUserId, lane.Headcount, lane.SourceLaneId, lane.NeedsReview));
        Assert.Equal("Control", English(workspace, lane));
        // Not when the file has two lanes, not when the lane is not marked: it is then a lane read as any other.
        Assert.Equal([(name.Trim(), null, true), ("Contrôle", (Guid?)second.LaneId, false)], both.Select(found => (found.Name, found.SourceLaneId, found.NeedsReview)));
        Assert.Equal((name.Trim(), LaneType.System, null, true), (plain.Name, plain.LaneType, plain.SourceLaneId, plain.NeedsReview));
    }

    [Fact]
    public void The_provisional_names_are_the_three_of_the_prompt()
    {
        Assert.Equal(["Acteur à préciser", "Actor to be named", "担当者（未設定）"], LaneMatching.ProvisionalNames);
    }

    [Fact]
    public void A_matched_lane_ignores_the_name_type_colour_headcount_and_translations_of_the_file()
    {
        var (workspace, step) = Host("""
            { "id": "HOST", "name": "ERP", "type": "system", "color": "#E5E0F8", "translations": { "en": "ERP system" } },
            { "id": "p", "name": "Paie", "translations": { "en": "Payroll" } }
            """);

        // A headcount read on a lane matched with a lane « system » would be refused by the rule of the domain: it is not written.
        var lanes = Detailed(workspace, step, File("""
            { "id": "a", "name": "erp", "type": "person", "color": "#F8EFC8", "headcount": 5, "translations": { "en": "Other" } },
            { "id": "b", "name": "PAIE", "type": "department", "color": "#F8EFC8", "headcount": 9, "translations": { "en": "Wages" } }
            """));

        Assert.Equal([("ERP", LaneType.System, "#E5E0F8", null, "ERP system"), ("Paie", LaneType.Person, workspace.LanesOf(workspace.RootMap.Id)[1].Color, (int?)4, "Payroll")],
            lanes.Select(lane => (lane.Name, lane.LaneType, lane.Color, lane.Headcount, English(workspace, lane))));
        Assert.All(lanes, lane => Assert.False(lane.NeedsReview));
    }

    [Fact]
    public void A_mark_read_on_a_lane_is_never_lifted_by_its_match()
    {
        var (workspace, step) = Host(HostLane);

        var lane = Assert.Single(Detailed(workspace, step, File("""{ "id": "a", "name": "Comptabilité", "needs_review": true }""")));

        Assert.Equal(((Guid?)step.LaneId, (Guid?)Holder, true), (lane.SourceLaneId, lane.ActorUserId, lane.NeedsReview));
    }

    [Fact]
    public void The_steps_roles_and_passages_read_on_a_matched_lane_are_kept()
    {
        var (workspace, step) = Host(HostLane + """, { "id": "x", "name": "Direction" }""");

        var lanes = Detailed(workspace, step, File("""{ "id": "a", "name": "comptabilité" }, { "id": "b", "name": "DIRECTION" }, { "id": "c", "name": "Client" }""", """
            { "id": "s1", "lane": "a", "label": "Recevoir", "column": 0, "raci": { "b": "A", "c": "I" } },
            { "id": "s2", "lane": "b", "label": "Signer", "column": 1 }, { "id": "s3", "lane": "a", "label": "Classer", "column": 2 }
            """).Replace("] } }", """], "flows": [{ "source": "s1", "target": "s3", "route": { "via": { "lane": "b", "row": 0, "edge": "top" } } }] } }""", StringComparison.Ordinal));

        var sub = workspace.SubMapOf(step.Id)!;
        Assert.Equal([("Comptabilité", false), ("Direction", false), ("Client", true)], lanes.Select(lane => (lane.Name, lane.NeedsReview)));
        Assert.Equal([("Recevoir", lanes[0].Id), ("Signer", lanes[1].Id), ("Classer", lanes[0].Id)], workspace.StepsOf(sub.Id).OrderBy(found => found.Column).Select(found => (found.Label, found.LaneId)));
        var received = workspace.StepsOf(sub.Id).Single(found => found.Label == "Recevoir");
        Assert.Equal([(lanes[1].Id, RaciRole.A), (lanes[2].Id, RaciRole.I)],
            workspace.All<StepRaci>().Where(role => role.StepId == received.Id).OrderBy(role => role.Role).Select(role => (role.LaneId, role.Role)));
        var flow = workspace.All<Flow>().Single(found => found.MapId == sub.Id);
        Assert.Equal(((Guid?)lanes[1].Id, (int?)0, (FlowSide?)FlowSide.Top), (flow.ViaLaneId, flow.ViaRow, flow.ViaEdge));
    }

    [Fact]
    public void The_levels_below_the_root_keep_the_lanes_of_the_file()
    {
        var (workspace, step) = Host(HostLane);

        Detailed(workspace, step, File("""{ "id": "a", "name": "Comptabilité" }""", """
            { "id": "s1", "lane": "a", "label": "Contrôler", "sub_map": {
                "lanes": [{ "id": "b", "name": "Comptabilité", "type": "system", "color": "#F9DCE6" }, { "id": "c", "name": "Inconnu" }],
                "steps": [{ "id": "s2", "lane": "b", "label": "Pointer" }] } }
            """));

        var inner = workspace.SubMapOf(workspace.All<Step>().Single(found => found.Label == "Contrôler").Id)!;
        Assert.Equal([("Comptabilité", LaneType.System, "#F9DCE6", null, null, false), ("Inconnu", LaneType.Person, Tints[1], null, null, false)],
            workspace.LanesOf(inner.Id).Select(lane => (lane.Name, lane.LaneType, lane.Color, lane.SourceLaneId, lane.ActorUserId, lane.NeedsReview)));
    }

    [Fact]
    public void The_preview_and_the_build_give_the_same_matches()
    {
        var (workspace, step) = Host(HostLane + """, { "id": "x", "name": "Équipe" }, { "id": "y", "name": "équipe" }, { "id": "z", "name": "ERP", "type": "system" }""");
        var root = workspace.LanesOf(workspace.RootMap.Id);
        var file = File("""
            { "id": "a", "name": "COMPTABILITÉ" }, { "id": "b", "name": "Équipe" }, { "id": "c", "name": "Client" },
            { "id": "d", "name": "comptabilité" }, { "id": "e", "name": "erp", "needs_review": true }
            """);
        var document = Format.ReadInsertion(file, Languages, "ACI").Document;

        var previewed = Format.LaneMatches(workspace, document, step.Id);
        var before = workspace.All<Lane>().Count();
        var built = Detailed(workspace, step, file);

        Assert.Equal(5, workspace.All<Lane>().Count() - before);
        Assert.Equal(new LaneMatched[] { new("COMPTABILITÉ", root[0].Id, "Comptabilité", false), new("Équipe", root[1].Id, "Équipe", true), new("Client", null, null, true),
            new("comptabilité", null, null, true), new("erp", root[3].Id, "ERP", true) }, previewed);
        Assert.Equal(previewed.Select(match => (match.LaneId, match.NeedsReview)), built.Select(lane => (lane.SourceLaneId, lane.NeedsReview)));
        Assert.Equal(previewed.Select(match => match.MatchedName ?? match.Name), built.Select(lane => lane.Name));
        // The provisional lane is previewed as it is built: the lane of the step, marked.
        var provisional = Format.ReadInsertion(File("""{ "id": "a", "name": "Acteur à préciser", "needs_review": true }"""), Languages, "ACI").Document;
        Assert.Equal(new LaneMatched[] { new("Acteur à préciser", step.LaneId, "Comptabilité", true) }, Format.LaneMatches(workspace, provisional, step.Id));
    }

    /// <summary>
    /// The opening of a file, the insertion and the replacement by a file build what they built before the lot: the lanes
    /// of the file as the file writes them, and every record of the detail, field for field (the fingerprint was taken on
    /// the sources before the lot, the identifiers and the instant being those of the test).
    /// </summary>
    [Fact]
    public void Without_the_option_a_detail_is_built_as_before()
    {
        var culture = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        try
        {
            var (workspace, step) = Host(HostLane + """, { "id": "x", "name": "ERP", "type": "system" }""");
            workspace.Commit(Context());
            var file = File("""
                { "id": "a", "name": "comptabilité", "type": "person", "color": "#F8EFC8", "headcount": 5, "translations": { "en": "Other" }, "needs_review": true },
                { "id": "b", "name": "ERP" }, { "id": "c", "name": "Client", "type": "department", "headcount": 2 }
                """, """
                { "id": "s1", "lane": "a", "label": "Recevoir", "raci": { "b": "I" }, "sub_map": { "lanes": [{ "id": "d", "name": "Comptabilité" }], "steps": [{ "id": "s2", "lane": "d", "label": "Pointer" }] } },
                { "id": "s3", "lane": "c", "label": "Payer" }
                """);

            var lanes = Detailed(workspace, step, file, match: false);
            var records = workspace.Commit(Context()).Changes.Select(change => $"{change.Kind} {change.After}").Order(StringComparer.Ordinal).ToList();

            Assert.Equal([("comptabilité", LaneType.Person, "#F8EFC8", (int?)5, null, null, true), ("ERP", LaneType.Person, Tints[1], null, null, null, false),
                ("Client", LaneType.Department, Tints[2], 2, null, null, false)],
                lanes.Select(lane => (lane.Name, lane.LaneType, lane.Color, lane.Headcount, lane.SourceLaneId, lane.ActorUserId, lane.NeedsReview)));
            Assert.Equal("Other", English(workspace, lanes[0]));
            var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', records))));
            Assert.True(fingerprint == "0F2E507F2F0CCFD010046E9DF61AD84D94D84287F9845D87F9B9B4CEB89ACAAD", fingerprint);
        }
        finally
        {
            CultureInfo.CurrentCulture = culture;
        }
    }
}
