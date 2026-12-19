using Nop.Services.Media;
using System.Net;
using System.Text.RegularExpressions;
using Nop.Core;
using Nop.Core.Domain.Catalog;
using Nop.Core.Domain.Directory;
using Nop.Services.Catalog;
using Nop.Services.Directory;
using Nop.Services.Security;
using Nop.Services.Seo;
namespace Nop.Plugin.Widgets.SkincareAI.Services;
public record CatalogItem(int Id, string Name, string Category, string Specs, string Description, string Size, decimal? Price, bool Available, string Link, string Image, string AttributesXml = "");
public class ProductKnowledgeService(IProductService products, ICategoryService categories, ISpecificationAttributeService specs, IProductAttributeService attributes, IProductAttributeParser parser, IPriceCalculationService prices, IWorkContext work, IStoreContext stores, IPermissionService permissions, IUrlRecordService urls, ICurrencyService currencies, CurrencySettings currencySettings, IPictureService pictures)
{
    public static string Clean(string? value) => WebUtility.HtmlDecode(Regex.Replace(value ?? "", "<[^>]*>", " ")).Trim();
    public async Task<string> CurrencyAsync() => (await currencies.GetCurrencyByIdAsync(currencySettings.PrimaryStoreCurrencyId))?.CurrencyCode ?? "";
    public async Task<List<CatalogItem>> ReadAsync()
    {
        var store = await stores.GetCurrentStoreAsync(); var customer = await work.GetCurrentCustomerAsync();
        var canPrice = await permissions.AuthorizeAsync(StandardPermission.PublicStore.DISPLAY_PRICES, customer);
        var cats = (await categories.GetAllCategoriesAsync(store.Id)).ToDictionary(x => x.Id, x => x.Name);
        var result = new List<CatalogItem>();
        var now = DateTime.UtcNow;
        var list = await products.SearchProductsAsync(pageSize: 500, storeId: store.Id, visibleIndividuallyOnly: true, productType: ProductType.SimpleProduct);
        foreach (var p in list)
        {
            if (p.Deleted || !p.Published || p.AvailableStartDateTimeUtc > now || p.AvailableEndDateTimeUtc < now) continue;
            var cat = string.Join(", ", (await categories.GetProductCategoriesByProductIdAsync(p.Id)).Where(x => cats.ContainsKey(x.CategoryId)).Select(x => cats[x.CategoryId]));
            var info = new List<string>(); string size = "";
            foreach (var mapping in await specs.GetProductSpecificationAttributesAsync(productId: p.Id, showOnProductPage: true))
            {
                var option = await specs.GetSpecificationAttributeOptionByIdAsync(mapping.SpecificationAttributeOptionId);
                if (option == null) continue;
                var spec = await specs.GetSpecificationAttributeByIdAsync(option.SpecificationAttributeId);
                if (spec == null) continue;
                info.Add(spec.Name + ": " + option.Name);
                if (spec.Name.Equals("Product Size", StringComparison.OrdinalIgnoreCase)) size = option.Name;
            }
            var slug = await urls.GetSeNameAsync(p.Id, nameof(Product));
            var link = string.IsNullOrWhiteSpace(slug) ? "" : "/" + Uri.EscapeDataString(slug);
            var picture = (await pictures.GetPicturesByProductIdAsync(p.Id, 1)).FirstOrDefault();
            var image = picture == null ? "" : await pictures.GetPictureUrlAsync(picture.Id, 160);
            var desc = Clean(string.IsNullOrWhiteSpace(p.ShortDescription) ? p.FullDescription : p.ShortDescription);
            if (desc.Length > 650) desc = desc[..650] + "…";
            var mappings = await attributes.GetProductAttributeMappingsByProductIdAsync(p.Id);
            var combinations = await attributes.GetAllProductAttributeCombinationsAsync(p.Id);
            bool quote = canPrice && !p.CallForPrice && !p.CustomerEntersPrice && !p.IsRental && p.OrderMinimumQuantity <= 1;
            if (p.ManageInventoryMethod == ManageInventoryMethod.ManageStockByAttributes && combinations.Count > 0)
            {
                foreach (var c in combinations)
                {
                    var values = await parser.ParseProductAttributeValuesAsync(c.AttributesXml);
                    decimal? price = null;
                    if (quote && values.All(v => !v.CustomerEntersQty && v.AttributeValueType == AttributeValueType.Simple))
                    {
                        decimal adjustment = 0;
                        foreach (var v in values) adjustment += await prices.GetProductAttributeValuePriceAdjustmentAsync(p, v, customer, store);
                        var calculated = await prices.GetFinalPriceAsync(p, customer, store, c.OverriddenPrice, adjustment, false, 1, null, null);
                        price = calculated.finalPrice;
                    }
                    result.Add(new(p.Id, p.Name, cat, string.Join("; ", info), desc, string.Join(" / ", values.Select(v => v.Name)), price, !p.DisableBuyButton && c.StockQuantity > 0, link, image, c.AttributesXml));
                }
            }
            else
            {
                decimal? price = quote && mappings.Count == 0 ? (await prices.GetFinalPriceAsync(p, customer, store, includeDiscounts: false)).finalPrice : null;
                bool available = !p.DisableBuyButton && mappings.Count == 0 && (p.ManageInventoryMethod == ManageInventoryMethod.DontManageStock || (p.ManageInventoryMethod == ManageInventoryMethod.ManageStock && p.StockQuantity > 0));
                result.Add(new(p.Id, p.Name, cat, string.Join("; ", info), desc, size, price, available, link, image));
            }
        }
        return result;
    }
}
