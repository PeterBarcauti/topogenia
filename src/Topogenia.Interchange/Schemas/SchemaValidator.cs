// SchemaValidator.cs
// Validation of a JSON document against the subset of JSON Schema 2020-12 that the published schemas of the formats use.

using System.Diagnostics;
using System.Globalization;
using System.Numerics;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Topogenia.Interchange.Schemas;

/// <summary>A place of a document that breaks its schema: the JSON pointer of the value and the keyword it breaks.</summary>
public sealed record SchemaError(string Path, string Keyword);

/// <summary>A schema that uses a keyword this validator does not know, or a reference it cannot resolve.</summary>
public sealed class SchemaDefinitionException(string message) : Exception(message);

/// <summary>
/// A string of a document that a definition of the schema describes: the JSON pointer of the value, and whether the value
/// cannot be left out (a property named by a <c>required</c> of its object, an item of an array, or the document itself).
/// </summary>
public sealed record SchemaPlace(string Path, bool Required);

/// <summary>
/// A validator of the subset of JSON Schema 2020-12 written by the schemas of this solution (ADR 051): <c>type</c>,
/// <c>properties</c>, <c>required</c>, <c>additionalProperties</c>, <c>items</c>, <c>minItems</c>, <c>maxItems</c>,
/// <c>enum</c>, <c>const</c>, <c>minLength</c>, <c>maxLength</c> (in Unicode code points, as the standard counts),
/// <c>pattern</c> (searched, not anchored, as the standard says), <c>minimum</c>, <c>maximum</c>, <c>allOf</c>,
/// <c>not</c>, and <c>$ref</c> to a definition of <c>$defs</c>; the annotations <c>$schema</c>, <c>$id</c>,
/// <c>$comment</c>, <c>title</c> and <c>description</c> are read and ignored. Any other keyword is refused when the schema
/// is loaded, so that a schema never claims a check that nobody makes. Two readings follow ECMA-262 and the standard where
/// .NET would differ, for every version of every schema: a final <c>$</c> of a pattern is the end of the text, and a number
/// is compared and called an integer from its exact written value, never from a rounded one.
/// </summary>
public sealed class SchemaValidator
{
    private static readonly HashSet<string> Annotations = ["$schema", "$id", "$comment", "title", "description", "$defs"];

    private static readonly HashSet<string> Keywords =
    [
        "type", "properties", "required", "additionalProperties", "items", "minItems", "maxItems", "enum", "const",
        "minLength", "maxLength", "pattern", "minimum", "maximum", "allOf", "not", "$ref",
    ];

    /// <summary>The validation stops after this many errors: the report of a hostile document stays small.</summary>
    public const int MaxErrors = 100;

    /// <summary>
    /// The time one pattern has to read one text, by the clock and not by the work done: long enough for a machine under
    /// load, or a pause of its memory, not to refuse a valid document (one second was not). And the time spent in patterns
    /// after which a document starts none any more: the last one started keeps its own, so that one document spends less than
    /// twice this time in patterns. The bound is that of one document, never of the package that holds several.
    /// </summary>
    private static readonly TimeSpan PatternTime = TimeSpan.FromSeconds(10);

    private readonly JsonElement root;
    private readonly TimeSpan patternTime;
    private readonly Dictionary<string, Regex> patterns = new(StringComparer.Ordinal);

    public SchemaValidator(JsonElement schema, TimeSpan? patternTime = null)
    {
        this.patternTime = patternTime ?? PatternTime;
        root = schema.Clone();
        Check(root, "#");
    }

    /// <summary>
    /// The errors of a document against the definition <c>#/$defs/{definition}</c>, or against the root when null. A pattern
    /// whose time runs out, or patterns that run out of it together, end the validation with an error of the whole document:
    /// caught here and nowhere deeper, since a pattern taken as not found under <c>not</c> would let in the very text the
    /// schema forbids.
    /// </summary>
    public IReadOnlyList<SchemaError> Validate(JsonElement document, string? definition = null)
    {
        var errors = new List<SchemaError>();
        var schema = definition is null ? root : Resolve("#/$defs/" + definition);
        try
        {
            Validate(schema, document, "", errors, new Stopwatch());
        }
        catch (RegexMatchTimeoutException)
        {
            errors.Add(new SchemaError("", "pattern"));
        }
        return errors;
    }

