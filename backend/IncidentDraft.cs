using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafeRoute.Api;

internal sealed record IncidentDraft(string? Node = null, string? Kind = null, int? Severity = null)
{
    private const RegexOptions IgnoreCase = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
    private static readonly (string Kind, string Pattern)[] Types = [
        ("Road collision", @"\b(crash|collision|accident)\b"), ("Medical emergency", @"\b(medical|illness)\b"),
        ("Fire response", @"\bfire\b"), ("Interfacility transfer", @"\btransfer\b"),
        ("Other emergency", @"\bother emergency\b")
    ];

    public static IncidentDraft Restore(string? saved, Dictionary<string, string> sites)
    {
        if (saved == null) return new();
        if (saved.StartsWith('{'))
        {
            try { return JsonSerializer.Deserialize<IncidentDraft>(saved) ?? new(); }
            catch (JsonException) { /* Older workspaces stored the dispatcher's literal text. */ }
        }
        return new IncidentDraft().Update(saved, sites);
    }

    public IncidentDraft Update(string text, Dictionary<string, string> sites)
    {
        var nodes = new HashSet<string>();
        var remaining = text;
        // Match whole place names first so "Medical" in West Medical Centre is part of the location.
        // Longer names take precedence at the same position. Duplicate labels still need a node ID.
        var labels = sites.Where(s => text.Contains(s.Value, StringComparison.OrdinalIgnoreCase))
            .GroupBy(s => s.Value, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Key.Length);
        foreach (var label in labels)
        {
            var pattern = new Regex(@"(?<![\w-])" + Regex.Escape(label.Key) + @"(?![\w-])", IgnoreCase);
            if (!pattern.IsMatch(remaining)) continue;
            nodes.UnionWith(label.Select(s => s.Key));
            remaining = pattern.Replace(remaining, " ");
        }
        foreach (Match match in Regex.Matches(remaining, @"\b(?:at|near|node)\s+([a-z][a-z0-9-]*)\b", IgnoreCase))
        {
            string id = match.Groups[1].Value.ToLowerInvariant();
            if (sites.ContainsKey(id)) nodes.Add(id);
        }
        var bareId = text.Trim().ToLowerInvariant();
        if (sites.ContainsKey(bareId)) nodes.Add(bareId);

        var kinds = Types.Where(t => Regex.IsMatch(remaining, t.Pattern, IgnoreCase)).ToArray();
        var node = nodes.Count switch {
            0 when !Regex.IsMatch(remaining, @"\b(at|near|node|location)\b", IgnoreCase) => Node,
            1 => nodes.Single(),
            _ => null
        };
        var kind = kinds.Length switch { 0 => Kind, 1 => kinds[0].Kind, _ => null };
        return new(node, kind, ReadSeverity(remaining));
    }

    private int? ReadSeverity(string text)
    {
        // Keep numeric alternatives and ranges together so "severity 2 or 5" asks for a choice.
        var mentions = Regex.Matches(text,
            @"\b(?:severity|priority|level)\b\s*[:=]?\s*([+-]?\d+(?:\.\d+)?(?:\s*(?:or|and|to|[/,&–-])\s*[+-]?\d+(?:\.\d+)?)*)?", IgnoreCase);
        var values = mentions.Select(m => m.Groups[1].Value).Distinct().ToArray();
        if (values.Length == 0)
        {
            if (Severity != null || !Regex.IsMatch(text.Trim(), @"^[1-5][.!]?$")) return Severity;
            return text.Trim()[0] - '0';
        }
        return values is [var value] && value.Length == 1 && value[0] is >= '1' and <= '5'
            ? value[0] - '0' : null;
    }
}
