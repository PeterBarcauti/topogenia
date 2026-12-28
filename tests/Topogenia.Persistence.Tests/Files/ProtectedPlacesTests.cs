// ProtectedPlacesTests.cs
// The places that a trial build never opens: a path reaches them by its text, behind its links, or by the identity of its folders on their volume, and a path that cannot be told from them is refused.

using System.Diagnostics;
using Topogenia.Persistence.Sqlite.Files;

namespace Topogenia.Persistence.Tests.Files;

/// <summary>
/// Every test works on a fictitious folder of local data, made under the temporary folder and deleted by the test: the
/// folder where a person keeps real data is never named, resolved nor opened. The junction, the hard link and the short
/// name are real; the symbolic links, the substituted drive, the mounted volume and the network drive are fictitious
/// (they need a privilege or a drive letter that the tests do not have), given as links and identities.
/// </summary>
public sealed class ProtectedPlacesTests
{
    /// <summary>A name of folder long enough for the volume to give it a short name.</summary>
    private const string Name = "ProduitDeLaGarde";

    private const string LocalIdentity = "LOCAL";

    private static readonly DataFileEnvironment Plain = new([], _ => false);

    /// <summary>An environment whose links are the given ones and no other, and whose drive N: is on the network.</summary>
    private static DataFileEnvironment Linked(params (string Link, string Target)[] links) =>
        new([], letter => letter == 'N')
        {
            LinkTargetOf = path => links.FirstOrDefault(link => string.Equals(link.Link, path, StringComparison.OrdinalIgnoreCase)).Target,
        };

    /// <summary>
    /// The places of a machine where nothing is read on the disk: no link, and the identities given, the folder of the
    /// local data first. A place without a given identity is not there.
    /// </summary>
    private static ProtectedPlaces Fictitious(string local, params (string Place, string Identity)[] identities) =>
        new(local, Name, [Path.Combine(local, Name)], Linked())
        {
            IdentityOf = path => string.Equals(path, local, StringComparison.OrdinalIgnoreCase)
                ? LocalIdentity
                : identities.FirstOrDefault(known => string.Equals(known.Place, path, StringComparison.OrdinalIgnoreCase)).Identity,
            Exists = _ => false,
        };

    private const string FictitiousLocal = @"C:\Comptes\compte\AppData\Local";

    [Fact]
    public void The_folder_of_the_product_is_reached_whatever_the_case_of_its_path()
    {
        using var machine = new Machine();
        Assert.True(machine.Places().Reaches(machine.Product.ToUpperInvariant(), folder: true));
    }

    [Fact]
    public void A_path_that_comes_back_to_the_folder_of_the_product_through_dots_is_reached()
    {
        using var machine = new Machine();
        var path = Path.Combine(machine.Trials, "..", Path.GetRelativePath(machine.Root, machine.Product));
        Assert.True(machine.Places().Reaches(path, folder: true));
    }

    [Fact]
    public void A_folder_under_the_folder_of_the_product_is_reached()
    {
        using var machine = new Machine();
        Assert.True(machine.Places().Reaches(Path.Combine(machine.Product, "sous-essai"), folder: true));
    }

    [Fact]
    public void The_folder_of_the_local_data_itself_is_reached()
    {
        using var machine = new Machine();
        Assert.True(machine.Places().Reaches(machine.Local, folder: true));
    }

    [Fact]
    public void A_folder_that_holds_the_folder_of_the_local_data_is_reached()
    {
        using var machine = new Machine();
        Assert.True(machine.Places().Reaches(Path.GetDirectoryName(machine.Local), folder: true));
    }

    [Fact]
    public void A_separate_folder_is_not_reached_whether_it_exists_or_not()
    {
        using var machine = new Machine();
        var places = machine.Places();
        Assert.False(places.Reaches(machine.Trials, folder: true));
        Assert.False(places.Reaches(Path.Combine(machine.Trials, "poste", "data", "essai.db"), folder: false));
    }

    /// <summary>The temporary folder of an account is under its local data: a trial folder there stays allowed.</summary>
    [Fact]
    public void Another_folder_under_the_local_data_is_not_reached()
    {
        using var machine = new Machine();
        Assert.False(machine.Places().Reaches(Path.Combine(machine.Local, "Temp", "essai"), folder: true));
    }

    [Fact]
    public void The_short_name_of_the_folder_of_the_product_is_reached()
    {
        using var machine = new Machine();
        Directory.CreateDirectory(machine.Product);
        var shortName = Path.Combine(machine.Local, "PRODUI~1");
        Assert.True(Directory.Exists(shortName), "The volume of the temporary folder gives no short name PRODUI~1.");
        Assert.True(machine.Places().Reaches(Path.Combine(shortName, "data"), folder: true));
    }

