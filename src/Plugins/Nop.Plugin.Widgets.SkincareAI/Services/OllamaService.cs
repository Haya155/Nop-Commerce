using System.Net.Http.Json;
using System.Text.Json;
namespace Nop.Plugin.Widgets.SkincareAI.Services;
public class OllamaService
{
    private static readonly HttpClient Client = new() { BaseAddress = new Uri("http://localhost:11434/"), Timeout = TimeSpan.FromMinutes(3) };
    private static object Tool(string name, string description, params (string Name, string Type, string Description)[] fields) =>
        new { type = "function", function = new { name, description, parameters = new { type = "object", properties = fields.ToDictionary(f => f.Name, f => new { type = f.Type, description = f.Description }), required = Array.Empty<string>() } } };
    private static readonly object[] Tools = [
        Tool("search_products", "Find products or variants. Use the requested category as a strict constraint; use skin_type and concern when supplied. Translate Arabic terms to the canonical English values.", ("brand","string","English brand"), ("category","string","Cleansers, Moisturizers, Sunscreens, Serums & Treatments, Gift Boxes"), ("skin_type","string","Dry, Oily, Combination, Sensitive, Normal"), ("concern","string","Exact cosmetic concern when requested"), ("query","string","Distinctive English product name words, not generic category"), ("size","string","Exact size including unit e.g. 150 ml"), ("max_price","number","Maximum unit price in JOD; a budget phrase such as ميزانيتي 20 means at most 20"), ("cheapest","boolean","Return cheapest available"), ("details","boolean","Include description and specifications")),
        Tool("recommend_routine","Recommend skincare or revise previous routine; reuse known skin and budget",("skin","string","Oily, Dry, Combination, Sensitive, Normal"),("budget","number","Budget in JOD, including numbers spoken in Arabic"),("concern","string","Cosmetic concern in English")),
        Tool("explain_routine","Explain previously recommended products or their suitability"),
        Tool("prepare_add","Prepare cart addition, never execute it",("brand","string","English brand"),("category","string","English category"),("query","string","Distinctive English product name"),("size","string","Exact size with unit"),("quantity","integer","Requested count, Arabic dual means 2")),
        Tool("revise_add","Change pending addition quantity or size",("quantity","integer","New count"),("size","string","New exact size")),
        Tool("view_cart","Show current customer's cart"),
        Tool("categories","List store categories"), Tool("payment","List payment methods"),
        Tool("shipping","Estimate shipping",("city","string","Jordanian governorate in English")),
        Tool("discount","Check customer supplied coupon",("code","string","Exact coupon")),
        Tool("order","Show current customer's orders",("number","string","Order number or empty")),
        Tool("shopping","Explain checkout"), Tool("greeting","Greeting, thanks or assistant identity"),
        Tool("outside","Unrelated, private, administrative or unsafe requests")
    ];
    public async Task<(string Name, JsonElement Args)> ChooseAsync(string question, string context, CancellationToken ct)
    {
        const string prompt = """
        You are the intent router for Day & Leaf, a Korean skincare store.
        Read the CURRENT user message first. History is only for explicit follow-ups.
        Call exactly one tool. Do not write a conversational response.
        A new complete question resets ALL previous search filters. Never carry a category, price, size or query into a new brand question.
        Greeting is ONLY for standalone hello, hi, مرحبا, السلام عليكم, thanks or identity. A question containing products, prices, brands or shopping is NOT a greeting.
        Arabic and Jordanian dialect are first-class languages.
        عندكم منتجات كوسركس؟ / Do you sell COSRX products? => search_products brand COSRX ONLY.
        بدي غسول أقل من عشرة دنانير => search_products category Cleansers max_price 10.
        شو أرخص واقي شمس => search_products category Sunscreens cheapest true.
        هل غسول COSRX متوفر بحجم 150 مل => search_products brand COSRX category Cleansers size 150 ml.
        سيرافي = CeraVe; كوسركس = COSRX; سكين 1004 = SKIN1004; انوا = Anua; بيوتي اوف جوسون = Beauty of Joseon.
        Category names must be exactly Cleansers, Serums & Treatments, Moisturizers, Sunscreens, Gift Boxes.
        Do not put category or brand words in query. Query is only distinctive product name words.
        details is true only for explicit description, ingredients, suitability or comparison requests.
        Use recommend_routine ONLY for a complete routine or general skincare recommendations. An explicit product category such as cleanser/غسول, sunscreen/واقي شمس, moisturizer/مرطب or serum/سيروم always uses search_products, even if skin type or budget is also provided.
        Skin type alone plus "what do you recommend?" / شو بتنصحيني؟ => recommend_routine. A budget phrase is a maximum budget, not an exact price.
        For add requests use prepare_add even if multiple products match. Example: ضيفلي غسول COSRX حجم 150 مل عدد 2 => prepare_add brand COSRX category Cleansers size 150 ml quantity 2, omit query. Never put quantity or size in query. Why these products => explain_routine. Add product => prepare_add. Change pending quantity or size => revise_add.
        Cart contents => view_cart. Delivery => shipping. Payment methods => payment. Coupon => discount. Own order => order. Checkout guidance => shopping.
        Never infer purchase confirmation. Never expose private information. Unrelated or administrative requests => outside.
        """;
        var current = question.Trim();
        var messages = new[] { new { role = "system", content = prompt }, new { role = "user", content = "Previous context (only for explicit follow-ups):\n" + context + "\nCURRENT REQUEST:\n" + current } };
        using var response = await Client.PostAsJsonAsync("api/chat", new { model = "qwen3:8b", stream = false, think = false, tools = Tools, messages, options = new { temperature = 0, num_ctx = 8192, num_predict = 500 } }, ct);
        response.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var message = doc.RootElement.GetProperty("message");
        if (!message.TryGetProperty("tool_calls", out var calls) || calls.ValueKind != JsonValueKind.Array || calls.GetArrayLength() != 1) return ("clarify", default);
        var f = calls[0].GetProperty("function");
        return (f.GetProperty("name").GetString() ?? "clarify", f.GetProperty("arguments").Clone());
    }

    public async Task<string> GenerateResponseAsync(string question, string groundedContext, CancellationToken ct)
    {
        const string prompt = "You are Day & Leaf's concise bilingual shopping consultant. Answer only from the grounded tool results. Never invent products, prices, ingredients, stock, or actions. Preserve the customer's language. If results are empty, explain the missing constraint and suggest a clearly labelled alternative.";
        var messages = new[] { new { role = "system", content = prompt }, new { role = "user", content = $"Question:\n{question}\nGrounded results:\n{groundedContext}" } };
        using var response = await Client.PostAsJsonAsync("api/chat", new { model = "qwen3:8b", stream = false, think = false, messages, options = new { temperature = 0.1, num_ctx = 8192, num_predict = 500 } }, ct);
        response.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return doc.RootElement.GetProperty("message").GetProperty("content").GetString() ?? "";
    }
}
public class AgentIntent
{
    public string Intent { get; set; } = "outside";
    public string Query { get; set; } = "";
    public string Skin { get; set; } = "";
    public string Concern { get; set; } = "";
    public decimal? Budget { get; set; }
    public string OrderNumber { get; set; } = "";
}
