// VoiceFileTable.cs
// The official files of the local voice, each with its size and its SHA-256 digest, written in the code: the engines the product ships and the data of each voice pack; what is not here is never started nor loaded.

namespace Topogenia.LocalVoice;

/// <summary>A file by its place under its folder (with `/`), its role, its SHA-256 digest in lower-case hexadecimal and its size.</summary>
public sealed record VoiceFileEntry(string RelativePath, string Role, string Sha256, long Size);

/// <summary>The roles of the files of a pack.</summary>
public static class VoiceFileRoles
{
    public const string Executable = "executable";

    public const string Library = "library";

    public const string Model = "model";

    public const string Tokenizer = "tokenizer";

    public const string Config = "config";

    public const string Voice = "voice";

    /// <summary>The notices of the licences of a pack: read by a person, never by an engine, and checked as every other file.</summary>
    public const string Notice = "notice";
}

/// <summary>An engine: its executable and the libraries that stand beside it, all in the folder of the engines.</summary>
public sealed record VoiceEngineEntry(VoiceEngineKind Kind, VoiceFileEntry Executable, IReadOnlyList<VoiceFileEntry> Libraries);

/// <summary>
/// The pack of a language: its engine, the name of its voice, its files (data only) and, for piper-plus, the scale of the
/// lengths of the normal pace and the silence between two sentences.
/// </summary>
public sealed record VoicePackEntry(string Language, VoiceEngineKind Engine, string VoiceName, IReadOnlyList<VoiceFileEntry> Files, double LengthScale = 1,
    double SentenceSilenceSeconds = 0.2);

/// <summary>
/// The table that is the authority: an engine is started, and a file of a pack loaded, only when its digest is the one
/// written here. The `pack.json` of a pack describes it for a person and is never read. <see cref="Official"/> is the
/// table of the product; a test gives its own, for packs made of a few bytes.
/// </summary>
public sealed class VoiceFileTable(IReadOnlyList<VoiceEngineEntry> engines, IReadOnlyList<VoicePackEntry> packs)
{
    /// <summary>The description of a pack, admitted at its root and never read.</summary>
    public const string DescriptionFileName = "pack.json";

    public IReadOnlyList<VoiceEngineEntry> Engines { get; } = engines ?? throw new ArgumentNullException(nameof(engines));

    public IReadOnlyList<VoicePackEntry> Packs { get; } = packs ?? throw new ArgumentNullException(nameof(packs));

    public VoicePackEntry? Pack(string language) => Packs.FirstOrDefault(pack => string.Equals(pack.Language, language, StringComparison.Ordinal));

    public VoiceEngineEntry? Engine(VoiceEngineKind kind) => Engines.FirstOrDefault(engine => engine.Kind == kind);

    /// <summary>Kyutai Pocket TTS 4.0.1 (CLI 3.3.0), `pocket-tts-3.3.0-x86_64-pc-windows-msvc.zip`: one executable, the C runtime linked in.</summary>
    private static VoiceEngineEntry PocketTts { get; } = new(VoiceEngineKind.PocketTts,
        new("pocket-tts.exe", VoiceFileRoles.Executable, "813cabfc2f8fc7a4e5310deda6025426b3164610dd9f3c3098a6078e5cc1895a", 22_080_000), []);

    /// <summary>
    /// The four libraries of Visual C++ that the executable of piper-plus imports and that Windows does not ship
    /// (<see cref="PiperPlusLibraries"/>). They stand beside the executable in the package, so that the engine starts
    /// on a computer that never received them.
    /// </summary>
    public static IReadOnlyList<string> PiperPlusLibraryNames { get; } = ["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll"];

    /// <summary>
    /// The entries of <see cref="PiperPlusLibraryNames"/>: the retail libraries of Visual C++ 14.44.35211.0 for x64,
    /// as Microsoft signed them; the size and the digest of each were read on these very files. They are no sources:
    /// their terms allow their distribution in the application built, not in a public tree of sources (ADR 160), so
    /// that the build takes them in the folder of the voice it is handed, beside the engines, as the engines, and
    /// checks them by this table. A file of another version, or signed again, is another file: the folder of the
    /// engines is then refused whole.
    /// </summary>
    private static IReadOnlyList<VoiceFileEntry> PiperPlusLibraries { get; } =
    [
        new("vcruntime140.dll", VoiceFileRoles.Library, "d5e4d9a3e835fa679450145d6a7d94e36573a509317111904d9b3712c30d9066", 124_544),
        new("vcruntime140_1.dll", VoiceFileRoles.Library, "1f2d41c4aa5db0bc33ebf7b66d72943a817d7ce6cbe880502a9403823633093f", 49_792),
        new("msvcp140.dll", VoiceFileRoles.Library, "0f885b509a685d2bbfa652fed26b5fb31d88fbdab0a978c641d1c7b8aa460aa9", 557_728),
        new("msvcp140_1.dll", VoiceFileRoles.Library, "bfad5aef4c63a669e3c140655cdfdf395b6c979b400a447bd5dcb65ed8826c3d", 35_952),
    ];

