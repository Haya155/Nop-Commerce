using Nop.Plugin.Widgets.SkincareAI.Models;

namespace Nop.Plugin.Widgets.SkincareAI.Services;

public sealed record RoutinePlan(IReadOnlyList<CatalogItem> Items, decimal Total, bool Complete, string MissingCategory);

public sealed class RoutineBuilder(ProductKnowledgeService catalog, RecommendationEngine engine)
{
    public async Task<RoutinePlan> BuildAsync(ConversationState state, CancellationToken ct = default)
    {
        var all = await catalog.ReadAsync();
        var available = all.Where(p => p.Available && p.Price.HasValue).ToList();
        var groups = new[] { "Cleansers", "Serums & Treatments", "Moisturizers", "Sunscreens" }
            .Select(category => available.Where(p => p.Category.Split(',').Any(c => c.Trim().Equals(category, StringComparison.OrdinalIgnoreCase)))
                .Where(p => string.IsNullOrWhiteSpace(state.SkinType) || p.Specs.Contains("Skin Type: " + state.SkinType, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(p => p.Specs.Contains("Skin Concern: " + state.Concern, StringComparison.OrdinalIgnoreCase))
                .ThenBy(p => p.Price).ToList()).ToList();
        var selected = new List<CatalogItem>();
        foreach (var group in groups)
        {
            var pick = group.FirstOrDefault(p => selected.Sum(x => x.Price!.Value) + p.Price!.Value <= (state.MaxPrice ?? decimal.MaxValue));
            if (pick != null) selected.Add(pick);
        }
        var total = selected.Sum(p => p.Price!.Value);
        var missing = groups.Zip(new[] { "Cleansers", "Serums & Treatments", "Moisturizers", "Sunscreens" }).FirstOrDefault(x => x.First.Count == 0).Second ?? "";
        return new RoutinePlan(selected, total, selected.Count == 4, missing);
    }
}
