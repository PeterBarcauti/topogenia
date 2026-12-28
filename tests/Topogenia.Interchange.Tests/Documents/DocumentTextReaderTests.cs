// DocumentTextReaderTests.cs
// The text read from the Word, Excel and Visio files joined to a request of the assistant: what each format gives, and every content refused (an archive of another format, a DTD, a bomb of compression, too many entries, an entry twice) or cut (spec 3.0 section 3.4, lot 4).

using Topogenia.Application.Assistant;
using Topogenia.Interchange.Documents;
using static Topogenia.Interchange.Tests.Support.OfficeForge;

namespace Topogenia.Interchange.Tests.Documents;

public sealed class DocumentTextReaderTests
{
    private static string? Read(AttachmentKind kind, byte[] content) => new DocumentTextReader().Read(kind, content);

    [Fact]
    public void A_word_file_gives_its_headings_items_paragraphs_and_tables_without_its_deleted_text_nor_its_tab_stops()
    {
        var body = Paragraph("Procédure d'achat", $"""<w:pStyle w:val="Titre1"/>""")
            + Paragraph("Recevoir la demande", """<w:numPr><w:ilvl w:val="0"/></w:numPr>""")
            + """<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Délai</w:t><w:tab/><w:t>48 h</w:t><w:br/><w:t>ensuite</w:t></w:r>"""
            + """<w:del><w:r><w:delText>supprimé</w:delText></w:r></w:del><w:ins><w:r><w:t xml:space="preserve"> ajouté</w:t></w:r></w:ins></w:p>"""
            + """<w:tbl><w:tblPr><w:tblW w:w="0"/></w:tblPr><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>Acteur</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Durée</w:t></w:r></w:p></w:tc></w:tr>"""
            + """<w:tr><w:tc><w:p><w:r><w:t>Acheteur</w:t></w:r></w:p><w:p><w:r><w:t>Comptable</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2 h</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"""
            + Paragraph("Fin", """<w:pStyle w:val="Title"/>""");

        var text = Read(AttachmentKind.Word, Word(body));

        Assert.Equal("# Procédure d'achat\n- Recevoir la demande\nDélai\t48 h\nensuite ajouté\n| Acteur | Durée |\n| Acheteur Comptable | 2 h |\n# Fin", text);
    }

    [Theory]
    [InlineData("Heading2", "## Étape")]
    [InlineData("berschrift3", "### Étape")]
    [InlineData("Ttulo1", "# Étape")]
    [InlineData("Normal", "Étape")]
    public void The_level_of_a_heading_comes_from_its_style_in_the_language_of_word(string style, string expected) =>
        Assert.Equal(expected, Read(AttachmentKind.Word, Word(Paragraph("Étape", $"""<w:pStyle w:val="{style}"/>"""))));

    /// <summary>A Word file with a styles part: each style as (identifier, invariant name), the part under the name given.</summary>
    private static byte[] StyledWord(string body, (string Id, string Name)[] styles, string stylesPart = "word/styles.xml", bool related = false)
    {
        var parts = new List<(string, string)>
        {
            ("_rels/.rels", Relations(("rId1", "officeDocument", "word/document.xml"))),
            ("word/document.xml", $"""<w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>"""),
            (stylesPart, $"""<w:styles xmlns:w="{W}">"""
                + string.Concat(styles.Select(style => $"""<w:style w:type="paragraph" w:styleId="{style.Id}"><w:name w:val="{style.Name}"/><w:basedOn w:val="a"/></w:style>"""))
                + "</w:styles>"),
        };
        if (related)
            parts.Add(("word/_rels/document.xml.rels", Relations(("rId9", "styles", stylesPart["word/".Length..]))));
        return Archive([.. parts]);
    }

    private static string Styled(string text, string style) => Paragraph(text, $"""<w:pStyle w:val="{style}"/>""");

