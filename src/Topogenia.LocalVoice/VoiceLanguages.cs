// VoiceLanguages.cs
// The languages of the local voice and the codes that name them: a language tag of the browser, of Windows or of a pack is brought to its two letters.

namespace Topogenia.LocalVoice;

/// <summary>
/// The local voice reads French, English and Japanese. A language is named by its two letters (`fr`, `en`, `ja`); a tag
/// with a region (`fr-FR`, `en_US`, `ja-JP`) names the same language.
/// </summary>
public static class VoiceLanguages
{
    public const string French = "fr";

    public const string English = "en";

    public const string Japanese = "ja";

    /// <summary>The two letters of <paramref name="language"/>; a language the local voice does not read is refused.</summary>
    public static string Normalize(string language)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(language);
        var code = language.Trim().ToLowerInvariant();
        foreach (var known in new[] { French, English, Japanese })
        {
            if (code == known || code.StartsWith(known + "-", StringComparison.Ordinal) || code.StartsWith(known + "_", StringComparison.Ordinal))
                return known;
        }
        throw new NotSupportedException("The local voice reads French, English and Japanese only.");
    }
}
