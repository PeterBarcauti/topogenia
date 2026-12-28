// VoiceLocations.cs
// Where the local voice finds its files, named by its caller: the folder of the engines, which belongs to the product, the folders that hold the voice packs, and the folder of the account where it works.

namespace Topogenia.LocalVoice;

/// <summary>
/// <paramref name="EnginesFolder"/> is the one folder an engine is ever started from; no pack holds an executable.
/// <paramref name="PackRoots"/> are looked at in their order, the pack of a language being the folder named after its two
/// letters under a root: the packs shipped with the product first, then those the person dropped. Every root answers to
/// the same table of digests, so that the order decides nothing but which copy of one official pack is read.
/// <paramref name="WorkFolder"/> is a folder of the account that this module alone writes in: the engine of piper-plus
/// reads a copy of its model there and writes beside that copy, never beside the model of the pack, so that the folder
/// of the application and the folders of the packs receive no writing at all.
/// </summary>
public sealed record VoiceLocations(string EnginesFolder, IReadOnlyList<string> PackRoots, string WorkFolder);
