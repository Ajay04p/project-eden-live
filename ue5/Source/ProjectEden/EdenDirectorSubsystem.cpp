#include "EdenDirectorSubsystem.h"
#include "WebSocketsModule.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "Engine/World.h"
#include "TimerManager.h"

void UEdenDirectorSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
    Super::Initialize(Collection);
    FModuleManager::Get().LoadModuleChecked<FWebSocketsModule>(TEXT("WebSockets"));
}

void UEdenDirectorSubsystem::Deinitialize()
{
    if (Socket.IsValid() && Socket->IsConnected())
    {
        Socket->Close();
    }
    Socket.Reset();
    Super::Deinitialize();
}

void UEdenDirectorSubsystem::ConnectToDirector(const FString& ServerUrl)
{
    LastServerUrl = ServerUrl;
    if (Socket.IsValid())
    {
        Socket->Close();
        Socket.Reset();
    }

    Socket = FWebSocketsModule::Get().CreateWebSocket(ServerUrl, TEXT(""));

    Socket->OnConnected().AddLambda([this]()
    {
        UE_LOG(LogTemp, Log, TEXT("[ProjectEden] Connected to Director Bridge: %s"), *LastServerUrl);
        SendHello({ TEXT("maya"), TEXT("marcus"), TEXT("zara"), TEXT("devon"), TEXT("elena"), TEXT("kai") }, true);
    });

    Socket->OnConnectionError().AddLambda([this](const FString& Error)
    {
        UE_LOG(LogTemp, Warning, TEXT("[ProjectEden] WebSocket error: %s — retrying in 3s"), *Error);
        ScheduleReconnect();
    });

    Socket->OnClosed().AddLambda([this](int32 StatusCode, const FString& Reason, bool bWasClean)
    {
        UE_LOG(LogTemp, Warning, TEXT("[ProjectEden] WebSocket closed (%d): %s — retrying in 3s"), StatusCode, *Reason);
        ScheduleReconnect();
    });

    Socket->OnMessage().AddUObject(this, &UEdenDirectorSubsystem::HandleRawMessage);
    Socket->Connect();
}

void UEdenDirectorSubsystem::ScheduleReconnect()
{
    if (UWorld* World = GetWorld())
    {
        World->GetTimerManager().SetTimer(
            ReconnectTimerHandle,
            [this]() { ConnectToDirector(LastServerUrl); },
            3.0f,
            false
        );
    }
}

void UEdenDirectorSubsystem::SendJsonObject(const TSharedRef<FJsonObject>& Obj)
{
    if (!Socket.IsValid() || !Socket->IsConnected()) return;
    FString OutStr;
    TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&OutStr);
    FJsonSerializer::Serialize(Obj, Writer);
    Socket->Send(OutStr);
}

void UEdenDirectorSubsystem::SendHello(const TArray<FString>& LoadedMetaHumans, bool bAudio2FaceReady)
{
    TSharedRef<FJsonObject> Obj = MakeShared<FJsonObject>();
    Obj->SetStringField(TEXT("type"), TEXT("ue5.hello"));
    Obj->SetStringField(TEXT("engineVersion"), TEXT("Unreal Engine 5.5"));
    Obj->SetStringField(TEXT("mapName"), GetWorld() ? GetWorld()->GetMapName() : TEXT("Map_CompoundEden"));
    Obj->SetBoolField(TEXT("audio2faceReady"), bAudio2FaceReady);
    Obj->SetNumberField(TEXT("fps"), 60);

    TArray<TSharedPtr<FJsonValue>> Arr;
    for (const FString& Id : LoadedMetaHumans)
    {
        Arr.Add(MakeShared<FJsonValueString>(Id));
    }
    Obj->SetArrayField(TEXT("metahumansLoaded"), Arr);
    SendJsonObject(Obj);
}

void UEdenDirectorSubsystem::SendAgentArrived(const FString& ContestantId, const FString& Zone, FVector LocationCm)
{
    TSharedRef<FJsonObject> Obj = MakeShared<FJsonObject>();
    Obj->SetStringField(TEXT("type"), TEXT("agent.arrived"));
    Obj->SetStringField(TEXT("contestantId"), ContestantId);
    Obj->SetStringField(TEXT("zone"), Zone);

    TSharedRef<FJsonObject> Loc = MakeShared<FJsonObject>();
    Loc->SetNumberField(TEXT("x"), LocationCm.X);
    Loc->SetNumberField(TEXT("y"), LocationCm.Y);
    Loc->SetNumberField(TEXT("z"), LocationCm.Z);
    Obj->SetObjectField(TEXT("location"), Loc);
    SendJsonObject(Obj);
}

void UEdenDirectorSubsystem::SendSpeechFinished(const FString& ContestantId, const FString& UtteranceId)
{
    TSharedRef<FJsonObject> Obj = MakeShared<FJsonObject>();
    Obj->SetStringField(TEXT("type"), TEXT("speech.finished"));
    Obj->SetStringField(TEXT("contestantId"), ContestantId);
    Obj->SetStringField(TEXT("utteranceId"), UtteranceId);
    SendJsonObject(Obj);
}

