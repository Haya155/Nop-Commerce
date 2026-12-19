using Nop.Plugin.Widgets.SkincareAI.Models;

namespace Nop.Plugin.Widgets.SkincareAI.Services;

public sealed class RecommendationEngine(ProductKnowledgeService catalog)
{
    public async Task<IReadOnlyList<CatalogItem>> RecommendAsync(ConversationState state, int limit = 5)
    {
        var products = await catalog.ReadAsync();
        var result = products.Where(p => p.Available && p.Price.HasValue)
            .Where(p => string.IsNullOrWhiteSpace(state.RequestedCategory) || p.Category.Split(',').Any(c => c.Trim().Equals(state.RequestedCategory, StringComparison.OrdinalIgnoreCase)))
            .Where(p => string.IsNullOrWhiteSpace(state.SkinType) || p.Specs.Split(';').Any(x => x.Trim().Equals("Skin Type: " + state.SkinType, StringComparison.OrdinalIgnoreCase)))
            .Where(p => !state.MaxPrice.HasValue || p.Price <= state.MaxPrice)
            .Where(p => string.IsNullOrWhiteSpace(state.Size) || p.Size.Replace(" ", "").Equals(state.Size.Replace(" ", ""), StringComparison.OrdinalIgnoreCase))
            .Select(p => new { Product = p, Score = Score(p, state) })
            .OrderByDescending(x => x.Score).ThenBy(x => x.Product.Price)
            .Take(limit).Select(x => x.Product).ToList();
        return result;
    }

    private static int Score(CatalogItem p, ConversationState state)
    {
        var score = 0;
        if (!string.IsNullOrWhiteSpace(state.SkinType) && p.Specs.Contains("Skin Type: " + state.SkinType, StringComparison.OrdinalIgnoreCase)) score += 50;
        if (!string.IsNullOrWhiteSpace(state.Concern) && p.Specs.Contains("Skin Concern: " + state.Concern, StringComparison.OrdinalIgnoreCase)) score += 30;
        if (p.Available) score += 10;
        return score;
    }
}
