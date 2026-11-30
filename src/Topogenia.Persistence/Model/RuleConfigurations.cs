// RuleConfigurations.cs
// Tables of the business rules of a project (plan 3.5, ADR 118): the header of its rule set beside the project, and each rule under its number beside the header; texts of a rule as their JSON list.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Persistence.Model;

/// <summary>
/// `project_rule_set`: one line at most per project, keyed by it. Neither it nor its rules carry a version (ADR 118): a
/// load replaces them as a whole, checked on the version of the project. The widths are those of the core, counted in
/// code points, which its constants keep to itself: written here as literals, in UTF-16 units for an entered text (SQL
/// Server counts `nvarchar(n)` in units, a character outside the basic plane is two).
/// </summary>
internal sealed class RuleSetConfiguration : IEntityTypeConfiguration<RuleSet>
{
    public void Configure(EntityTypeBuilder<RuleSet> builder)
    {
        builder.ToTable(TableNames.ProjectRuleSet);
        builder.KeyGivenByTheApplication(set => set.ProjectId);
        builder.References<RuleSet, Project>(set => set.ProjectId);
        builder.References<RuleSet, AppUser>(set => set.LoadedBy);
        // A language code of the source, 35 characters at most (the core).
        builder.Ascii(set => set.DefaultLanguage, 35);
        // The date and time the source gives itself, kept as written, 40 characters at most (the core).
        builder.Ascii(set => set.GeneratedAt, 40);
        // The name of the file loaded, cut to 255 code points by the core: 510 UTF-16 units.
        builder.Text(set => set.SourceName, 510);
    }
}

/// <summary>
/// `project_rule`: the rules of a project, keyed by the project then the number as its source writes it (two numbers
/// that differ by case are two rules: the columns compare in binary, ADR 038), each beside the header of its rule set,
/// which goes after them (no cascade). Its three texts are JSON lists (<see cref="RuleTextConverter"/>), unbounded and
/// never null; an empty example is the empty list.
/// </summary>
internal sealed class RuleConfiguration : IEntityTypeConfiguration<Rule>
{
    public void Configure(EntityTypeBuilder<Rule> builder)
    {
        builder.ToTable(TableNames.ProjectRule);
        builder.KeyGivenByTheApplication(rule => new { rule.ProjectId, rule.Id });
        builder.References<Rule, RuleSet>(rule => rule.ProjectId);
        // The number of the key compared to the code point, as the core and the binary collation compare it: the provider of
        // SQL Server compares a text key ignoring case and would take `PRET-002` and `pret-002` for one rule in a context.
        builder.Ascii(rule => rule.Id, RuleIdList.MaxLength).HasColumnName("rule_id").Metadata.SetValueComparer(OrdinalText.Comparer);
        builder.Property(rule => rule.Id).Metadata.SetProviderValueComparer(OrdinalText.Comparer);
        builder.Property(rule => rule.Title).HasConversion(new RuleTextConverter());
        builder.Property(rule => rule.Text).HasConversion(new RuleTextConverter());
        // No example is the empty list `[]`: the property is a structure, never null, and so is its column (RuleTextConverter).
        builder.Property(rule => rule.Example).HasConversion(new RuleTextConverter());
        builder.Code(rule => rule.Status, 8);
        builder.Property(rule => rule.SourceVersion);
        // Who approved the rule, 200 code points at most (the core): 400 UTF-16 units. Its trailing spaces are kept (StoredTexts.TrailingSpaceKept).
        builder.Text(rule => rule.ApprovedBy, 400);
        builder.Property(rule => rule.ApprovedOn);
        builder.Property(rule => rule.UpdatedOn);
        // An address in printable ASCII, 2 000 characters at most (the core).
        builder.Ascii(rule => rule.Url, 2000);
    }
}

/// <summary>A text compared to the code point (ADR 038): equality and hash ordinal, a snapshot that is the text itself.</summary>
internal static class OrdinalText
{
    public static ValueComparer<string> Comparer { get; } =
        new((left, right) => string.Equals(left, right, StringComparison.Ordinal), text => text.GetHashCode(StringComparison.Ordinal), text => text);
}
