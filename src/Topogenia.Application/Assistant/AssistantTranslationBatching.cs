// AssistantTranslationBatching.cs
// The texts of a translation cut into batches (lot 13, cadrage 6.1): bounded in characters and in number of texts, the passes never mixed, a long text alone in its batch and cut by paragraphs beyond a bound when the host drives the batches; each text and each part named by an opaque key the application ties to what it names.

namespace Topogenia.Application.Assistant;

/// <summary>
/// The bounds of the batches of a translation: the characters of the originals of one batch, its number of texts, the
/// length from which a text goes alone in its batch, the one from which it is cut by paragraphs (never when the person
/// copies and pastes: the parts of a text would have to wait between two pastes), and the longest part.
/// </summary>
public sealed record BatchBounds(int CharactersMax, int TextsMax, int AloneFrom, int? CutFrom, int PartMax)
{
    /// <summary>
    /// The batches sent to a model by the host (study of the relecteur, values to tune by trial on the connectors): 6 000
    /// characters and 40 texts at most, a text of more than 4 000 alone, cut beyond 8 000 into parts of 6 000 at most.
    /// </summary>
    public static BatchBounds Model { get; } = new(6000, 40, 4000, 8000, 6000);

    /// <summary>
    /// The batches the person copies into the AI of their choice and pastes back: fewer copies, within what a chat writes in
    /// one reply (8 000 characters and 60 texts at most); a long text alone, never cut.
    /// </summary>
    public static BatchBounds CopyPaste { get; } = new(8000, 60, 4000, null, 8000);
}

/// <summary>
/// One entry of a batch: its key, the text it translates, and when the text is cut its part (counted from 1) among its
/// parts with the original of that part; a whole text is its one part.
/// </summary>
public sealed record BatchItem(string Key, BatchText Text, int Part, int Parts, string Source)
{
    /// <summary>The key of the whole text, without the number of its part.</summary>
    public string TextKey => Parts == 1 ? Key : Key[..Key.LastIndexOf('.')];

    /// <summary>The separator that comes before this part in the text (an empty line, a line end), put back before its translation; empty for a whole text and a first part.</summary>
    public string Before { get; init; } = string.Empty;

    /// <summary>
    /// The longest translation of this part, its share of the longest translation of the field (review m5): the parts
    /// and their separators put together never exceed the field, and a part too long is asked again alone, before the
    /// text is put together. Null for a whole text.
    /// </summary>
    public int? PartMax { get; init; }

    /// <summary>The longest translation this entry takes: its share for a part, the bound of its field for a whole text.</summary>
    public int Max => PartMax ?? Text.Max;
}

/// <summary>A batch of a translation: its number, counted from 1, its pass and its entries, in the order of the texts.</summary>
public sealed record TranslationBatch(int Number, int Pass, IReadOnlyList<BatchItem> Items);

/// <summary>The texts of a translation cut into batches (lot 13, cadrage 6.1).</summary>
public static class AssistantTranslationBatching
{
    /// <summary>The separator of the paragraphs of a text cut, and of its lines when a paragraph is longer than a part.</summary>
    public const string Paragraph = "\n\n";

    /// <summary>The characters of the mark of a plan: the digits and the capitals, without those read one for another (I, L, O, U).</summary>
    public const string PlanAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

    /// <summary>The length of the mark of a plan: six characters of five bits each, thirty bits.</summary>
    public const int PlanLength = 6;

    private const ulong FnvOffset = 14695981039346656037UL;

    /// <summary>
    /// The key of the text at a rank of the list, counted from 1: opaque to the model, never an identifier it could alter.
    /// `T0001` for a batch the host sends to a model, whose plan and reply never leave the request. `TK7Q2M4-0001` for a
    /// batch copied and pasted, with the mark of its plan (<see cref="PlanOf"/>): its reply comes back later, by the hand
    /// of a person, and a key that restarted at `T0001` in every plan let the reply of one plan be written on the texts of
    /// another (another tab, another person, the dialog opened again), without a word.
    /// </summary>
    public static string KeyOf(int rank, string? plan = null)
    {
        var number = rank.ToString("D4", System.Globalization.CultureInfo.InvariantCulture);
        return plan is null ? "T" + number : "T" + plan + "-" + number;
    }

    /// <summary>A key of a plan to copy and paste: `T`, the mark of the plan, a dash, then four digits or more; never cut there.</summary>
    public static bool IsPlanKey(string? key) =>
        key is { Length: >= PlanLength + 6 and <= PlanLength + 10 } && key[0] == 'T' && key[PlanLength + 1] == '-'
        && key.AsSpan(1, PlanLength).IndexOfAnyExcept(PlanAlphabet) < 0 && key.AsSpan(PlanLength + 2).IndexOfAnyExceptInRange('0', '9') < 0;

