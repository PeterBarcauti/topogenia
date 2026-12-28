// VoicevoxNemoFiles.cs
// The optional pack VOICEVOX Nemo (3.6, lot 12, A3): its voices, the library of VOICEVOX that reads it, and their files with their size and their SHA-256 digest, written in the code; the library and the notices of its ONNX Runtime shipped by the desktop packages, the pack dropped by the person, for the video only, never shipped.

namespace Topogenia.LocalVoice;

/// <summary>A voice of VOICEVOX Nemo: its name in the model, which is also its name in the list of the voices, and its style.</summary>
public sealed record VoicevoxNemoVoice(string Name, uint Style);

/// <summary>
/// The table of VOICEVOX Nemo, apart from <see cref="VoiceFileTable.Official"/>: its library stands in a folder of its
/// own beside the folder of the engines (`voice/voicevox`), so that no file of this optional voice ever stands where the
/// voices of the product are checked, and its pack is the folder <see cref="PackFolder"/> under a root of the packs. The
/// library is two files that the desktop packages ship (`voicevox_core` 0.17.1 and its ONNX Runtime 1.23.2 for the
/// processor), taken by the build in the folder of the voice it is handed, never in the sources (ADR 160), with the
/// notices of the libraries built in that ONNX Runtime (<see cref="PackageNotices"/>); the pack holds data only, the
/// model `n0.vvm` 0.17.1 and the dictionary of Open JTalk 1.11, with its description `pack.json`, never read, and is
/// never shipped. The digests are the ones read on the official files: the two libraries and the
/// model as published by VOICEVOX, the dictionary as the official archive `open_jtalk_dic_utf_8-1.11.tar.gz` gives it
/// (the one the downloader of `voicevox_core` 0.17.1 fetches, `sys.dic` of 103 073 776 bytes), not the copy of another
/// package; a file of another digest is refused whole, as for the other voices.
/// </summary>
public static class VoicevoxNemoFiles
{
    /// <summary>The folder of the pack under a root of the packs, the subject of its refusals.</summary>
    public const string PackFolder = "ja-nemo";

    /// <summary>The credit its terms ask for in every video published, written as they write it.</summary>
    public const string Credit = "VOICEVOX Nemo";

    /// <summary>The role of the files of the dictionary of the phonemizer, read from their folder.</summary>
    public const string DictionaryRole = "dictionary";

    private const string Dictionary = "dict/open_jtalk_dic_utf_8-1.11/";

    /// <summary>
    /// The voices offered: the woman and the man the study retained for the narration of a process, among the nine of
    /// the model (女声1, clear and calm; 男声2, low and calm).
    /// </summary>
    public static IReadOnlyList<VoicevoxNemoVoice> Voices { get; } = [new("女声1", 10005), new("男声2", 10000)];

    /// <summary>
    /// The engine of the product whose libraries of Visual C++ (<see cref="VoiceFileTable.PiperPlusLibraryNames"/>, in the
    /// folder of the engines) the two files of the library of VOICEVOX import: Windows does not ship them, and it looks
    /// for the libraries a library needs beside it, never in a sibling folder. They are loaded from the folder of the
    /// engines, checked by <see cref="VoiceFileTable.Official"/>, before the core (study of the integration, 5.2): no copy
    /// of them stands beside the library of VOICEVOX.
    /// </summary>
    public const VoiceEngineKind RuntimeLibrariesEngine = VoiceEngineKind.PiperPlus;

    /// <summary>The library of VOICEVOX: its core, loaded first, and its ONNX Runtime for the processor, which the core loads.</summary>
    private static VoiceEngineEntry Library { get; } = new(VoiceEngineKind.VoicevoxCore,
        new("voicevox_core.dll", VoiceFileRoles.Library, "ec9e730ae9e1ae897aecf78bf380b9d9c34120f8b4be2d3844f52c9efde5bc91", 5_950_408),
        [new("voicevox_onnxruntime.dll", VoiceFileRoles.Library, "53bc7f528ec804fe4e80a57ed03bcecb580b1ed6f8eae4b08613487e9135453e", 14_479_304)]);

    /// <summary>
    /// The notices that the terms of the ONNX Runtime of VOICEVOX ask to ship beside it (`third-party-notices.html` of its
    /// archive `voicevox_onnxruntime-win-x64-1.23.2.tgz`), under this name in the folder `licenses` of the desktop
    /// packages: read by the build only (`build/voice-files.mjs`), never by the host.
    /// </summary>
    public static IReadOnlyList<VoiceFileEntry> PackageNotices { get; } =
    [
        new("voicevox_onnxruntime-third-party-notices.html", VoiceFileRoles.Notice, "3f39ada62bb67966c1fc3ca4acfef20154497c4ec3f5c034ea4579264c8265ed", 408_143),
    ];

    /// <summary>The pack: the model of the nine voices and the nine files of the dictionary.</summary>
    private static VoicePackEntry Pack { get; } = new(PackFolder, VoiceEngineKind.VoicevoxCore, Credit,
    [
        new("model/n0.vvm", VoiceFileRoles.Model, "f9793559a0ecad1622c15e68674860d7d00ce2736cf02b3f46b083e989c74ec7", 75_175_864),
        new(Dictionary + "sys.dic", DictionaryRole, "ca57d9029691a70a5dfb99afc2844180256161d7130da65b1a867510e129b9a6", 103_073_776),
        new(Dictionary + "matrix.bin", DictionaryRole, "62fd16b4f64c851d5dc352ef0d5740c5fc83ddc7c203b2b0b1fc5271969a14ce", 3_792_262),
        new(Dictionary + "char.bin", DictionaryRole, "888ee94c5a8a7a26d24ab3f1b7155441351954fd51ea06b4a2f78bd742492b2f", 262_496),
        new(Dictionary + "left-id.def", DictionaryRole, "db1adac8a7f9e5854cd82ea044c85115249206c8181b9d88cf92ae2ee5e87b84", 77_672),
        new(Dictionary + "right-id.def", DictionaryRole, "db1adac8a7f9e5854cd82ea044c85115249206c8181b9d88cf92ae2ee5e87b84", 77_672),
        new(Dictionary + "rewrite.def", DictionaryRole, "7f7c8dfbfe24092e8a149a9b6e0a3a7f1c2cf37d6c3dc29d1cccc6c004da9c1c", 7_457),
        new(Dictionary + "COPYING", DictionaryRole, "f4eca42ebd930e2c6e57fca58319d989bebcd1510cb7714b149c50f5425135ea", 5_865),
        new(Dictionary + "unk.dic", DictionaryRole, "ce97851ecda075914fa3ffe7294a1ab34ee4f6d56ba6bf9197d74143b5dffbfe", 5_690),
        new(Dictionary + "pos-id.def", DictionaryRole, "3460aa742053085af47cdfc889a1e0e6f557e89b406e501ba81c9ccc286de0c7", 1_923),
    ]);

    /// <summary>The table of VOICEVOX Nemo in the product.</summary>
    public static VoiceFileTable Official { get; } = new([Library], [Pack]);
}
