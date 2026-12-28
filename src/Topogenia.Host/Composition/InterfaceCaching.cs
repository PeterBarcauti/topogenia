// InterfaceCaching.cs
// The rule of the browser cache for the files of the interface (F-116): the page, the help and every file whose name stays the same from a version to the next are asked again at each opening; the files of the build, whose names carry the print of their content, are kept.

using Microsoft.AspNetCore.StaticFiles;

namespace Topogenia.Host.Composition;

/// <summary>
/// The desktop mode listens on the same port from a version to the next (ADR 089): a page kept by the browser would show
/// the interface of the version before an update, talking to the new server. The page of the application (`index.html`,
/// also sent for any address of the interface), the help (`/aide/`) and the other files whose names stay the same are
/// never kept by the browser, and never answered by a 304: sent whole at each opening with `Cache-Control: no-store`,
/// without ETag nor Last-Modified, and the conditions of the request (`If-None-Match`, `If-Modified-Since`, `If-Range`, `Range`) are dropped
/// before the file is read. A validator made from the date and the size of a file is no proof of its content: two builds
/// of the same date give a page of the same size naming other files, and a browser told « not modified » went on showing
/// the interface of the older build (3.6, lot 12). The files of `/assets/`, built by Vite with the print of their
/// content in their names, never change under a name: kept a year, and private, since they are served to an
/// authenticated user only and no shared cache may keep them.
/// </summary>
public static class InterfaceCaching
{
    /// <summary>The rule of a file whose name stays the same: never kept, sent whole at each use.</summary>
    public const string Never = "no-store";

    /// <summary>The rule of a file of the build, its name printed from its content.</summary>
    public const string Kept = "private, max-age=31536000, immutable";

    /// <summary>The options of the static files and of the page sent for any address of the interface.</summary>
    public static StaticFileOptions Options() => new() { OnPrepareResponse = Prepare };

    /// <summary>Whether a path is one of a file of the build, kept by the browser under its name.</summary>
    private static bool IsKept(PathString path) => path.StartsWithSegments("/assets", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Before the files are served: a request of a file whose name stays the same loses its conditions, so that the
    /// answer is the file itself, also for a browser that kept the page of a version before this rule.
    /// </summary>
    public static IApplicationBuilder UseInterfaceCaching(this IApplicationBuilder application)
    {
        ArgumentNullException.ThrowIfNull(application);
        return application.Use((context, next) =>
        {
            var request = context.Request;
            if (!IsKept(request.Path) && !request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
            {
                request.Headers.Remove("If-None-Match");
                request.Headers.Remove("If-Modified-Since");
                request.Headers.Remove("If-Range");
                // A part asked of a file kept from a version before would be glued to the part the browser has: the file is sent whole.
                request.Headers.Remove("Range");
            }
            return next(context);
        });
    }

    private static void Prepare(StaticFileResponseContext context)
    {
        var headers = context.Context.Response.Headers;
        if (IsKept(context.Context.Request.Path))
        {
            headers.CacheControl = Kept;
            return;
        }
        headers.CacheControl = Never;
        headers.Remove("ETag");
        headers.Remove("Last-Modified");
    }
}
