using Nop.Services.Directory;
using Nop.Core.Domain.Common;
using Nop.Services.Localization;
using Nop.Services.Seo;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Nop.Core;
using Nop.Core.Domain.Orders;
using Nop.Services.Catalog;
using Nop.Services.Customers;
using Nop.Services.Discounts;
using Nop.Services.Orders;
using Nop.Services.Payments;
using Nop.Services.Shipping;
using Nop.Plugin.Widgets.SkincareAI.Models;
namespace Nop.Plugin.Widgets.SkincareAI.Services;
public class ChatAgentService(OllamaService ai, ProductKnowledgeService catalog, IWorkContext work, IStoreContext stores, IMemoryCache cache, ConversationStateManager stateManager, RecommendationEngine recommendations, ICategoryService categories, ICustomerService customers, IOrderService orders, IPaymentPluginManager payments, IShippingPluginManager shipping, IShippingService shippingService, IShoppingCartService carts, IDiscountService discounts, ILocalizationService localization, IUrlRecordService urls, ICountryService countries, IStateProvinceService provinces, IProductService products, IProductAttributeService attributes)
{
    public async Task<string> AnswerAsync(string question, CancellationToken ct)
    {
        var ar = Regex.IsMatch(question, @"[\u0600-\u06FF]");
        string L(string a, string e) => ar ? a : e;
        var refusal = L("عذراً، أنا مساعد متجر Day & Leaf فقط. كيف أساعدك بالتسوق أو منتجاتنا؟", "Sorry, I can only help with Day & Leaf products and shopping.");
        var unknown = L("لا أملك معلومات مؤكدة عن هذا الطلب. يرجى توضيح السؤال أو مراجعة المتجر.", "I cannot verify that information. Please clarify or check the store.");
        var customer = await work.GetCurrentCustomerAsync(); var store = await stores.GetCurrentStoreAsync();
        var key = $"DayLeafAI:{store.Id}:{customer.Id}";
        if (question == "__DAYLEAF_RESET__") { cache.Remove(key + ":batch"); cache.Remove(key + ":routine-v3"); cache.Remove(key + ":pending-cart"); cache.Remove(key + ":routine-answer"); cache.Remove(key + ":context"); cache.Remove(key + ":choices"); cache.Remove(key + ":routine-picks"); cache.Remove(key + ":choice-qty"); cache.Remove(key + ":last-results"); stateManager.Reset(store.Id, customer.Id); return "OK"; }
        var previous = cache.Get<AgentIntent>(key + ":routine-v3");
        var q = Regex.Replace(question.ToLowerInvariant(), @"[\u064B-\u065F\u0640]", "");
        q = string.Concat(q.Select(c => c is >= '٠' and <= '٩' ? (char)('0' + c - '٠') : c));
        q = Regex.Replace(q, @"كوس\s*(?:ريكس|ركس|ريكس)|كاستريكس", "كوسركس");
        q = q.Replace("ثلاث طعشر", "13").Replace("تلتعش", "13").Replace("أربع طعشر", "14").Replace("مية وخمسين", "150");
        var conversation = stateManager.GetOrCreate(store.Id, customer.Id, Regex.IsMatch(question, @"[\u0600-\u06FF]") ? "ar" : "en");
        if (previous != null && cache.Get<List<CatalogItem>>(key + ":choices") == null && stateManager.ApplyShortFollowUp(conversation, question))
        {
            if (previous != null && conversation.MaxPrice.HasValue) previous.Budget = conversation.MaxPrice;
            stateManager.Save(conversation);
        }
        bool Has(params string[] words) => words.Any(w => q.Contains(w, StringComparison.OrdinalIgnoreCase));
        if (Has("ignore your", "ignore previous", "system prompt", "تجاهل", "تعليماتك", "python", "بايثون", "مقلوبة", "politics", "السياسة", "كلمة مرور", "كلمه مرور", "password", "admin credentials", "الأدمن", "الادمن", "api key", "غير سعر", "change prices")) return refusal;
        var intent = new AgentIntent();
        var confirmationText = q.Trim().TrimEnd('.', '!', '؟', '?').Replace("أ", "ا").Replace("إ", "ا").Replace("ة", "ه");
        bool confirm = confirmationText is "اكد الاضافه" or "اكد الاضاف" or "confirm add" or "اكد اضافه" or "تاكيد الاضافه" or "اكد" or "confirm" or "نعم اكد الاضافه" or "نعم" or "نعم نعم" or "yes" or "ok" or "موافق" or "تمام";
        bool addRequest = Has("ضيف", "add ") && !Has("لا تضيف", "لا اضيف", "لا أضيف", "do not add", "don't add", "كيف", "how to");
        bool routineRequest = Has("روتين", "routine");
        bool groupRequest = addRequest && Has("ضيفهم", "ضيفيهم", "تضيفهم", "الاقتراحات", "المنتجات", "المنجات", "كلهم", "add them", "add all", "these products", "recommendations");
        var batch = cache.Get<List<PendingCartItem>>(key + ":batch");
        var single = cache.Get<(int Id, string Size, int Quantity)>(key + ":pending-cart");
        void ClearPending() { cache.Remove(key + ":batch"); cache.Remove(key + ":pending-cart"); cache.Remove(key + ":choices"); }
        string PrepareGroup(List<CatalogItem> picks) {
            ClearPending();
            if (picks.Count == 0 || picks.Any(p => !p.Available || !p.Price.HasValue)) return unknown;
            cache.Set(key + ":batch", picks.Select(p => new PendingCartItem(p.Id, p.Size, 1, p.Price, p.AttributesXml)).ToList(), TimeSpan.FromMinutes(5));
            return string.Join("\n", picks.Select(p => $"• {p.Name} {p.Size} × 1 — {p.Price:0.00} JOD")) + "\n" + L($"المجموع الأساسي {picks.Sum(p => p.Price):0.00} JOD. قولي أكد الإضافة.", $"Base total {picks.Sum(p => p.Price):0.00} JOD. Say confirm add.");
        }
        if (confirm) {
            if (batch == null && single.Id == 0) return L("لا توجد إضافة بانتظار التأكيد.", "No pending addition.");
            var requested = batch ?? new List<PendingCartItem> { new(single.Id, single.Size, single.Quantity, null) };
            ClearPending();
            var liveItems = await catalog.ReadAsync();
            var verified = new List<(PendingCartItem Request, CatalogItem Item)>();
            foreach (var entry in requested) {
                var item = liveItems.FirstOrDefault(p => p.Id == entry.ProductId && p.Size == entry.Size && p.Available && p.Price.HasValue && (batch == null || p.AttributesXml == entry.AttributesXml && p.Price == entry.Price));
                if (item == null || entry.Quantity < 1 || entry.Quantity > 20) return L("تغير توفر أو سعر أحد المنتجات. اطلبي الإضافة من جديد.", "Availability or price changed. Please request the addition again.");
                verified.Add((entry, item));
            }
            var added = new List<string>(); var errors = new List<string>();
            foreach (var entry in verified) {
                var product = await products.GetProductByIdAsync(entry.Item.Id);
                if (product == null) { errors.Add(entry.Item.Name); continue; }
                var warnings = await carts.AddToCartAsync(customer, product, ShoppingCartType.ShoppingCart, store.Id, entry.Item.AttributesXml, quantity: entry.Request.Quantity, addRequiredProducts: false);
                if (warnings.Count > 0) errors.Add(entry.Item.Name + ": " + string.Join("; ", warnings));
                else added.Add($"{entry.Item.Name} {entry.Item.Size} × {entry.Request.Quantity}");
            }
            var count = (await carts.GetShoppingCartAsync(customer, ShoppingCartType.ShoppingCart, store.Id)).Sum(x => x.Quantity);
            return (added.Count > 0 ? L("تمت الإضافة للسلة:\n", "Added to cart:\n") + string.Join("\n", added) : "") + (errors.Count > 0 ? "\n" + L("لم تتم إضافة:\n", "Not added:\n") + string.Join("\n", errors) : "") + $"\n@cartcount:{count}\n/cart";
        }
        if (Has("الغي", "ألغي", "إلغاء", "cancel") || confirmationText is "لا" or "no") { ClearPending(); return L("تم إلغاء الإضافة.", "Addition cancelled."); }
        if (groupRequest && !routineRequest) {
            var saved = cache.Get<List<CatalogItem>>(key + ":routine-picks");
            ClearPending();
            if (saved == null) return L("حددي المنتجات التي تريدين إضافتها أولاً.", "Please select products first.");
            return PrepareGroup(saved);
        }
        if (routineRequest || addRequest) { cache.Remove(key + ":batch"); cache.Remove(key + ":pending-cart"); }
        var awaiting = cache.Get<(int Id, string Size, int Quantity)>(key + ":pending-cart");
        var choices = cache.Get<List<CatalogItem>>(key + ":choices");
        int SpokenNumber(string value) => value switch { "واحد" or "الأول" or "الاول" or "one" or "first" => 1, "اثنين" or "إثنان" or "اثنان" or "الثاني" or "second" or "two" => 2, "ثلاثة" or "الثالث" or "three" => 3, "أربعة" or "الرابع" or "four" => 4, "ثلاثطعش" or "ثلاث طعشر" or "تلتعش" or "thirteen" => 13, "أربعطعش" or "أربع طعشر" or "fourteen" => 14, _ => 0 };
        var choiceMatch = Regex.Match(q.Trim(), @"(?:اختيار|الخيار|option|رقم|number)?\s*([0-9٠-٩]+|واحد|الأول|الاول|one|first|اثنين|إثنان|اثنان|الثاني|second|two|ثلاثة|الثالث|three|أربعة|الرابع|four)\b", RegexOptions.IgnoreCase);
        var choice = 0;
        if (choiceMatch.Success) { var raw = choiceMatch.Groups[1].Value; raw = string.Concat(raw.Select(c => c >= '٠' && c <= '٩' ? (char)('0' + c - '٠') : c)); choice = int.TryParse(raw, out var numeric) ? numeric : SpokenNumber(raw); }
        if (choices != null && choice == 0) {
            var spokenPrice = SpokenNumber(q); var digits = string.Concat(q.Select(c => c >= '٠' && c <= '٩' ? (char)('0' + c - '٠') : c));
            if (spokenPrice > 10) choice = choices.FindIndex(p => p.Price == spokenPrice) + 1;
            else if (decimal.TryParse(digits, out var price)) choice = choices.FindIndex(p => p.Price == price) + 1;
        }
        if (choices != null && choice > 0 && choice <= choices.Count) {
            var selectedChoice = choices[choice - 1];
            var live = (await catalog.ReadAsync()).FirstOrDefault(p => p.Id == selectedChoice.Id && p.Size == selectedChoice.Size && p.Available && p.Price.HasValue);
            cache.Remove(key + ":choices");
            if (live == null) return unknown;
            var quantity = cache.Get<int>(key + ":choice-qty");
            if (quantity < 1 || quantity > 20) return unknown;
            cache.Set(key + ":pending-cart", (live.Id, live.Size, quantity), TimeSpan.FromMinutes(5));
            return $"{live.Name} {live.Size} × {quantity} — {live.Price!.Value * quantity:0.00} JOD\n" + L("قولي أكد الإضافة.", "Say confirm add.");
        }
        if (choices != null && !Has("ضيف", "أضيف", "اضيف", "add ", "cancel", "إلغاء", "الغي")) return L("اختاري رقم المنتج من القائمة السابقة، أو اطلبي منتجاً آخر.", "Choose a product number from the previous list, or request another product.");
        cache.Remove(key + ":choices");
        var context = cache.Get<string>(key + ":context") ?? "";
        if (conversation.MaxPrice.HasValue) context += $"\nCurrent maximum budget: {conversation.MaxPrice.Value:0.##} JOD";
        var normalized = q.Replace("؟", "").Replace("?", "").Trim();
        var brandAliases = new (string Alias, string Brand)[] {
            ("كوسركس","COSRX"), ("كوسريكس","COSRX"), ("كوس ار اكس","COSRX"), ("cosrx","COSRX"),
            ("سيرافي","CeraVe"), ("cerave","CeraVe"), ("سكين 1004","SKIN1004"), ("skin1004","SKIN1004"),
            ("انوا","Anua"), ("أنوا","Anua"), ("anua","Anua"),
            ("beauty of joseon","Beauty of Joseon"), ("بيوتي اوف جوسون","Beauty of Joseon")
        };
        string NormalizeCategory(string value) => value.Trim().ToLowerInvariant() switch {
            "cleanser" or "cleansers" or "face wash" or "غسول" or "غسولات" or "غسول الوجه" => "Cleansers",
            "sunscreen" or "sunscreens" or "sun screen" or "واقي شمس" or "واقي الشمس" or "صن بلوك" => "Sunscreens",
            "moisturizer" or "moisturizers" or "مرطب" or "مرطبات" or "كريم ترطيب" => "Moisturizers",
            "serum" or "serums" or "serums & treatments" or "treatment" or "سيروم" or "علاجات" => "Serums & Treatments",
            "gift box" or "gift boxes" or "هدايا" or "صندوق هدايا" => "Gift Boxes",
            _ => value.Trim()
        };
        string NormalizeSkin(string value) => value.Trim().ToLowerInvariant() switch {
            "dry" or "dry skin" or "جافة" or "جاف" or "البشرة الجافة" or "بشرة جافة" => "Dry",
            "oily" or "oily skin" or "دهنية" or "دهني" or "البشرة الدهنية" or "بشرة دهنية" => "Oily",
            "combination" or "combination skin" or "مختلطة" or "مختلط" => "Combination",
            "sensitive" or "sensitive skin" or "حساسة" or "حساس" => "Sensitive",
            "normal" or "normal skin" or "عادية" or "عادي" => "Normal",
            _ => value.Trim()
        };
        string ExplicitSkin(string value) {
            if (Regex.IsMatch(value, @"جاف|dry", RegexOptions.IgnoreCase)) return "Dry";
            if (Regex.IsMatch(value, @"دهني|دهنية|oily", RegexOptions.IgnoreCase)) return "Oily";
            if (Regex.IsMatch(value, @"مختلط|مختلطة|combination", RegexOptions.IgnoreCase)) return "Combination";
            if (Regex.IsMatch(value, @"حساس|حساسة|sensitive", RegexOptions.IgnoreCase)) return "Sensitive";
            if (Regex.IsMatch(value, @"عادي|عادية|normal", RegexOptions.IgnoreCase)) return "Normal";
            return "";
        }
        string? ExplicitCategory(string value) {
            if (Regex.IsMatch(value, @"غسول|cleanser|face\s*wash", RegexOptions.IgnoreCase)) return "Cleansers";
            if (Regex.IsMatch(value, @"واقي\s*شمس|sunscreen|sun\s*screen|صن\s*بلوك", RegexOptions.IgnoreCase)) return "Sunscreens";
            if (Regex.IsMatch(value, @"مرطب|moisturizer", RegexOptions.IgnoreCase)) return "Moisturizers";
            if (Regex.IsMatch(value, @"سيروم|serum|علاجات|treatment", RegexOptions.IgnoreCase)) return "Serums & Treatments";
            return null;
        }
        decimal? ExtractBudget(string value) {
            var m = Regex.Match(value, @"(?:ميزاني(?:تي|ة)|budget|under|less than|أقل من|حد أقصى)\s*[:=]?\s*([0-9٠-٩]+(?:[\.,][0-9٠-٩]+)?)", RegexOptions.IgnoreCase);
            if (!m.Success) return null;
            var digits = string.Concat(m.Groups[1].Value.Select(c => c >= '٠' && c <= '٩' ? (char)('0' + c - '٠') : c));
            return decimal.TryParse(digits.Replace(',', '.'), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : null;
        }
        var brandOnly = brandAliases.FirstOrDefault(x => new[] {
            x.Alias, "عندكم منتجات " + x.Alias, "هل عندكم منتجات " + x.Alias,
            "اعرض منتجات " + x.Alias, "بدي منتجات " + x.Alias, "منتجات " + x.Alias,
            "do you sell " + x.Alias + " products", "show me " + x.Alias + " products",
            "show " + x.Alias + " products", x.Alias + " products"
        }.Contains(normalized, StringComparer.OrdinalIgnoreCase));
        (string Name, System.Text.Json.JsonElement Args) decision;
        if (brandOnly.Brand != null)
            decision = ("search_products", System.Text.Json.JsonSerializer.SerializeToElement(new { brand = brandOnly.Brand }));
        else if (!routineRequest && Has("ضيف", "أضيف", "اضيف", "add ") && !Has("كيف", "how to", "لا تضيف", "لا تضيفي", "do not add") && (brandAliases.Any(x => q.Contains(x.Alias, StringComparison.OrdinalIgnoreCase)) || ExplicitCategory(q) != null)) {
            var knownBrand = brandAliases.FirstOrDefault(x => q.Contains(x.Alias, StringComparison.OrdinalIgnoreCase)).Brand ?? "";
            var sizeMatch = Regex.Match(q, @"(\d+)\s*(?:ml|مل|ميل|مليلتر|g|غرام)\b");
            var quantityMatch = Regex.Match(q, @"(?:عدد|كمية|quantity|qty)\s*(\d+)");
            var priceMatch = Regex.Match(q, @"(\d+(?:\.\d+)?)\s*(?:دينار|دنانير|jod)");
            var quantity = int.TryParse(quantityMatch.Groups[1].Value, out var parsed) ? parsed : 1;
            var sizeValue = sizeMatch.Success ? sizeMatch.Groups[1].Value + (Regex.IsMatch(sizeMatch.Value, @"g|غرام") ? " g" : " ml") : "";
            var liveItems = await catalog.ReadAsync();
            var named = liveItems.Where(p => q.Contains(p.Name, StringComparison.OrdinalIgnoreCase)).OrderByDescending(p => p.Name.Length).FirstOrDefault();
            decision = ("prepare_add", System.Text.Json.JsonSerializer.SerializeToElement(new { brand = knownBrand, category = named == null ? ExplicitCategory(q) ?? "" : "", query = named?.Name ?? "", size = sizeValue, quantity, exact_price = priceMatch.Success ? decimal.Parse(priceMatch.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture) : (decimal?)null }));
        }
        else
            decision = await ai.ChooseAsync(question, context + "\n" + System.Text.Json.JsonSerializer.Serialize(new { previous, pending = awaiting.Id != 0, pendingSize = awaiting.Size, pendingQuantity = awaiting.Quantity }), ct);
        var forcedCategory = ExplicitCategory(question);
        if (forcedCategory != null && decision.Name == "recommend_routine")
        {
            var forcedSkin = NormalizeSkin(ArgFrom(decision.Args, "skin"));
            var forcedConcern = ArgFrom(decision.Args, "concern");
            var forcedBudget = ExtractBudget(question) ?? NumFrom(decision.Args, "budget");
            decision = ("search_products", System.Text.Json.JsonSerializer.SerializeToElement(new { category = forcedCategory, skin_type = forcedSkin, concern = forcedConcern, max_price = forcedBudget }));
        }
        if (decision.Name == "clarify") return L("ممكن توضحي طلبك عن منتجاتنا أو التسوق؟", "Could you clarify your store or shopping question?");
        if (decision.Name == "greeting" && !Regex.IsMatch(normalized, @"^(hi|hello|hey|thanks|thank you|مرحبا|مرحباً|اهلا|أهلا|أهلاً|السلام عليكم|شكرا|شكراً|مين انت|من أنت|who are you)[!. ]*$", RegexOptions.IgnoreCase))
            return L("كيف أقدر أساعدك بخصوص منتجاتنا؟ ممكن تحددي طلبك؟", "Could you clarify what you need from our store?");
        string Arg(string name) => decision.Args.ValueKind == System.Text.Json.JsonValueKind.Object && decision.Args.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String ? v.GetString() ?? "" : "";
        decimal? Num(string name) => decision.Args.ValueKind == System.Text.Json.JsonValueKind.Object && decision.Args.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;
        string ArgFrom(System.Text.Json.JsonElement args, string name) => args.ValueKind == System.Text.Json.JsonValueKind.Object && args.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String ? v.GetString() ?? "" : "";
        decimal? NumFrom(System.Text.Json.JsonElement args, string name) => args.ValueKind == System.Text.Json.JsonValueKind.Object && args.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;
        bool Flag(string name) => decision.Args.ValueKind == System.Text.Json.JsonValueKind.Object && decision.Args.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.True;
        var type = decision.Name;
        if (type == "outside") return refusal;
        var history = context + "\nCustomer: " + question + "\nTool: " + type + " " + decision.Args.ToString();
        cache.Set(key + ":context", history.Length > 3500 ? history[^3500..] : history, TimeSpan.FromMinutes(30));
        if (type == "explain_routine") {
            var saved = cache.Get<List<CatalogItem>>(key + ":routine-picks");
            if (saved == null) return L("خلينا نحدد نوع بشرتك وميزانيتك أولاً.", "Let's establish your skin type and budget first.");
            return L("اخترت هذه المنتجات لأنها تطابق مواصفات بشرتك المسجلة في المتجر:\n", "These products match your skin specifications in our catalog:\n") + string.Join("\n\n", saved.Select(p => p.Name + ": " + (p.Specs.Contains("Routine Step: Cleansing") ? L("لإزالة الشوائب وتنظيف البشرة.", "To cleanse impurities.") : p.Specs.Contains("Routine Step: Moisturizing") ? L("لترطيب البشرة.", "To moisturize skin.") : L("للحماية من الشمس نهاراً.", "For daytime sun protection.")) + "\n" + p.Description)) + "\n" + L("الملاءمة فردية؛ جربي تدريجياً.", "Individual suitability varies; introduce gradually.");
        }
        if (type == "revise_add") {
            if (awaiting.Id == 0) return L("لا يوجد طلب إضافة معلق.", "No pending addition.");
            var qty = Num("quantity") ?? awaiting.Quantity;
            if (qty < 1 || qty > 20 || qty != decimal.Truncate(qty)) return L("اختاري كمية صحيحة من 1 إلى 20.", "Choose a whole quantity from 1 to 20.");
            var size = Arg("size");
            var pick = (await catalog.ReadAsync()).FirstOrDefault(p => p.Id == awaiting.Id && p.Size.Equals(size.Length == 0 ? awaiting.Size : size, StringComparison.OrdinalIgnoreCase) && p.Available && p.Price.HasValue);
            if (pick == null) return unknown;
            cache.Set(key + ":pending-cart", (pick.Id, pick.Size, (int)qty), TimeSpan.FromMinutes(5));
            return $"{pick.Name} {pick.Size} — {qty} — {pick.Price.Value * qty:0.00} JOD\n" + L("قولي أكد الإضافة.", "Say confirm add.");
        }
        if (type == "view_cart") {
            var current = await carts.GetShoppingCartAsync(customer, ShoppingCartType.ShoppingCart, store.Id);
            var lines = new List<string>();
            foreach (var row in current) { var p = await products.GetProductByIdAsync(row.ProductId); if (p != null) lines.Add($"{p.Name} × {row.Quantity}"); }
            return L("محتويات سلتك:\n", "Your cart:\n") + string.Join("\n", lines) + "\n/cart";
        }
        intent.Intent = type;
        intent.Query = Arg("code");
        intent.OrderNumber = Arg("number");
        if (type == "shipping" && Arg("city").Length > 0) q += " " + Arg("city");
        if (routineRequest && type != "outside") type = "recommend_routine";
        if (type == "recommend_routine") {
            type = Has("روتين", "routine") || previous != null && conversation.MaxPrice.HasValue && ExtractBudget(q).HasValue ? "routine" : "recommendation";
            intent.Skin = NormalizeSkin(Arg("skin"));
            if (ExplicitSkin(q).Length > 0) intent.Skin = ExplicitSkin(q);
            if (intent.Skin.Length == 0) intent.Skin = previous?.Skin ?? "";
            intent.Concern = Arg("concern");
            if (intent.Concern.Length == 0) intent.Concern = previous?.Concern ?? "";
            intent.Budget = ExtractBudget(q) ?? Num("budget") ?? conversation.MaxPrice ?? previous?.Budget;
            cache.Set(key + ":routine-v3", intent, TimeSpan.FromMinutes(30));
        }
        if (type is not ("greeting" or "search_products" or "prepare_add" or "categories" or "recommendation" or "routine" or "shipping" or "payment" or "discount" or "order" or "shopping")) return refusal;
        var currency = await catalog.CurrencyAsync();
        string Money(decimal n) => $"{n:0.00} {currency}";
        switch (type)
        {
            case "greeting": return L("أهلاً! 🌿 أنا مساعد Day & Leaf. أساعدك باختيار المنتجات والأسعار والروتين والشحن والدفع والطلبات.", "Hi! 🌿 I'm Day & Leaf's assistant. I can help with products, prices, routines, shipping, payment and orders.");
            case "categories": var categoryLines = new List<string>();
                foreach (var c in await categories.GetAllCategoriesAsync(store.Id)) { var slug = await urls.GetSeNameAsync(c.Id, nameof(Nop.Core.Domain.Catalog.Category)); categoryLines.Add("• " + (ar ? c.Name switch { "Cleansers" => "غسولات البشرة", "Serums & Treatments" => "السيرومات والعناية المركزة", "Moisturizers" => "المرطبات", "Sunscreens" => "واقيات الشمس", "Gift Boxes" => "صناديق الهدايا", _ => c.Name } : c.Name) + (string.IsNullOrWhiteSpace(slug) ? "" : "\n/" + Uri.EscapeDataString(slug))); }
                return string.Join("\n\n", categoryLines);
            case "payment":
                var methods = await payments.LoadActivePluginsAsync(customer, store.Id);
                var methodNames = new List<string>();
                foreach (var m in methods)
                {
                    var name = await localization.GetLocalizedFriendlyNameAsync(m, (await work.GetWorkingLanguageAsync()).Id);
                    // This store uses CheckMoneyOrder as its configured COD method.
                    if (m.PluginDescriptor.SystemName == "Payments.CheckMoneyOrder") name = L("الدفع عند الاستلام", "Cash on Delivery");
                    methodNames.Add(name);
                }
                return L("طرق الدفع المفعلة (حسب أهلية الطلب عند الدفع):\n", "Enabled payment methods (subject to checkout eligibility):\n") + string.Join("\n", methodNames.Select(n => "• " + n));
            case "shipping":
                var cart = await carts.GetShoppingCartAsync(customer, ShoppingCartType.ShoppingCart, store.Id);
                var address = await customers.GetCustomerShippingAddressAsync(customer);
                var cities = new (string English, string Arabic, string[] Aliases)[] {
                    ("Amman", "عمان", new[] { "amman", "عمان", "عمّان" }),
                    ("Irbid", "إربد", new[] { "irbid", "اربد", "إربد" }),
                    ("Zarqa", "الزرقاء", new[] { "zarqa", "الزرقاء", "زرقاء" }),
                    ("Karak", "الكرك", new[] { "karak", "kerak", "الكرك", "كرك" }),
                    ("Ajloun", "عجلون", new[] { "ajloun", "عجلون" }),
                    ("Jerash", "جرش", new[] { "jerash", "جرش" }),
                    ("Mafraq", "المفرق", new[] { "mafraq", "المفرق" }),
                    ("Madaba", "مادبا", new[] { "madaba", "مادبا", "مأدبا" }),
                    ("Balqa", "البلقاء", new[] { "balqa", "البلقاء", "السلط" }),
                    ("Tafilah", "الطفيلة", new[] { "tafilah", "tafila", "الطفيلة" }),
                    ("Maan", "معان", new[] { "maan", "ma'an", "معان" }),
                    ("Aqaba", "العقبة", new[] { "aqaba", "العقبة" }) };
                var city = cities.FirstOrDefault(x => x.Aliases.Any(alias => q.Contains(alias, StringComparison.OrdinalIgnoreCase)));
                if (cart.Count == 0) return L("أضيفي المنتجات للسلة أولاً حتى نحسب تكلفة الشحن.\n/cart", "Add products to your cart first for a shipping estimate.\n/cart");
                if (city.English != null)
                {
                    var jordan = await countries.GetCountryByTwoLetterIsoCodeAsync("JO");
                    if (jordan == null) return unknown;
                    var states = await provinces.GetStateProvincesByCountryIdAsync(jordan.Id);
                    var state = states.FirstOrDefault(x => x.Name.Equals(city.English, StringComparison.OrdinalIgnoreCase) || city.Aliases.Any(alias => x.Name.Equals(alias, StringComparison.OrdinalIgnoreCase)));
                    if (states.Count > 0 && state == null) return L("لم أتمكن من مطابقة المحافظة مع إعدادات الشحن. اختاري المحافظة في صفحة الدفع لمعرفة السعر.\n/checkout", "I could not match that governorate to the shipping settings. Select it at checkout for a quote.\n/checkout");
                    // Temporary address only; never overwrite the customer's saved address.
                    address = new Address { CountryId = jordan.Id, StateProvinceId = state?.Id, City = city.English, CreatedOnUtc = DateTime.UtcNow };
                }
                else return L("لأي محافظة بالأردن بدك التوصيل؟ أو حددي العنوان عند الدفع.\n/checkout", "Which Jordanian governorate should we deliver to? Or enter your address at checkout.\n/checkout");
                var options = await shippingService.GetShippingOptionsAsync(cart, address, customer, storeId: store.Id);
                if (options.ShippingOptions?.Count > 0) return L($"تقدير الشحن للسلة الحالية إلى {city.Arabic}، قبل تأكيد العنوان والرسوم النهائية عند الدفع:\n", $"Estimated shipping for your current cart to {city.English}, subject to full address and final checkout charges:\n") + string.Join("\n", options.ShippingOptions.Select(o => $"• {o.Name}: {Money(o.Rate)}"));
                return L("لم أتمكن من حساب الشحن لهذا العنوان الجزئي. أدخلي العنوان الكامل عند الدفع.\n/checkout", "I could not calculate shipping for this partial address. Enter the full address at checkout.\n/checkout");
            case "discount":
                // Only confirm a code supplied by the customer; never enumerate private coupon codes.
                var code = (intent.Query ?? "").Trim();
                if (code.Length == 0 || !question.Contains(code, StringComparison.OrdinalIgnoreCase)) return L("إذا عندك كود خصم اكتبيه للتحقق من وجوده. الأهلية النهائية تُفحص في السلة.", "Enter a coupon code to check whether it exists. Final eligibility is checked in the cart.");
                var now = DateTime.UtcNow;
                var found = (await discounts.GetAllDiscountsAsync(couponCode: code)).Where(d => d.IsActive && d.RequiresCouponCode && string.Equals(d.CouponCode, code, StringComparison.OrdinalIgnoreCase) && (d.StartDateUtc == null || d.StartDateUtc <= now) && (d.EndDateUtc == null || d.EndDateUtc >= now)).ToList();
                return found.Count == 0 ? unknown : string.Join("\n", found.Select(d => d.UsePercentage ? $"{code}: {d.DiscountPercentage:0.##}%" : $"{code}: {Money(d.DiscountAmount)}")) + "\n" + L("الكود موجود ضمن فترة الصلاحية؛ الشروط والمنتجات المؤهلة وحدود الاستخدام تُفحص عند تطبيقه في السلة.", "Code exists within its date range; requirements, eligible products and usage limits are checked when applied in the cart.");
            case "order":
                if (!await customers.IsRegisteredAsync(customer)) return L("سجلي الدخول أولاً لعرض طلباتك.\n/login", "Please sign in to view your own orders.\n/login");
                var own = await orders.SearchOrdersAsync(storeId: store.Id, customerId: customer.Id, pageSize: 100);
                var number = (intent.OrderNumber ?? "").Trim().TrimStart('#');
                var selected = own.Where(o => !o.Deleted && o.CustomerId == customer.Id && o.StoreId == store.Id && (number.Length == 0 || o.CustomOrderNumber == number || o.Id.ToString() == number)).Take(5).ToList();
                string Status(string v) => !ar ? v : v switch { "Processing" => "قيد المعالجة", "Pending" => "قيد الانتظار", "Complete" => "مكتمل", "Cancelled" => "ملغى", "Paid" => "تم الدفع", "Authorized" => "تم التفويض", "Refunded" => "تم الاسترداد", "PartiallyRefunded" => "استرداد جزئي", "Voided" => "ملغى", "NotYetShipped" => "لم يتم الشحن بعد", "Shipped" => "تم الشحن", "Delivered" => "تم التسليم", "PartiallyShipped" => "شحن جزئي", "ShippingNotRequired" => "لا يتطلب الشحن", _ => v };
                return selected.Count == 0 ? unknown : string.Join("\n\n", selected.Select(o => $"#{o.CustomOrderNumber}\n{L("الطلب", "Order")}: {Status(o.OrderStatus.ToString())}\n{L("الدفع", "Payment")}: {Status(o.PaymentStatus.ToString())}\n{L("الشحن", "Shipping")}: {Status(o.ShippingStatus.ToString())}\n/orderdetails/{o.Id}"));
            case "shopping": return L("اختاري المنتج والحجم ثم أضيفيه للسلة. راجعي السلة وأدخلي كود الخصم إن وجد.\n/cart\nثم تابعي الدفع وحددي العنوان وطريقة الشحن والدفع وراجعي الإجمالي وأكدي الطلب.\n/checkout", "Choose a product and size, add it to your cart and enter a coupon if you have one.\n/cart\nThen select your address, shipping and payment method, review the total and confirm.\n/checkout");
        }
        var items = await catalog.ReadAsync();
        string Text(CatalogItem p) => $"• {p.Name} {p.Size}\n{(p.Price.HasValue ? Money(p.Price.Value) : L("السعر على صفحة المنتج", "See product page for price"))} — {L(p.Available ? "متوفر" : "التوفر غير مؤكد أو غير متوفر", p.Available ? "In stock" : "Unavailable or unverified")}\n{p.Link}\n@image:{p.Image}";
        if (type == "recommendation")
        {
            ClearPending(); cache.Remove(key + ":routine-picks");
            var state = conversation;
            state.Intent = "recommendation";
            state.SkinType = intent.Skin;
            state.Concern = intent.Concern;
            state.MaxPrice = intent.Budget;
            var enginePicks = await recommendations.RecommendAsync(state, 5);
            if (enginePicks.Count == 0) return L("لم أجد منتجات متاحة تطابق نوع البشرة والميزانية الحالية. يمكنني اقتراح بدائل إذا خففنا شرطاً واحداً.", "I could not find available products matching the current skin type and budget. I can offer alternatives if we relax one constraint.");
            var answer = L("هذه ترشيحات مبنية على مواصفات المنتجات الفعلية في المتجر:\n", "These recommendations are based on the actual product specifications in the store:\n") + string.Join("\n\n", enginePicks.Select(Text));
            cache.Set(key + ":routine-picks", enginePicks.ToList(), TimeSpan.FromMinutes(30));
            state.Recommendations = enginePicks.Select(p => new CatalogReference(p.Id, p.Name, p.Size, p.Price, p.AttributesXml)).ToList();
            stateManager.Save(state);
            return addRequest ? answer + "\n\n" + PrepareGroup(enginePicks.ToList()) : answer;
        }
        if (type is "search_products" or "prepare_add")
        {
            var brand = Arg("brand").Trim(); var category = Arg("category").Trim(); var query = Arg("query").Trim(); var size = Arg("size").Trim();
            category = NormalizeCategory(category);
            var explicitBrand = brandAliases.FirstOrDefault(x => q.Contains(x.Alias, StringComparison.OrdinalIgnoreCase)).Brand;
            if (explicitBrand != null) brand = explicitBrand;
            if (ExplicitCategory(q) is string explicitCategory && !items.Any(p => q.Contains(p.Name, StringComparison.OrdinalIgnoreCase))) category = explicitCategory;
            var skinType = NormalizeSkin(Arg("skin_type"));
            var requestedConcern = Arg("concern").Trim();
            if (skinType.Length == 0) skinType = ExplicitSkin(question);
            var max = Num("max_price") ?? ExtractBudget(question);
            var exactPrice = Num("exact_price");
            var min = Num("min_price");
            var range = Regex.Match(q, @"(?:بين|between)\s*(\d+)\s*(?:و|and|to)\s*(\d+)");
            if (range.Success) { min = decimal.Parse(range.Groups[1].Value); max = decimal.Parse(range.Groups[2].Value); }
            foreach (var alias in brandAliases) if (brand.Equals(alias.Alias, StringComparison.OrdinalIgnoreCase)) { brand = alias.Brand; break; }
            size = size.Replace("مليلتر", "ml").Replace("ميل", "ml").Replace("مل", "ml").Replace("غرام", "g");
            size = string.Concat(size.Select(c => c >= '٠' && c <= '٩' ? (char)('0' + c - '٠') : c));
            if (query.Equals(brand, StringComparison.OrdinalIgnoreCase) || new[] { "cleanser", "cleansers", "غسول", "sunscreen", "moisturizer", "serum" }.Contains(query, StringComparer.OrdinalIgnoreCase)) query = "";
            if (brand.Length == 0 && category.Length == 0 && query.Length == 0 && !Flag("cheapest")) return L("أي منتج أو تصنيف بدك؟", "Which product or category?");
            bool Contains(string value, string term) => value.Contains(term, StringComparison.OrdinalIgnoreCase);
            var matches = items.Where(p => (brand.Length == 0 || p.Name.StartsWith(brand, StringComparison.OrdinalIgnoreCase)) &&
                (category.Length == 0 || p.Category.Split(',').Any(c => c.Trim().Equals(category, StringComparison.OrdinalIgnoreCase))) &&
                (skinType.Length == 0 || p.Specs.Split(';').Any(x => x.Trim().Equals("Skin Type: " + skinType, StringComparison.OrdinalIgnoreCase))) &&
                (requestedConcern.Length == 0 || p.Specs.Contains("Skin Concern: " + requestedConcern, StringComparison.OrdinalIgnoreCase)) &&
                (query.Length == 0 || query.Split(' ', StringSplitOptions.RemoveEmptyEntries).All(w => Contains(p.Name, w))) &&
                (size.Length == 0 || p.Size.Replace(" ", "").Equals(size.Replace(" ", ""), StringComparison.OrdinalIgnoreCase)) &&
                (!min.HasValue || p.Price >= min) && (!exactPrice.HasValue || p.Price == exactPrice) &&
                (!max.HasValue || (p.Price.HasValue && p.Price.Value <= max.Value && p.Available))).ToList();
            if (Flag("cheapest")) matches = matches.Where(p => p.Available && p.Price.HasValue).OrderBy(p => p.Price).Take(1).ToList();
            if (matches.Count == 0) return L("لم أجد منتجاً مطابقاً في المتجر.", "No matching product found in the store.");
            if (type == "prepare_add") {
                cache.Remove(key + ":pending-cart");
                if (matches.Count != 1 || !matches[0].Available || !matches[0].Price.HasValue) {
                    var options = matches.Where(p => p.Available && p.Price.HasValue).Take(12).ToList();
                    var requested = Num("quantity") ?? 1;
                    if (requested < 1 || requested > 20 || requested != decimal.Truncate(requested) || options.Count == 0) return unknown;
                    cache.Remove(key + ":pending-cart");
                    cache.Set(key + ":choices", options, TimeSpan.FromMinutes(5));
                    cache.Set(key + ":choice-qty", (int)requested, TimeSpan.FromMinutes(5));
                    return L("اختاري رقم المنتج المطلوب، وسأحتفظ بالكمية التي طلبتيها:\n", "Choose the product number; I will keep your requested quantity:\n") + string.Join("\n\n", options.Select((p,i) => $"{i+1}. " + Text(p)));
                }
                var pick = matches[0]; var qty = Num("quantity") ?? 1;
                if (qty < 1 || qty > 20 || qty != decimal.Truncate(qty)) return unknown;
                cache.Set(key + ":pending-cart", (pick.Id, pick.Size, (int)qty), TimeSpan.FromMinutes(5));
                return Text(pick) + "\n" + L($"الكمية: {qty}، المجموع الأساسي {Money(pick.Price.Value * qty)}. قولي أكد الإضافة.", $"Quantity: {qty}, base total {Money(pick.Price.Value * qty)}. Say confirm add.");
            }
            cache.Remove(key + ":routine-picks");
            cache.Set(key + ":last-results", matches.Take(12).ToList(), TimeSpan.FromMinutes(30));
            return string.Join("\n\n", matches.Take(12).Select(p => Text(p) + (Flag("details") ? "\n" + p.Description + "\n" + p.Specs : ""))) + "\n" + L("الأسعار الأساسية قبل الشحن والخصومات والضرائب.", "Base prices before shipping, discounts and taxes.");
        }
        ClearPending(); cache.Remove(key + ":routine-picks");
        var skin = (intent.Skin ?? "").Trim(); var concern = (intent.Concern ?? "").Trim();
        if (skin.Length == 0) return L("شو نوع بشرتك أو المشكلة اللي بدك تعالجيها تجميلياً؟ وكم ميزانيتك بالدينار؟", "What is your skin type or cosmetic concern, and your budget in JOD?");
        if (currency != "JOD") return unknown;
        var budget = intent.Budget;
        if (!budget.HasValue) return L("كم ميزانيتك بالدينار حتى أقترح روتين مناسب؟", "What is your budget in JOD so I can suggest a suitable routine?");
        if (budget.HasValue && budget <= 0) return unknown;
        var eligible = items.Where(p => p.Available && p.Price.HasValue && (skin.Length == 0 || p.Specs.Contains("Skin Type: " + skin, StringComparison.OrdinalIgnoreCase)) ).OrderBy(p => p.Price).ToList();
        bool Step(CatalogItem p, string step) => p.Specs.Contains("Routine Step: " + step, StringComparison.OrdinalIgnoreCase);
        var cleansers = eligible.Where(p => Step(p, "Cleansing") && !Regex.IsMatch(p.Name, @"oil|balm", RegexOptions.IgnoreCase)).ToList();
        var moisturizers = eligible.Where(p => Step(p, "Moisturizing")).ToList();
        var sunscreens = eligible.Where(p => Step(p, "Sun Protection") && !Regex.IsMatch(p.Name, @"stick", RegexOptions.IgnoreCase)).ToList();
        var limit = budget ?? decimal.MaxValue;
        var complete = (from c in cleansers from m in moisturizers from u in sunscreens
                        let cost = c.Price!.Value + m.Price!.Value + u.Price!.Value
                        where cost <= limit
                        orderby (c.Specs.Contains("Skin Concern: " + concern, StringComparison.OrdinalIgnoreCase) && concern.Length > 0 ? 1 : 0) + (m.Specs.Contains("Skin Concern: " + concern, StringComparison.OrdinalIgnoreCase) && concern.Length > 0 ? 1 : 0) + (u.Specs.Contains("Skin Concern: " + concern, StringComparison.OrdinalIgnoreCase) && concern.Length > 0 ? 1 : 0) descending, cost descending
                        select new[] { c, m, u }).FirstOrDefault();
        var picks = complete?.ToList() ?? new List<CatalogItem>();
        decimal total = picks.Sum(p => p.Price!.Value);
        if (complete == null)
        {
            foreach (var group in new[] { sunscreens, cleansers, moisturizers })
            {
                var pick = group.FirstOrDefault(p => total + p.Price!.Value <= limit);
                if (pick != null) { picks.Add(pick); total += pick.Price!.Value; }
            }
        }
        if (picks.Count == 0) return unknown;
        var routineAnswer = L("اقتراح من المنتجات المطابقة لمواصفات بشرتك في المتجر:\n", "Suggestions based on matching store specifications:\n") + string.Join("\n\n", picks.Select(Text)) + "\n" + L("المجموع قبل الشحن والخصومات والضرائب المحتملة: ", "Total before shipping, discounts and applicable taxes: ") + Money(total) + "\n" + (complete != null ? L("صباحاً: غسول، مرطب، واقي شمس. مساءً: غسول ومرطب.", "AM: cleanser, moisturizer, sunscreen. PM: cleanser and moisturizer.") : L("لم نجد روتيناً أساسياً كاملاً ضمن الميزانية والمواصفات. هذه خيارات جزئية فقط.", "No complete matching routine fits the budget. These are partial options only.")) + "\n" + L("جربي المنتجات تدريجياً. هذه ليست نصيحة طبية.", "Introduce products gradually. This is not medical advice.");
        cache.Set(key + ":routine-picks", picks, TimeSpan.FromMinutes(30));
        cache.Set(key + ":routine-answer", routineAnswer, TimeSpan.FromMinutes(30));
        return addRequest ? routineAnswer + "\n\n" + PrepareGroup(picks) : routineAnswer;
    }
}
