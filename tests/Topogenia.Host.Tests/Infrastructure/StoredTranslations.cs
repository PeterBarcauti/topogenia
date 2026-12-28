// StoredTranslations.cs
// The translations the table holds for some objects, existing or not: the only place where the one left behind by an object removed can be seen.

using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Domain.Model;
using Topogenia.Persistence.Schema;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// A test reads the translations as a person does, in the list of the texts of the project (`GET
/// /api/projects/{id}/translations`). That list shows the texts of the objects that live, and the store itself loads the
/// translations of the objects the project still has: neither can tell a translation nobody owns any more. This reading of
/// the table, by the identifiers read while the objects lived, is for that proof alone.
/// </summary>
public static class StoredTranslations
{
    /// <summary>The number of translations the table holds for these objects, whether each still exists or not.</summary>
    public static async Task<int> CountAsync(ApiProject project, params Guid[] objects)
    {
        ArgumentNullException.ThrowIfNull(project);
        await using var context = project.Host.Services.GetRequiredService<DatabaseEngine>().CreateContext();
        return await context.Set<Translation>().CountAsync(translation => objects.Contains(translation.ObjectId), TestContext.Current.CancellationToken);
    }
}
