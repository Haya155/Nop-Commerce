using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace Nop.Plugin.Widgets.SkincareAI.Services;

public sealed class AgentOrchestrator(OllamaService ollama, ILogger<AgentOrchestrator> logger)
{
    private const int MaxIterations = 4;

    public async Task<string> RunAsync(string question, string context, Func<string, JsonElement, CancellationToken, Task<string>> executor, CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var working = context;
        for (var i = 0; i < MaxIterations; i++)
        {
            ct.ThrowIfCancellationRequested();
            var decision = await ollama.ChooseAsync(question, working, ct);
            var signature = decision.Name + ":" + decision.Args.GetRawText();
            if (!seen.Add(signature)) break;
            if (decision.Name is "outside" or "greeting" or "clarify") break;
            var result = await executor(decision.Name, decision.Args, ct);
            working += $"\nTool {decision.Name} result:\n{result}";
            if (result.Length > 8000) working = working[^8000..];
            if (decision.Name is "search_products" or "recommend_routine" or "compare")
                return await ollama.GenerateResponseAsync(question, working, ct);
        }
        logger.LogInformation("AI orchestration completed in {ElapsedMs} ms", Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        return await ollama.GenerateResponseAsync(question, working, ct);
    }
}
