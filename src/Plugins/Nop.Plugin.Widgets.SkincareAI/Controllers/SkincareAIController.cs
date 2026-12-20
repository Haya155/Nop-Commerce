using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Nop.Plugin.Widgets.SkincareAI.Models;
using Nop.Plugin.Widgets.SkincareAI.Services;
using Nop.Web.Framework.Controllers;

namespace Nop.Plugin.Widgets.SkincareAI.Controllers;

public class SkincareAIController : BasePluginController
{
    private readonly ChatAgentService _ollamaService;
    private readonly VisualProductService _visual;
    private readonly ILogger<SkincareAIController> _logger;

    public SkincareAIController(
        ChatAgentService ollamaService,
        VisualProductService visual,
        ILogger<SkincareAIController> logger)
    {
        _ollamaService = ollamaService;
        _visual = visual;
        _logger = logger;
    }

    [HttpPost]
    [Route("skincare-ai/chat")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(3000000)]
    public async Task<IActionResult> Chat(
        [FromBody] ChatRequest request,
        CancellationToken cancellationToken)
    {
        if (request == null ||
            !ModelState.IsValid ||
            (string.IsNullOrWhiteSpace(request.Message) && string.IsNullOrWhiteSpace(request.ImageBase64)))
        {
            return BadRequest(new ChatResponse
            {
                Success = false,
                Error = "Please enter a valid message."
            });
        }

        try
        {
            string answer;
            if (!string.IsNullOrWhiteSpace(request.ImageBase64))
            {
                byte[] bytes;
                try { bytes = Convert.FromBase64String(request.ImageBase64); }
                catch (FormatException) { return BadRequest(new ChatResponse { Success = false, Error = "Invalid image." }); }
                bool jpeg = bytes.Length > 3 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255;
                if (!jpeg || bytes.Length > 2000000) return BadRequest(new ChatResponse { Success = false, Error = "Invalid or oversized image." });
                answer = await _visual.SearchAsync(request.ImageBase64, request.Message ?? "", cancellationToken);
            }
            else answer = await _ollamaService.AnswerAsync(request.Message.Trim(), cancellationToken);

            return Json(new ChatResponse
            {
                Success = true,
                Answer = answer
            });
        }
        catch (OperationCanceledException)
        {
            return StatusCode(408, new ChatResponse
            {
                Success = false,
                Error = "The request timed out or was cancelled."
            });
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Ollama connection failed.");

            return StatusCode(503, new ChatResponse
            {
                Success = false,
                Error = "AI service is currently unavailable."
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Skincare AI request failed.");

            return StatusCode(500, new ChatResponse
            {
                Success = false,
                Error = "Something went wrong. Please try again."
            });
        }
    }
}