    [Fact]
    public void A_heading_is_recognised_by_the_invariant_name_of_its_style_whatever_its_identifier()
    {
        // The identifiers a Word in another script writes (numbers, letters): only the names `heading N` and `Title` tell.
        var styles = new[] { ("1", "heading 1"), ("2", "Heading 2"), ("x7", "HEADING 3"), ("a5", "Title"), ("a6", "Normal"), ("a7", "Body Text") };
        var body = Styled("Un", "1") + Styled("Deux", "2") + Styled("Trois", "x7") + Styled("Titre", "a5") + Styled("Texte", "a6") + Styled("Corps", "a7") + Styled("Libre", "absent");

        Assert.Equal("# Un\n## Deux\n### Trois\n# Titre\nTexte\nCorps\nLibre", Read(AttachmentKind.Word, StyledWord(body, styles)));
    }

    [Fact]
    public void A_heading_is_recognised_by_its_name_in_a_styles_part_the_relations_name()
    {
        var content = StyledWord(Styled("Etape", "9"), [("9", "heading 4")], "word/styles2.xml", related: true);

        Assert.Equal("#### Etape", Read(AttachmentKind.Word, content));
    }

    [Fact]
    public void A_title_style_named_Title_is_a_title()
    {
        Assert.Equal("# Fin", Read(AttachmentKind.Word, StyledWord(Styled("Fin", "a5"), [("a5", "Title")])));
        Assert.Equal("Fin", Read(AttachmentKind.Word, StyledWord(Styled("Fin", "a5"), [("a5", "Subtitle")])));
    }

    [Fact]
    public void A_broken_styles_part_leaves_the_identifiers_to_tell_the_headings()
    {
        var content = Archive(
            ("_rels/.rels", Relations(("rId1", "officeDocument", "word/document.xml"))),
            ("word/document.xml", $"""<w:document xmlns:w="{W}"><w:body>{Styled("Etape", "Heading2")}{Styled("Autre", "1")}</w:body></w:document>"""),
            ("word/styles.xml", "<w:styles"));

        Assert.Equal("## Etape\nAutre", Read(AttachmentKind.Word, content));
    }

