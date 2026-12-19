using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Nop.Plugin.Widgets.SkincareAI.Models;
using Nop.Plugin.Widgets.SkincareAI.Services;
using Nop.Web.Framework.Controllers;

namespace Nop.Plugin.Widgets.SkincareAI.Controllers;

public class SkincareAIController : BasePluginController
{
    private readonly ChatAgentService _ollamaService;
    private readonly ILogger<SkincareAIController> _logger;

    public SkincareAIController(
        ChatAgentService ollamaService,
        ILogger<SkincareAIController> logger)
    {
        _ollamaService = ollamaService;
        _logger = logger;
    }

    [HttpPost]
    [Route("skincare-ai/chat")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Chat(
        [FromBody] ChatRequest request,
        CancellationToken cancellationToken)
    {
        if (request == null ||
            !ModelState.IsValid ||
            string.IsNullOrWhiteSpace(request.Message))
        {
            return BadRequest(new ChatResponse
            {
                Success = false,
                Error = "Please enter a valid message."
            });
        }

        try
        {
            var answer = await _ollamaService.AnswerAsync(
                request.Message.Trim(),
                cancellationToken);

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
