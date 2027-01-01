// ApiHost.cs
// The host started in memory on a migrated test database, SQLite or SQL Server, and its clients, one per login.

extern alias PersistenceTests;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Composition;
using Topogenia.Host.Desktop;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Writing;
using ImpersonatedConnections = PersistenceTests::Topogenia.Persistence.Tests.Infrastructure.ImpersonatedConnections;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The whole host (composition, middlewares, routes) on a base of its own migrated by the code under test, with the
/// authentication of the tests in place of the one of the mode (AR-17): the SQLite base in desktop mode (its checks of
/// `Host`, `Origin` and `Sec-Fetch-Site`, its start, its backups), the SQL Server base in server mode (HTTPS, its allowed
/// host, If-Match required). The configuration names two administrators (<see cref="Logins.Admin"/>, and
/// <see cref="Logins.Owner"/> who creates the projects that the administrator must not be a member of) and the languages
/// French and English, French by default. Each test creates its own project: the tests of a class share the base. In
/// desktop mode the shell of « Open the folder » is a recorder (<see cref="Folders"/>, ADR 104).
/// </summary>
public sealed class ApiHost : IAsyncDisposable
{
    private readonly TestDatabase database;
    private readonly WebApplicationFactory<Program> factory;

    private ApiHost(TestDatabase database, WebApplicationFactory<Program> factory, FolderRecorder folders, RouteRecorder routes)
    {
        this.database = database;
        this.factory = factory;
        Folders = folders;
        Routes = routes;
    }

    /// <summary>
    /// The routes this host reached, request by request, as its routing chose them: what a test that names the route it
    /// plays compares its name with. The variants of the host record here too.
    /// </summary>
    public RouteRecorder Routes { get; }

    /// <summary>
    /// The shell of « Open the folder » in desktop mode (ADR 104): the folders the host was asked to show, none of them
    /// opened. The server mode registers no shell: its recorder stays empty.
    /// </summary>
    public FolderRecorder Folders { get; }

    public EngineKind Kind => database.Kind;

    /// <summary>
    /// Starts the host of an engine. <paramref name="changes"/>, when given, changes its services once those of the tests
    /// are in place, for a host that one test keeps to itself: a look at the disk that records, in the place of the one
    /// of the desktop mode (ADR 104). The shell stays the recorder of <see cref="Folders"/>.
    /// </summary>
    public static async Task<ApiHost> StartAsync(EngineKind kind, Action<IServiceCollection>? changes = null) =>
        StartOn(await TestDatabase.MigratedAsync(kind), changes);

    /// <summary>
    /// Starts the host of the server mode with the rights of the application role alone, as in operation (ADR 032; 3.6, lot
    /// 13, E-2): the base is migrated beforehand by its owner, as `--migrate` does, then the check of the start and the
    /// session of each request open their connections as a user without login, member of that role. The other hosts of the
    /// tests run as the owner of their base, whom no right is refused. The health alone keeps the account of the tests: it
    /// opens a connection and reads nothing. A variant that replaces the session gives this up.
    /// </summary>
    public static async Task<ApiHost> StartAsApplicationRoleAsync(Action<IServiceCollection>? changes = null)
    {
        var database = await TestDatabase.MigratedAsync(EngineKind.SqlServer);
        ImpersonatedConnections application;
        await using (var owner = database.Context())
            application = await ImpersonatedConnections.MemberOfAsync(owner, SqlServerAccess.ApplicationRole, "host_application");
        return StartOn(database, services =>
        {
            services.RemoveAll<StoreSession>();
            services.AddScoped(provider =>
                new StoreSession(provider.GetRequiredService<DatabaseEngine>(), provider.GetRequiredService<EngineDialect>(), null, application));
            services.RemoveAll<ISchemaMigrations>();
            services.AddSingleton<ISchemaMigrations>(provider =>
                new SchemaMigrations(provider.GetRequiredService<DatabaseEngine>(), provider.GetRequiredService<IClock>(), application));
            changes?.Invoke(services);
        });
    }

