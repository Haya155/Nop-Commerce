namespace Nop.Plugin.Widgets.SkincareAI.Models;

public sealed class ConversationState
{
    public int StoreId { get; set; }
    public int CustomerId { get; set; }
    public string Language { get; set; } = "en";
    public string SkinType { get; set; } = "";
    public string Concern { get; set; } = "";
    public string RequestedCategory { get; set; } = "";
    public string Brand { get; set; } = "";
    public string Size { get; set; } = "";
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    public string Intent { get; set; } = "";
    public string PendingClarification { get; set; } = "";
    public List<CatalogReference> Recommendations { get; set; } = [];
    public List<CatalogReference> ReferencedProducts { get; set; } = [];
    public PendingCartState? PendingCart { get; set; }
    public DateTime UpdatedUtc { get; set; } = DateTime.UtcNow;
}

public sealed record CatalogReference(int ProductId, string Name, string Size, decimal? Price, string AttributesXml = "");
public sealed class PendingCartState
{
    public List<PendingCartItem> Items { get; set; } = [];
    public string ConfirmationToken { get; set; } = Guid.NewGuid().ToString("N");
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
}
public sealed record PendingCartItem(int ProductId, string Size, int Quantity, decimal? Price, string AttributesXml = "");
