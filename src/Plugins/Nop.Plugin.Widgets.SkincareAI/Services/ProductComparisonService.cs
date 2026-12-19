namespace Nop.Plugin.Widgets.SkincareAI.Services;

public sealed record ProductComparison(IReadOnlyList<CatalogItem> Products, string Summary);

public sealed class ProductComparisonService(ProductKnowledgeService catalog)
{
    public async Task<ProductComparison> CompareAsync(string query, CancellationToken ct = default)
    {
        var terms = query.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var products = (await catalog.ReadAsync()).Where(p => terms.Any(t => p.Name.Contains(t, StringComparison.OrdinalIgnoreCase)))
            .OrderBy(p => p.Price).Take(6).ToList();
        var summary = products.Count == 0 ? "No matching products found." : string.Join("\n", products.Select(p => $"{p.Name} | {p.Size} | {p.Price:0.00} | {p.Specs}"));
        return new ProductComparison(products, summary);
    }
}
