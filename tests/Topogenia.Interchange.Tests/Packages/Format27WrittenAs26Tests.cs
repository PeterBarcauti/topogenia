// Format27WrittenAs26Tests.cs
// The package of a project without any link of an image (3.7, lot A, ADR 165): written in 2.6, byte for byte the archive the version 3.6.0 wrote, so that a 3.6 still opens it.

using System.Security.Cryptography;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

/// <summary>
/// The marks below were taken on the writer of the 3.6.0, before anything of the format 2.7 was written, on the sample of
/// the 3.6 (<see cref="ReopeningProject"/>: notes, three images linked to nothing, names of tools, translations). The
/// content fingerprint holds every entry but the manifest, to the byte, whatever the version of the application. The mark
/// of the archive holds the manifest and the archive itself too: the manifest names the version of the application
/// (<c>appVersion</c>), so the archive is the one of the 3.6.0 as long as the application says 3.6.0, and is compared
/// only then. The shipped samples, written by the 3.6.0, are held the same way by <see cref="SamplePackageTests"/>. The
/// sample is taken with the cells the 3.6 gave its steps (<c>placedAs36</c>): the 3.7 placed three of them elsewhere, so
/// that no flow crosses another, and the marks of the 3.6.0 are those of its own cells.
/// </summary>
public sealed class Format27WrittenAs26Tests
{
    private const string VersionOfTheMarks = "3.6.0";

    public static TheoryData<bool, string, string> Marks => new()
    {
        { false, "e401f284056855929174daec97b60b50bffce93e183b5a0ed8514e60b61a8e78", "8285ee14eef2fefe04c22cc676406a70e71a963f83f80639722d582bd476ef40" },
        { true, "8632ec50a799fde082a3de97c5ceee267edc4ce2802712a3efb0d02808424f6f", "5ddc1e574315703c62c72bb43e617e3b93afcea8a6c982db9807f7c6c7c8e500" },
    };

    [Theory]
    [MemberData(nameof(Marks))]
    public void A_project_without_a_link_is_the_archive_the_3_6_wrote_to_the_byte(bool withoutPeople, string fingerprint, string archive)
    {
        var project = new ReopeningProject(new SampleProject(placedAs36: true));
        var options = new PackageOptions(withoutPeople) { AttachmentContents = project.Contents };
        var logins = withoutPeople ? new Dictionary<Guid, string>() : project.Sample.Logins;

        var written = PackageWriter.Written(project.Sample.Workspace(), logins, options,
            new PackageStamp(SampleProject.At(500), withoutPeople ? null : "EXEMPLE\\alice"), PackageLimits.Default);

        Assert.Equal(("2.6", fingerprint), (written.FormatVersion, written.ContentSha256));
        var manifest = new PackageFiles(written.Content).Json(PackageFormat.Manifest);
        Assert.Equal(("2.6", "2.6"), ((string?)manifest["formatVersion"], (string?)manifest["schemaVersion"]));
        if (PackageWriter.ApplicationVersion == VersionOfTheMarks)
            Assert.Equal(archive, Convert.ToHexStringLower(SHA256.HashData(written.Content)));
    }
}
