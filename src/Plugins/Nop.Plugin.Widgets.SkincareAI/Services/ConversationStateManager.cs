using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Nop.Plugin.Widgets.SkincareAI.Models;

namespace Nop.Plugin.Widgets.SkincareAI.Services;

public sealed class ConversationStateManager(IMemoryCache cache)
{
    private static string Key(int storeId, int customerId) => $"DayLeafAI:state:{storeId}:{customerId}";

    public ConversationState GetOrCreate(int storeId, int customerId, string messageLanguage)
    {
        var state = cache.Get<ConversationState>(Key(storeId, customerId)) ?? new ConversationState { StoreId = storeId, CustomerId = customerId };
        if (!string.IsNullOrWhiteSpace(messageLanguage)) state.Language = messageLanguage;
        state.UpdatedUtc = DateTime.UtcNow;
        return state;
    }

    public ConversationState Save(ConversationState state)
    {
        state.UpdatedUtc = DateTime.UtcNow;
        cache.Set(Key(state.StoreId, state.CustomerId), state, TimeSpan.FromMinutes(45));
        return state;
    }

    public void Reset(int storeId, int customerId) => cache.Remove(Key(storeId, customerId));

    public bool ApplyShortFollowUp(ConversationState state, string message)
    {
        var value = message.Trim();
        if (decimal.TryParse(NormalizeDigits(value), out var budget) && budget > 0) { state.MaxPrice = budget; return true; }
        if (Regex.IsMatch(value, "^(أرخص|cheapest)$", RegexOptions.IgnoreCase)) { state.Intent = "cheapest"; return true; }
        if (Regex.IsMatch(value, "^(نعم|نعم نعم|yes|ok|موافق)$", RegexOptions.IgnoreCase)) return state.PendingCart != null || state.PendingClarification.Length > 0;
        if (Regex.IsMatch(value, "^(لا|no)$", RegexOptions.IgnoreCase)) { state.PendingCart = null; state.PendingClarification = ""; return true; }
        return false;
    }

    private static string NormalizeDigits(string value) => string.Concat(value.Select(c => c is >= '٠' and <= '٩' ? (char)('0' + c - '٠') : c));
}
