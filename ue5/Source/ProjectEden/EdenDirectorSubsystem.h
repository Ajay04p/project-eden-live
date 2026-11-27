#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "IWebSocket.h"
#include "EdenProtocolTypes.h"
#include "EdenDirectorSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenAgentMove, const FEdenAgentMoveCmd&, Command);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenAgentEmote, const FEdenAgentEmoteCmd&, Command);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenAgentSpeak, const FEdenAgentSpeakCmd&, Command);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenCameraCut, const FEdenCameraCutCmd&, Command);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenWorldEvent, const FEdenWorldEventCmd&, Command);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnEdenHudUpdate, const FEdenBroadcastHudCmd&, Hud);

/**
 * Persistent UE5 GameInstanceSubsystem maintaining the 24/7 WebSocket link
 * to the Project Eden LLM Showrunner server (ws://localhost:8788/ue5).
 */
UCLASS()
class PROJECTEDEN_API UEdenDirectorSubsystem : public UGameInstanceSubsystem
{
    GENERATED_BODY()

public:
    virtual void Initialize(FSubsystemCollectionBase& Collection) override;
    virtual void Deinitialize() override;

    UFUNCTION(BlueprintCallable, Category = "Eden|Bridge")
    void ConnectToDirector(const FString& ServerUrl = TEXT("ws://localhost:8788/ue5"));

    UFUNCTION(BlueprintCallable, Category = "Eden|Bridge")
    void SendHello(const TArray<FString>& LoadedMetaHumans, bool bAudio2FaceReady);

    UFUNCTION(BlueprintCallable, Category = "Eden|Bridge")
    void SendAgentArrived(const FString& ContestantId, const FString& Zone, FVector LocationCm);

    UFUNCTION(BlueprintCallable, Category = "Eden|Bridge")
    void SendSpeechFinished(const FString& ContestantId, const FString& UtteranceId);

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenAgentMove OnAgentMove;

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenAgentEmote OnAgentEmote;

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenAgentSpeak OnAgentSpeak;

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenCameraCut OnCameraCut;

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenWorldEvent OnWorldEvent;

    UPROPERTY(BlueprintAssignable, Category = "Eden|Events")
    FOnEdenHudUpdate OnHudUpdate;

private:
    void HandleRawMessage(const FString& JsonString);
    void SendJsonObject(const TSharedRef<FJsonObject>& Obj);
    void ScheduleReconnect();

    TSharedPtr<IWebSocket> Socket;
    FString LastServerUrl = TEXT("ws://localhost:8788/ue5");
    FTimerHandle ReconnectTimerHandle;
};
