
using System.ComponentModel.DataAnnotations;

namespace Nop.Plugin.Widgets.SkincareAI.Models;

public class ChatRequest
{
    [StringLength(2000)]
    public string Message { get; set; } = string.Empty;
    [StringLength(2800000)]
    public string ImageBase64 { get; set; } = string.Empty;
}
