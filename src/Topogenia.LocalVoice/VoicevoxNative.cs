// VoicevoxNative.cs
// The library of VOICEVOX (voicevox_core 0.17.1 and its ONNX Runtime) in the process, for the optional voice VOICEVOX Nemo (3.6, lot 12, A3): loaded from its file checked by its digest and held, its functions declared one by one; one segment of text read as a WAV file.

using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Topogenia.LocalVoice;

/// <summary>
/// The library is loaded once for the process, from the path of the checked file and no other: the libraries it needs
/// are the libraries of Visual C++ loaded before it from the folder of the engines, else looked for beside it and in the
/// folder of the system only. Its functions are declared by their name in that
/// library, which is found among the modules already loaded; none is taken by its address. The library of VOICEVOX
/// keeps its ONNX Runtime for the life of the process (its documentation): a synthesizer is made and given back, the
/// library stays.
/// </summary>
internal sealed class VoicevoxLibrary : IVoicevoxLibrary
{
    /// <summary>`LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR`: the libraries it needs, looked for in its folder.</summary>
    private const uint SearchOwnFolder = 0x00000100;

    /// <summary>`LOAD_LIBRARY_SEARCH_SYSTEM32`: then in the folder of the system.</summary>
    private const uint SearchSystem = 0x00000800;

    /// <summary>`VOICEVOX_ACCELERATION_MODE_CPU`: the graphics card blocked over 90 seconds on a common laptop (study of the lot 12).</summary>
    private const int Processor = 1;

    private static readonly Lock Guard = new();

    private static nint runtime;

    /// <summary>
    /// The libraries of Visual C++ first, from their checked files in the folder of the engines and in their order (the
    /// runtime before the libraries that import it): Windows keeps them loaded, and the core and its ONNX Runtime, which
    /// import them by their names, are given the ones already in the process, so that a computer without Visual C++
    /// installed loads the library of VOICEVOX. Then the ONNX Runtime, then the core: the core, given the path of the
    /// ONNX Runtime, finds that very module already loaded, so that the libraries of the system that the ONNX Runtime
    /// imports (`dbghelp.dll` among them, which Windows does not hold among its known libraries) are looked for in the
    /// folder of the system and never in the folder of the application nor in the current one. Each is looked for by its
    /// full path; what it needs, beside it and in the folder of the system only. No folder is added to the search of
    /// Windows for the rest of the process.
    /// </summary>
    public void Load(IReadOnlyList<string> dependencies, string corePath, string runtimePath)
    {
        ArgumentNullException.ThrowIfNull(dependencies);
        ArgumentNullException.ThrowIfNull(corePath);
        ArgumentNullException.ThrowIfNull(runtimePath);
        lock (Guard)
        {
            if (runtime != 0)
                return;
            if (!OperatingSystem.IsWindows())
                throw new VoiceSynthesisException(VoiceLanguages.Japanese, "The library of VOICEVOX did not load.");
            foreach (var dependency in dependencies)
            {
                if (NativeMethods.LoadLibraryExW(dependency, 0, SearchOwnFolder | SearchSystem) == 0)
                    throw new VoiceSynthesisException(VoiceLanguages.Japanese, $"The library {Path.GetFileName(dependency)} that VOICEVOX needs did not load.");
            }
            if (NativeMethods.LoadLibraryExW(runtimePath, 0, SearchOwnFolder | SearchSystem) == 0 || NativeMethods.LoadLibraryExW(corePath, 0, SearchOwnFolder | SearchSystem) == 0)
                throw new VoiceSynthesisException(VoiceLanguages.Japanese, "The library of VOICEVOX did not load.");
            var loaded = NativeMethods.voicevox_onnxruntime_get();
            if (loaded == 0)
                Check(NativeMethods.voicevox_onnxruntime_load_once(new RuntimeOptions { Filename = runtimePath }, out loaded));
            runtime = loaded;
        }
    }