    // The reading before the names: the identifier alone, with the expressions of the 3.5.0.
    private static string? ReadByIdentifier(string style, string text) =>
        System.Text.RegularExpressions.Regex.IsMatch(style, @"^(?:Heading|Titre|berschrift|Titolo|T.?tulo|Kop|Nag.?wek)\s*([1-6])$", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)
            ? new string('#', int.Parse(System.Text.RegularExpressions.Regex.Match(style, @"[1-6]$").Value, System.Globalization.CultureInfo.InvariantCulture)) + " " + text
            : System.Text.RegularExpressions.Regex.IsMatch(style, "^(?:Title|Titre|Titel|Titolo|T.?tulo|Tytu.?)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)
                ? "# " + text
                : text;

    [Fact]
    public void The_headings_of_a_French_or_English_document_are_read_as_today()
    {
        // Identifier and name coincide in these languages: with the styles part, without it, or with names that tell nothing, the reading is the one by identifier.
        (string Id, string Name)[] styles =
        [
            ("Titre1", "heading 1"), ("Titre2", "heading 2"), ("Titre", "Title"), ("Heading3", "heading 3"), ("Heading6", "heading 6"),
            ("Title", "Title"), ("berschrift2", "heading 2"), ("Ttulo4", "heading 4"), ("Normal", "Normal"), ("Heading7", "heading 7"), ("Titre 1", "Titre 1"),
        ];
        var ids = styles.Select(style => style.Id).Append("Corps").Append("Kop1").Append("Nag\u0142wek5").ToArray();
        var body = string.Concat(ids.Select((id, index) => Styled($"Ligne {index}", id)));
        var expected = string.Join('\n', ids.Select((id, index) => ReadByIdentifier(id, $"Ligne {index}")));

        Assert.Equal(expected, Read(AttachmentKind.Word, StyledWord(body, styles)));
        Assert.Equal(expected, Read(AttachmentKind.Word, Word(body)));
        Assert.Equal(expected, Read(AttachmentKind.Word, StyledWord(body, [])));
        Assert.Contains("# Ligne 0\n## Ligne 1\n# Ligne 2\n### Ligne 3", expected, StringComparison.Ordinal);
    }

    [Fact]
    public void The_main_part_is_the_one_the_relations_of_the_root_name()
    {
        Assert.Equal("Ailleurs", Read(AttachmentKind.Word, Word(Paragraph("Ailleurs"), "word/document2.xml")));
    }

    [Fact]
    public void A_relation_that_leaves_the_archive_is_ignored_and_a_word_file_without_its_main_part_is_unreadable()
    {
        // A part of that name exists at the root of the archive: read, it would give its text.
        var content = Archive(("_rels/.rels", Relations(("rId1", "officeDocument", "../../outside.xml"))),
            ("outside.xml", $"""<w:document xmlns:w="{W}"><w:body>{Paragraph("Hors de l'archive")}</w:body></w:document>"""));

        Assert.Null(Read(AttachmentKind.Word, content));
    }

    [Fact]
    public void A_file_in_the_strict_form_of_office_is_read_as_the_transitional_one()
    {
        const string strict = "http://purl.oclc.org/ooxml/wordprocessingml/main";
        var content = Archive(
            ("_rels/.rels", """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument" Target="word/document.xml"/></Relationships>"""),
            ("word/document.xml", $"""<w:document xmlns:w="{strict}"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Strict</w:t></w:r></w:p></w:body></w:document>"""));

        Assert.Equal("# Strict", Read(AttachmentKind.Word, content));
    }

    [Fact]
    public void A_document_without_text_says_so()
    {
        Assert.Equal("(the file holds no text)", Read(AttachmentKind.Word, Word("<w:p/>")));
    }

    [Fact]
    public void An_xml_with_a_dtd_is_refused_before_any_entity_is_read()
    {
        var content = Archive(
            ("_rels/.rels", Relations(("rId1", "officeDocument", "word/document.xml"))),
            ("word/document.xml", $"""<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY a "aaaaaaaaaa">]><w:document xmlns:w="{W}"><w:body><w:p><w:r><w:t>&a;</w:t></w:r></w:p></w:body></w:document>"""));

        Assert.Null(Read(AttachmentKind.Word, content));
    }

    [Fact]
    public void A_content_that_is_no_archive_is_unreadable()
    {
        Assert.Null(Read(AttachmentKind.Excel, "%PDF-1.7 not an archive"u8.ToArray()));
        Assert.Null(Read(AttachmentKind.Visio, Word(Paragraph("Un fichier Word"))));
    }

    [Fact]
    public void An_entry_larger_than_its_limit_once_uncompressed_is_unreadable_as_a_bomb_of_compression()
    {
        var content = Word(Paragraph(new string('a', 5000)));

        Assert.NotNull(new DocumentTextReader(new OfficeLimits(10, 10_000, 100_000)).Read(AttachmentKind.Word, content));
        Assert.Null(new DocumentTextReader(new OfficeLimits(10, 2_000, 100_000)).Read(AttachmentKind.Word, content));
        Assert.Null(new DocumentTextReader(new OfficeLimits(10, 10_000, 2_000)).Read(AttachmentKind.Word, content));
    }

    [Theory]
    [InlineData("word/document.xml")]
    [InlineData("Word/Document.XML")]
    [InlineData("/word/document.xml")]
    public void An_archive_that_holds_an_entry_twice_is_unreadable_as_the_packages_are(string second)
    {
        // Office would refuse to open it, and which of the two is the document is anyone's guess (audit 3.2.0, ROB-MIN-04).
        static string Document(string text) =>
            $"""<w:document xmlns:w="{W}"><w:body>{Paragraph(text)}</w:body></w:document>""";
        var content = Archive(("_rels/.rels", Relations(("rId1", "officeDocument", "word/document.xml"))),
            ("word/document.xml", Document("Visite guidee")), (second, Document("Texte cache")));

        Assert.Null(Read(AttachmentKind.Word, content));
        Assert.Equal("Visite guidee", Read(AttachmentKind.Word, Archive(("_rels/.rels", Relations(("rId1", "officeDocument", "word/document.xml"))),
            ("word/document.xml", Document("Visite guidee")))));
    }

    [Fact]
    public void An_archive_of_too_many_entries_is_unreadable()
    {
        var content = Word(Paragraph("Texte"));

        Assert.NotNull(new DocumentTextReader(new OfficeLimits(2, 10_000, 100_000)).Read(AttachmentKind.Word, content));
        Assert.Null(new DocumentTextReader(new OfficeLimits(1, 10_000, 100_000)).Read(AttachmentKind.Word, content));
    }

    [Fact]
    public void A_text_past_its_bound_is_cut_and_says_so()
    {
        var text = new DocumentTextReader(textMax: 20).Read(AttachmentKind.Word, Word(Paragraph("Recevoir la demande d'achat") + Paragraph("Valider")));

        Assert.Equal("Recevoir la demande\n[The text was cut here: the application reads at most 20 characters of a file.]", text);
    }

    [Fact]
    public void An_excel_file_gives_its_sheets_and_rows_with_shared_and_inline_texts_booleans_errors_dates_times_and_durations()
    {
        const string styles = """
            <numFmts count="2"><numFmt numFmtId="164" formatCode="[h]:mm"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy\ hh:mm"/></numFmts>
            <cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs>
            <cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="20"/></cellXfs>
            """;
        const string process = """
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
            <row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="1"><v>46325</v></c><c r="C3" s="2"><v>1.5</v></c><c r="D3" s="3"><v>46325.5</v></c><c r="E3" s="4"><v>0.75</v></c></row>
            <row r="4"><c r="A4" t="inlineStr"><is><t>Valider</t></is></c><c r="B4" t="b"><v>1</v></c><c r="C4"><v>0.30000000000000004</v></c><c r="D4" t="e"><v>#DIV/0!</v></c><c r="E4" t="str"><f>A4&amp;"x"</f><v>Validerx</v></c></row>
            <row r="5"/>
            <row r="6"><c r="A6"/></row>
            """;
        var content = Excel([("Processus", process, false), ("Cachée", """<row r="2"><c r="B2"><v>42</v></c></row>""", true)], ["Étape", "Durée", "Recevoir"], styles);

        var text = Read(AttachmentKind.Excel, content);

        Assert.Equal("## Sheet \"Processus\"\n1\tÉtape\t\tDurée\n3\tRecevoir\t2026-10-30\t36:00\t2026-10-30 12:00\t18:00\n4\tValider\tTRUE\t0.3\t#DIV/0!\tValiderx\n\n"
            + "## Sheet \"Cachée\" (hidden)\n2\t\t42", text);
    }

    [Fact]
    public void The_dates_of_a_workbook_of_1904_count_from_its_first_day()
    {
        var content = Excel([("Dates", """<row r="1"><c r="A1" s="1"><v>0</v></c></row>""", false)], styles: """<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs>""",
            date1904: true);

        Assert.Equal("## Sheet \"Dates\"\n1\t1904-01-01", Read(AttachmentKind.Excel, content));
    }

    [Fact]
    public void A_cell_without_reference_follows_the_one_before_and_a_shared_text_out_of_range_is_empty()
    {
        var content = Excel([("Feuille", """<row r="7"><c r="B7"><v>1</v></c><c><v>2</v></c><c r="E7" t="s"><v>9</v></c></row>""", false)], ["seul"]);

        Assert.Equal("## Sheet \"Feuille\"\n7\t\t1\t2", Read(AttachmentKind.Excel, content));
    }

    [Fact]
    public void A_visio_drawing_gives_its_shapes_with_their_master_place_and_size_and_the_links_of_its_connectors()
    {
        var shapes = Shape("1", "Acheteur", "4", 4, 6, 8, 2)
            + Shape("10", "Recevoir la demande", "2", 1.5, 6.25, 1, 0.75)
            + Shape("11", "Valider", "2", 3, 6.25, 1, 0.75)
            + Shape("20", "Oui", "3")
            + Shape("30", null, null, 6, 3, 2, 1, Shape("31", "Archiver", "2", 0.5, 0.5, 1, 0.5), group: true)
            + Shape("40", null, null, 9, 9, 1, 1);
        const string connects = """<Connects><Connect FromSheet="20" FromCell="BeginX" ToSheet="10"/><Connect FromSheet="20" FromCell="EndX" ToSheet="11"/></Connects>""";
        var content = Visio([("Achats", $"<Shapes>{shapes}</Shapes>{connects}", false), ("Fond", Shape("50", "Logo"), true), ("Vide", "", false)],
            [("2", "Process"), ("3", "Dynamic connector"), ("4", "Swimlane")]);

        var text = Read(AttachmentKind.Visio, content);

        const string heading = "Shapes (identifier, text, master, centre x and y and size in inches, y growing upwards):\n";
        Assert.Equal("## Page \"Achats\"\n" + heading
            + "- 1 \"Acheteur\" [Swimlane] at (4, 6) size 8 x 2\n"
            + "- 10 \"Recevoir la demande\" [Process] at (1.5, 6.25) size 1 x 0.75\n"
            + "- 11 \"Valider\" [Process] at (3, 6.25) size 1 x 0.75\n"
            + "- 31 \"Archiver\" [Process] at (5.5, 3) size 1 x 0.5\n"
            + "Links (from the begin of a connector to its end):\n"
            + "- 10 \"Recevoir la demande\" -> 11 \"Valider\" : \"Oui\"\n\n"
            + "## Page \"Vide\"\n" + heading.TrimEnd('\n'), text);
    }

    [Fact]
    public void A_drawing_that_repeats_an_identifier_or_leaves_one_out_is_read_its_links_naming_the_first_shape_of_an_identifier()
    {
        // Written by another tool: two shapes « 1 », one shape without identifier (audit 4.4: refused by an error of the server).
        var shapes = Shape("1", "Recevoir", null, 1, 1, 1, 1) + Shape("1", "Doublon", null, 2, 2, 1, 1) + Shape("", "Sans numéro", null, 3, 3, 1, 1)
            + Shape("", "Autre sans numéro", null, 4, 4, 1, 1) + Shape("2", "Valider", null, 5, 5, 1, 1) + Shape("9", null);
        const string connects = """<Connects><Connect FromSheet="9" FromCell="BeginX" ToSheet="1"/><Connect FromSheet="9" FromCell="EndX" ToSheet="2"/></Connects>""";
        var content = Visio([("Page-1", $"<Shapes>{shapes}</Shapes>{connects}", false)]);

        var text = Read(AttachmentKind.Visio, content)!;

        Assert.Contains("\"Doublon\"", text, StringComparison.Ordinal);
        Assert.Contains("\"Autre sans numéro\"", text, StringComparison.Ordinal);
        Assert.EndsWith("- 1 \"Recevoir\" -> 2 \"Valider\"", text, StringComparison.Ordinal);
    }

    [Fact]
    public void A_negative_style_reads_the_cell_as_a_number_and_a_date_past_the_calendar_of_its_workbook_as_its_number()
    {
        // 2 958 000 days: 22/09/9998 from 1899, past 31/12/9999 from 1904; 2 958 465.9999999: 10000-01-01 once rounded to the second.
        const string styles = """<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs>""";
        const string row = """<row r="1"><c r="A1" s="-1"><v>12.5</v></c><c r="B1" s="1"><v>2958000</v></c><c r="C1" s="1"><v>2958465.9999999</v></c></row>""";

        Assert.Equal("## Sheet \"Dates\"\n1\t12.5\t2958000\t2958465.9999999",
            Read(AttachmentKind.Excel, Excel([("Dates", row, false)], styles: styles, date1904: true)));
        Assert.Equal("## Sheet \"Dates\"\n1\t12.5\t9998-09-22\t2958465.9999999",
            Read(AttachmentKind.Excel, Excel([("Dates", row, false)], styles: styles)));
    }

    [Fact]
    public void A_connector_glued_at_one_end_and_a_shape_linked_without_text_are_said()
    {
        var shapes = Shape("1", null, null, 1, 1, 1, 1) + Shape("2", null);
        var content = Visio([("Page-1", $"""<Shapes>{shapes}</Shapes><Connects><Connect FromSheet="2" FromCell="EndX" ToSheet="1"/></Connects>""", false)]);

        var text = Read(AttachmentKind.Visio, content)!;

        Assert.Contains("- 1 (no text) at (1, 1) size 1 x 1\n", text, StringComparison.Ordinal);
        Assert.EndsWith("- (not glued) -> 1 (no text)", text, StringComparison.Ordinal);
    }

    private static byte[] NestedVisioShapes(int depth, bool wrapInShapes)
    {
        var body = new System.Text.StringBuilder();
        for (var level = 1; level < depth; level++)
        {
            body.Append(System.Globalization.CultureInfo.InvariantCulture,
                $"""<Shape ID="{level}" Type="Group"><Cell N="PinX" V="2"/><Cell N="PinY" V="3"/><Cell N="Width" V="2"/><Cell N="Height" V="2"/>""");
            if (wrapInShapes)
                body.Append("<Shapes>");
        }
        body.Append(System.Globalization.CultureInfo.InvariantCulture,
            $"""<Shape ID="{depth}"><Cell N="PinX" V="1"/><Cell N="PinY" V="1"/><Cell N="Width" V="2"/><Cell N="Height" V="2"/><Text>Leaf</Text></Shape>""");
        for (var level = 1; level < depth; level++)
            body.Append(wrapInShapes ? "</Shapes></Shape>" : "</Shape>");
        return Visio([("Page-1", $"<Shapes>{body}</Shapes>", false)]);
    }

    [Fact]
    public void A_visio_drawing_with_deeply_nested_shapes_is_unreadable()
    {
        Assert.Equal(63, OfficeLimits.Default.MaxShapeDepth);
        // Real Visio XML nests each group inside <Shapes><Shape> (depth 2n, leaf text at 2n + 2): 62 groups + 1 leaf = 63 shapes at XML depth 128.
        var atVisioLimit = Read(AttachmentKind.Visio, NestedVisioShapes(63, wrapInShapes: true));
        Assert.NotNull(atVisioLimit);
        Assert.Contains("- 63 \"Leaf\" at (63, 125) size 2 x 2", atVisioLimit, StringComparison.Ordinal);
        Assert.Null(Read(AttachmentKind.Visio, NestedVisioShapes(64, wrapInShapes: true)));
        Assert.Null(Read(AttachmentKind.Visio, NestedVisioShapes(200, wrapInShapes: true)));
        // Direct <Shape> nesting without <Shapes> enforces the exact same 63-shape bound.
        Assert.NotNull(Read(AttachmentKind.Visio, NestedVisioShapes(63, wrapInShapes: false)));
        Assert.Null(Read(AttachmentKind.Visio, NestedVisioShapes(64, wrapInShapes: false)));
    }

    [Fact]
    public void An_office_xml_nested_beyond_the_depth_limit_is_unreadable()
    {
        var openWord = string.Concat(Enumerable.Repeat("<w:ins>", 150));
        var closeWord = string.Concat(Enumerable.Repeat("</w:ins>", 150));
        Assert.Null(Read(AttachmentKind.Word, Word(openWord + Paragraph("Deep") + closeWord)));
        // Skipped subtrees (w:rPr) and ReadSubtree (Visio Text) also enforce the XML depth bound.
        Assert.Null(Read(AttachmentKind.Word, Word($"<w:p><w:r><w:rPr>{openWord}{closeWord}</w:rPr><w:t>Text</w:t></w:r></w:p>")));
        var openVisio = string.Concat(Enumerable.Repeat("<g>", 150));
        var closeVisio = string.Concat(Enumerable.Repeat("</g>", 150));
        Assert.Null(Read(AttachmentKind.Visio, Visio([("Page-1", $"<Shapes><Shape ID=\"1\"><Text>{openVisio}Deep{closeVisio}</Text></Shape></Shapes>", false)])));
    }

    [Fact]
    public void Visio_shape_centres_are_computed_iteratively_without_recursion()
    {
        // 15 000 nested shapes would overflow the call stack with recursive Shape.Centre() (P0-INT-01).
        const int depth = 15_000;
        var reader = new DocumentTextReader(new OfficeLimits(10, 64L * 1024 * 1024, 256L * 1024 * 1024, MaxDepth: 20_000, MaxShapeDepth: 20_000));
        var text = reader.Read(AttachmentKind.Visio, NestedVisioShapes(depth, wrapInShapes: false));
        Assert.NotNull(text);
        Assert.Contains($"- {depth} \"Leaf\" at ({depth}, {2 * depth - 1}) size 2 x 2", text, StringComparison.Ordinal);
    }
}