    [Fact]
    public void A_junction_to_the_folder_of_the_product_is_reached()
    {
        using var machine = new Machine();
        Directory.CreateDirectory(machine.Product);
        var junction = machine.Link("/J", Path.Combine(machine.Trials, "poste"), machine.Product);
        Assert.True(machine.Places().Reaches(junction, folder: true));
    }

    /// <summary>The identity alone: the same junction when the links are not read (a reparse point of another kind).</summary>
    [Fact]
    public void A_folder_that_is_the_folder_of_the_product_under_another_text_is_reached_by_its_identity()
    {
        using var machine = new Machine();
        Directory.CreateDirectory(machine.Product);
        var junction = machine.Link("/J", Path.Combine(machine.Trials, "poste"), machine.Product);
        // The disk itself gives the two texts one identity: the rule is not held by a fictitious one here.
        Assert.NotNull(PlaceIdentity.Of(machine.Product));
        Assert.Equal(PlaceIdentity.Of(machine.Product), PlaceIdentity.Of(junction));
        Assert.True(machine.Places(Linked()).Reaches(Path.Combine(junction, "data"), folder: true));
    }

    [Fact]
    public void A_chain_of_symbolic_links_relative_then_absolute_to_the_folder_of_the_product_is_reached()
    {
        using var machine = new Machine();
        var first = Path.Combine(machine.Trials, "premier");
        var second = Path.Combine(machine.Trials, "second");
        var places = machine.Places(Linked((first, "second"), (second, machine.Product)));
        Assert.True(places.Reaches(Path.Combine(first, "data"), folder: true));
    }

    [Fact]
    public void A_loop_of_thirty_two_symbolic_links_is_refused_and_ends()
    {
        using var machine = new Machine();
        var links = Enumerable.Range(0, 32).Select(rank => (Link: Path.Combine(machine.Trials, $"lien{rank}"), Target: Path.Combine(machine.Trials, $"lien{(rank + 1) % 32}"))).ToArray();
        Assert.True(machine.Places(Linked(links)).Reaches(links[0].Link, folder: true));
    }