    public IVoicevoxSession Open(string dictionaryFolder, string modelPath, int threads)
    {
        ArgumentNullException.ThrowIfNull(dictionaryFolder);
        ArgumentNullException.ThrowIfNull(modelPath);
        nint onnx;
        lock (Guard)
            onnx = runtime;
        if (onnx == 0)
            throw new VoiceSynthesisException(VoiceLanguages.Japanese, "The library of VOICEVOX is not loaded.");
        nint dictionary = 0, synthesizer = 0, model = 0;
        try
        {
            Check(NativeMethods.voicevox_open_jtalk_rc_new(dictionaryFolder, out dictionary));
            var initialize = NativeMethods.voicevox_make_default_initialize_options();
            initialize.AccelerationMode = Processor;
            initialize.CpuThreads = (ushort)Math.Clamp(threads, 1, 64);
            Check(NativeMethods.voicevox_synthesizer_new(onnx, dictionary, initialize, out synthesizer));
            Check(NativeMethods.voicevox_voice_model_file_open(modelPath, out model));
            Check(NativeMethods.voicevox_synthesizer_load_voice_model(synthesizer, model, LoadOptions()));
            var session = new VoicevoxSession(synthesizer, dictionary);
            synthesizer = 0;
            dictionary = 0;
            return session;
        }
        finally
        {
            // The model is in the synthesizer once loaded: its file is closed; what failed on the way is given back.
            if (model != 0)
                NativeMethods.voicevox_voice_model_file_delete(model);
            if (synthesizer != 0)
                NativeMethods.voicevox_synthesizer_delete(synthesizer);
            if (dictionary != 0)
                NativeMethods.voicevox_open_jtalk_rc_delete(dictionary);
        }
    }

    /// <summary>The options of the loading of a model as the library sets them, or none where the library has no such function.</summary>
    private static LoadModelOptions LoadOptions()
    {
        try
        {
            return NativeMethods.voicevox_make_default_load_voice_model_options();
        }
        catch (EntryPointNotFoundException)
        {
            return default;
        }
    }

    /// <summary>A code of failure of the library as an exception, with its message in English, never the text read.</summary>
    internal static void Check(int code)
    {
        if (code == 0)
            return;
        var message = NativeMethods.voicevox_error_result_to_message(code);
        throw new VoiceSynthesisException(VoiceLanguages.Japanese, $"VOICEVOX failed ({code}): {(message == 0 ? "no message" : Marshal.PtrToStringUTF8(message))}.");
    }

    /// <summary>A synthesizer of the library with its model loaded, and the dictionary it reads with; one segment at a time.</summary>
    private sealed class VoicevoxSession(nint synthesizer, nint dictionary) : IVoicevoxSession
    {
        private int disposed;

        public byte[] Read(string text, uint style, double speed)
        {
            ObjectDisposedException.ThrowIf(Volatile.Read(ref disposed) != 0, this);
            nint query = 0;
            string written;
            try
            {
                Check(NativeMethods.voicevox_synthesizer_create_audio_query(synthesizer, text, style, out query));
                written = Marshal.PtrToStringUTF8(query) ?? string.Empty;
            }
            finally
            {
                if (query != 0)
                    FreeText(query);
            }
            // The speed is the one of the query of the library, applied by its model: the pitch does not change.
            if (JsonNode.Parse(written) is not JsonObject asked)
                throw new VoiceSynthesisException(VoiceLanguages.Japanese, "VOICEVOX gave no query.");
            asked["speedScale"] = speed;
            nint wave = 0;
            try
            {
                Check(NativeMethods.voicevox_synthesizer_synthesis(synthesizer, asked.ToJsonString(), style, NativeMethods.voicevox_make_default_synthesis_options(), out var length,
                    out wave));
                if (wave == 0 || length == 0 || length > int.MaxValue)
                    throw new VoiceSynthesisException(VoiceLanguages.Japanese, "VOICEVOX gave no sound.");
                var bytes = new byte[(int)length];
                Marshal.Copy(wave, bytes, 0, bytes.Length);
                return WavUtils.NormalizeWav(bytes, out _);
            }
            finally
            {
                if (wave != 0)
                    FreeBytes(wave);
            }
        }

