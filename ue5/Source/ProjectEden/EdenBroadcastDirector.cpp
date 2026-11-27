#include "EdenBroadcastDirector.h"
#include "EdenDirectorSubsystem.h"
#include "CineCameraActor.h"
#include "CineCameraComponent.h"
#include "Kismet/GameplayStatics.h"
#include "Engine/GameInstance.h"

AEdenBroadcastDirector::AEdenBroadcastDirector()
{
    PrimaryActorTick.bCanEverTick = false;
}

void AEdenBroadcastDirector::BeginPlay()
{
    Super::BeginPlay();

    if (UGameInstance* GI = GetGameInstance())
    {
        if (UEdenDirectorSubsystem* Director = GI->GetSubsystem<UEdenDirectorSubsystem>())
        {
            Director->OnCameraCut.AddDynamic(this, &AEdenBroadcastDirector::HandleCameraCut);
            Director->OnWorldEvent.AddDynamic(this, &AEdenBroadcastDirector::HandleWorldEvent);
            Director->OnHudUpdate.AddDynamic(this, &AEdenBroadcastDirector::HandleHudUpdate);
            Director->ConnectToDirector(BridgeWebSocketUrl);
        }
    }
}

void AEdenBroadcastDirector::HandleCameraCut(const FEdenCameraCutCmd& Cmd)
{
    ACineCameraActor** FoundCam = BroadcastCameras.Find(Cmd.CameraId);
    if (!FoundCam || !(*FoundCam)) return;

    if (UCineCameraComponent* CineComp = (*FoundCam)->GetCineCameraComponent())
    {
        CineComp->CurrentFocalLength = FMath::Clamp(Cmd.FocalLengthMm, 18.0f, 135.0f);
    }

    if (APlayerController* PC = UGameplayStatics::GetPlayerController(GetWorld(), 0))
    {
        PC->SetViewTargetWithBlend(*FoundCam, FMath::Max(0.0f, Cmd.BlendTimeSec), VTBlend_Cubic);
    }
}

void AEdenBroadcastDirector::HandleWorldEvent(const FEdenWorldEventCmd& Cmd)
{
    BP_OnWorldEventVFX(Cmd);
}

void AEdenBroadcastDirector::HandleHudUpdate(const FEdenBroadcastHudCmd& Hud)
{
    BP_OnBroadcastHudUpdate(Hud);
}
