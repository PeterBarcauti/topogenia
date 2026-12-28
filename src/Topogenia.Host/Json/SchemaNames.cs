// SchemaNames.cs
// The names of the types in the OpenAPI contract: those of the framework, but for the ink of a note, whose list of codes is no colour of the page (3.6, task 13.22).

using System.Text.Json.Serialization.Metadata;
using Microsoft.AspNetCore.OpenApi;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Json;

/// <summary>
/// The name each type takes in the contract, hence in the types of the interface written from it. The ink of a note is a
/// closed list of codes (`black`, `blue`...) read from a whiteboard: named by its enumeration, `NoteInkColor`, it would be
/// written there as a colour property given a named colour, which the interface admits in its tokens alone (spec 9.2).
/// </summary>
public static class SchemaNames
{
    public const string NoteInk = "NoteInk";

    public static string? Of(JsonTypeInfo type)
    {
        ArgumentNullException.ThrowIfNull(type);
        return (Nullable.GetUnderlyingType(type.Type) ?? type.Type) == typeof(NoteInkColor) ? NoteInk : OpenApiOptions.CreateDefaultSchemaReferenceId(type);
    }
}