        public void Dispose()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0)
                return;
            NativeMethods.voicevox_synthesizer_delete(synthesizer);
            NativeMethods.voicevox_open_jtalk_rc_delete(dictionary);
        }
    }

    /// <summary>A text given by the library given back to it: by the function of its version, the newer name first.</summary>
    private static void FreeText(nint text)
    {
        try
        {
            NativeMethods.voicevox_string_free(text);
        }
        catch (EntryPointNotFoundException)
        {
            NativeMethods.voicevox_json_free(text);
        }
    }

    /// <summary>
    /// A sound given by the library given back to it: by the function of its version, the newer name first (0.17.1 still
    /// has the older one and writes to its error output, at each sentence, that it is deprecated).
    /// </summary>
    private static void FreeBytes(nint bytes)
    {
        try
        {
            NativeMethods.voicevox_bytes_free(bytes);
        }
        catch (EntryPointNotFoundException)
        {
            NativeMethods.voicevox_wav_free(bytes);
        }
    }

    /// <summary>`VoicevoxLoadOnnxruntimeOptions`: the path of the ONNX Runtime to load, the checked file.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct RuntimeOptions
    {
        [MarshalAs(UnmanagedType.LPUTF8Str)]
        public string Filename;
    }

    /// <summary>`VoicevoxInitializeOptions`.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct InitializeOptions
    {
        public int AccelerationMode;
        public ushort CpuThreads;
    }

    /// <summary>`VoicevoxLoadVoiceModelOptions`.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct LoadModelOptions
    {
        public int OnExisting;
    }

    /// <summary>`VoicevoxSynthesisOptions`: one boolean of C, one byte.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct SynthesisOptions
    {
        public byte EnableInterrogativeUpspeak;
    }

    /// <summary>
    /// The functions of Windows and of the library. The library is named, never given a path: the one loaded by
    /// <see cref="Load"/> answers; where it was not loaded, the folder of the system alone is looked at, which does not
    /// hold it, and nothing is called.
    /// </summary>
    private static class NativeMethods
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern nint LoadLibraryExW(string fileName, nint file, uint flags);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern nint voicevox_onnxruntime_get();

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_onnxruntime_load_once(RuntimeOptions options, out nint onnxruntime);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_open_jtalk_rc_new([MarshalAs(UnmanagedType.LPUTF8Str)] string folder, out nint openJtalk);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_open_jtalk_rc_delete(nint openJtalk);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern InitializeOptions voicevox_make_default_initialize_options();

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_synthesizer_new(nint onnxruntime, nint openJtalk, InitializeOptions options, out nint synthesizer);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_synthesizer_delete(nint synthesizer);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_voice_model_file_open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, out nint model);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_voice_model_file_delete(nint model);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern LoadModelOptions voicevox_make_default_load_voice_model_options();

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_synthesizer_load_voice_model(nint synthesizer, nint model, LoadModelOptions options);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_synthesizer_create_audio_query(nint synthesizer, [MarshalAs(UnmanagedType.LPUTF8Str)] string text, uint style, out nint query);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern SynthesisOptions voicevox_make_default_synthesis_options();

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern int voicevox_synthesizer_synthesis(nint synthesizer, [MarshalAs(UnmanagedType.LPUTF8Str)] string query, uint style, SynthesisOptions options,
            out nuint length, out nint wave);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_string_free(nint text);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_json_free(nint json);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_wav_free(nint wave);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern void voicevox_bytes_free(nint bytes);

        [DllImport("voicevox_core.dll", CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern nint voicevox_error_result_to_message(int code);
    }
}
