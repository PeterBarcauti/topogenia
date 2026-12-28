// ProjectCodeProposalTests.cs
// The code proposed from the name of a new project (3.4, lot 3, ADR 111 point 7; 3.6, decision 137): the table of cases, PROC for a letter the fold leaves outside A to Z, the Latin names unchanged and the short words.

using Topogenia.Application.Projects;

namespace Topogenia.Application.Tests.Projects;

public sealed class ProjectCodeProposalTests
{
    /// <summary>
    /// The table of section 3.6 of the framing of the lot: one word, its first six letters; two words, three letters of
    /// each; three to six words, their initials; more, the initials of the first six; folded first (accents, ligatures,
    /// ß, ł, ı); digits left out; a name without a letter, or whose code would have fewer than three letters, gives none.
    /// </summary>
    [Theory]
    [InlineData("Achats", "ACHATS")]
    [InlineData("Recrutement", "RECRUT")]
    [InlineData("Demande de congés", "DEMCON")]
    [InlineData("Gestion des achats", "GDA")]
    [InlineData("Traitement des factures fournisseurs", "TDFF")]
    [InlineData("Clôture mensuelle", "CLOMEN")]
    [InlineData("Straße", "STRASS")]
    [InlineData("Œuvre", "OEUVRE")]
    [InlineData("Łódź", "LODZ")]
    [InlineData("İşe alım", "ISEALI")]
    [InlineData("La paie", "PAIE")]
    [InlineData("Order-to-cash 2026", "ORDCAS")]
    [InlineData("RH", null)]
    [InlineData("Analyse besoins choix devis envoi facture gestion", "ABCDEF")]
    [InlineData("  achats  ", "ACHATS")]
    [InlineData("2026", null)]
    [InlineData("", null)]
    [InlineData("   ", null)]
    [InlineData("\u2014 / …", null)]
    public void Every_case_of_the_table_gives_its_code_or_none(string name, string? code) =>
        Assert.Equal(code, ProjectCodeProposal.FromName(name));

    /// <summary>
    /// Decision 137, point 1: a name whose letters A to Z give no code of three letters, and that holds a letter the fold
    /// leaves outside A to Z, receives the neutral code PROC, for every script and the mixed names alike (the examples: the
    /// Japanese, Russian, Greek, Chinese, Korean and Hebrew scripts, an ideograph outside the basic plane, a Latin letter
    /// the fold keeps). A name whose letters A to Z give a code keeps it (point 2), full width letters folded first.
    /// </summary>
    [Theory]
    [InlineData("発注", "PROC")]
    [InlineData("Закупки", "PROC")]
    [InlineData("Αγορές", "PROC")]
    [InlineData("IT資産管理", "PROC")]
    [InlineData("5S活動", "PROC")]
    [InlineData("B2B受注", "PROC")]
    [InlineData("Þú", "PROC")]
    [InlineData("采购流程", "PROC")]
    [InlineData("구매", "PROC")]
    [InlineData("רכש", "PROC")]
    [InlineData("\U00020BB7", "PROC")]
    [InlineData("発注 Achats", "ACHATS")]
    [InlineData("Закупки et achats", "ACHATS")]
    [InlineData("ＫＡＩＺＥＮ活動", "KAIZEN")]
    [InlineData("受注 A1", "PROC")]
    [InlineData("2026 年度", "PROC")]
    [InlineData("ＡＢＣ", "ABC")]
    public void A_name_with_a_letter_the_fold_leaves_outside_A_to_Z_gives_PROC(string name, string code) =>
        Assert.Equal(code, ProjectCodeProposal.FromName(name));

    /// <summary>
    /// Decision 137, point 2 (arbitration 8 kept): a name without any letter but A to Z, once folded and in capitals, gives
    /// no proposal whatever its case or its width: too short (« RH », « rh », « A », an e with an acute accent), without
    /// letter (« 2026 », signs), empty, blank or null. The person types the code.
    /// </summary>
    [Theory]
    [InlineData("RH")]
    [InlineData("rh")]
    [InlineData("A")]
    [InlineData("é")]
    [InlineData("ｒｈ")]
    [InlineData("R&D")]
    [InlineData("2026")]
    [InlineData("２０２６")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("-- / … ?")]
    [InlineData("-")]
    [InlineData(null)]
    public void A_latin_name_too_short_or_without_letter_stays_without_proposal(string? name) =>
        Assert.Null(ProjectCodeProposal.FromName(name));

    /// <summary>Every name of one or two letters A to Z, in either case, alone, apart or among a dash and digits: no proposal, never PROC.</summary>
    [Fact]
    public void Every_name_of_one_or_two_letters_A_to_Z_in_any_case_stays_without_proposal()
    {
        var letters = Enumerable.Range('A', 26).Concat(Enumerable.Range('a', 26)).Select(letter => ((char)letter).ToString()).ToList();
        var names = letters.Concat(letters.SelectMany(first => letters.SelectMany(second => new[] { first + second, $"{first} {second}", $"{first}-{second} 2026" })))
            .ToList();
        Assert.Equal(52 + (52 * 52 * 3), names.Count);
        Assert.DoesNotContain(names, name => ProjectCodeProposal.FromName(name) is not null);
    }

    /// <summary>
    /// A French or English name receives exactly the code it received in the 3.5 (decision 137, point 2): these codes are
    /// those of the rule before PROC, the test green on it before the change; « Proc » gives PROC by the letters of its name.
    /// </summary>
    [Theory]
    [InlineData("Ressources humaines", "RESHUM")]
    [InlineData("Contrat de gestion", "CONGES")]
    [InlineData("Gestion des congés", "GDC")]
    [InlineData("Qualité", "QUALIT")]
    [InlineData("Achats & approvisionnement", "ACHAPP")]
    [InlineData("Été 2026", "ETE")]
    [InlineData("Procédure d'achat", "PROACH")]
    [InlineData("Processus", "PROCES")]
    [InlineData("Purchasing", "PURCHA")]
    [InlineData("Order to cash", "ORDCAS")]
    [InlineData("Month-end close", "MEC")]
    [InlineData("IT support", "SUPPOR")]
    [InlineData("Q4 review", "REVIEW")]
    [InlineData("Procure-to-pay", "PROPAY")]
    [InlineData("Hiring of new employees", "HNE")]
    [InlineData("Up to", "UPTO")]
    [InlineData("Proc", "PROC")]
    [InlineData("HR", null)]
    [InlineData("rh", null)]
    public void A_french_or_english_name_receives_the_code_it_received_before(string name, string? code) =>
        Assert.Equal(code, ProjectCodeProposal.FromName(name));

    /// <summary>
    /// Arbitration 8 of the lot: the words of fewer than three letters are left out while a longer one remains; when none
    /// remains, the short words make the code by the same rule (« La RH », three letters of each); a code of fewer than
    /// three letters is never proposed, the creation would refuse it (« RH », « A »): the person types the code.
    /// </summary>
    [Theory]
    [InlineData("La paie", "PAIE")]
    [InlineData("Plan de la paie", "PLAPAI")]
    [InlineData("Paie de la RH", "PAIE")]
    [InlineData("RH", null)]
    [InlineData("La RH", "LARH")]
    [InlineData("A", null)]
    [InlineData("Of to", "OFTO")]
    [InlineData("Of to by", "OTB")]
    public void Short_words_are_left_out_unless_none_remains(string name, string? code) =>
        Assert.Equal(code, ProjectCodeProposal.FromName(name));
}
