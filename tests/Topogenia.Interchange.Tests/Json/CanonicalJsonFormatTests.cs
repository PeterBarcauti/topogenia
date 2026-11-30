// CanonicalJsonFormatTests.cs
// The canonical writing of the exchange formats against the published files of the format: the normative vector, the reals, an unassigned point, a lone surrogate, the two frozen forms.

using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Sheets;
using Topogenia.Interchange.Json;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Json;

public sealed class CanonicalJsonFormatTests
{
    /// <summary>The length and the SHA-256 that the format publishes for the expected bytes of its normative vector.</summary>
    private const int VectorLength = 1766;

    private const string VectorSha256 = "b3335a0d3b261da571cb78020a5a936847b1a206257f2fd6fa2851118cb7c0f9";

    /// <summary>U+0378, a point that no character holds, built from its number so that this source carries it escaped.</summary>
    private static readonly string Unassigned = char.ConvertFromUtf32(0x0378);

    private static string Published(string name) =>
        Path.Combine(RepositoryRoot.Path, "schemas", "canonique", name);

    private static JsonElement Vector()
    {
        using var document = JsonDocument.Parse(File.ReadAllBytes(Published("vecteur.json")));
        return document.RootElement.Clone();
    }

    private static string Written(JsonNode node) => Encoding.UTF8.GetString(CanonicalJson.Write(node));

