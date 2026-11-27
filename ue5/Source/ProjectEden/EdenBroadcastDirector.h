#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "EdenProtocolTypes.h"
#include "EdenBroadcastDirector.generated.h"

class ACineCameraActor;
class UEdenDirectorSubsystem;

/**
 * Place one instance in Map_CompoundEden.
 * Wires the 5 CineCameraActors (CAM_01_WIDE .. CAM_05_DRONE) and Niagara VFX
 * to the live Auto-Director WebSocket stream.
 */
UCLASS()
class PROJECTEDEN_API AEdenBroadcastDirector : public AActor
{
    GENERATED_BODY()

public:
    AEdenBroadcastDirector();

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Eden|Cameras")
    FString BridgeWebSocketUrl = TEXT("ws://localhost:8788/ue5");

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Eden|Cameras")
    TMap<FString, ACineCameraActor*> BroadcastCameras;

    /** Implement in Blueprint to spawn Niagara Storm Rain, Tractor Beam, or Arena LEDs */
    UFUNCTION(BlueprintImplementableEvent, Category = "Eden|VFX")
    void BP_OnWorldEventVFX(const FEdenWorldEventCmd& EventCmd);

    /** Implement in Blueprint to push Day / Viewers / Chyron updates into your UMG TV Broadcast HUD */
    UFUNCTION(BlueprintImplementableEvent, Category = "Eden|HUD")
    void BP_OnBroadcastHudUpdate(const FEdenBroadcastHudCmd& Hud);

protected:
    virtual void BeginPlay() override;

private:
    UFUNCTION()
    void HandleCameraCut(const FEdenCameraCutCmd& Cmd);

    UFUNCTION()
    void HandleWorldEvent(const FEdenWorldEventCmd& Cmd);

    UFUNCTION()
    void HandleHudUpdate(const FEdenBroadcastHudCmd& Hud);
};