    /// <summary>
    /// The host as it runs in operation: with the rights of the application role in server mode
    /// (<see cref="StartAsApplicationRoleAsync"/>), on the data file of the person in desktop mode, which has no role.
    /// </summary>
    public static Task<ApiHost> StartInOperationAsync(EngineKind kind, Action<IServiceCollection>? changes = null) =>
        kind == EngineKind.SqlServer ? StartAsApplicationRoleAsync(changes) : StartAsync(kind, changes);

    private static ApiHost StartOn(TestDatabase database, Action<IServiceCollection>? changes)
    {
        var kind = database.Kind;
        var section = ProductOptions.Section;
        var folders = new FolderRecorder();
        var routes = new RouteRecorder();
        var speech = new List<ServiceDescriptor>();
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production");
            if (kind == EngineKind.Sqlite)
            {
                builder.UseSetting($"{section}:Mode", nameof(HostMode.Desktop));
                builder.UseSetting($"{section}:Desktop:Folder", Path.GetDirectoryName(database.Name));
                builder.UseSetting($"{section}:Desktop:DataFile", database.Name);
                builder.UseSetting($"{section}:Desktop:Port", DesktopPort.ToString(System.Globalization.CultureInfo.InvariantCulture));
                builder.UseSetting($"{section}:Desktop:OpenBrowser", "false");
            }
            else
            {
                builder.UseSetting($"{section}:Mode", nameof(HostMode.Server));
                builder.UseSetting($"{section}:Database:Provider", nameof(DatabaseKind.SqlServer));
                builder.UseSetting($"{section}:Database:ConnectionString", database.ConnectionString);
                builder.UseSetting($"{section}:Server:AllowedHosts:0", ServerHost);
                builder.UseSetting($"{section}:Server:LogsFolder", Path.Combine(Path.GetTempPath(), $"{TestDatabase.FolderPrefix}{Environment.ProcessId}-logs"));
                builder.UseSetting($"{section}:Server:KeysFolder", Path.Combine(Path.GetTempPath(), $"{TestDatabase.FolderPrefix}{Environment.ProcessId}-keys"));
            }
            builder.UseSetting($"{section}:Administrators:0", Logins.Admin);
            builder.UseSetting($"{section}:Administrators:1", Logins.Owner);
            builder.ConfigureTestServices(services =>
            {
                services.AddAuthentication(TestAuthentication.Name)
                    .AddScheme<AuthenticationSchemeOptions, TestAuthentication>(TestAuthentication.Name, null);
                // The connectors of the assistant answer in memory: no test of the host reaches a real model (spec 3.0 section 8).
                services.RemoveAll<IAssistantConnector>();
                services.AddSingleton<IAssistantConnector>(new TestConnector(AssistantConnector.Anthropic));
                services.AddSingleton<IAssistantConnector>(new TestConnector(AssistantConnector.Bedrock));
                // No test of the host reaches the voices of the machine (3.5, lot 13, ADR 133): what the product registered
                // is kept for the test of its registration, then removed; a test gives its own synthesis.
                if (speech.Count == 0)
                    speech.AddRange(services.Where(service => service.ServiceType == typeof(Topogenia.Host.Speech.ISpeechSynthesis)));
                services.RemoveAll<Topogenia.Host.Speech.ISpeechSynthesis>();
                // The route that each request reaches is kept as the routing of the host chose it, before any of its middlewares.
                services.AddSingleton<IStartupFilter>(routes);
                if (kind == EngineKind.Sqlite)
                {
                    // No test opens a real Explorer (ADR 104): the shell records, and the look at the disk of the tests is
                    // given a bound that no loaded machine reaches.
                    services.RemoveAll<IFolderShell>();
                    services.AddSingleton<IFolderShell>(folders);
                    services.RemoveAll<FolderOpeningOptions>();
                    services.AddSingleton(new FolderOpeningOptions(TimeSpan.FromMinutes(5)));
                }
                // The Negotiate scheme of the server mode reads the connection that Kestrel gives and the server in memory
                // does not: it stays registered, run by the authentication of the tests (AR-17). The real Negotiate runs on
                // Kestrel in `Server/ServerRunTests`.
                services.PostConfigure<AuthenticationOptions>(options =>
                {
                    if (options.SchemeMap.TryGetValue(NegotiateDefaults.AuthenticationScheme, out var negotiate))
                        negotiate.HandlerType = typeof(TestAuthentication);
                });
                changes?.Invoke(services);
            });
        });
        factory.ClientOptions.BaseAddress = kind == EngineKind.Sqlite ? new Uri($"http://127.0.0.1:{DesktopPort}") : new Uri($"https://{ServerHost}");
        return new ApiHost(database, factory, folders, routes) { ProductSpeech = speech };
    }

    /// <summary>
    /// The registrations of the synthesis of the voices that the product made, read before the tests remove them, once the
    /// host is built (3.5, lot 13, ADR 133): the synthesis of Windows in desktop mode, none in server mode.
    /// </summary>
    public IReadOnlyList<ServiceDescriptor> ProductSpeech { get; private init; } = [];

    /// <summary>The port of the desktop mode in the tests: the address of the clients, so that `Host` is `127.0.0.1:port`.</summary>
    public const int DesktopPort = 5170;

    /// <summary>The name of the server mode in the tests, its only allowed host: the clients call it in HTTPS (spec 5.3).</summary>
    public const string ServerHost = "topogenia.test";

    /// <summary>
    /// How long one call of a test is given, in place of the hundred seconds a client gives by itself: a call runs many
    /// statements, each given the two minutes of the test bases, and may hold a wait (<see cref="ReadRace.Patience"/>);
    /// under the whole suite on a loaded machine it ended before any of them was slow. It bounds a call that never
    /// answers: a call that answers is not slowed.
    /// </summary>
    public static readonly TimeSpan CallTimeout = TimeSpan.FromMinutes(5);

    /// <summary>
    /// The client, given <see cref="CallTimeout"/> for each of its calls: every client that calls a host goes through here,
    /// those of the factories below and those a test makes by itself (a real server, a raw client of the test server).
    /// </summary>
    public static HttpClient Patient(HttpClient client)
    {
        client.Timeout = CallTimeout;
        return client;
    }

    /// <summary>A client authenticated as <paramref name="login"/>, or anonymous when it is null.</summary>
    public ApiClient As(string? login)
    {
        var client = Patient(factory.CreateClient());
        if (login is not null)
            client.DefaultRequestHeaders.Add(TestAuthentication.Header, login);
        return new ApiClient(client);
    }

    /// <summary>
    /// A client of <paramref name="login"/> that sends each body as it is given, straight to the server in memory: the
    /// clients of <see cref="As"/> pass through the redirect handler of the factory, which buffers a body to send it
    /// again and so always announces its length; this one sends a body of unknown length in chunks, without length.
    /// </summary>
    public ApiClient Unbuffered(string login)
    {
        var client = Patient(new HttpClient(factory.Server.CreateHandler()) { BaseAddress = factory.ClientOptions.BaseAddress });
        client.DefaultRequestHeaders.Add(TestAuthentication.Header, login);
        return new ApiClient(client);
    }

    /// <summary>
    /// Runs <paramref name="work"/> with a client of <paramref name="login"/> on a variant of the host whose services are
    /// changed (a failing adapter), on the same base; the variant is stopped afterwards.
    /// </summary>
    public async Task WithServicesAsync(Action<IServiceCollection> services, string login, Func<ApiClient, Task> work)
    {
        ArgumentNullException.ThrowIfNull(work);
        await using var variant = VariantOf(services);
        var client = Patient(variant.CreateClient());
        client.DefaultRequestHeaders.Add(TestAuthentication.Header, login);
        using var api = new ApiClient(client);
        await work(api);
    }

    /// <summary>
    /// Runs <paramref name="work"/> on a variant of the host whose services are changed, on the same base, with the
    /// clients of the variant (<paramref name="work"/> gets a maker of clients by login, anonymous for null, which it
    /// disposes); the variant is stopped afterwards.
    /// </summary>
    public async Task WithVariantAsync(Action<IServiceCollection> services, Func<Func<string?, ApiClient>, Task> work)
    {
        ArgumentNullException.ThrowIfNull(work);
        await using var variant = VariantOf(services);
        await work(login =>
        {
            var client = Patient(variant.CreateClient());
            if (login is not null)
                client.DefaultRequestHeaders.Add(TestAuthentication.Header, login);
            return new ApiClient(client);
        });
    }

    /// <summary>
    /// Runs <paramref name="work"/> on a variant of the host whose services are changed, with the clients of
    /// <see cref="Unbuffered"/> made on the variant (<paramref name="work"/> gets a maker of clients by login, which it
    /// disposes): a body sent as it is given, so that a test counts what the variant read of it.
    /// </summary>
    public async Task WithUnbufferedVariantAsync(Action<IServiceCollection> services, Func<Func<string, ApiClient>, Task> work)
    {
        ArgumentNullException.ThrowIfNull(work);
        await using var variant = VariantOf(services);
        await work(login =>
        {
            var client = Patient(new HttpClient(variant.Server.CreateHandler()) { BaseAddress = factory.ClientOptions.BaseAddress });
            client.DefaultRequestHeaders.Add(TestAuthentication.Header, login);
            return new ApiClient(client);
        });
    }

    /// <summary>
    /// A second host on the same base, with <paramref name="services"/> changed. In desktop mode the named lock of the data
    /// file (<see cref="DesktopInstance"/>), held by the first host, would refuse its start (INSTANCE_DEJA_LANCEE): the
    /// variant takes the lock of another name, the two hosts of one test sharing the file as one application would.
    /// </summary>
    private WebApplicationFactory<Program> VariantOf(Action<IServiceCollection> services) =>
        factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(all =>
        {
            if (Kind == EngineKind.Sqlite)
            {
                all.AddSingleton(provider =>
                {
                    var paths = provider.GetRequiredService<DesktopPaths>();
                    return new DesktopInstance(paths with { DataFile = $"{paths.DataFile}.variant" });
                });
            }
            services(all);
        }));

    /// <summary>The services of the host, for what a test must read without a route.</summary>
    public IServiceProvider Services => factory.Services;

    public async ValueTask DisposeAsync()
    {
        await factory.DisposeAsync();
        await database.DisposeAsync();
    }
}

