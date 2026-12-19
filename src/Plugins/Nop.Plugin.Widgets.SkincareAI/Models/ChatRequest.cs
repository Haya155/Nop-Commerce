
using System.ComponentModel.DataAnnotations;

namespace Nop.Plugin.Widgets.SkincareAI.Models;

public class ChatRequest
{
    [Required]
    [StringLength(2000)]
    public string Message { get; set; } = string.Empty;
}
