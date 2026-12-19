
using Microsoft.AspNetCore.Mvc;
using Nop.Web.Framework.Components;

namespace Nop.Plugin.Widgets.SkincareAI.Components;

public class SkincareAIViewComponent : NopViewComponent
{
    public IViewComponentResult Invoke(
        string widgetZone,
        object additionalData)
    {
        return View(
            "~/Plugins/Widgets.SkincareAI/Views/PublicInfo.cshtml");
    }
}
