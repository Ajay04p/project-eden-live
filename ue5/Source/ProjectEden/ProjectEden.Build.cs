using UnrealBuildTool;

public class ProjectEden : ModuleRules
{
    public ProjectEden(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

        PublicDependencyModuleNames.AddRange(new string[]
        {
            "Core",
            "CoreUObject",
            "Engine",
            "InputCore",
            "WebSockets",
            "Json",
            "JsonUtilities",
            "AIModule",
            "NavigationSystem",
            "CinematicCamera",
            "LiveLinkInterface",
            "Niagara",
            "UMG"
        });
    }
}
