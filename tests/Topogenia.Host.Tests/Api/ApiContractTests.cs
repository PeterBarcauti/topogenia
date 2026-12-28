// ApiContractTests.cs
// The contract the interface is generated from is the OpenAPI document the host serves, the same in both modes (D09, P6-T01).

using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Projects;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Rules;
using Topogenia.Host.Errors;
using Topogenia.Host.Json;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Rules;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Api;

/// <summary>
/// web/src/api/generated/openapi.json is the document of <c>/openapi/v1.json</c>, written indented, without what names the
/// deployment and not the shape of the API: the address the request came to (<c>servers</c>) and the title made of the
/// product name (<c>info</c>), so that a new name stays one line (D13); the types of the client are generated from it (<c>npm run api</c>), and the
/// tests of the interface check that they are. To write it again after a change of the routes or of the bodies: set
/// CONTRACT_WRITE=1 and run this class, then <c>npm run api</c> in web/.
/// </summary>
public sealed partial class ApiContractTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static string ContractPath => RepositoryPaths.Of("web", "src", "api", "generated", "openapi.json");

    /// <summary>True in the repository of the holder, which has the sources of the core; false in the public repository, where the core is the obfuscated assembly of its package.</summary>
    private static bool CoreSourcesArePresent => Directory.Exists(RepositoryPaths.Of("src", "Topogenia.Domain"));

    /// <summary>A reference of a documentation comment left as its tag in a text of the document, as the contract writes it: its short name is the first group.</summary>
    [GeneratedRegex(@"<see cref=\\""\w:(?:\w+\.)*(\w+)\\"" ?/>")]
    private static partial Regex UnresolvedReference();

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_contract_of_the_interface_is_the_document_the_host_serves(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var reply = await client.GetAsync("/openapi/v1.json");
        Assert.Equal(200, reply.Status);
        var served = Contract(reply.Body);
        // The documentation of the core names some of its internal types (ProcedureTask names OperationMatching). The
        // obfuscation of its package renames them, so the host built on the package no longer resolves the reference and
        // serves its tag where the host built on the sources serves the name. Without the sources of the core, and only
        // there, such a tag is brought back to its short name before the comparison; with them the comparison stays byte
        // for byte. To be removed once the documentation of the core writes these names as plain text (SheetContent.cs),
        // with a rule that keeps a reference to a non-public symbol out of it.
        if (!CoreSourcesArePresent)
            served = UnresolvedReference().Replace(served, "$1");
        if (Environment.GetEnvironmentVariable("CONTRACT_WRITE") == "1" && kind == EngineKind.Sqlite)
            await File.WriteAllTextAsync(ContractPath, served, TestContext.Current.CancellationToken);

        Assert.Equal(served, RepositoryPaths.Text("web", "src", "api", "generated", "openapi.json"));
    }

    /// <summary>
    /// The body of every refusal is in the contract, though no route declares its refusals: its three fields required,
    /// its code one of the first-level codes (ADR 141), in their order, as a refusal of the API gives them; never a code of
    /// the details nor a word that composes a message, which the catalogue of the messages holds beside them.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_contract_describes_the_body_of_the_errors_with_the_first_level_codes_only(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var body = (await client.GetAsync("/openapi/v1.json")).Ok().GetProperty("components").GetProperty("schemas").GetProperty(ErrorSchemaTransformer.SchemaName);
        var codes = body.GetProperty("properties").GetProperty("code").GetProperty("enum").EnumerateArray().Select(code => code.GetString()!).ToList();

        Assert.Equal(["code", "details", "message"], body.GetProperty("required").EnumerateArray().Select(name => name.GetString()).Order(StringComparer.Ordinal));
        Assert.Equal(RefusalCodes.FirstLevel.Order(StringComparer.Ordinal), codes);
        Assert.Contains(ErrorCodes.NotFound, codes);
        Assert.Contains(AssistantErrors.Unavailable, codes);
        Assert.Contains(ProjectCodeErrors.TrashCodesExhausted, codes);
        Assert.DoesNotContain(FileErrorCodes.NotJson, codes);
        Assert.DoesNotContain(RuleFileErrors.NotJson, codes);
        Assert.DoesNotContain(CollectionErrors.TooManyProcesses, codes);
        Assert.Empty(codes.Intersect(DetailsAndWords, StringComparer.Ordinal));
        (await client.GetAsync($"/api/maps/{Guid.NewGuid()}")).Refused(404, ErrorCodes.NotFound);
    }

    /// <summary>
    /// What the catalogue of the messages holds beside the first-level codes: the codes of the details (the faults of a
    /// `.pmap`, of a collection, of the file of a document of rules, the reasons of the faults of its content) and the words
    /// of a refusal (the reasons of a package, the labels of the fields, the documents named, the rule of an address, the
    /// words of a time, the size told in KB).
    /// </summary>
    private static IEnumerable<string> DetailsAndWords =>
        RefusalCodes.ConstantsOf(typeof(FileErrorCodes)).Concat(RefusalCodes.ConstantsOf(typeof(CollectionErrors))).Concat(RefusalCodes.ConstantsOf(typeof(RuleFileErrors)))
            .Concat(RefusalCodes.ConstantsOf(typeof(RuleFaultReasons)).Select(RuleFaultMessages.KeyOf))
            .Concat(PackageReasonWords.Keys).Concat(FieldWords.Keys).Concat(DocumentWords.Keys).Concat(AddressWords.Keys).Concat(TimeWords.Keys)
            .Append(SizeWords.RequestTooLargeKilobytes);

    /// <summary>
    /// No schema of the contract is left empty, which the generator would type `unknown` (D09): the enumerations, written as
    /// their codes (<see cref="CodeEnumConverterFactory"/>), are strings of their codes in their order, and the lists of the
    /// bodies, read item by item (<see cref="NonNullItemsConverterFactory"/>), are arrays of their item.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_schema_of_the_contract_has_a_shape_the_enumerations_their_codes_and_the_lists_their_items(EngineKind kind)
    {
        using var client = (await hosts.OfAsync(kind)).As(Logins.Reader);
        var schemas = (await client.GetAsync("/openapi/v1.json")).Ok().GetProperty("components").GetProperty("schemas");
        string[] shapes = ["type", "properties", "enum", "oneOf", "items", "$ref"];
        Assert.Empty(schemas.EnumerateObject().Where(schema => !shapes.Any(shape => schema.Value.TryGetProperty(shape, out _))).Select(schema => schema.Name));

        var role = schemas.GetProperty("MemberRole");
        Assert.Equal("string", role.GetProperty("type").GetString());
        Assert.Equal(["reader", "contributor", "facilitator"], role.GetProperty("enum").EnumerateArray().Select(code => code.GetString()));
        Assert.Equal(["daily", "weekly", "monthly", "month_end_close", "quarterly", "yearly", "occasional", "per_case"],
            schemas.GetProperty("Frequency").GetProperty("enum").EnumerateArray().Select(code => code.GetString()));
        // The members of a nullable structure, which the generator does not visit (ADR 085): the volume of a start, the
        // lead time of a sheet.
        Assert.Equal(["day", "week", "month", "year"], schemas.GetProperty("VolumePeriod").GetProperty("enum").EnumerateArray().Select(code => code.GetString()));
        Assert.Equal(["minute", "hour", "day"], schemas.GetProperty("LeadTimeUnit").GetProperty("enum").EnumerateArray().Select(code => code.GetString()));
        // An optional field whose value is an object keeps its members: the volume of a PATCH of a step.
        var volume = schemas.GetProperty("OptionalOfVolumeBody");
        Assert.Equal(["period", "quantity"], volume.GetProperty("properties").EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
        Assert.Equal(["period", "quantity"], volume.GetProperty("required").EnumerateArray().Select(name => name.GetString()).Order(StringComparer.Ordinal));
        var members = schemas.GetProperty("ListOfMemberBody");
        Assert.Equal("array", members.GetProperty("type").GetString());
        var item = members.GetProperty("items");
        var itemSchema = item.TryGetProperty("$ref", out var reference) ? schemas.GetProperty(reference.GetString()!.Split('/')[^1]) : item;
        Assert.Equal(["is_key_contributor", "is_sponsor", "login", "role"], itemSchema.GetProperty("properties").EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal));
    }

    /// <summary>The document as the contract file holds it: indented, LF, without <c>servers</c> and <c>info</c>, ending with a line end.</summary>
    private static string Contract(string document)
    {
        var root = JsonNode.Parse(document)!.AsObject();
        root.Remove("servers");
        root.Remove("info");
        return root.ToJsonString(Indented).ReplaceLineEndings("\n") + "\n";
    }
}
