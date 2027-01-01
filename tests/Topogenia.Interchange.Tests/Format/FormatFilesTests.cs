// FormatFilesTests.cs
// The published files of the 3.5 format (schemas, canonical writing, samples) are the agreed ones, and the cases file holds every case.

using System.Security.Cryptography;
using System.Text.Json;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Format;

public sealed class FormatFilesTests
{
    /// <summary>The SHA-256 of each file of the agreed format, as it was copied (the copy is exact, byte for byte).</summary>
    private static readonly (string Path, string Sha256)[] AgreedFiles =
    [
        ("schemas/pmap-1.6.schema.json", "075f5d68ca6b54be203a91daf0f23d6c07641c198c3d7f6584494df027e692ae"),
        ("schemas/regles-1.0.schema.json", "f592d719f978c4ea301ed7ebdd6c0041f23bfa899206920d4dafeb0da4650a34"),
        ("schemas/topogenia-collection-1.0.schema.json", "e24eff7abd11d1ad82480471e4d3ce50e17fc253ab904b6b213d622045c136ba"),
        ("schemas/topogenia-package-2.5.schema.json", "ac9e2518377659782ec43253600e761a655022e3862eb2e7a7e00f615a9de457"),
        ("schemas/topogenia-package-2.6.schema.json", "9e27a356cbb90b82a96e653648f195c1c588b4d4261fa5332337064df241edd1"),
        ("schemas/topogenia-package-2.7.schema.json", "d149a1788c77004ca42e8900b56d0b068603db72a4a46cc71ba035c41c70f85b"),
        ("schemas/canonique/table-echappement.json", "ae1c2f46a286472d1a92d2cc67268824a2114c6076de3310d1aad991df6a72f8"),
        ("schemas/canonique/vecteur.json", "c4f6171835a55446be266b6ba49bae26766e567fa38dbd42f6d2e777a6b8997e"),
        ("schemas/canonique/reels.attendu.txt", "886b22ead48db83d1e935a21b83eb7d7f91be8575aa55eb98eabbeb893660364"),
        ("schemas/canonique/fiche-figee.attendu.txt", "d07e284a284d7695fa2e4292b323be0ebd066e338f39fc73076e74ed9139fbea"),
        ("schemas/canonique/fiche-figee-regles.attendu.txt", "717959a03d25940b1434680e24c1e79008a074057974d6c71b3a42200255b84c"),
        ("samples/demande-achat.pmap", "7f03190f9acf10287faf0c53072c80aa612a43e0295d4cd14470f27870aa33df"),
        ("samples/regles-achats.json", "2b4f1906e0732c599a662c30c34122579f23935421c205229c11e4ad1dce0f3c"),
        ("tests/Topogenia.Interchange.Tests/Format/Data/rules.json", "2830dabcfcf45ee56d96e97c8899678bfc4a108d9a895dc0b9c465277944ea48"),
        ("tests/Topogenia.Interchange.Tests/Format/Data/milestones.json", "806c98a904cf26432317c96711f2da532a459b5715651b0268444426ad5ee992"),
    ];

    private static string Read(string relative) => Path.Combine(RepositoryRoot.Path, relative.Replace('/', Path.DirectorySeparatorChar));

    [Fact]
    public void The_schemas_are_the_ones_of_the_format_to_the_byte()
    {
        foreach (var (path, expected) in AgreedFiles)
        {
            Assert.True(File.Exists(Read(path)), path + " is missing");
            var hash = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(Read(path)))).ToLowerInvariant();
            Assert.True(expected == hash, path + " differs from the agreed file");
        }
    }

    [Fact]
    public void The_cases_file_is_ascii_and_holds_302_cases()
    {
        var path = Read("tests/Topogenia.Interchange.Tests/Format/Data/schema-cases.json");
        Assert.True(File.Exists(path), "the cases file is missing");
        var bytes = File.ReadAllBytes(path);
        Assert.All(bytes, b => Assert.InRange(b, (byte)0x09, (byte)0x7e));
        using var document = JsonDocument.Parse(bytes);
        Assert.Equal(302, document.RootElement.GetProperty("cases").GetArrayLength());
    }
}
