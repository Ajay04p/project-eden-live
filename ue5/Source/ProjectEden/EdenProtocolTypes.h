#pragma once

#include "CoreMinimal.h"
#include "EdenProtocolTypes.generated.h"

USTRUCT(BlueprintType)
struct FEdenVisemeFrame
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    float TimeSec = 0.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    float JawOpen = 0.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    float MouthSmile = 0.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    float MouthFunnel = 0.0f;
};

USTRUCT(BlueprintType)
struct FEdenAgentMoveCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString ContestantId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString TargetZone;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FVector LocationCm = FVector::ZeroVector;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    float SpeedCmPerSec = 185.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString Stance = TEXT("walk");
};

USTRUCT(BlueprintType)
struct FEdenAgentEmoteCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString ContestantId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString MontageName;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    FString Emotion = TEXT("neutral");

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Agent")
    float Intensity = 0.8f;
};

USTRUCT(BlueprintType)
struct FEdenAgentSpeakCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    FString UtteranceId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    FString ContestantId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    FString Text;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    FString Emotion = TEXT("neutral");

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    FString VoiceId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    float DurationSec = 3.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Audio2Face")
    TArray<FEdenVisemeFrame> Visemes;
};

USTRUCT(BlueprintType)
struct FEdenCameraCutCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Broadcast")
    FString CameraId = TEXT("CAM_01_WIDE");

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Broadcast")
    FString TargetContestantId;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Broadcast")
    float BlendTimeSec = 0.6f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Broadcast")
    float FocalLengthMm = 35.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|Broadcast")
    FString Reason;
};

USTRUCT(BlueprintType)
struct FEdenWorldEventCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|VFX")
    FString EventType;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|VFX")
    FVector LocationCm = FVector::ZeroVector;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|VFX")
    FString FxHexColor = TEXT("#22d3ee");

    UPROPERTY(BlueprintReadWrite, Category = "Eden|VFX")
    float DurationSec = 4.0f;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|VFX")
    FString Label;
};

USTRUCT(BlueprintType)
struct FEdenBroadcastHudCmd
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    int32 Day = 1;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    FString Clock;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    int32 Viewers = 0;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    int32 Drama = 0;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    int32 Rations = 0;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    FString ChyronTag;

    UPROPERTY(BlueprintReadWrite, Category = "Eden|HUD")
    FString ChyronText;
};