    /// <summary>
    /// The places of the strings of a document that the schema describes by the definition <c>#/$defs/{target}</c>, the
    /// document read against the definition <c>#/$defs/{definition}</c>, or against the root when null. The search follows
    /// <c>$ref</c>, <c>allOf</c>, <c>items</c>, <c>properties</c> and <c>additionalProperties</c>, never <c>not</c> (what it
    /// describes is what the value must not be), and stops at the target. Each place is given once, in the order found. The
    /// document is not validated: a value of another kind than a string is not a place.
    /// </summary>
    public IReadOnlyList<SchemaPlace> Locate(JsonElement document, string? definition, string target)
    {
        var search = new PlaceSearch("#/$defs/" + target);
        Resolve(search.Target);
        if (definition == target)
            search.Found(document, "", null, null);
        else
            Visit(definition is null ? root : Resolve("#/$defs/" + definition), document, "", null, null, search);
        return search.Places();
    }

    private void Check(JsonElement schema, string place)
    {
        if (schema.ValueKind is not JsonValueKind.Object and not JsonValueKind.True and not JsonValueKind.False)
            throw new SchemaDefinitionException($"{place} is not a schema.");
        if (schema.ValueKind != JsonValueKind.Object)
            return;
        foreach (var property in schema.EnumerateObject())
        {
            if (!Annotations.Contains(property.Name) && !Keywords.Contains(property.Name))
                throw new SchemaDefinitionException($"{place} uses the keyword {property.Name}, which the validator does not know.");
            switch (property.Name)
            {
                case "$defs" or "properties":
                    foreach (var child in property.Value.EnumerateObject())
                        Check(child.Value, place + "/" + property.Name + "/" + child.Name);
                    break;
                case "items" or "additionalProperties" or "not":
                    Check(property.Value, place + "/" + property.Name);
                    break;
                case "allOf":
                    var index = 0;
                    foreach (var child in property.Value.EnumerateArray())
                        Check(child, place + "/allOf/" + index++);
                    break;
                case "$ref":
                    Resolve(property.Value.GetString() ?? "");
                    break;
                case "pattern":
                    Pattern(property.Value.GetString() ?? "");
                    break;
            }
        }
    }

    private JsonElement Resolve(string reference)
    {
        const string prefix = "#/$defs/";
        if (reference.StartsWith(prefix, StringComparison.Ordinal)
            && root.TryGetProperty("$defs", out var definitions)
            && definitions.TryGetProperty(reference[prefix.Length..], out var target))
            return target;
        throw new SchemaDefinitionException($"The reference {reference} names no definition of $defs.");
    }

    private Regex Pattern(string pattern)
    {
        if (!patterns.TryGetValue(pattern, out var regex))
            patterns[pattern] = regex = new Regex(EndOfText(pattern), RegexOptions.CultureInvariant, patternTime);
        return regex;
    }

    /// <summary>
    /// Whether a pattern is found in a text, within the time the patterns of one document have together: only the time spent
    /// in patterns is counted, never the rest of the reading, which the size of the document bounds and which would refuse a
    /// large valid one. Without it, texts each read just in time would add up for as long as a hostile document has some.
    /// </summary>
    private bool Matches(string pattern, string text, Stopwatch reading)
    {
        if (reading.Elapsed >= patternTime)
            throw new RegexMatchTimeoutException();
        reading.Start();
        var found = Pattern(pattern).IsMatch(text);
        reading.Stop();
        return found;
    }

