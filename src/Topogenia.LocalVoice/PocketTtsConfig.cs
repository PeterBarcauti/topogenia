// PocketTtsConfig.cs
// The configuration that the engine of Pocket TTS reads to load a model from the files of a pack, never from the network: the paths of the checked files and the shape of the model.

namespace Topogenia.LocalVoice;

/// <summary>
/// The YAML document of a model of Pocket TTS, as the engine publishes it for its models, with the paths of the pack in
/// place of the addresses of a hub. A path is written between double quotes with `/` (a path of Windows holds neither
/// a double quote nor, written so, a backslash: nothing to escape).
/// </summary>
internal static class PocketTtsConfig
{
    /// <summary>The French model reads neither digits nor these signs: they are dropped or become a pause.</summary>
    private const string FrenchCleaning = """
        remove_semicolons: true
        replace_characters:
          '"': ""
          '“': ""
          '”': ""
          '„': ""
          '«': ""
          '»': ""
          '’': "'"
          '‘': "'"
          ':': ','
          '(': ""
          ')': ""
          '[': ""
          ']': ""
          '–': ','

        """;

    private const string EnglishCleaning = """
        default_temperature: 0.3
        replace_characters:
          '’': "'"
          '‘': "'"
          '“': '"'
          '”': '"'

        """;

    private const string LanguageModel = """
        flow_lm:
          insert_bos_before_voice: true
          dtype: float32
          flow:
            depth: 6
            dim: 512
          transformer:
            d_model: 1024
            hidden_scale: 4
            max_period: 10000
            num_heads: 16
            num_layers: 6
          lookup_table:
            dim: 1024
            n_bins: 4000
            tokenizer: tokenizers

        """;

    private const string Codec = """
        mimi:
          dtype: float32
          sample_rate: 24000
          inner_dim: 32
          outer_dim: 512
          channels: 1
          frame_rate: 12.5
          seanet:
            dimension: 512
            channels: 1
            n_filters: 64
            n_residual_layers: 1
            ratios: [6, 5, 4]
            kernel_size: 7
            residual_kernel_size: 3
            last_kernel_size: 3
            dilation_base: 2
            pad_mode: constant
            compress: 2
          transformer:
            d_model: 512
            num_heads: 8
            num_layers: 2
            layer_scale: 0.01
            context: 250
            dim_feedforward: 2048
            input_dimension: 512
            output_dimensions: [512]
          quantizer:
            dimension: 32
            output_dimension: 512

        """;

    public static string Of(VerifiedVoice voice)
    {
        var weights = Quoted(voice.PathOf(VoiceFileRoles.Model));
        var cleaning = voice.Pack.Language == VoiceLanguages.French ? FrenchCleaning : EnglishCleaning;
        return $"weights_path: {weights}\nweights_path_without_voice_cloning: {weights}\n{cleaning}{LanguageModel}"
            + $"    tokenizer_path: {Quoted(voice.PathOf(VoiceFileRoles.Tokenizer))}\n{Codec}";
    }

    private static string Quoted(string path) =>
        path.Contains('"', StringComparison.Ordinal) ? throw new ArgumentException("A path cannot hold a double quote.", nameof(path)) : $"\"{path.Replace('\\', '/')}\"";
}
