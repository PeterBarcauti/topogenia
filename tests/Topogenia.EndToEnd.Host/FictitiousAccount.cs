// FictitiousAccount.cs
// The services of a run of the journeys, replaced once the host declared them all: the connectors of the assistant by fakes, the shell of « Open the folder » by a recorder, and the login given to the desktop mode in the place of the Windows account of the process.

using System.Security.Claims;
using System.Security.Principal;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Host.Desktop;

namespace Topogenia.EndToEnd;

/// <summary>
/// A second account in the server mode of the journeys (3.7): Negotiate gives every browser of the run the account of the
/// process, so a browser that sends the header <see cref="Header"/> with a login <c>DOMAIN\account</c> is signed in under
/// that login instead, once Negotiate has named the real one. Declared by the launcher of the journeys only: the product
/// has no such header.
/// </summary>
public sealed class JourneyLogin(IHttpContextAccessor accessor) : IClaimsTransformation
{
    public const string Header = "X-E2E-Login";

    public Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        ArgumentNullException.ThrowIfNull(principal);
        var asked = accessor.HttpContext?.Request.Headers[Header].ToString();
        if (principal.Identity is not { IsAuthenticated: true } || string.IsNullOrWhiteSpace(asked) || asked.Split('\\').Length != 2)
            return Task.FromResult(principal);
        return Task.FromResult(new ClaimsPrincipal(new GenericIdentity(asked, "Journey")));
    }
}

/// <summary>The account of the process as the desktop mode reads it, here a login given by <c>--account</c>.</summary>
public sealed class FictitiousAccount(string login) : IProcessAccount
{
    public string Login { get; } = login;
}

/// <summary>
/// Builds the services of the host once all of them are declared: the host declares its connectors and its own account
/// in <c>AddTopogenia</c>, so only the building of the services comes after them. The connectors of the assistant are
/// always replaced by <see cref="JourneyConnector"/>; the account of the process by <see cref="FictitiousAccount"/> when a
/// login is given; the shell of « Open the folder », wherever the host registered one (the desktop mode, ADR 104), by
/// <see cref="JourneyFolders"/>, whatever the options: no journey opens a real Explorer; in server mode a browser may name
/// another login (<see cref="JourneyLogin"/>). Nothing else changes; the
/// product has no such option.
/// </summary>
public sealed class JourneyServicesFactory(string? login, string runFolder, bool realAssistant = false, bool otherLogins = false) : IServiceProviderFactory<IServiceCollection>
{
    private readonly DefaultServiceProviderFactory defaults = new();

    public IServiceCollection CreateBuilder(IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);
        if (!realAssistant)
        {
            services.RemoveAll<IAssistantConnector>();
            services.AddSingleton<IAssistantConnector>(new JourneyConnector(AssistantConnector.Anthropic));
            services.AddSingleton<IAssistantConnector>(new JourneyConnector(AssistantConnector.Bedrock));
        }
        if (login is not null)
            services.AddSingleton<IProcessAccount>(new FictitiousAccount(login));
        if (otherLogins)
        {
            services.AddHttpContextAccessor();
            services.AddTransient<IClaimsTransformation, JourneyLogin>();
        }
        if (services.Any(service => service.ServiceType == typeof(IFolderShell)))
        {
            services.RemoveAll<IFolderShell>();
            services.AddSingleton<IFolderShell>(new JourneyFolders(runFolder));
        }
        return services;
    }

    public IServiceProvider CreateServiceProvider(IServiceCollection containerBuilder) => defaults.CreateServiceProvider(containerBuilder);
}