    /// <summary>
    /// The pattern with its final <c>$</c> written <c>\z</c>: in ECMA-262, the norm of the patterns of a schema, <c>$</c> is
    /// the end of the text, where .NET also accepts the place before a final line break (format 2.5, section 4, rule 6). A
    /// <c>$</c> escaped by an odd number of backslashes is a dollar sign and stays. The published schemas write no other
    /// <c>$</c> than a final one.
    /// </summary>
    private static string EndOfText(string pattern)
    {
        if (!pattern.EndsWith('$'))
            return pattern;
        var backslashes = 0;
        for (var i = pattern.Length - 2; i >= 0 && pattern[i] == '\\'; i--)
            backslashes++;
        return backslashes % 2 == 0 ? pattern[..^1] + @"\z" : pattern;
    }

    private void Validate(JsonElement schema, JsonElement value, string path, List<SchemaError> errors, Stopwatch reading)
    {
        if (errors.Count >= MaxErrors)
            return;
        if (schema.ValueKind == JsonValueKind.False)
        {
            errors.Add(new SchemaError(path, "false"));
            return;
        }
        if (schema.ValueKind == JsonValueKind.True)
            return;
        foreach (var keyword in schema.EnumerateObject())
        {
            if (!Holds(schema, keyword, value, path, errors, reading))
                errors.Add(new SchemaError(path, keyword.Name));
        }
    }

    /// <summary>
    /// Whether the value holds one keyword. The keywords that contain schemas report the errors of their parts and hold;
    /// the others hold or not, and the caller writes their error.
    /// </summary>
    private bool Holds(JsonElement schema, JsonProperty keyword, JsonElement value, string path, List<SchemaError> errors, Stopwatch reading)
    {
        var rule = keyword.Value;
        switch (keyword.Name)
        {
            case "type":
                return rule.ValueKind == JsonValueKind.Array ? rule.EnumerateArray().Any(type => IsOfType(value, type.GetString())) : IsOfType(value, rule.GetString());
            case "enum":
                return rule.EnumerateArray().Any(candidate => JsonElement.DeepEquals(candidate, value));
            case "const":
                return JsonElement.DeepEquals(rule, value);
            case "minLength":
                return value.ValueKind != JsonValueKind.String || CodePoints(value.GetString()!) >= rule.GetInt32();
            case "maxLength":
                return value.ValueKind != JsonValueKind.String || CodePoints(value.GetString()!) <= rule.GetInt32();
            case "pattern":
                return value.ValueKind != JsonValueKind.String || Matches(rule.GetString()!, value.GetString()!, reading);
            case "minimum":
                return value.ValueKind != JsonValueKind.Number || Compare(value, rule) >= 0;
            case "maximum":
                return value.ValueKind != JsonValueKind.Number || Compare(value, rule) <= 0;
            case "minItems":
                return value.ValueKind != JsonValueKind.Array || value.GetArrayLength() >= rule.GetInt32();
            case "maxItems":
                return value.ValueKind != JsonValueKind.Array || value.GetArrayLength() <= rule.GetInt32();
            case "not":
                var inner = new List<SchemaError>();
                Validate(rule, value, path, inner, reading);
                return inner.Count > 0;
            default:
                Apply(schema, keyword, value, path, errors, reading);
                return true;
        }
    }

    /// <summary>The keywords that hold schemas: their errors are those of the parts they check.</summary>
    private void Apply(JsonElement schema, JsonProperty keyword, JsonElement value, string path, List<SchemaError> errors, Stopwatch reading)
    {
        switch (keyword.Name)
        {
            case "$ref":
                Validate(Resolve(keyword.Value.GetString()!), value, path, errors, reading);
                break;
            case "allOf":
                foreach (var part in keyword.Value.EnumerateArray())
                    Validate(part, value, path, errors, reading);
                break;
            case "items" when value.ValueKind == JsonValueKind.Array:
                var index = 0;
                foreach (var item in value.EnumerateArray())
                    Validate(keyword.Value, item, path + "/" + index++.ToString(CultureInfo.InvariantCulture), errors, reading);
                break;
            case "properties" when value.ValueKind == JsonValueKind.Object:
                foreach (var property in value.EnumerateObject())
                {
                    if (keyword.Value.TryGetProperty(property.Name, out var child))
                        Validate(child, property.Value, Child(path, property.Name), errors, reading);
                }
                break;
            case "additionalProperties" when value.ValueKind == JsonValueKind.Object:
                foreach (var property in value.EnumerateObject())
                {
                    var declared = schema.TryGetProperty("properties", out var properties) && properties.TryGetProperty(property.Name, out _);
                    if (declared)
                        continue;
                    if (keyword.Value.ValueKind == JsonValueKind.False)
                        errors.Add(new SchemaError(Child(path, property.Name), keyword.Name));
                    else
                        Validate(keyword.Value, property.Value, Child(path, property.Name), errors, reading);
                }
                break;
            case "required" when value.ValueKind == JsonValueKind.Object:
                foreach (var name in keyword.Value.EnumerateArray().Select(name => name.GetString()!).Where(name => !value.TryGetProperty(name, out _)))
                    errors.Add(new SchemaError(Child(path, name), keyword.Name));
                break;
        }
    }

