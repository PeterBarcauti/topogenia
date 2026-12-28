// CaptureInstructions.cs
// The prompt of the capture of a whiteboard, version 6, as the host sends it: the file the page copies, embedded in this assembly, without its lines of header; one source for the page and the host (3.6, lot 13).

using System.Text;
using Topogenia.Application.Ports;

namespace Topogenia.Assistant;

/// <summary>
/// The prompt of the capture, read once from the file `PROMPT_capture_tableau_v6.md` of the page, embedded as it is: the
/// text from its title on, its comment lines of header left out, its ends of line those of the repository. The same
/// text, character for character, as the one the page copies (a test holds its print). The host never sends a prompt
/// given by the page.
/// </summary>
public sealed class CaptureInstructions : ICaptureInstructions
{
    /// <summary>The name of the file embedded, after the namespace of this assembly.</summary>
    public const string ResourceName = "Capture.PROMPT_capture_tableau_v6.md";

    /// <summary>The prompt of the version 6.</summary>
    public static string PromptV6 { get; } = Read();

    public string Prompt => PromptV6;

    private static string Read()
    {
        using var stream = typeof(CaptureInstructions).Assembly.GetManifestResourceStream(typeof(CaptureInstructions).Namespace + "." + ResourceName)
            ?? throw new InvalidOperationException($"The text {ResourceName} is not embedded.");
        using var buffer = new MemoryStream();
        stream.CopyTo(buffer);
        var lines = Encoding.UTF8.GetString(buffer.ToArray()).ReplaceLineEndings("\n").Split('\n');
        var start = 0;
        while (start < lines.Length && lines[start].StartsWith("<!--", StringComparison.Ordinal))
            start++;
        return string.Join('\n', lines[start..]).TrimStart();
    }
}