    /// <summary>
    /// The mark of a plan to copy and paste, carried by each of its keys: a fingerprint (FNV-1a on 64 bits, folded to
    /// thirty) of the project, the language asked, the scope and every text asked in its order, each by its name
    /// (<see cref="DoneKeyOf"/>: type, object, field, original). Two plans that differ by anything never share a key, but
    /// for one chance in a thousand million; the same plan made again keeps its keys, so that its replies stay right.
    /// Nothing is drawn at random nor kept: the mark is read from the texts alone.
    /// </summary>
    public static string PlanOf(Guid projectId, string language, string scope, IReadOnlyList<BatchText> texts)
    {
        ArgumentNullException.ThrowIfNull(texts);
        var hash = Mix(FnvOffset, string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{projectId:N}|{language}|{scope}"));
        foreach (var text in texts)
            hash = Mix(Mix(hash, "\n"), DoneKeyOf(text.Type, text.Id, text.Field, text.Original));
        // The low bits of FNV-1a mix less than the high ones: both halves are folded before the mark is read.
        var bits = hash ^ (hash >> 32);
        var mark = new char[PlanLength];
        for (var index = 0; index < mark.Length; index++)
            mark[index] = PlanAlphabet[(int)(bits >> (5 * index)) & 31];
        return new string(mark);
    }

    private static ulong Mix(ulong hash, ReadOnlySpan<char> text)
    {
        foreach (var character in text)
            hash = unchecked((hash ^ character) * 1099511628211UL);
        return hash;
    }

    /// <summary>
    /// The name of a text saved by a translation, as its progress gives it and its resume gives it back: the code of its
    /// type, its object, the code of its field, and a fingerprint of its original without its edge spaces (FNV-1a on 64
    /// bits), so that a text changed since it was saved is asked again whatever became of its translation.
    /// </summary>
    public static string DoneKeyOf(string type, Guid id, string field, string original)
    {
        ArgumentNullException.ThrowIfNull(original);
        var hash = Mix(FnvOffset, original.AsSpan().Trim());
        return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{type}|{id:N}|{field}|{hash:x16}");
    }

    /// <summary>
    /// The batches of the texts in their order, numbered from 1: a batch holds texts of one pass, within the characters and
    /// the number of texts of the bounds; a text from <see cref="BatchBounds.AloneFrom"/> goes alone, and from
    /// <see cref="BatchBounds.CutFrom"/> each of its parts goes alone. The keys carry the mark of the plan when one is
    /// given (a plan to copy and paste, <see cref="PlanOf"/>).
    /// </summary>
    public static IReadOnlyList<TranslationBatch> Batches(IReadOnlyList<BatchText> texts, BatchBounds bounds, string? plan = null)
    {
        ArgumentNullException.ThrowIfNull(texts);
        ArgumentNullException.ThrowIfNull(bounds);
        var batches = new List<TranslationBatch>();
        var current = new List<BatchItem>();
        var characters = 0;
        var pass = 0;
        void Close()
        {
            if (current.Count > 0)
                batches.Add(new TranslationBatch(batches.Count + 1, pass, current));
            current = [];
            characters = 0;
        }
        for (var index = 0; index < texts.Count; index++)
        {
            var text = texts[index];
            var key = KeyOf(index + 1, plan);
            if (text.Pass != pass)
            {
                Close();
                pass = text.Pass;
            }
            if (text.Original.Length >= bounds.AloneFrom)
            {
                Close();
                var parts = bounds.CutFrom is { } cut && text.Original.Length >= cut ? PartsOf(text.Original, bounds.PartMax) : [(text.Original, string.Empty)];
                var shares = SharesOf(parts, text.Max);
                for (var part = 0; part < parts.Count; part++)
                {
                    current.Add(new BatchItem(parts.Count == 1 ? key : $"{key}.{part + 1}", text, part + 1, parts.Count, parts[part].Text)
                    {
                        Before = parts[part].Before, PartMax = parts.Count == 1 ? null : shares[part],
                    });
                    Close();
                }
                continue;
            }
            if (current.Count == bounds.TextsMax || characters + text.Original.Length > bounds.CharactersMax)
                Close();
            current.Add(new BatchItem(key, text, 1, 1, text.Original));
            characters += text.Original.Length;
        }
        Close();
        return batches;
    }

    /// <summary>
    /// The longest translation of each part: the bound of the field less the separators, shared by the length of the
    /// originals of the parts, rounded down, one character at least; their sum and the separators never exceed the bound.
    /// </summary>
    public static IReadOnlyList<int> SharesOf(IReadOnlyList<(string Text, string Before)> parts, int max)
    {
        ArgumentNullException.ThrowIfNull(parts);
        var room = Math.Max(parts.Count, max - parts.Sum(part => part.Before.Length));
        var total = Math.Max(1, parts.Sum(part => (long)part.Text.Length));
        return [.. parts.Select(part => (int)Math.Max(1, room * (long)part.Text.Length / total))];
    }

    /// <summary>
    /// The parts of a long text, cut at its paragraphs (an empty line) into parts of <paramref name="max"/> characters at
    /// most; a paragraph longer than a part is cut at its lines; a line longer than a part stays whole, never cut in a
    /// sentence. Each part comes with the separator that came before it in the text (none for the first): joined with
    /// them, the parts give the text back, its line ends written `\n`.
    /// </summary>
    public static IReadOnlyList<(string Text, string Before)> PartsOf(string text, int max)
    {
        ArgumentNullException.ThrowIfNull(text);
        var parts = new List<(string Text, string Before)>();
        foreach (var paragraph in text.ReplaceLineEndings("\n").Split(Paragraph))
        {
            var lines = paragraph.Split('\n');
            for (var index = 0; index < lines.Length; index++)
            {
                var separator = index == 0 ? Paragraph : "\n";
                if (parts.Count > 0 && parts[^1].Text.Length + separator.Length + lines[index].Length <= max)
                    parts[^1] = (parts[^1].Text + separator + lines[index], parts[^1].Before);
                else
                    parts.Add((lines[index], parts.Count == 0 ? string.Empty : separator));
            }
        }
        return parts;
    }
}