    private static bool IsOfType(JsonElement value, string? type) => type switch
    {
        "object" => value.ValueKind == JsonValueKind.Object,
        "array" => value.ValueKind == JsonValueKind.Array,
        "string" => value.ValueKind == JsonValueKind.String,
        "boolean" => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
        "null" => value.ValueKind == JsonValueKind.Null,
        "number" => value.ValueKind == JsonValueKind.Number,
        "integer" => value.ValueKind == JsonValueKind.Number && (value.TryGetInt64(out _) || ExactNumber.Of(value).IsInteger),
        _ => throw new SchemaDefinitionException($"The type {type} is not a type of JSON Schema."),
    };

    /// <summary>
    /// The order of a number and a bound, both read exactly from their written digits: a number beyond the range or the
    /// precision of <see cref="decimal"/> (<c>1e400</c>, <c>1e-30</c>, thirty-three digits) keeps its true order.
    /// </summary>
    private static int Compare(JsonElement value, JsonElement bound)
    {
        if (bound.ValueKind != JsonValueKind.Number)
            throw new SchemaDefinitionException($"The bound {bound.GetRawText()} is not a number.");
        if (value.TryGetInt64(out var number) && bound.TryGetInt64(out var limit))
            return number.CompareTo(limit);
        return ExactNumber.Of(value).CompareTo(ExactNumber.Of(bound));
    }

