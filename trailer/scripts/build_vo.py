import asyncio
import json
import os
import subprocess
import tempfile
from pathlib import Path
import edge_tts

SCRIPT_DIR = Path(__file__).resolve().parent
TRAILER_DIR = SCRIPT_DIR.parent
AUDIO_DIR = TRAILER_DIR / "audio"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

VOICE = "en-US-ChristopherNeural"

# (shot_id, text, rate, pitch, lead_pad_s, trail_pad_s)
SEGMENTS = [
    ("shot01", "Six strangers. Ninety days.", "+6%", "-5Hz", 0.25, 0.22),
    ("shot02", "Not a single one of them is human.", "+6%", "-6Hz", 0.05, 0.30),
    ("shot03", "Locked inside Compound Eden, six autonomous AI contestants must survive,", "+8%", "-5Hz", 0.05, 0.12),
    ("shot04", "form secret alliances, and outplay each other — completely unscripted.", "+8%", "-5Hz", 0.05, 0.28),
    ("shot05", "They scheme in the Diary Room.", "+8%", "-5Hz", 0.05, 0.18),
    ("shot06", "Battle for Immunity in the Arena.", "+8%", "-5Hz", 0.05, 0.18),
    ("shot07", "And blindside their own allies before sunrise.", "+7%", "-6Hz", 0.05, 0.32),
    ("shot08", "And the twist? You control the chaos.", "+7%", "-6Hz", 0.05, 0.25),
    ("shot09", "Drop emergency rations.", "+8%", "-5Hz", 0.05, 0.16),
    ("shot10", "Trigger a blackout storm.", "+8%", "-6Hz", 0.05, 0.16),
    ("shot11", "Or leak a private confessional live on air.", "+8%", "-6Hz", 0.05, 0.32),
    ("shot12", "Twenty-four-seven AI reality TV. Zero actors. Infinite drama.", "+8%", "-6Hz", 0.05, 0.35),
    ("shot13", "Project Eden: Ninety Days. Watch the live broadcast now.", "+3%", "-7Hz", 0.10, 1.40),
]


def get_duration(path: str) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        text=True,
    ).strip()
    return float(out)


async def generate_all():
    timeline = []
    cur_t = 0.0
    padded_wavs = []

    with tempfile.TemporaryDirectory(prefix="eden_vo_") as tmp_dir:
        for idx, (shot_id, text, rate, pitch, lead_pad, trail_pad) in enumerate(SEGMENTS):
            raw_mp3 = os.path.join(tmp_dir, f"{idx:02d}_{shot_id}_raw.mp3")
            trim_wav = os.path.join(tmp_dir, f"{idx:02d}_{shot_id}_trim.wav")
            pad_wav = os.path.join(tmp_dir, f"{idx:02d}_{shot_id}_pad.wav")

            comm = edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch)
            await comm.save(raw_mp3)

            # Trim leading and trailing silence precisely
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-i", raw_mp3,
                    "-af",
                    "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-42dB,"
                    "areverse,"
                    "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-42dB,"
                    "areverse",
                    "-ar", "48000", "-ac", "2",
                    trim_wav,
                ],
                check=True,
            )

            # Add intentional lead/trail breathing room
            lead_ms = int(round(lead_pad * 1000))
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-i", trim_wav,
                    "-af", f"adelay={lead_ms}|{lead_ms},apad=pad_dur={trail_pad:.3f}",
                    "-ar", "48000", "-ac", "2",
                    pad_wav,
                ],
                check=True,
            )

            dur = get_duration(pad_wav)
            speech_dur = get_duration(trim_wav)
            timeline.append(
                {
                    "shot_id": shot_id,
                    "text": text,
                    "start": round(cur_t, 4),
                    "end": round(cur_t + dur, 4),
                    "duration": round(dur, 4),
                    "speech_start": round(cur_t + lead_pad, 4),
                    "speech_end": round(cur_t + lead_pad + speech_dur, 4),
                }
            )
            cur_t += dur
            padded_wavs.append(pad_wav)

        concat_txt = os.path.join(tmp_dir, "concat.txt")
        with open(concat_txt, "w") as f:
            for w in padded_wavs:
                f.write(f"file '{w}'\n")

        raw_full = os.path.join(tmp_dir, "vo_full_raw.wav")
        master_full = str(AUDIO_DIR / "vo_master.wav")

        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-f", "concat", "-safe", "0", "-i", concat_txt,
                "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2",
                raw_full,
            ],
            check=True,
        )

        # Studio trailer voiceover mastering: high-pass rumble cut, low-end presence, clarity, compression, loudnorm
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", raw_full,
                "-af",
                "highpass=f=65,"
                "equalizer=f=130:t=q:w=1.1:g=2.5,"
                "equalizer=f=3200:t=q:w=1.2:g=2.0,"
                "acompressor=threshold=-18dB:ratio=3:attack=8:release=120:makeup=2,"
                "loudnorm=I=-14:TP=-1.5:LRA=9",
                "-ar", "48000", "-ac", "2",
                master_full,
            ],
            check=True,
        )

    total_dur = get_duration(master_full)
    meta = {"total_duration": round(total_dur, 4), "voice": VOICE, "shots": timeline}
    tl_path = AUDIO_DIR / "vo_timeline.json"
    with open(tl_path, "w") as f:
        json.dump(meta, f, indent=2)

    print(f"Total VO Duration: {total_dur:.2f}s -> {master_full}")
    for s in timeline:
        print(f"  {s['shot_id']}: {s['start']:5.2f}s -> {s['end']:5.2f}s ({s['duration']:4.2f}s) | {s['text']}")


if __name__ == "__main__":
    asyncio.run(generate_all())
