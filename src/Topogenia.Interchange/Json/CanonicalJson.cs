// CanonicalJson.cs
// Deterministic JSON of the exchange formats: keys in ordinal order, two-space indentation, LF line ends, the strings written by the table of the format, fixed formats.

using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Json;

/// <summary>
/// One writing of a JSON tree, so that two exports of the same state give the same bytes on every engine (spec 7.2, ADR
/// 124, ADR 128 point 2): the properties of every object in ordinal order of their names, arrays in their given order,
/// two-space indentation, LF line ends and a final LF whatever the system, UTF-8 without byte order mark. Every string,
/// the names of the properties included, is written by the table of the format (<see cref="CanonicalText"/>): escaped
/// are the quote and the backslash, the controls C0 and C1 with the deletion, the sixteen spaces other than the ordinary
/// one, the line and paragraph separators, the byte order mark, the private use area of the basic plane, and every point
/// beyond it by its two surrogates; every other point is written as it is, a point that no character holds included. A
/// string that holds a surrogate without its pair is no text: it is refused before the engine writes anything, since the
/// engine would put U+FFFD in its place without a word. The structure and the numbers stay those of the engine.
/// Dates and decimals are written by <see cref="Date"/> and <see cref="Number"/>, and the indicators of a photo, computed
/// in binary floating point, by <see cref="Real"/>: the only three formats of the values.
/// </summary>
public static class CanonicalJson
{
    private static readonly JsonWriterOptions WriterOptions = new()
    {
        Indented = true,
        IndentSize = 2,
        NewLine = "\n",
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private const string LoneSurrogate = "A string of the tree holds a surrogate without its pair: it is no text and is never written.";

    /// <summary>
    /// The canonical bytes of a tree: the engine writes its structure and its numbers, then every string is written again
    /// by the table of the format. A string that holds a surrogate without its pair is refused
    /// (<see cref="FormatException"/>) and nothing is written.
    /// </summary>
    public static byte[] Write(JsonNode node)
    {
        ArgumentNullException.ThrowIfNull(node);
        using var stream = new MemoryStream();
        using (var writer = new Utf8JsonWriter(stream, WriterOptions))
            WriteNode(writer, node);
        var written = CanonicalText.Normalize(Encoding.UTF8.GetString(stream.GetBuffer(), 0, checked((int)stream.Length)));
        var bytes = new byte[Encoding.UTF8.GetByteCount(written) + 1];
        Encoding.UTF8.GetBytes(written, bytes);
        bytes[^1] = (byte)'\n';
        return bytes;
    }

    /// <summary>A UTC date with its seven fractional digits (D08): <c>2026-10-23T08:00:00.0000000Z</c>.</summary>
    public static string Date(DateTime value) =>
        value.Kind is DateTimeKind.Utc or DateTimeKind.Unspecified
            ? value.ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss'.'fffffff'Z'", CultureInfo.InvariantCulture)
            : throw new ArgumentException("Dates of the model are UTC (D08).", nameof(value));

    /// <summary>
    /// A decimal without its trailing zeros, so that the scale kept by an engine (1.50 on one, 1.5 on the other) never
    /// changes the bytes.
    /// </summary>
    public static JsonNode Number(decimal value) =>
        JsonValue.Create(decimal.Parse(value.ToString("0.############################", CultureInfo.InvariantCulture), CultureInfo.InvariantCulture));

    /// <summary>
    /// A binary floating-point number (an indicator of a photo, Makigami M8) in its shortest form that reads back to the same
    /// value: never through a decimal, which keeps 15 significant digits and would change it. A value that is not finite
    /// has no JSON form: a fault of the caller.
    /// </summary>
    public static JsonNode Real(double value) =>
        double.IsFinite(value)
            ? JsonValue.Create(value)
            : throw new ArgumentOutOfRangeException(nameof(value), value, "A number of the exchange formats is finite.");

    private static void WriteNode(Utf8JsonWriter writer, JsonNode? node)
    {
        switch (node)
        {
            case null:
                writer.WriteNullValue();
                break;
            case JsonObject value:
                writer.WriteStartObject();
                foreach (var (name, child) in value.OrderBy(property => property.Key, StringComparer.Ordinal))
                {
                    Refuse(name);
                    writer.WritePropertyName(name);
                    WriteNode(writer, child);
                }
                writer.WriteEndObject();
                break;
            case JsonArray items:
                writer.WriteStartArray();
                foreach (var item in items)
                    WriteNode(writer, item);
                writer.WriteEndArray();
                break;
            default:
                RefuseLoneSurrogate(node);
                node.WriteTo(writer);
                break;
        }
    }

    /// <summary>
    /// A value written as a string (a text, a character) that holds a surrogate without its pair is refused before the
    /// engine, by the one rule of the core (<see cref="CanonicalText.HoldsLoneSurrogate"/>, ADR 124 point 5); a string the
    /// engine cannot read as a text is refused the same way.
    /// </summary>
    private static void RefuseLoneSurrogate(JsonNode value)
    {
        if (value is not JsonValue scalar || scalar.GetValueKind() != JsonValueKind.String)
            return;
        try
        {
            if (scalar.TryGetValue<string>(out var text))
                Refuse(text);
            else if (scalar.TryGetValue<char>(out var unit))
                Refuse(unit.ToString());
        }
        catch (InvalidOperationException exception)
        {
            throw new FormatException(LoneSurrogate, exception);
        }
    }

    private static void Refuse(string text)
    {
        if (CanonicalText.HoldsLoneSurrogate(text))
            throw new FormatException(LoneSurrogate);
    }
}