    private static int CodePoints(string text)
    {
        var count = 0;
        for (var i = 0; i < text.Length; i++)
        {
            if (char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]))
                i++;
            count++;
        }
        return count;
    }

    /// <summary>One step of <see cref="Locate"/>: the schema applied to a value, with the parent object and name of a property.</summary>
    private void Visit(JsonElement schema, JsonElement value, string path, string? parent, string? name, PlaceSearch search)
    {
        if (schema.ValueKind != JsonValueKind.Object)
            return;
        foreach (var keyword in schema.EnumerateObject())
        {
            switch (keyword.Name)
            {
                case "$ref" when keyword.Value.GetString() == search.Target:
                    search.Found(value, path, parent, name);
                    break;
                case "$ref":
                    Visit(Resolve(keyword.Value.GetString()!), value, path, parent, name, search);
                    break;
                case "allOf":
                    foreach (var part in keyword.Value.EnumerateArray())
                        Visit(part, value, path, parent, name, search);
                    break;
                case "items" when value.ValueKind == JsonValueKind.Array:
                    var index = 0;
                    foreach (var item in value.EnumerateArray())
                        Visit(keyword.Value, item, path + "/" + index++.ToString(CultureInfo.InvariantCulture), null, null, search);
                    break;
                case "properties" or "additionalProperties" when value.ValueKind == JsonValueKind.Object:
                    VisitProperties(schema, keyword, value, path, search);
                    break;
                case "required" when value.ValueKind == JsonValueKind.Object:
                    search.Require(path, keyword.Value.EnumerateArray().Select(entry => entry.GetString()!));
                    break;
            }
        }
    }

    /// <summary>The properties of an object under <c>properties</c>, or those it does not declare under <c>additionalProperties</c>.</summary>
    private void VisitProperties(JsonElement schema, JsonProperty keyword, JsonElement value, string path, PlaceSearch search)
    {
        var properties = schema.TryGetProperty("properties", out var declared) ? declared : default;
        foreach (var property in value.EnumerateObject())
        {
            var child = default(JsonElement);
            var isDeclared = properties.ValueKind == JsonValueKind.Object && properties.TryGetProperty(property.Name, out child);
            if (keyword.Name == "properties" && isDeclared)
                Visit(child, property.Value, Child(path, property.Name), path, property.Name, search);
            else if (keyword.Name == "additionalProperties" && !isDeclared)
                Visit(keyword.Value, property.Value, Child(path, property.Name), path, property.Name, search);
        }
    }

    /// <summary>The places found by <see cref="Locate"/>, and the names that each object of the document requires.</summary>
    private sealed class PlaceSearch(string target)
    {
        private readonly List<(string Path, string? Parent, string? Name)> found = [];
        private readonly HashSet<string> seen = new(StringComparer.Ordinal);
        private readonly Dictionary<string, HashSet<string>> requiredNames = new(StringComparer.Ordinal);

        public string Target { get; } = target;

        public void Found(JsonElement value, string path, string? parent, string? name)
        {
            if (value.ValueKind == JsonValueKind.String && seen.Add(path))
                found.Add((path, parent, name));
        }

        public void Require(string path, IEnumerable<string> names)
        {
            if (!requiredNames.TryGetValue(path, out var set))
                requiredNames[path] = set = new HashSet<string>(StringComparer.Ordinal);
            set.UnionWith(names);
        }

        /// <summary>The places, each required when it is not a property, or when a schema of its object requires its name.</summary>
        public IReadOnlyList<SchemaPlace> Places() => [.. found.Select(place => new SchemaPlace(place.Path,
            place.Parent is null || (requiredNames.TryGetValue(place.Parent, out var names) && names.Contains(place.Name!))))];
    }

    /// <summary>
    /// A JSON number read exactly from its text: its sign, its significant digits without a leading or a trailing zero, and
    /// the power of ten of a point written before the first of them (the value is 0.<c>Digits</c> times ten to the
    /// <c>Exponent</c>). Zero has no digit. The exponent is unbounded, as the text of a number is.
    /// </summary>
    private readonly record struct ExactNumber(bool Negative, string Digits, BigInteger Exponent)
    {
        /// <summary>The exact value of a number of a document, whose text the JSON reader has checked.</summary>
        public static ExactNumber Of(JsonElement number)
        {
            var text = number.GetRawText();
            var mark = text.AsSpan().IndexOfAny('e', 'E');
            var exponent = mark < 0 ? BigInteger.Zero : BigInteger.Parse(text.AsSpan(mark + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            var mantissa = mark < 0 ? text : text[..mark];
            var negative = mantissa.StartsWith('-');
            var unsigned = negative ? mantissa[1..] : mantissa;
            var point = unsigned.IndexOf('.', StringComparison.Ordinal);
            var whole = point < 0 ? unsigned : unsigned[..point];
            var digits = point < 0 ? whole : whole + unsigned[(point + 1)..];
            var significant = digits.TrimStart('0');
            return new ExactNumber(negative, significant.TrimEnd('0'), exponent + whole.Length - (digits.Length - significant.Length));
        }

        private int Sign => Digits.Length == 0 ? 0 : Negative ? -1 : 1;

        /// <summary>Whether the fraction is zero: every significant digit stands before the point.</summary>
        public bool IsInteger => Digits.Length == 0 || Exponent >= Digits.Length;

        public int CompareTo(ExactNumber other)
        {
            if (Sign != other.Sign || Sign == 0)
                return Sign.CompareTo(other.Sign);
            var magnitude = Exponent != other.Exponent ? Exponent.CompareTo(other.Exponent) : string.CompareOrdinal(Digits, other.Digits);
            return Sign * Math.Sign(magnitude);
        }
    }

    /// <summary>A JSON pointer to a property (RFC 6901: <c>~</c> and <c>/</c> escaped).</summary>
    private static string Child(string path, string name) => path + "/" + name.Replace("~", "~0", StringComparison.Ordinal).Replace("/", "~1", StringComparison.Ordinal);
}
