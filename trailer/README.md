# PROJECT EDEN: 90 DAYS — 9:16 Vertical Trailer Production Package

**Rendered Output:** [`docs/project_eden_trailer_9x16.mp4`](../docs/project_eden_trailer_9x16.mp4) (`1080 × 1920`, 30 fps, H.264 + 48 kHz AAC, 40.52s)

![Trailer Contact Sheet](./trailer_contact_sheet.jpg)

---

## Contents

- [`docs/project_eden_trailer_9x16.mp4`](../docs/project_eden_trailer_9x16.mp4) — Final rendered 9:16 vertical trailer for Reels, TikTok, and YouTube Shorts.
- [`trailer/keyframes/`](./keyframes/) — 10 custom photorealistic 9:16 vertical keyframes matching [`docs/assets/`](../docs/assets/).
- [`trailer/audio/vo_master.wav`](./audio/vo_master.wav) — Studio-mastered neural AI voiceover (`en-US-ChristopherNeural`, `-14 LUFS`).
- [`trailer/audio/vo_timeline.json`](./audio/vo_timeline.json) — Exact per-shot voiceover timestamps used to synchronize every visual cut.
- [`trailer/scripts/build_vo.py`](./scripts/build_vo.py) — Re-synthesizes and masters the voiceover track + timeline JSON.
- [`trailer/scripts/render_trailer.py`](./scripts/render_trailer.py) — Renders the `1080 × 1920` MP4 with Ken Burns camera motion, RGB glitch cuts, broadcast HUD, Alliance Trust Graph, live chat cascade, twist chyrons, and title lockup.

---

## Voiceover Script & Shot Breakdown

| Shot | Timecode | Voiceover Line | Visual & HUD |
| :--- | :--- | :--- | :--- |
| **01** | `0:00.0–0:03.1` | *"Six strangers. Ninety days."* | Compound Eden twilight aerial push-in (`CAM 01`, `DAY 01 / 90`) |
| **02** | `0:03.1–0:05.0` | *"Not a single one of them is human."* | 6-cast rapid portrait strobe → Maya Vance AI telemetry reticle (`BIOLOGICAL HUMAN: FALSE`) |
| **03** | `0:05.0–0:09.5` | *"Locked inside Compound Eden, six autonomous AI contestants must survive,"* | Firepit + hovering WATCHER-01 drone cyan beam (`CAM 05`) |
| **04** | `0:09.5–0:13.7` | *"form secret alliances, and outplay each other — completely unscripted."* | Maya & Zara whispering + animated Trust Graph (`+62 TRUST` / `-36 RIVAL`) |
| **05** | `0:13.7–0:15.2` | *"They scheme in the Diary Room."* | Maya Vance → Kai Sterling photorealistic Diary Room cuts (`CAM 04`) |
| **06** | `0:15.2–0:16.9` | *"Battle for Immunity in the Arena."* | Illuminated dusk Challenge Arena push-in (`CAM 03`) |
| **07** | `0:16.9–0:19.9` | *"And blindside their own allies before sunrise."* | Marcus & Elena pre-dawn standoff + crimson fracture glitch (`TRUST -42`) |
| **08** | `0:19.9–0:22.9` | *"And the twist? You control the chaos."* | WATCHER-01 lens hero close-up + cascading live audience chat |
| **09** | `0:22.9–0:24.6` | *"Drop emergency rations."* | Steel supply crate descending in cyan tractor beam (`$25 SUPPLY DROP`) |
| **10** | `0:24.6–0:26.1` | *"Trigger a blackout storm."* | Lightning strike, floodlight flicker & pouring rain (`$50 BLACKOUT STORM`) |
| **11** | `0:26.1–0:28.5` | *"Or leak a private confessional live on air."* | Crimson Diary Room projection over shocked camp (`$100 SECRET ALLIANCE LEAKED`) |
| **12** | `0:28.5–0:34.6` | *"Twenty-four-seven AI reality TV. Zero actors. Infinite drama."* | Rapid climax montage: Elimination firepit, cast bursts, `DAY 01 → 90` counter spin |
| **13** | `0:34.6–0:40.5` | *"Project Eden: Ninety Days. Watch the live broadcast now."* | Drifting firepit embers + **PROJECT EDEN: 90 DAYS** title lockup & URL |

---

## Re-rendering Locally

```bash
# Prerequisites: ffmpeg + Python 3.10+
pip install pillow numpy edge-tts

# 1) Optional: edit voiceover lines in trailer/scripts/build_vo.py and regenerate audio + timeline
python3 trailer/scripts/build_vo.py

# 2) Render docs/project_eden_trailer_9x16.mp4
python3 trailer/scripts/render_trailer.py
```