    /// <summary>
    /// The tree of the vector as the application builds its own: a lone <c>$decimal</c> is a decimal written by
    /// <see cref="CanonicalJson.Number"/>, a lone <c>$reel</c> a binary real written by <see cref="CanonicalJson.Real"/>, any
    /// other number an integer (vecteur.json, "lecture").
    /// </summary>
    private static JsonNode? Tree(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Object when Lone(element, "$decimal") is { } text =>
            CanonicalJson.Number(decimal.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture)),
        JsonValueKind.Object when Lone(element, "$reel") is { } text =>
            CanonicalJson.Real(double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture)),
        JsonValueKind.Object => new JsonObject(element.EnumerateObject().Select(property => KeyValuePair.Create(property.Name, Tree(property.Value)))),
        JsonValueKind.Array => new JsonArray([.. element.EnumerateArray().Select(Tree)]),
        JsonValueKind.String => JsonValue.Create(element.GetString()),
        JsonValueKind.Number => JsonValue.Create(element.GetInt64()),
        JsonValueKind.True => JsonValue.Create(true),
        JsonValueKind.False => JsonValue.Create(false),
        _ => null,
    };

    private static string? Lone(JsonElement element, string name)
    {
        var properties = element.EnumerateObject().ToList();
        return properties is [var only] && only.Name == name ? only.Value.GetString() : null;
    }

    private static double FromBits(string hexadecimal) =>
        BitConverter.Int64BitsToDouble(BinaryPrimitives.ReadInt64BigEndian(Convert.FromHexString(hexadecimal)));

    [Fact]
    public void The_normative_vector_is_written_to_its_1766_bytes_and_its_hash()
    {
        var tree = Tree(Vector().GetProperty("arbre"))!;

        var bytes = CanonicalJson.Write(tree);

        Assert.Equal(VectorLength, bytes.Length);
        Assert.Equal(VectorSha256, Convert.ToHexStringLower(SHA256.HashData(bytes)));
    }

    [Fact]
    public void Every_published_real_is_written_as_the_engine_writes_it()
    {
        var lines = File.ReadAllText(Published("reels.attendu.txt")).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        var wrong = new List<string>();
        foreach (var line in lines)
        {
            var (bits, expected) = (line[..16], line[17..]);
            var written = Written(CanonicalJson.Real(FromBits(bits)));
            if (written != expected + "\n")
                wrong.Add(bits + " " + expected + " " + written.TrimEnd('\n'));
        }

        Assert.Equal(2154, lines.Length);
        Assert.Empty(wrong);
        // The two reals the engine writes with sixteen digits, and their opposites: the writing of the format is the engine's.
        foreach (var value in Vector().GetProperty("ecart_3_4_reels").GetProperty("valeurs").EnumerateArray())
        {
            var real = FromBits(value.GetProperty("bits").GetString()!);
            var engine = value.GetProperty("ecriture_3_4").GetString()!;
            Assert.Equal(engine + "\n", Written(CanonicalJson.Real(real)));
            Assert.Equal("-" + engine + "\n", Written(CanonicalJson.Real(-real)));
        }
    }

    [Fact]
    public void An_unassigned_point_is_written_as_it_is()
    {
        var gap = Vector().GetProperty("ecart_3_4");
        var expected = Convert.FromHexString(gap.GetProperty("octets_3_5").GetString()!.Replace(" ", "", StringComparison.Ordinal));

        var text = "a" + Unassigned + "b";

        Assert.Equal(text, gap.GetProperty("texte").GetString());
        Assert.Equal(expected, CanonicalJson.Write(JsonValue.Create(text)));
        Assert.Equal(
            "{\n  \"" + text + "\": [\n    \"" + Unassigned + "\"\n  ]\n}\n",
            Written(new JsonObject { [text] = new JsonArray(JsonValue.Create(Unassigned)) }));
    }

    /// <summary>Trees that hold a surrogate without its pair, by the place where it stands.</summary>
    private static JsonNode LoneSurrogate(string place) => place switch
    {
        "value" => JsonValue.Create("a\uD800b"),
        "low first" => new JsonObject { ["text"] = "\uDC00a" },
        "high last" => new JsonArray(JsonValue.Create("ok"), JsonValue.Create("a\uD83D")),
        "character" => new JsonObject { ["unit"] = JsonValue.Create('\uD800') },
        "property name" => new JsonObject { ["a\uD800"] = 1 },
        "deep name" => new JsonObject { ["maps"] = new JsonArray(new JsonObject { ["x\uDFFF"] = "y" }) },
        _ => throw new ArgumentOutOfRangeException(nameof(place), place, "No such place."),
    };

    [Theory]
    [InlineData("value")]
    [InlineData("low first")]
    [InlineData("high last")]
    [InlineData("character")]
    [InlineData("property name")]
    [InlineData("deep name")]
    public void A_lone_surrogate_is_never_written(string place)
    {
        var tree = LoneSurrogate(place);

        Assert.Throws<FormatException>(() => CanonicalJson.Write(tree));
    }

    [Fact]
    public void A_pair_of_surrogates_is_written_by_its_two_escapes()
    {
        Assert.Equal("\"\\uD83D\\uDE00 \\uD842\\uDFB7\"\n", Written(JsonValue.Create(char.ConvertFromUtf32(0x1F600) + " " + char.ConvertFromUtf32(0x20BB7))));
    }

    [Theory]
    [InlineData("fiche-figee.attendu.txt", 0)]
    [InlineData("fiche-figee-regles.attendu.txt", 2)]
    public void The_two_published_frozen_forms_are_frozen_forms_of_their_content(string name, int cited)
    {
        var frozen = File.ReadAllText(Published(name), new UTF8Encoding(false, true));

        var thawed = SheetJson.TryThaw(frozen);

        Assert.NotNull(thawed);
        Assert.Equal(5, thawed.FilledCount);
        Assert.Equal(cited, thawed.Content.RuleIds.Count);
        Assert.True(SheetJson.IsFrozenFormOf(frozen, thawed.Content));
        Assert.Equal(frozen, SheetJson.Freeze(thawed.Content));
        // Carried as the value of a string by the canonical writing, a frozen form keeps its text.
        var carried = JsonNode.Parse(CanonicalJson.Write(new JsonObject { ["content"] = frozen }))!;
        Assert.Equal(frozen, carried["content"]!.GetValue<string>());
    }
}