void UEdenDirectorSubsystem::HandleRawMessage(const FString& JsonString)
{
    TSharedPtr<FJsonObject> Root;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(JsonString);
    if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid()) return;

    const FString Type = Root->GetStringField(TEXT("type"));

    if (Type == TEXT("agent.move"))
    {
        FEdenAgentMoveCmd Cmd;
        Cmd.ContestantId = Root->GetStringField(TEXT("contestantId"));
        Cmd.TargetZone = Root->GetStringField(TEXT("targetZone"));
        Cmd.SpeedCmPerSec = static_cast<float>(Root->GetNumberField(TEXT("speedCmPerSec")));
        Cmd.Stance = Root->GetStringField(TEXT("stance"));
        if (const TSharedPtr<FJsonObject>* Loc = nullptr; Root->TryGetObjectField(TEXT("location"), Loc) && Loc)
        {
            Cmd.LocationCm = FVector((*Loc)->GetNumberField(TEXT("x")), (*Loc)->GetNumberField(TEXT("y")), (*Loc)->GetNumberField(TEXT("z")));
        }
        OnAgentMove.Broadcast(Cmd);
    }
    else if (Type == TEXT("agent.emote"))
    {
        FEdenAgentEmoteCmd Cmd;
        Cmd.ContestantId = Root->GetStringField(TEXT("contestantId"));
        Cmd.MontageName = Root->GetStringField(TEXT("montage"));
        Cmd.Emotion = Root->GetStringField(TEXT("emotion"));
        Cmd.Intensity = static_cast<float>(Root->GetNumberField(TEXT("intensity")));
        OnAgentEmote.Broadcast(Cmd);
    }
    else if (Type == TEXT("agent.speak"))
    {
        FEdenAgentSpeakCmd Cmd;
        Cmd.UtteranceId = Root->GetStringField(TEXT("utteranceId"));
        Cmd.ContestantId = Root->GetStringField(TEXT("contestantId"));
        Cmd.Text = Root->GetStringField(TEXT("text"));
        Cmd.Emotion = Root->GetStringField(TEXT("emotion"));
        Cmd.VoiceId = Root->GetStringField(TEXT("voiceId"));
        Cmd.DurationSec = static_cast<float>(Root->GetNumberField(TEXT("durationSec")));

        const TArray<TSharedPtr<FJsonValue>>* VisArr = nullptr;
        if (Root->TryGetArrayField(TEXT("visemes"), VisArr) && VisArr)
        {
            for (const TSharedPtr<FJsonValue>& Val : *VisArr)
            {
                const TSharedPtr<FJsonObject> VObj = Val->AsObject();
                if (!VObj.IsValid()) continue;
                FEdenVisemeFrame F;
                F.TimeSec = static_cast<float>(VObj->GetNumberField(TEXT("t")));
                F.JawOpen = static_cast<float>(VObj->GetNumberField(TEXT("jawOpen")));
                F.MouthSmile = static_cast<float>(VObj->GetNumberField(TEXT("mouthSmile")));
                F.MouthFunnel = static_cast<float>(VObj->GetNumberField(TEXT("mouthFunnel")));
                Cmd.Visemes.Add(F);
            }
        }
        OnAgentSpeak.Broadcast(Cmd);
    }
    else if (Type == TEXT("camera.cut"))
    {
        FEdenCameraCutCmd Cmd;
        Cmd.CameraId = Root->GetStringField(TEXT("cameraId"));
        Root->TryGetStringField(TEXT("targetContestantId"), Cmd.TargetContestantId);
        Cmd.BlendTimeSec = static_cast<float>(Root->GetNumberField(TEXT("blendTimeSec")));
        Cmd.FocalLengthMm = static_cast<float>(Root->GetNumberField(TEXT("focalLengthMm")));
        Cmd.Reason = Root->GetStringField(TEXT("reason"));
        OnCameraCut.Broadcast(Cmd);
    }
    else if (Type == TEXT("world.event"))
    {
        FEdenWorldEventCmd Cmd;
        Cmd.EventType = Root->GetStringField(TEXT("eventType"));
        Cmd.FxHexColor = Root->GetStringField(TEXT("fxColor"));
        Cmd.DurationSec = static_cast<float>(Root->GetNumberField(TEXT("durationSec")));
        Cmd.Label = Root->GetStringField(TEXT("label"));
        if (const TSharedPtr<FJsonObject>* Loc = nullptr; Root->TryGetObjectField(TEXT("location"), Loc) && Loc)
        {
            Cmd.LocationCm = FVector((*Loc)->GetNumberField(TEXT("x")), (*Loc)->GetNumberField(TEXT("y")), (*Loc)->GetNumberField(TEXT("z")));
        }
        OnWorldEvent.Broadcast(Cmd);
    }
    else if (Type == TEXT("broadcast.hud"))
    {
        FEdenBroadcastHudCmd Hud;
        Hud.Day = static_cast<int32>(Root->GetNumberField(TEXT("day")));
        Hud.Clock = Root->GetStringField(TEXT("clock"));
        Hud.Viewers = static_cast<int32>(Root->GetNumberField(TEXT("viewers")));
        Hud.Drama = static_cast<int32>(Root->GetNumberField(TEXT("drama")));
        Hud.Rations = static_cast<int32>(Root->GetNumberField(TEXT("rations")));
        Hud.ChyronTag = Root->GetStringField(TEXT("chyronTag"));
        Hud.ChyronText = Root->GetStringField(TEXT("chyronText"));
        OnHudUpdate.Broadcast(Hud);
    }
}
