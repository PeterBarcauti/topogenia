// PublicationRulesTests.cs
// Spec 6.1, 6.2, ADR 071, ADR 072: the publication of the desktop mode is one self-contained executable for win-x64 that writes nothing outside the folder of the product; the one of the server mode is for IIS; the chain of the packages carries no script of the system (ADR 076); each package of the core carries its licence and its mark and is archived (ADR 087).

using System.Xml.Linq;

namespace Topogenia.Architecture.Tests;

public sealed class PublicationRulesTests
{
    private static string Build(string file) => File.ReadAllText(Path.Combine(RepositoryFiles.Root, "build", file));

    private static XElement Desktop() =>
        XDocument.Load(Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host", "Properties", "PublishProfiles", "Desktop.pubxml"))
            .Root!.Element("PropertyGroup")!;

    [Theory]
    [InlineData("RuntimeIdentifier", "win-x64")]
    [InlineData("SelfContained", "true")]
    [InlineData("PublishSingleFile", "true")]
    [InlineData("Configuration", "Release")]
    public void The_desktop_publication_is_one_self_contained_executable_for_windows(string property, string value) =>
        Assert.Equal(value, Desktop().Element(property)?.Value);

    /// <summary>
    /// A single file that extracts its native libraries writes them under %TEMP% at its start (spec 6.1: nothing written
    /// outside %LOCALAPPDATA%\Topogenia): SQLite and the driver of SQL Server stay beside the executable.
    /// </summary>
    [Fact]
    public void The_native_libraries_are_never_extracted_and_nothing_of_iis_nor_of_debugging_ships()
    {
        var profile = Desktop();
        Assert.Equal("false", profile.Element("IncludeNativeLibrariesForSelfExtract")?.Value);
        Assert.Null(profile.Element("IncludeAllContentForSelfExtract"));
        Assert.Equal(("false", "false", "false", "none"), (profile.Element("PublishIISAssets")?.Value, profile.Element("CopyOutputSymbolsToPublishDirectory")?.Value,
            profile.Element("PublishDocumentationFile")?.Value, profile.Element("AllowedReferenceRelatedFileExtensions")?.Value));
    }

    /// <summary>
    /// Spec 5.4 (S-5.4-21): no script at the run, neither to start nor to install: the shipped code starts one process and
    /// no other, the browser of the user on the address of the application, through the shell and with a single text: no
    /// program is named, no command line written, no argument given, no script run; and the ZIP carries no `.bat`, `.cmd`
    /// nor `.ps1`. The start of a process is read twice: on the text, and on the resolved symbols of every production
    /// project (<see cref="ShippedCodeDetectors.ProcessStarts"/>), so that neither an alias nor a `using static` hides
    /// one. Both readings name what starts a process, and see only what they name: `FrameworkRulesTests` holds the rest
    /// by what is admitted (the types of the namespace of the processes and the one file that names a process, the
    /// namespaces of the shipped code, no helper of Visual Basic, the calls by a name written in a text listed one by
    /// one). The folder that holds a document is not shown by a process that the code starts (ADR 104): Windows is asked
    /// by the function of its shell, declared in one file and held to what it is given (a verb, the folder, and the class
    /// of the folders for a root alone, a drive or a share, no class for any other folder; neither parameters nor a
    /// working folder) by
    /// `NativeCodeRulesTests.The_native_functions_of_the_shipped_code_are_those_listed_file_by_file` and
    /// `SourceRulesTests.The_listed_file_of_the_folder_gives_the_shell_a_verb_a_class_and_the_folder_and_calls_nothing_else`.
    /// <para>
    /// 3.6, lot 12, the one addition: the engines of the local voice, two executables shipped with the application, are
    /// processes too. They are started by one file of the project of the local voice and no other, never through the
    /// shell (`UseShellExecute = false`), without a window, their arguments given one by one (`ArgumentList`, never a
    /// command line), and only after the executable passed the check of its digest against the table written in the code
    /// (`VoiceStore`); that file starts what it is given and nothing else. No script either.
    /// </para>
    /// </summary>
    [Fact]
    public void The_shipped_code_starts_no_process_but_the_browser_and_the_zip_carries_no_script()
    {
        const string browser = "src/Topogenia.Host/Startup/StartupService.cs";
        const string engines = FrameworkRulesTests.VoiceEngines;
        var starts = RepositoryFiles.ProductionCSharp()
            .SelectMany(file => File.ReadLines(file).Select((line, index) => (file, line, index)))
            .Where(item => item.line.Contains("Process.Start", StringComparison.Ordinal) || item.line.Contains("new Process(", StringComparison.Ordinal))
            .Select(item => $"{RepositoryFiles.Relative(item.file)}:{item.index + 1}")
            .ToList();
        // One line in each of the two files, and in no other.
        Assert.Equal([browser, engines], starts.Select(start => start.Split(':')[0]).Order(StringComparer.Ordinal));
        var started = SemanticSources.Production.Where(file => ShippedCodeDetectors.ProcessStarts(file).Any()).OrderBy(file => file.Path, StringComparer.Ordinal).ToList();
        Assert.Equal([browser, engines], started.Select(file => file.Path));
        Assert.Equal(["ProcessStartInfo", "Start", "UseShellExecute"],
            ShippedCodeDetectors.ProcessStarts(started[0]).Select(place => place.Split(' ')[^1]).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal));
        // The engines: no shell, no window, the three standard streams taken, the arguments one by one; neither a verb,
        // nor a command line (`Arguments`), nor another account.
        Assert.Equal(["ArgumentList", "CreateNoWindow", "Environment", "FileName", "ProcessStartInfo", "RedirectStandardError", "RedirectStandardInput",
            "RedirectStandardOutput", "Start", "UseShellExecute", "WorkingDirectory"],
            ShippedCodeDetectors.ProcessStarts(started[1]).Select(place => place.Split(' ')[^1]).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal));
        Assert.Contains("UseShellExecute = false", File.ReadAllText(Path.Combine(RepositoryFiles.Root, engines)), StringComparison.Ordinal);
        Assert.DoesNotContain("UseShellExecute = true", File.ReadAllText(Path.Combine(RepositoryFiles.Root, engines)), StringComparison.Ordinal);
        Assert.Contains("class ShellBrowserLauncher", File.ReadAllText(Path.Combine(RepositoryFiles.Root, browser)), StringComparison.Ordinal);
        Assert.Contains("Process.Start(new ProcessStartInfo(address) { UseShellExecute = true })", File.ReadAllText(Path.Combine(RepositoryFiles.Root, browser)), StringComparison.Ordinal);
        // build/package.mjs refuses a ZIP that carries a script, at each build.
        Assert.Contains("pdb|ps1|psm1|bat|cmd|vbs|wsf", Build("package.mjs"), StringComparison.Ordinal);
    }

    /// <summary>The start of a process on samples: however it is named, and whatever it is given; the process of the host read for its number is none.</summary>
    [Theory]
    [InlineData("class A { void M(string folder) => System.Diagnostics.Process.Start(\"explorer.exe\", folder); }", true)]
    [InlineData("using static System.Diagnostics.Process; class A { void M(string folder) => Start(folder); }", true)]
    [InlineData("using Runner = System.Diagnostics.Process; class A { System.Func<string, Runner?> M() => Runner.Start; }", true)]
    [InlineData("using System.Diagnostics; class A { object M(string folder) => new ProcessStartInfo(folder) { UseShellExecute = true, Verb = \"explore\" }; }", true)]
    [InlineData("using System.Diagnostics; class A { void M(Process process) => process.Start(); }", true)]
    [InlineData("class A { int M() => System.Diagnostics.Process.GetCurrentProcess().Id; }", false)]
    [InlineData("class Process { public static void Start(string folder) { } } class A { void M(string folder) => Process.Start(folder); }", false)]
    [InlineData("class A { } // Process.Start(\"explorer.exe\") in a comment", false)]
    public void A_process_started_in_any_way_is_detected(string sample, bool started) =>
        Assert.Equal(started, ShippedCodeDetectors.ProcessStarts(SemanticSources.Sample(sample, "src/Topogenia.Host/Sample.cs")).Any());

    private static readonly string[] SystemScripts = [".ps1", ".psm1", ".psd1", ".bat", ".cmd", ".vbs", ".wsf"];

    /// <summary>
    /// ADR 076: nothing of the chain of the packages looks like a malware to an antivirus or an EDR. The repository carries
    /// no script of the system (PowerShell, batch, VBScript); the scripts of build/ start their tools directly, never
    /// through a shell, and call no tool of Windows that malware borrows (archiver, hasher, downloader, script hosts); the
    /// ZIP is written and read back by the tasks of the SDK, with no task of code compiled by MSBuild.
    /// </summary>
    [Fact]
    public void The_chain_of_the_packages_carries_no_system_script_and_starts_its_tools_directly()
    {
        var scripts = RepositoryFiles.Enumerate(["build", "src", "tests", "web/src", "web/scripts", "web/e2e", "docs", "samples", ".github", ".config"], SystemScripts)
            .Concat(RepositoryFiles.Shallow(["", "web"], SystemScripts))
            .Select(RepositoryFiles.Relative);
        Assert.Empty(scripts);
        var borrowed = RepositoryFiles.Enumerate(["build"], ".mjs")
            .Where(file => System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(file),
                @"(?i)\b(powershell|pwsh|cmd\.exe|certutil|tar\.exe|bitsadmin|mshta|[wc]script|rundll32|regsvr32)\b|shell:\s*true|\bexec(File)?Sync\b|import\s*\{[^}]*\bexec\b"))
            .Select(RepositoryFiles.Relative);
        Assert.Empty(borrowed);
        var package = Build("package.mjs");
        Assert.Contains("shell: false", package, StringComparison.Ordinal);
        Assert.Contains("archiveProject, '-t:Zip'", package, StringComparison.Ordinal);
        Assert.Contains("archiveProject, '-t:Unzip'", package, StringComparison.Ordinal);
        Assert.Contains("The ZIP gives back other bytes for", package, StringComparison.Ordinal);
        var archive = Build("archive.proj");
        Assert.Contains("<ZipDirectory ", archive, StringComparison.Ordinal);
        Assert.Contains("<Unzip ", archive, StringComparison.Ordinal);
        Assert.DoesNotContain("UsingTask", archive, StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 076: what ships carries no mark that antivirus heuristics read as malware: the single file of the desktop stores
    /// its assemblies uncompressed (nothing unpacked in memory at its start), and the obfuscation of the core renames
    /// without hiding the strings nor setting the attribute against disassembly; beside each ZIP, the SHA-256 of each of
    /// its files, for the allow-list of an antivirus or an EDR.
    /// </summary>
    [Fact]
    public void What_ships_carries_no_mark_of_a_packer_and_its_files_are_listed_by_their_sha256()
    {
        Assert.Equal("false", Desktop().Element("EnableCompressionInSingleFile")?.Value);
        if (CoreSources.ArePresent)
        {
            var obfuscar = XDocument.Load(Path.Combine(RepositoryFiles.Root, "build", "core", "obfuscar.xml")).Root!.Elements("Var")
                .ToDictionary(variable => variable.Attribute("name")!.Value, variable => variable.Attribute("value")!.Value, StringComparer.Ordinal);
            Assert.Equal(("false", "false"), (obfuscar["SuppressIldasm"], obfuscar["HideStrings"]));
        }
        Assert.Contains("`${stage}.files.sha256`", Build("package.mjs"), StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 048, ADR 074: what ships carries the core from its package (signed by strong name, obfuscated), never built
    /// from its sources; build/package.mjs refuses, at each build, a package older than the sources, a publication without
    /// it, an assembly of the core on the server that is not the one of the package, and a lock file of the repository changed.
    /// </summary>
    [Fact]
    public void The_publication_carries_the_package_of_the_core_and_leaves_the_lock_files()
    {
        var script = Build("package.mjs");
        Assert.Contains("'-p:UseCorePackage=true'", script, StringComparison.Ordinal);
        Assert.Contains("'-p:NuGetLockFilePath=obj/packages.publish.lock.json'", script, StringComparison.Ordinal);
        // The core is checked before the publication.
        Assert.InRange(script.IndexOf("const locks = prepare();", StringComparison.Ordinal), 1, script.IndexOf("['publish',", StringComparison.Ordinal));
        foreach (var check in new[] { "The package of the core is older than", "The publication does not carry", "The publication carries the core built from its sources",
            "is not the one of its package", "The publication changed a lock file of the repository" })
            Assert.Contains(check, script, StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 087: each package of the core carries the licence it is delivered under and a mark only the holder makes, and
    /// is archived with the holder. The chain refuses a pack without them and gives them to the build of the domain, whose
    /// assembly carries them; build/core/licence.mjs makes the mark by an HMAC of its secret, checks it in the obfuscated
    /// assembly, archives the package, both assemblies, the map of names and the sources, keeps the key, the secret and the
    /// archive outside the repository, and starts its tools directly. The version of the package is the one of
    /// Directory.Packages.props, given to the pack, which may differ from the version of the product (3.4.1, R10). The file
    /// of the assembly declares that version, and every entry of the package is dated the release day before its SHA-256
    /// is written; the tool refuses a package that misses either (pre-audit 68, P3-09 and P2-04).
    /// </summary>
    [Fact]
    public void Each_package_of_the_core_carries_its_licence_and_its_mark_and_is_archived_outside_the_repository()
    {
        if (!CoreSources.ArePresent)
            return;
        var chain = Build(Path.Combine("core", "Topogenia.Core.csproj"));
        Assert.Contains("'$(CoreLicence)' == '' Or '$(CoreMark)' == ''", chain, StringComparison.Ordinal);
        Assert.Contains("-p:CoreLicence=$(CoreLicence)", chain, StringComparison.Ordinal);
        Assert.Contains("-p:CoreMark=$(CoreMark)", chain, StringComparison.Ordinal);
        Assert.Contains("-p:FileVersion=$(PackageVersion).0", chain, StringComparison.Ordinal);
        Assert.Contains("-p:InformationalVersion=$(PackageVersion)", chain, StringComparison.Ordinal);
        Assert.True(chain.IndexOf("build/archive-dates.mjs", StringComparison.Ordinal) is var dated and > 0
            && dated < chain.IndexOf("<GetFileHash", StringComparison.Ordinal), "The dates of the package are fixed before its SHA-256");
        var metadata = XDocument.Load(Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Domain", "Topogenia.Domain.csproj")).Descendants("AssemblyMetadata")
            .Select(item => (item.Attribute("Include")?.Value, item.Attribute("Value")?.Value));
        Assert.Equal([("Licence", "$(CoreLicence)"), ("LicenceMark", "$(CoreMark)")], metadata);
        var tool = Build(Path.Combine("core", "licence.mjs"));
        foreach (var expected in new[] { "createHmac('sha256', secret)", "shell: false", "must be kept outside the repository", "'Mapping.txt'", "licences.json",
            "does not carry its licence and its mark", "does not declare the version", "keeps dates of the machine of the build", "one number, one licensee", "NOT AUTHENTIC", "is never replaced", "`-p:PackageVersion=${version}`" })
            Assert.Contains(expected, tool, StringComparison.Ordinal);
        Assert.Contains("node build/core/licence.mjs pack", Build("package.mjs"), StringComparison.Ordinal);
    }

    /// <summary>
    /// Each ZIP carries the licences of the product, of the core (from its package) and of the components (the bundles of
    /// the interface have no banner), its readme and its SBOM, and its SHA-256 beside it: build/package.mjs checks the
    /// entries of the ZIP it wrote, at each build.
    /// </summary>
    [Fact]
    public void The_zip_carries_the_licences_and_its_sbom_and_is_checked_at_each_build()
    {
        var assembly = Build("package.mjs");
        Assert.Contains("['Desktop', 'Server', 'Store'].includes(mode)", assembly, StringComparison.Ordinal);
        Assert.Contains("`-p:PublishProfile=${profile}`", assembly, StringComparison.Ordinal);
        // Spec 5.4, ADR 073: the interface built from its sources as `npm run build` does, the notices checked against it,
        // the entry point of the signature.
        Assert.Contains("\"build\": \"tsc -b && vite build\"", File.ReadAllText(Path.Combine(RepositoryFiles.Root, "web", "package.json")), StringComparison.Ordinal);
        foreach (var step in new[] { "'typescript', 'bin', 'tsc'), '-b']", "'vite', 'bin', 'vite.js'), 'build']", "'third-party-notices.mjs'), '--check']",
            "certificate: { type: 'string' }", "run('signtool'", "assemble(published, locks",
            // Contre-visite 68, CV-P2-02: the endpoints of the static assets dated the release day, never the hour of the build.
            "withLastModified(readFileSync(endpoints, 'utf8'), releaseDay())", "keep the hour of the build" })
            Assert.Contains(step, assembly, StringComparison.Ordinal);
        foreach (var entry in new[] { "'README.txt'", "'sbom.cdx.json'", "'licenses/LICENSE.txt'", "'licenses/NOTICE.txt'", "'licenses/THIRD-PARTY-NOTICES.md'",
            "'licenses/CORE-LICENSE.md'", "'licenses/Inter-OFL-1.1.md'", "'licenses/Lucide-ISC.txt'" })
            Assert.Contains(entry, assembly, StringComparison.Ordinal);
        // ADR 139 (point 3), task 3.4 r1: the licence of a font served reduced is copied from the file of its package that holds the
        // licence of the font (LICENSE_FONT, not the LICENSE of the wrapper, MIT), checked to be the OFL, and required in every
        // package; one row of a table per font, so that a second reduced font has its own file.
        foreach (var step in new[] { "{ id: '@expo-google-fonts/noto-sans-jp', source: 'LICENSE_FONT', file: 'NotoSansJP-OFL-1.1.txt' }",
            "REDUCED_FONT_LICENCES.map(({ file }) => `licenses/${file}`)", "includes('SIL OPEN FONT LICENSE')" })
            Assert.Contains(step, assembly, StringComparison.Ordinal);
        foreach (var step in new[] { "join(core, 'LICENSE.md')", "'build', 'sbom.mjs'", "The ZIP lacks", "The ZIP carries", "createHash('sha256')", "`${file}.sha256`" })
            Assert.Contains(step, assembly, StringComparison.Ordinal);
        Assert.Contains("helpPagesOf(join(root, 'web'))", assembly, StringComparison.Ordinal); // ADR 159: the help of each language, required in the ZIP and in the MSIX package.
        foreach (var (start, end) in new[] { ("function zip(", "function msix("), ("function msix(", "function sign(") }) Assert.Contains("lackingHelpPages(names, HELP_PAGES)", assembly[assembly.IndexOf(start, StringComparison.Ordinal)..assembly.IndexOf(end, StringComparison.Ordinal)], StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 088: the MSIX package of the Store is the publication of the desktop mode with its manifest, its logos and their
    /// index. The manifest keeps the identity reserved in Partner Center as it is, declares a desktop application in full
    /// trust and no other capability, and the product and the version as tokens; build/package.mjs writes the package by
    /// makeappx, unpacks it again and checks it, and signs it only when a certificate is given.
    /// </summary>
    [Fact]
    public void The_package_of_the_store_keeps_its_reserved_identity_and_asks_full_trust_only()
    {
        var manifest = XDocument.Load(Path.Combine(RepositoryFiles.Root, "build", "store", "AppxManifest.xml")).Root!;
        XNamespace foundation = "http://schemas.microsoft.com/appx/manifest/foundation/windows10";
        var identity = manifest.Element(foundation + "Identity")!;
        Assert.Equal(("PeterBarcauti." + Topogenia.Application.ProductIdentity.Name, "CN=2AA7CE71-2550-41D9-812A-A5E5AC8EC7CA", "{{VERSION}}", "x64"),
            (identity.Attribute("Name")?.Value, identity.Attribute("Publisher")?.Value, identity.Attribute("Version")?.Value, identity.Attribute("ProcessorArchitecture")?.Value));
        Assert.Equal("Peter Barcauti", manifest.Element(foundation + "Properties")!.Element(foundation + "PublisherDisplayName")?.Value);
        var application = manifest.Descendants(foundation + "Application").Single();
        Assert.Equal(("{{PRODUCT}}.exe", "Windows.FullTrustApplication"), (application.Attribute("Executable")?.Value, application.Attribute("EntryPoint")?.Value));
        Assert.Equal(["runFullTrust"], manifest.Element(foundation + "Capabilities")!.Elements().Select(capability => capability.Attribute("Name")!.Value));
        Assert.Equal(["en-US", "fr-FR", "ja-JP"], manifest.Element(foundation + "Resources")!.Elements().Select(resource => resource.Attribute("Language")!.Value));
        var assembly = Build("package.mjs");
        foreach (var step in new[] { "const profile = mode === 'Store' ? 'Desktop' : mode;", "kitTool('makepri.exe')", "kitTool('makeappx.exe')", "['unpack', '/p', file",
            "The MSIX package gives back other bytes for", "The MSIX package lacks", "if (signing.certificate) sign(file);", "`${version}.0`" })
            Assert.Contains(step, assembly, StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 088: makepri names a logo by its path from the folder it indexes. The index starts at the root of a folder of the
    /// logos alone, so that each name of the manifest (Assets\...) is a resource of resources.pri, else Windows shows its
    /// default icon in the Start menu and the search; build/package.mjs looks for each one in a dump of the index.
    /// </summary>
    [Fact]
    public void The_index_of_the_store_package_names_each_logo_of_its_manifest()
    {
        var index = XDocument.Load(Path.Combine(RepositoryFiles.Root, "build", "store", "priconfig.xml")).Root!.Element("index")!;
        Assert.Equal(("\\", "\\"), (index.Attribute("root")?.Value, index.Attribute("startIndexAt")?.Value));
        var assembly = Build("package.mjs");
        foreach (var step in new[] { "['new', '/pr', logos,", "checkLogos(index, manifest,", "['dump', '/if', index,", "The index of the MSIX package does not name" })
            Assert.Contains(step, assembly, StringComparison.Ordinal);
    }

    /// <summary>
    /// ADR 088: the executable carries its own manifest, aware of the scale of each screen (PerMonitorV2, a warning of the
    /// Windows App Certification Kit without it) and run with the rights of the person who starts it, never more.
    /// </summary>
    [Fact]
    public void The_executable_is_aware_of_the_scale_of_each_screen_and_asks_no_more_rights()
    {
        var host = Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host");
        Assert.Equal("app.manifest", XDocument.Load(Path.Combine(host, "Topogenia.Host.csproj")).Root!.Elements("PropertyGroup").Elements("ApplicationManifest").Single().Value);
        var manifest = XDocument.Load(Path.Combine(host, "app.manifest")).Root!;
        XNamespace settings = "http://schemas.microsoft.com/SMI/2016/WindowsSettings";
        XNamespace security = "urn:schemas-microsoft-com:asm.v3";
        Assert.Equal("PerMonitorV2", manifest.Descendants(settings + "dpiAwareness").Single().Value);
        Assert.Equal(("asInvoker", "false"), manifest.Descendants(security + "requestedExecutionLevel").Select(level => (level.Attribute("level")?.Value, level.Attribute("uiAccess")?.Value)).Single());
    }

    /// <summary>Spec 6.2: the server mode depends on the Hosting Bundle of .NET 10 and ships the web.config of IIS, its example of settings and its guide.</summary>
    [Fact]
    public void The_server_publication_depends_on_the_framework_and_ships_its_web_config_its_settings_and_its_guide()
    {
        var profile = XDocument.Load(Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host", "Properties", "PublishProfiles", "Server.pubxml")).Root!.Element("PropertyGroup")!;
        Assert.Equal(("false", "false", "win-x64"), (profile.Element("SelfContained")?.Value, profile.Element("PublishSingleFile")?.Value, profile.Element("RuntimeIdentifier")?.Value));
        var assembly = Build("package.mjs");
        foreach (var source in new[] { "copyTemplate('build/server/appsettings.Production.example.json'", "join(root, 'docs', 'exploitation-serveur.md')",
            "copyTemplate('build/server/server-readme.txt'", "'web.config', 'appsettings.Production.example.json', 'exploitation-serveur.md'" })
            Assert.Contains(source, assembly, StringComparison.Ordinal);
    }

    /// <summary>IIS takes the largest request of the host (a package, ExchangeApi.PackageLimit, and 1 MiB of envelope) and names no server.</summary>
    [Fact]
    public void The_web_config_of_iis_takes_a_package_of_120_mib_and_names_no_server()
    {
        var config = XDocument.Load(Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host", "web.config"));
        var filtering = config.Descendants("requestFiltering").Single();
        Assert.Equal("true", filtering.Attribute("removeServerHeader")?.Value);
        Assert.Equal((Topogenia.Host.Api.Exchange.ExchangeApi.PackageLimit + 1024 * 1024).ToString(System.Globalization.CultureInfo.InvariantCulture),
            filtering.Element("requestLimits")?.Attribute("maxAllowedContentLength")?.Value);
        Assert.Equal("X-Powered-By", config.Descendants("customHeaders").Single().Element("remove")?.Attribute("name")?.Value);
    }

    /// <summary>
    /// One location, the whole site: the publication adds the module of ASP.NET Core to the first one, and IIS answers 404 to
    /// the routes under the path of a second one (seen behind IIS Express, 3.6, lot 13, m-Z3-2). None is needed for the streams
    /// of the assistant: each of them turns the buffer of the reply off, which turns the compression of IIS off with it.
    /// </summary>
    [Fact]
    public void The_web_config_of_iis_has_one_location_and_each_stream_turns_its_buffer_off()
    {
        var location = Assert.Single(XDocument.Load(Path.Combine(RepositoryFiles.Root, "src", "Topogenia.Host", "web.config")).Descendants("location"));
        Assert.Equal(".", location.Attribute("path")?.Value);
        var streams = RepositoryFiles.Enumerate(["src/Topogenia.Host"], ".cs").Where(file => File.ReadAllText(file).Contains("StreamType + \"; charset=utf-8\"", StringComparison.Ordinal)).ToList();
        Assert.Equal(["AssistantPanelApi.cs", "AssistantTranslationApi.cs"], streams.Select(file => Path.GetFileName(file)).Order(StringComparer.Ordinal));
        Assert.All(streams, file => Assert.Contains("Get<IHttpResponseBodyFeature>()?.DisableBuffering();", File.ReadAllText(file), StringComparison.Ordinal));
    }
}
