// ApplicationRoleRefusalTests.cs
// The proof that the host started as the application role holds the rights of that role and no other (3.6, lot 13, E-2): what the role is refused is refused on the connections of a request, and accepted from the owner of the base.

extern alias PersistenceTests;

using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Domain.Model;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence;
using Topogenia.Persistence.Errors;
using Topogenia.Persistence.Tests.Infrastructure;
using ImpersonatedConnections = PersistenceTests::Topogenia.Persistence.Tests.Infrastructure.ImpersonatedConnections;

namespace Topogenia.Host.Tests.Server;

/// <summary>
/// SQL Server only: the roles exist in the server mode alone (ADR 032). Without this proof, the journeys played as the
/// role would stay green the day the host opens its connections as the owner again.
/// </summary>
[Trait(SqlServerOnly.Trait, SqlServerOnly.MigrationChain)]
public sealed class ApplicationRoleRefusalTests
{
    private const int PermissionDenied = 229;

    /// <summary>
    /// Sends, on the context of the first unit of work, before it begins, an update of a history and the reading of a
    /// report view, both refused to the role; keeps the number of each refusal of the server.
    /// </summary>
    private sealed class Trespass(EngineDialect engine) : EngineDialect
    {
        private int sent;

        public List<int> Refusals { get; } = [];

        public bool Sent => Volatile.Read(ref sent) == 2;

        public override async Task<StoreTransaction> BeginWriteAsync(AppDbContext context, CancellationToken cancellationToken)
        {
            if (Interlocked.CompareExchange(ref sent, 1, 0) == 0)
            {
                await TryAsync(() => context.Set<StepSheetVersionTranslation>().ExecuteUpdateAsync(row => row.SetProperty(line => line.Text, line => line.Text), cancellationToken));
                await context.Database.OpenConnectionAsync(cancellationToken);
                await TryAsync(() => ImpersonatedConnections.ReadReportAsync(context.Database.GetDbConnection(), "project", cancellationToken));
                await context.Database.CloseConnectionAsync();
                Volatile.Write(ref sent, 2);
            }
            return await engine.BeginWriteAsync(context, cancellationToken);
        }

        public override Task<StoreTransaction> BeginReadAsync(AppDbContext context, CancellationToken cancellationToken) => engine.BeginReadAsync(context, cancellationToken);

        protected override StoreError? ClassifyOwn(Exception exception, IModel model) => engine.Classify(exception, model);

        private async Task TryAsync(Func<Task> statement)
        {
            try
            {
                await statement();
            }
            catch (SqlException refusal)
            {
                Refusals.Add(refusal.Number);
            }
        }
    }

    /// <summary>The refusals met by the first request that writes, which goes through all the same.</summary>
    private static async Task<List<int>> RefusalsAsync(Func<Action<IServiceCollection>, Task<ApiHost>> start)
    {
        Trespass? trespass = null;
        await using var host = await start(services =>
        {
            var engine = services.Last(service => service.ServiceType == typeof(EngineDialect));
            services.RemoveAll<EngineDialect>();
            services.AddSingleton<EngineDialect>(provider => trespass = new Trespass(Real(engine, provider)));
        });
        await ApiProject.CreateAsync(host);
        Assert.True(trespass!.Sent);
        return trespass.Refusals;
    }

    /// <summary>The dialect the product registered, whichever way it did.</summary>
    private static EngineDialect Real(ServiceDescriptor registered, IServiceProvider provider) =>
        (EngineDialect)(registered.ImplementationInstance ?? registered.ImplementationFactory?.Invoke(provider)
            ?? ActivatorUtilities.CreateInstance(provider, registered.ImplementationType!));

    [Fact]
    public async Task The_host_of_the_role_is_refused_what_the_role_is_and_the_one_of_the_owner_is_not()
    {
        Assert.Equal([PermissionDenied, PermissionDenied], await RefusalsAsync(ApiHost.StartAsApplicationRoleAsync));
        Assert.Empty(await RefusalsAsync(changes => ApiHost.StartAsync(EngineKind.SqlServer, changes)));
    }
}
