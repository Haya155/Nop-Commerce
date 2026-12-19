
using Nop.Services.Cms;
using Nop.Services.Plugins;
using Nop.Web.Framework.Infrastructure;
using Nop.Plugin.Widgets.SkincareAI.Components;

namespace Nop.Plugin.Widgets.SkincareAI;

public class SkincareAIPlugin : BasePlugin, IWidgetPlugin
{
    public bool HideInWidgetList => false;

    public Task<IList<string>> GetWidgetZonesAsync()
    {
        IList<string> widgetZones = new List<string>
        {
            PublicWidgetZones.BodyEndHtmlTagBefore
        };

        return Task.FromResult(widgetZones);
    }

    public Type GetWidgetViewComponent(string widgetZone)
    {
        return typeof(SkincareAIViewComponent);
    }

    public override async Task InstallAsync()
    {
        await base.InstallAsync();
    }

    public override async Task UninstallAsync()
    {
        await base.UninstallAsync();
    }
}
