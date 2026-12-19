
namespace Nop.Plugin.Widgets.SkincareAI.Models;

public class ChatResponse
{
    public bool Success { get; set; }

    public string Answer { get; set; } = string.Empty;

    public string Error { get; set; } = string.Empty;
}