    /// <summary>
    /// The notices that ship beside the voice in the folder `licenses` of the desktop packages: the copyright notices and
    /// the texts of the licences of the 713 Rust crates linked in `pocket-tts.exe`, `piper-plus-cli.exe` and
    /// `voicevox_core.dll`, generated from their three `Cargo.lock` and their checked sources by the review of the
    /// licences (lot 12). Read by the build only (`build/voice-files.mjs`), never by the host; given to the build in the
    /// folder of the voice, as the engines.
    /// </summary>
    public static IReadOnlyList<VoiceFileEntry> PackageNotices { get; } =
    [
        new("voice-rust-crates-notices.txt", VoiceFileRoles.Notice, "a1c61561da1823d1c80941ab1945657699259fe74f800e60d678be6f6450fe78", 1_184_882),
    ];

    /// <summary>piper-plus 2.1.0 (CLI 0.5.4), `piper-plus-rs-cli-win-x64.zip`: one executable, ONNX Runtime linked in, the C++ runtime beside it.</summary>
    private static VoiceEngineEntry PiperPlus { get; } = new(VoiceEngineKind.PiperPlus,
        new("piper-plus-cli.exe", VoiceFileRoles.Executable, "c63b40110f4a7d722cb568aa689ba271afac9d162bb89b64515e6fc66911fbf3", 89_205_760), PiperPlusLibraries);

    /// <summary>French: the model of Pocket TTS of 2026-12-03, the voice « estelle » and the notices of their licences.</summary>
    private static VoicePackEntry FrenchPack { get; } = new(VoiceLanguages.French, VoiceEngineKind.PocketTts, "estelle",
    [
        new("NOTICE.txt", VoiceFileRoles.Notice, "e3475849d8af1a5ede8cf687457c7cb62b67090b9d8eed80e9bd779977e49951", 2_958),
        new("model/model.safetensors", VoiceFileRoles.Model, "56366cfed6c25bfcd3bf4c61e66e06efaf52e78a5d06e1dcade1c588495bc699", 219_029_196),
        new("model/tokenizer.json", VoiceFileRoles.Tokenizer, "6211acffe9cb95172f71f0051f18e26ea305b2b32ea00b331ee976551c70887f", 246_403),
        new("voices/estelle.safetensors", VoiceFileRoles.Voice, "d9efd55657f74ba9483caec23f9fd1d155e121b058feef86af3760d54ea8aa15", 7_571_256),
    ]);

    /// <summary>English: the model of Pocket TTS of 2026-12-03, the voice « alba » and the notices of their licences.</summary>
    private static VoicePackEntry EnglishPack { get; } = new(VoiceLanguages.English, VoiceEngineKind.PocketTts, "alba",
    [
        new("NOTICE.txt", VoiceFileRoles.Notice, "c6fb42f2ba6e1be450ea34992b5cfd6836cd7258195550863a40cbb984399a2a", 3_099),
        new("model/model.safetensors", VoiceFileRoles.Model, "4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d", 219_029_196),
        new("model/tokenizer.json", VoiceFileRoles.Tokenizer, "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687", 245_020),
        new("voices/alba.safetensors", VoiceFileRoles.Voice, "5850f417028fb2bf6de31e5e395e56ee7a21ac0e52ef31aebd4a6a2847d72e9c", 6_244_152),
    ]);

    /// <summary>Japanese: the model `css10-ja-6lang-fp16` of piper-plus (2026-05-03), read a little slower than its default pace.</summary>
    private static VoicePackEntry JapanesePack { get; } = new(VoiceLanguages.Japanese, VoiceEngineKind.PiperPlus, "css10-ja",
    [
        new("model/css10-ja-6lang-fp16.onnx", VoiceFileRoles.Model, "5ebc51dbf897238523f3df0d6e0f6c93033bc5cda3f8602a8379ebe2a4738c42", 39_652_717),
        new("model/config.json", VoiceFileRoles.Config, "3c613dacf139349c20159433559b2e94e6364e9a340d95245f3de6006f453fcc", 5_912),
    ], LengthScale: 1.15, SentenceSilenceSeconds: 0.35);

    /// <summary>The table of the product.</summary>
    public static VoiceFileTable Official { get; } = new([PocketTts, PiperPlus], [FrenchPack, EnglishPack, JapanesePack]);
}
