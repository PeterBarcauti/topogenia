// DesktopServices.cs
// The parts of the desktop mode: listening on 127.0.0.1 for the account of the process, session, data file, backups, start, browser (spec 5.2, 6.1).

using System.Net;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Topogenia.Application.Ports;
using Topogenia.Host.Composition;
using Topogenia.Host.Logging;
using Topogenia.Host.Security;
using Topogenia.Host.Startup;
using Topogenia.Host.Users;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.Sqlite.Backup;
using Topogenia.Persistence.Sqlite.Files;

namespace Topogenia.Host.Desktop;

/// <summary>
/// Registers the desktop mode: the server listens on `127.0.0.1` only, in IPv4, never on all the addresses (spec 5.2), on
/// the port of the configuration or a free one, and names itself in no `Server` header; it keeps only the connections of
/// the processes of its own account (<see cref="DesktopConnectionGuard"/>, ADR 075); the session cookie authenticates the
/// account of the process, administrator of its file; the logs go to the `logs` folder of the product (ADR 021); the
/// data file of the folder of the product is opened by the SQLite engine, backed up by the online backup of SQLite, and
/// opened at the start by <see cref="DesktopDatabase"/>; the browser is opened once the server listens; without a console,
/// an icon near the clock opens and quits the application (<see cref="DesktopTrayService"/>, F-69), after the writes that
/// the pages declare waiting (<see cref="DesktopWrites"/>, ADR 115); the folder of a
/// document is shown on demand by the shell (<see cref="IFolderOpener"/>, ADR 104), which the server mode never registers.
/// </summary>
public static class DesktopServices
{
    public static void AddDesktop(this WebApplicationBuilder builder, DesktopOptions options)
    {
        ArgumentNullException.ThrowIfNull(builder);
        ArgumentNullException.ThrowIfNull(options);
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            // Spec 5.2: the loopback only. A `Kestrel` section of the configuration (`Kestrel:Endpoints`) would add an
            // address of its own, on the network as well: an empty configuration replaces it.
            kestrel.Configure(new ConfigurationBuilder().Build(), reloadOnChange: false);
            // No header names the server (ASVS V14.3.3), as the web.config of the server mode does under IIS.
            kestrel.AddServerHeader = false;
            // ADR 075: a connection whose client process runs under another account is closed before a byte is read.
            // ADR 089: the port configured, else the one of the account and its data file, the same at each start.
            var port = DesktopPort.Of(options, DesktopPaths.Of(options).DataFile, DesktopPort.AccountOfProcess());
            kestrel.Listen(IPAddress.Loopback, port,
                listen => listen.Use(next => listen.ApplicationServices.GetRequiredService<DesktopConnectionGuard>().Use(next)));
        });
        builder.Logging.AddDailyLogFile(DesktopPaths.Of(options).LogsFolder);
        var services = builder.Services;
        services.AddSingleton(provider => DesktopPaths.Of(provider.GetRequiredService<IOptions<ProductOptions>>().Value.Desktop));
        services.AddSingleton(_ => DataFileEnvironment.Current());
        services.AddSingleton(provider => new SqliteEngine(provider.GetRequiredService<DesktopPaths>().ConnectionString));
        services.AddSingleton<DatabaseEngine>(provider => provider.GetRequiredService<SqliteEngine>());
        services.AddSingleton<IBackupService>(provider => new SqliteBackupService(provider.GetRequiredService<SqliteEngine>(),
            provider.GetRequiredService<DesktopPaths>().BackupsFolder, provider.GetRequiredService<IClock>(), provider.GetRequiredService<DataFileEnvironment>()));
        services.AddSingleton<DesktopDatabase>();
        services.AddSingleton<DesktopInstance>();
        services.AddSingleton<DesktopRecovery>();
        services.AddSingleton<DesktopSession>();
        services.AddSingleton<DesktopAddress>();
        services.AddSingleton<IRequestAuthority>(provider => provider.GetRequiredService<DesktopAddress>());
        services.AddSingleton<IProcessAccount, ProcessAccount>();
        // A test may give its own owners of the connections before (TryAdd).
        services.TryAddSingleton<IConnectionOwners, WindowsConnectionOwners>();
        services.AddSingleton<DesktopConnectionGuard>();
        services.AddSingleton<IAdministrators, DesktopAdministrators>();
        services.AddSingleton<IUserDirectory, EmptyDirectory>();
        // A test may give its own browser before (TryAdd).
        services.TryAddSingleton<IBrowserLauncher, ShellBrowserLauncher>();
        // « Open the folder » of a document (ADR 104), the desktop mode only: a test may give its own shell, its own look
        // at the disk and its own bound before (TryAdd), so that none opens a real Explorer.
        services.TryAddSingleton<IFolderDisk, WindowsFolderDisk>();
        services.TryAddSingleton<IFolderShell, ShellFolderOpener>();
        services.TryAddSingleton(FolderOpeningOptions.Default);
        services.AddSingleton<IFolderOpener, CheckedFolderOpener>();
        // The voice of a sentence of the presentation (3.5, lot 13, ADR 133), the desktop mode only: its bound, and the
        // synthesis of Windows from the version that reads at a pace (1709); a test may give its own before (TryAdd). The
        // server mode registers neither: its route answers VOIX_INDISPONIBLE.
        services.TryAddSingleton(_ => new Speech.SpeechGate(Speech.SpeechGate.DefaultBound));
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 16299))
            services.TryAddSingleton<Speech.ISpeechSynthesis, Speech.WindowsSpeechSynthesis>();
        // The local voices (3.6, lot 12), the desktop mode only: the engines shipped with the application and the packs of
        // voices, both checked against the table of digests written in the code before anything is started; nothing is
        // made nor read at the start. A test may give its own places, table and engines before (TryAdd).
        services.TryAddSingleton(provider => Speech.LocalSpeechOptions.Of(provider.GetRequiredService<DesktopPaths>()));
        services.TryAddSingleton(LocalVoice.VoiceFileTable.Official);
        services.TryAddSingleton<LocalVoice.IEngineProcesses, LocalVoice.WindowsEngineProcesses>();
        services.AddSingleton<Speech.LocalSpeech>();
        // The voices of the video alone (3.6, lot 12, A3): the optional pack VOICEVOX Nemo, read by the library of VOICEVOX of
        // the product, both checked against their own table; nothing is loaded at the start. A test may give its places before.
        services.TryAddSingleton(provider => Speech.VideoSpeechOptions.Of(provider.GetRequiredService<DesktopPaths>()));
        services.AddSingleton<Speech.VideoSpeech>();
        services.AddHostedService<DesktopLaunchService>();
        services.AddHostedService<DesktopReopenService>();
        // ADR 115: the tabs that still have writes to send, which « Quit » by the icon waits for.
        services.AddSingleton<DesktopWrites>();
        // F-69: without a console, the icon near the clock (nothing otherwise).
        services.AddSingleton<DesktopTrayService>();
        services.AddHostedService(provider => provider.GetRequiredService<DesktopTrayService>());
        // Spec 6.1: nothing written outside the folder of the product; the keys that ASP.NET Core may create are kept there,
        // protected for the account of the user.
        var protection = services.AddDataProtection().SetApplicationName(Application.ProductIdentity.Name)
            .PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(DesktopPaths.Of(options).Folder, "keys")));
        if (OperatingSystem.IsWindows())
            protection.ProtectKeysWithDpapi();
        services.AddAuthentication(DesktopAuthenticationHandler.Name)
            .AddScheme<AuthenticationSchemeOptions, DesktopAuthenticationHandler>(DesktopAuthenticationHandler.Name, null);
    }
}