/// <summary>
/// The logins of the tests: the administrators of the configuration, the members of a project of <see cref="ApiProject"/>,
/// a stranger. <see cref="Owner"/> is a second administrator, used only to create the projects of which
/// <see cref="Admin"/> is no member.
/// </summary>
public static class Logins
{
    public const string Admin = @"TEST\admin";
    public const string Owner = @"TEST\olga";
    public const string Facilitator = @"TEST\anne";
    public const string Contributor = @"TEST\paul";
    public const string Reader = @"TEST\lea";
    public const string Stranger = @"TEST\marc";
}

/// <summary>One host per engine, started at its first use and shared by the tests of a class.</summary>
public class ApiHosts : IAsyncDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly Dictionary<EngineKind, ApiHost> hosts = [];

    public async Task<ApiHost> OfAsync(EngineKind kind)
    {
        await gate.WaitAsync(TestContext.Current.CancellationToken);
        try
        {
            if (!hosts.TryGetValue(kind, out var host))
                hosts[kind] = host = await StartAsync(kind);
            return host;
        }
        finally
        {
            gate.Release();
        }
    }

    protected virtual Task<ApiHost> StartAsync(EngineKind kind) => ApiHost.StartAsync(kind);

    public async ValueTask DisposeAsync()
    {
        foreach (var host in hosts.Values)
            await host.DisposeAsync();
        gate.Dispose();
        GC.SuppressFinalize(this);
    }
}

/// <summary>The same with the rights the host holds in operation (<see cref="ApiHost.StartInOperationAsync"/>).</summary>
public sealed class OperationHosts : ApiHosts
{
    protected override Task<ApiHost> StartAsync(EngineKind kind) => ApiHost.StartInOperationAsync(kind);
}