    /// <summary>`subst X: %LOCALAPPDATA%` before the folder of the product exists: the root of X: is the folder of the local data.</summary>
    [Fact]
    public void A_substituted_drive_on_the_local_data_is_reached_before_the_folder_of_the_product_exists()
    {
        var places = Fictitious(FictitiousLocal, (@"X:\", LocalIdentity));
        Assert.True(places.Reaches($@"X:\{Name}", folder: true));
    }

    [Fact]
    public void The_data_file_behind_a_substituted_drive_is_reached()
    {
        var places = Fictitious(FictitiousLocal, (@"X:\", LocalIdentity));
        Assert.True(places.Reaches($@"X:\{Name}\data\base.db", folder: false));
    }

    [Fact]
    public void The_root_of_a_substituted_drive_on_the_local_data_is_reached()
    {
        var places = Fictitious(FictitiousLocal, (@"X:\", LocalIdentity));
        Assert.True(places.Reaches(@"X:\", folder: true));
    }

    [Fact]
    public void Another_folder_of_a_substituted_drive_on_the_local_data_is_not_reached()
    {
        var places = Fictitious(FictitiousLocal, (@"X:\", LocalIdentity));
        Assert.False(places.Reaches(@"X:\Essais\poste", folder: true));
    }

    /// <summary>`subst Y:` on a folder above the local data: the root of Y: holds the folder of the real data.</summary>
    [Fact]
    public void A_substituted_drive_on_a_folder_above_the_local_data_is_reached()
    {
        var places = Fictitious(FictitiousLocal, (@"C:\Comptes\compte", "COMPTE"), (@"Y:\", "COMPTE"));
        Assert.True(places.Reaches(@"Y:\", folder: true));
    }

    [Theory]
    [InlineData(@"\\serveur\partage\essai")]
    [InlineData(@"\\localhost\c$\Comptes\compte\AppData\Local")]
    [InlineData(@"\\?\UNC\serveur\partage\essai")]
    [InlineData(@"\\?\GLOBALROOT\Device\Mup\serveur\partage\essai")]
    [InlineData(@"N:\essai")]
    public void A_share_or_a_network_drive_is_refused(string path) =>
        Assert.True(Fictitious(FictitiousLocal).Reaches(path, folder: true));

    [Fact]
    public void A_link_to_a_network_drive_is_refused()
    {
        var places = new ProtectedPlaces(FictitiousLocal, Name, [Path.Combine(FictitiousLocal, Name)], Linked((@"D:\Essais\poste", @"N:\essai")))
        {
            IdentityOf = path => path == FictitiousLocal ? LocalIdentity : null,
            Exists = _ => false,
        };
        Assert.True(places.Reaches(@"D:\Essais\poste\data", folder: true));
    }

    [Fact]
    public void A_volume_named_by_its_identifier_is_refused() =>
        Assert.True(Fictitious(FictitiousLocal).Reaches(@"\\?\Volume{01234567-89ab-cdef-0123-456789abcdef}\essai", folder: true));

    [Fact]
    public void A_folder_where_a_volume_is_mounted_by_its_identifier_is_refused()
    {
        var places = new ProtectedPlaces(FictitiousLocal, Name, [Path.Combine(FictitiousLocal, Name)],
            Linked((@"D:\Montage", @"\??\Volume{01234567-89ab-cdef-0123-456789abcdef}\")))
        {
            IdentityOf = path => path == FictitiousLocal ? LocalIdentity : null,
            Exists = _ => false,
        };
        Assert.True(places.Reaches(@"D:\Montage\essai", folder: true));
    }

    /// <summary>A mounted volume whose link is not read: a folder of the path is the folder of the local data, by its identity.</summary>
    [Fact]
    public void A_folder_of_the_path_that_is_the_local_data_by_its_identity_is_reached()
    {
        var places = Fictitious(FictitiousLocal, (@"D:\Montage\Comptes\compte\AppData\Local", LocalIdentity));
        Assert.True(places.Reaches($@"D:\Montage\Comptes\compte\AppData\Local\{Name}\data", folder: true));
    }

    /// <summary>The folder of a package of the Store, whoever publishes it and before it exists (ADR 088).</summary>
    [Theory]
    [InlineData(@"Packages\Editeur." + Name + @"_abcdefgh\LocalState\" + Name, true)]
    [InlineData(@"Packages\Editeur." + Name + @"_abcdefgh", true)]
    [InlineData(@"Packages", true)]
    [InlineData(@"Packages\Autre.Application_abcdefgh\LocalState", false)]
    public void The_folder_of_a_package_of_the_product_is_reached_and_no_other_package(string below, bool reached) =>
        Assert.Equal(reached, Fictitious(FictitiousLocal).Reaches(Path.Combine(FictitiousLocal, below), folder: true));

    [Theory]
    [InlineData(Name + "::$INDEX_ALLOCATION")]
    [InlineData(Name + ":flux")]
    public void The_folder_of_the_product_named_with_a_stream_is_reached(string name) =>
        Assert.True(Fictitious(FictitiousLocal).Reaches(Path.Combine(FictitiousLocal, name), folder: true));

    [Fact]
    public void A_second_name_of_the_data_file_of_the_product_is_reached()
    {
        using var machine = new Machine();
        var dataFile = DesktopDataFile.DefaultPathIn(machine.Product);
        Directory.CreateDirectory(Path.GetDirectoryName(dataFile)!);
        File.WriteAllText(dataFile, "base");
        var second = machine.Link("/H", Path.Combine(machine.Trials, "copie.db"), dataFile);
        Assert.True(machine.Places().Reaches(second, folder: false));
    }

    [Fact]
    public void A_folder_that_is_there_and_gives_no_identity_is_refused()
    {
        const string trial = @"D:\Essais\poste";
        var places = Fictitious(FictitiousLocal) with { Exists = path => path == trial };
        Assert.True(places.Reaches(trial, folder: true));
    }

    /// <summary>
    /// The data file of the product is there and its identity cannot be read: a second name of it, elsewhere, whose
    /// identity is read, could not be told from it. Every path is refused.
    /// </summary>
    [Fact]
    public void A_data_file_of_the_product_that_is_there_and_gives_no_identity_refuses_every_path()
    {
        var dataFile = DesktopDataFile.DefaultPathIn(Path.Combine(FictitiousLocal, Name));
        var places = Fictitious(FictitiousLocal, (@"D:\Essais\poste\copie.db", "COPIE")) with { Exists = path => path == dataFile };
        Assert.True(places.Reaches(@"D:\Essais\poste\copie.db", folder: false));
    }

    /// <summary>The same for the folder of the product: a junction to it, elsewhere, could not be told from it.</summary>
    [Fact]
    public void A_folder_of_the_product_that_is_there_and_gives_no_identity_refuses_every_path()
    {
        var product = Path.Combine(FictitiousLocal, Name);
        var places = Fictitious(FictitiousLocal, (@"D:\Essais\poste", "JONCTION")) with { Exists = path => path == product };
        Assert.True(places.Reaches(@"D:\Essais\poste", folder: true));
    }

    /// <summary>The same for a folder above the local data: a substituted drive on it could not be told from it.</summary>
    [Fact]
    public void A_folder_above_the_local_data_that_is_there_and_gives_no_identity_refuses_every_path()
    {
        var places = Fictitious(FictitiousLocal, (@"D:\Essais\poste", "ESSAI")) with { Exists = path => path == @"C:\Comptes\compte" };
        Assert.True(places.Reaches(@"D:\Essais\poste", folder: true));
    }

    [Theory]
    [InlineData(@"\\serveur\partage\" + Name)]
    [InlineData(@"Relatif\" + Name)]
    [InlineData(" ")]
    public void A_protected_folder_that_is_no_path_of_a_drive_refuses_every_path(string root)
    {
        var places = Fictitious(FictitiousLocal) with { Roots = [Path.Combine(FictitiousLocal, Name), root] };
        Assert.True(places.Reaches(@"D:\Essais\poste", folder: true));
    }

    /// <summary>The disk itself: nothing there is the only answer that says absent; a place that cannot be looked at is held there.</summary>
    [Fact]
    public void A_place_of_the_disk_is_absent_only_when_windows_says_that_nothing_is_there()
    {
        using var machine = new Machine();
        Assert.True(ProtectedPlaces.FileSystemExists(machine.Local));
        Assert.False(ProtectedPlaces.FileSystemExists(Path.Combine(machine.Local, "absent")));
        Assert.False(ProtectedPlaces.FileSystemExists(Path.Combine(machine.Local, "absent", "plus-bas")));
        Assert.True(ProtectedPlaces.FileSystemExists(machine.Local + char.MinValue + "illisible"));
    }

    [Fact]
    public void Without_the_identity_of_the_local_data_every_path_is_refused()
    {
        var places = Fictitious(FictitiousLocal) with { IdentityOf = _ => null };
        Assert.True(places.Reaches(@"D:\Essais\poste", folder: true));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(@"Essais\poste")]
    public void A_path_that_is_missing_or_no_full_path_is_refused(string? path) =>
        Assert.True(Fictitious(FictitiousLocal).Reaches(path, folder: true));

    [Fact]
    public void A_path_that_holds_the_character_zero_is_refused() =>
        Assert.True(Fictitious(FictitiousLocal).Reaches("D:\\Essais\\po" + char.MinValue + "ste", folder: true));

    [Fact]
    public void Without_a_folder_of_local_data_every_path_is_refused() =>
        Assert.True(new ProtectedPlaces(" ", Name, [], Linked()).Reaches(@"D:\Essais\poste", folder: true));

    /// <summary>The control of the fictitious machine: a separate folder passes, so that the refusals above are no accident.</summary>
    [Fact]
    public void On_the_fictitious_machine_a_separate_folder_is_not_reached() =>
        Assert.False(Fictitious(FictitiousLocal).Reaches(@"D:\Essais\poste", folder: true));

    /// <summary>
    /// A machine under the temporary folder: the folder of the local data of an account, where the folder of the product
    /// is not made yet, and a folder of trials beside the accounts.
    /// </summary>
    private sealed class Machine : IDisposable
    {
        private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory($"{Infrastructure.TestDatabase.FolderPrefix}{Environment.ProcessId}-garde-");
        private readonly List<string> junctions = [];

        public Machine()
        {
            // The full path, short names expanded, as the check compares it.
            Root = Path.GetFullPath(folder.FullName);
            Local = Directory.CreateDirectory(Path.Combine(Root, "Comptes", "compte", "AppData", "Local")).FullName;
            Trials = Directory.CreateDirectory(Path.Combine(Root, "Essais")).FullName;
        }

        public string Root { get; }

        public string Local { get; }

        public string Trials { get; }

        public string Product => Path.Combine(Local, Name);

        public ProtectedPlaces Places(DataFileEnvironment? files = null) => new(Local, Name, [Product], files ?? Plain);

        /// <summary>A junction (`/J`) or a hard link (`/H`), which need no privilege, made by `mklink` of the command interpreter.</summary>
        public string Link(string kind, string link, string target)
        {
            var start = new ProcessStartInfo("cmd.exe") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
            foreach (var argument in new[] { "/c", "mklink", kind, link, target })
                start.ArgumentList.Add(argument);
            using var process = Process.Start(start)!;
            process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            Assert.Equal(0, process.ExitCode);
            if (kind == "/J")
                junctions.Add(link);
            return link;
        }

        public void Dispose()
        {
            // A junction is removed as a link first, so that nothing is ever deleted through it.
            foreach (var junction in junctions.Where(Directory.Exists))
                Directory.Delete(junction);
            folder.Refresh();
            if (folder.Exists)
                folder.Delete(recursive: true);
        }
    }
}
