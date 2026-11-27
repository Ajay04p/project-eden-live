#include "EdenMetaHumanController.h"
#include "EdenDirectorSubsystem.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Engine/GameInstance.h"
#include "TimerManager.h"

void AEdenMetaHumanController::BeginPlay()
{
    Super::BeginPlay();

    if (UGameInstance* GI = GetGameInstance())
    {
        Director = GI->GetSubsystem<UEdenDirectorSubsystem>();
        if (Director)
        {
            Director->OnAgentMove.AddDynamic(this, &AEdenMetaHumanController::HandleAgentMove);
            Director->OnAgentEmote.AddDynamic(this, &AEdenMetaHumanController::HandleAgentEmote);
            Director->OnAgentSpeak.AddDynamic(this, &AEdenMetaHumanController::HandleAgentSpeak);
        }
    }
}

void AEdenMetaHumanController::HandleAgentMove(const FEdenAgentMoveCmd& Cmd)
{
    if (Cmd.ContestantId != ContestantId) return;

    PendingZone = Cmd.TargetZone;
    if (ACharacter* Char = Cast<ACharacter>(GetPawn()))
    {
        if (UCharacterMovementComponent* MoveComp = Char->GetCharacterMovement())
        {
            MoveComp->MaxWalkSpeed = FMath::Clamp(Cmd.SpeedCmPerSec, 80.0f, 520.0f);
        }
    }
    MoveToLocation(Cmd.LocationCm, 35.0f, true, true, true, false);
}

void AEdenMetaHumanController::OnMoveCompleted(FAIRequestID RequestID, const FPathFollowingResult& Result)
{
    Super::OnMoveCompleted(RequestID, Result);
    if (Director && GetPawn())
    {
        Director->SendAgentArrived(ContestantId, PendingZone, GetPawn()->GetActorLocation());
    }
}

void AEdenMetaHumanController::HandleAgentEmote(const FEdenAgentEmoteCmd& Cmd)
{
    if (Cmd.ContestantId != ContestantId) return;

    BP_ApplyFacialEmotion(Cmd.Emotion, Cmd.Intensity);

    if (UAnimMontage** Found = MontageMap.Find(Cmd.MontageName))
    {
        if (ACharacter* Char = Cast<ACharacter>(GetPawn()))
        {
            Char->PlayAnimMontage(*Found);
        }
    }
}

void AEdenMetaHumanController::HandleAgentSpeak(const FEdenAgentSpeakCmd& Cmd)
{
    if (Cmd.ContestantId != ContestantId) return;

    BP_ApplyFacialEmotion(Cmd.Emotion, 0.9f);
    BP_PlayAudio2FaceSpeech(Cmd);

    if (UWorld* World = GetWorld())
    {
        const FString UtteranceId = Cmd.UtteranceId;
        World->GetTimerManager().SetTimer(
            SpeechFinishHandle,
            [this, UtteranceId]()
            {
                if (Director)
                {
                    Director->SendSpeechFinished(ContestantId, UtteranceId);
                }
            },
            FMath::Max(1.0f, Cmd.DurationSec),
            false
        );
    }
}
