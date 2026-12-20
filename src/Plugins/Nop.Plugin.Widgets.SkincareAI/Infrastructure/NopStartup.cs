using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Nop.Core.Infrastructure;
using Nop.Plugin.Widgets.SkincareAI.Services;

namespace Nop.Plugin.Widgets.SkincareAI.Infrastructure;

public class NopStartup : INopStartup
{
    public void ConfigureServices(
        IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddScoped<OllamaService>();
        services.AddMemoryCache();
        services.AddScoped<ProductKnowledgeService>();
        services.AddScoped<ConversationStateManager>();
        services.AddScoped<RecommendationEngine>();
        services.AddScoped<RoutineBuilder>();
        services.AddScoped<ProductComparisonService>();
        services.AddScoped<AgentOrchestrator>();
        services.AddScoped<ChatAgentService>();
        services.AddScoped<VisualProductService>();
    }

    public void Configure(IApplicationBuilder application)
    {
    }

    public int Order => 3000;
}
