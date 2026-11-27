#pragma once

#include "CoreMinimal.h"
#include "AIController.h"
#include "EdenProtocolTypes.h"
#include "EdenMetaHumanController.generated.h"

class UAnimMontage;
class UEdenDirectorSubsystem;

/**
 * Attach to each MetaHuman Blueprint contestant (BP_MH_Maya, BP_MH_Marcus, etc.).
 * Listens to UEdenDirectorSubsystem for matching ContestantId commands and drives:
 *  - NavMesh locomotion (MoveToLocation)
 *  - Body Animation Montages (Argue, Whisper, SitFirepit, SitDiary, Shiver)
 *  - Audio2Face / Viseme lip-sync & MetaHuman facial expression curves
 */
UCLASS()
class PROJECTEDEN_API AEdenMetaHumanController : public AAIController
{
    GENERATED_BODY()

public:
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Eden|MetaHuman")
    FString ContestantId = TEXT("maya");

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Eden|MetaHuman")
    TMap<FString, UAnimMontage*> MontageMap;

    /** Implement in Blueprint to push text/audio + emotion to NVIDIA Audio2Face LiveLink or MetaHuman Face AnimBP */
    UFUNCTION(BlueprintImplementableEvent, Category = "Eden|Audio2Face")
    void BP_PlayAudio2FaceSpeech(const FEdenAgentSpeakCmd& SpeakCmd);

    /** Implement in Blueprint to drive MetaHuman Control Rig emotion curves (Mood_Angry, Mood_Smirk, etc.) */
    UFUNCTION(BlueprintImplementableEvent, Category = "Eden|MetaHuman")
    void BP_ApplyFacialEmotion(const FString& Emotion, float Intensity);

protected:
    virtual void BeginPlay() override;
    virtual void OnMoveCompleted(FAIRequestID RequestID, const FPathFollowingResult& Result) override;

private:
    UFUNCTION()
    void HandleAgentMove(const FEdenAgentMoveCmd& Cmd);

    UFUNCTION()
    void HandleAgentEmote(const FEdenAgentEmoteCmd& Cmd);

    UFUNCTION()
    void HandleAgentSpeak(const FEdenAgentSpeakCmd& Cmd);

    UPROPERTY()
    UEdenDirectorSubsystem* Director = nullptr;

    FString PendingZone;
    FTimerHandle SpeechFinishHandle;
};
