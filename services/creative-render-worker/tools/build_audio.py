"""Arias Creative Agent — Commercial Audio Engine (Phase 2 Cloud Run Worker)
Synthesizes Central American commercial neural narration (edge-tts) with word-level timings,
generates 100% royalty-free 118 BPM upbeat commercial music bed + synchronized transition whoosh/tick SFX,
and masters the final broadcast mix at -14 LUFS with warm vocal EQ and sidechain music ducking.

Usage: python3 tools/build_audio.py <input.json> <output_dir>
"""
import asyncio
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
import wave
import numpy as np
import edge_tts

FFMPEG = os.environ.get("FFMPEG_PATH") or shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = os.environ.get("FFPROBE_PATH") or shutil.which("ffprobe") or "ffprobe"

ALLOWED_VOICES = {
    "es-GT-AndresNeural",
    "es-SV-RodrigoNeural",
    "es-SV-LorenaNeural",
    "es-MX-DaliaNeural",
    "es-MX-JorgeNeural",
    "es-US-AlonsoNeural",
    "es-US-PalomaNeural",
    "en-US-AndrewNeural",
    "en-US-AvaNeural",
}

SPOKEN_MAP = [
    (re.compile(r"\bERP\b"), "e erre pe"),
    (re.compile(r"\bCRM\b"), "ce erre eme"),
    (re.compile(r"\bDTE\b"), "de te e"),
    (re.compile(r"\bPOS\b"), "punto de venta"),
    (re.compile(r"\bSaaS\b", re.I), "sas"),
    (re.compile(r"\bIA\b"), "inteligencia artificial"),
]


def to_spoken(text: str) -> str:
    out = str(text or "").strip()
    for rx, rep in SPOKEN_MAP:
        out = rx.sub(rep, out)
    return out


def norm(s: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", str(s).lower())
        if c.isalnum() and unicodedata.category(c) != "Mn"
    )


def probe_duration(path: str) -> float:
    out = subprocess.check_output(
        [
            FFPROBE, "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        text=True,
    ).strip()
    return max(0.3, float(out))


async def synth_sentence(text: str, voice: str, rate: str, pitch: str, mp3_path: str):
    spoken = to_spoken(text)
    comm = edge_tts.Communicate(spoken, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    word_events = []
    with open(mp3_path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                word_events.append({
                    "text": chunk["text"],
                    "offset": chunk["offset"] / 1e7,
                    "duration": chunk["duration"] / 1e7,
                })

    # Merge spelled-out acronyms back into clean visual words ("e erre pe" -> "ERP", etc.)
    merged = []
    j = 0
    while j < len(word_events):
        w0 = word_events[j]["text"].lower()
        if j + 2 < len(word_events):
            w1 = word_events[j + 1]["text"].lower()
            w2 = word_events[j + 2]["text"].lower()
            if w0 == "e" and w1 == "erre" and w2.startswith("pe"):
                end_o = word_events[j + 2]["offset"] + word_events[j + 2]["duration"]
                merged.append({"text": "ERP", "offset": word_events[j]["offset"], "duration": max(0.05, end_o - word_events[j]["offset"])})
                j += 3
                continue
            if w0 == "ce" and w1 == "erre" and w2.startswith("eme"):
                end_o = word_events[j + 2]["offset"] + word_events[j + 2]["duration"]
                merged.append({"text": "CRM", "offset": word_events[j]["offset"], "duration": max(0.05, end_o - word_events[j]["offset"])})
                j += 3
                continue
            if w0 == "de" and w1 == "te" and w2.startswith("e"):
                end_o = word_events[j + 2]["offset"] + word_events[j + 2]["duration"]
                merged.append({"text": "DTE", "offset": word_events[j]["offset"], "duration": max(0.05, end_o - word_events[j]["offset"])})
                j += 3
                continue
        merged.append(word_events[j])
        j += 1

    # Fallback if a voice doesn't emit WordBoundary events: distribute original words evenly
    if not merged:
        dur = probe_duration(mp3_path)
        tokens = [tok for tok in text.split() if tok.strip()]
        step = dur / max(1, len(tokens))
        merged = [{"text": tok, "offset": idx * step, "duration": step * 0.9} for idx, tok in enumerate(tokens)]

    return merged


def make_upbeat_music(dur: float, out_wav: str, seed: int = 7):
    rng = np.random.default_rng(seed)
    SR = 44100
    n = int(SR * dur)
    bpm = 118
    beat = 60.0 / bpm
    bar = 4.0 * beat
    hz = lambda m: 440.0 * (2.0 ** ((m - 69) / 12.0))
    prog = [[50, 62, 66, 69, 74], [45, 61, 64, 69, 73], [47, 62, 66, 71, 74], [43, 62, 67, 71, 74]]
    L = np.zeros(n)
    R = np.zeros(n)

    def add(sig, t, pan=0.5, g=1.0):
        j = int(t * SR)
        if j >= n:
            return
        k = min(n, j + len(sig))
        s = sig[:k - j] * g
        L[j:k] += s * (1.0 - pan) * (2.0 ** 0.5) * 0.7
        R[j:k] += s * pan * (2.0 ** 0.5) * 0.7

    def saw(f, ln, harm=6):
        x = np.arange(ln) / SR
        return sum(np.sin(2 * np.pi * f * h * x) / h for h in range(1, harm + 1))

    pump = np.ones(n)
    nb = int(dur / bar) + 1
    for b in range(nb):
        t0 = b * bar
        ch = prog[b % 4]
        for q in range(4):
            j = int((t0 + q * beat) * SR)
            ln = int(beat * SR)
            if j < n:
                k = min(n, j + ln)
                x = np.arange(k - j) / SR
                pump[j:k] = 0.55 + 0.45 * np.minimum(1.0, x / (beat * 0.55))

        ln = int((bar + 0.3) * SR)
        x = np.arange(ln) / SR
        env = np.minimum(1.0, x / 0.08) * np.clip((bar + 0.3 - x) / 0.3, 0.0, 1.0)
        for k_idx, m in enumerate(ch[1:]):
            add(saw(hz(m), ln, 6) * env * 0.035, t0, 0.25 + 0.5 * k_idx / 3.0)

        for e in range(8):
            ln = int(beat / 2 * 0.9 * SR)
            x = np.arange(ln) / SR
            s = (np.sin(2 * np.pi * hz(ch[0] - 12) * x) + 0.3 * np.sin(4 * np.pi * hz(ch[0] - 12) * x)) * np.exp(-x * 6) * 0.16
            add(s, t0 + e * beat / 2.0, 0.5)

        pat = [3, 1, 2, 4, 3, 2, 1, 2, 3, 1, 2, 4, 3, 4, 2, 1]
        for s16 in range(16):
            ln = int(0.25 * SR)
            x = np.arange(ln) / SR
            f = hz(ch[pat[s16] if pat[s16] < len(ch) else 1] + 12)
            s = (np.sin(2 * np.pi * f * x) + 0.4 * np.sin(4 * np.pi * f * x) + 0.15 * np.sin(6 * np.pi * f * x)) * np.exp(-x * 14) * np.minimum(1.0, x / 0.002) * 0.05
            add(s, t0 + s16 * beat / 4.0, 0.3 if s16 % 2 else 0.7)

        if b == 0 and dur > 2:
            continue
        for q in range(4):
            tq = t0 + q * beat
            ln = int(0.3 * SR)
            x = np.arange(ln) / SR
            kick = np.sin(2 * np.pi * (50 + 90 * np.exp(-x * 35)) * x) * np.exp(-x * 10) * 0.32
            add(kick, tq, 0.5)
            hl = int(0.05 * SR)
            hat = np.diff(np.concatenate([[0], rng.standard_normal(hl)])) * np.exp(-np.arange(hl) / SR * 80) * 0.03
            add(hat, tq + beat / 2.0, 0.6)
            if q in (1, 3):
                cl = int(0.18 * SR)
                xc = np.arange(cl) / SR
                noise = rng.standard_normal(cl)
                clap = np.diff(np.concatenate([[0], noise])) * 0.5 + noise * 0.15
                clap *= (np.exp(-xc * 25) + 0.6 * np.exp(-np.maximum(0, xc - 0.012) * 30) * (xc > 0.012)) * 0.07
                add(clap, tq, 0.45)

    L *= pump
    R *= pump
    ir_len = int(1.2 * SR)
    ir = rng.standard_normal(ir_len) * np.exp(-np.arange(ir_len) / SR * 5.0)
    ir /= np.sqrt((ir ** 2).sum())

    def conv(s):
        N = 1 << int(np.ceil(np.log2(len(s) + ir_len)))
        return np.fft.irfft(np.fft.rfft(s, N) * np.fft.rfft(ir, N), N)[:len(s)]

    L = L + 0.18 * conv(L)
    R = R + 0.18 * conv(R)
    t = np.arange(n) / SR
    fade = np.minimum(1.0, t / 0.3) * np.clip((dur - t) / 1.5, 0.0, 1.0)
    L *= fade
    R *= fade
    pk = max(abs(L).max(), abs(R).max(), 1e-6)
    L /= pk / 0.75
    R /= pk / 0.75
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.stack([L, R], 1) * 32767).clip(-32767, 32767).astype("<i2").tobytes())


def make_sfx(timings: dict, dur: float, off: float, endt: float, out_wav: str, keywords: list[str]):
    SR = 48000
    n = int(SR * dur)
    L = np.zeros(n)
    R = np.zeros(n)
    rng = np.random.default_rng(5)

    def whoosh(t, gain=0.11, ln_s=0.48):
        ln = int(ln_s * SR)
        x = np.arange(ln) / SR
        noise = rng.standard_normal(ln)
        y = np.zeros(ln)
        a = 0.0
        for i in range(ln):
            c = 0.02 + 0.25 * (np.sin(np.pi * i / ln) ** 2)
            a += c * (noise[i] - a)
            y[i] = a
        e = np.sin(np.pi * np.clip(x / ln_s, 0.0, 1.0)) ** 2
        s = y * e * gain / (np.abs(y).max() + 1e-9) * 4.0
        j = int(t * SR)
        k = min(n, j + ln)
        if 0 <= j < n:
            pan = np.linspace(0.3, 0.7, k - j)
            L[j:k] += s[:k - j] * (1.0 - pan)
            R[j:k] += s[:k - j] * pan

    def tick(t, f=1568, gain=0.08):
        ln = int(0.12 * SR)
        x = np.arange(ln) / SR
        s = np.sin(2 * np.pi * f * x) * np.exp(-x * 45) * gain + np.sin(2 * np.pi * f * 1.5 * x) * np.exp(-x * 60) * gain * 0.4
        j = int(t * SR)
        k = min(n, j + ln)
        if 0 <= j < n:
            L[j:k] += s[:k - j]
            R[j:k] += s[:k - j]

    for s in timings["sentences"][1:]:
        whoosh(s["start"] + off - 0.38)
    whoosh(endt - 0.32, 0.06)

    used = set()
    for kw in keywords:
        for wd in timings["words"]:
            if norm(wd["text"]) == norm(kw) and (wd["start"], kw) not in used:
                used.add((wd["start"], kw))
                tick(wd["start"] + off - 0.05)
                break

    data = (np.stack([L, R], 1) * 32767).clip(-32767, 32767).astype("<i2")
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


async def main():
    input_json = sys.argv[1]
    out_dir = sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    cfg = json.load(open(input_json, encoding="utf-8"))
    voice = str(cfg.get("voice_locale") or "es-GT-AndresNeural").strip()
    if voice not in ALLOWED_VOICES:
        voice = "es-GT-AndresNeural"

    scenes = cfg.get("scenes") or []
    if not scenes:
        raise ValueError("No scenes provided for voiceover synthesis")

    keywords = [str(k) for k in (cfg.get("keywords") or []) if str(k).strip()]
    off = 0.25
    tail = 2.0
    gap_s = 0.25

    concat_list = []
    sentences_out = []
    words_out = []
    t_cursor = 0.0

    for idx, sc in enumerate(scenes):
        text = str(sc.get("narration") or "").strip()
        if not text:
            continue
        rate = "+4%" if idx == 0 else "+2%"
        pitch = "+1Hz" if idx == 0 else "+0Hz"
        mp3_path = os.path.join(out_dir, f"seg_{idx}.mp3")
        wav_path = os.path.join(out_dir, f"seg_{idx}.wav")

        bw = await synth_sentence(text, voice, rate, pitch, mp3_path)
        subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-i", mp3_path, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav_path],
            check=True,
        )
        seg_dur = probe_duration(wav_path)
        sentences_out.append({
            "index": idx,
            "text": text,
            "start": round(t_cursor, 4),
            "end": round(t_cursor + seg_dur, 4),
        })
        for w in bw:
            words_out.append({
                "s": idx,
                "text": w["text"],
                "start": round(t_cursor + w["offset"], 4),
                "end": round(t_cursor + w["offset"] + w["duration"], 4),
            })

        concat_list.append(wav_path)
        t_cursor += seg_dur

        if idx < len(scenes) - 1:
            gap_wav = os.path.join(out_dir, f"gap_{idx}.wav")
            subprocess.run(
                [FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", str(gap_s), "-c:a", "pcm_s16le", gap_wav],
                check=True,
            )
            concat_list.append(gap_wav)
            t_cursor += gap_s

    list_txt = os.path.join(out_dir, "concat.txt")
    with open(list_txt, "w", encoding="utf-8") as lf:
        for p in concat_list:
            safe_p = p.replace("\\", "/").replace("'", "'\\''")
            lf.write(f"file '{safe_p}'\n")

    voz_wav = os.path.join(out_dir, "voz.wav")
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list_txt, "-c:a", "pcm_s16le", voz_wav],
        check=True,
    )

    total_voice_dur = probe_duration(voz_wav)
    total_dur = round((total_voice_dur + off + tail) * 30.0) / 30.0
    end_s = (sentences_out[-1]["start"] + off - 0.3) if sentences_out else max(2.0, total_dur - 4.0)

    timings = {
        "voice": voice,
        "offset": off,
        "tail": tail,
        "voice_duration": round(total_voice_dur, 4),
        "total_duration": round(total_dur, 4),
        "end_from_s": round(end_s, 4),
        "sentences": sentences_out,
        "words": words_out,
    }
    timings_path = os.path.join(out_dir, "timings.json")
    with open(timings_path, "w", encoding="utf-8") as tf:
        json.dump(timings, tf, ensure_ascii=False, indent=2)

    music_wav = os.path.join(out_dir, "music.wav")
    sfx_wav = os.path.join(out_dir, "sfx.wav")
    mix_wav = os.path.join(out_dir, "mix.wav")

    make_upbeat_music(total_dur + 1.0, music_wav, seed=int(cfg.get("music_seed") or 7))
    make_sfx(timings, total_dur, off, end_s, sfx_wav, keywords)

    delay_ms = int(off * 1000)
    fade_st = max(0.5, total_dur - 1.6)
    fc = (
        f"[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=75,"
        f"equalizer=f=155:t=q:w=1.1:g=3.0,"
        f"equalizer=f=3200:t=q:w=1.2:g=3.2,"
        f"equalizer=f=7500:t=q:w=1.4:g=1.4,"
        f"acompressor=threshold=-19dB:ratio=3.5:attack=4:release=110:makeup=2.5,"
        f"adelay={delay_ms}|{delay_ms},apad,atrim=0:{total_dur},asplit=2[v][vsc];"
        f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-17dB,apad,atrim=0:{total_dur},afade=t=out:st={fade_st}:d=1.6[m];"
        f"[m][vsc]sidechaincompress=threshold=0.03:ratio=5:attack=30:release=500[md];"
        f"[2:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=0:{total_dur}[fx];"
        f"[v][md][fx]amix=inputs=3:duration=first:normalize=0[mix];"
        f"[mix]loudnorm=I=-14:TP=-2:LRA=9:linear=true,aresample=48000,alimiter=limit=0.75:level=false:attack=2:release=50[out]"
    )
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", "-i", voz_wav, "-i", music_wav, "-i", sfx_wav,
         "-filter_complex", fc, "-map", "[out]", "-c:a", "pcm_s16le", mix_wav],
        check=True,
    )
    print(json.dumps({"ok": True, "timings_path": timings_path, "mix_wav": mix_wav, "total_duration": total_dur}))


if __name__ == "__main__":
    asyncio.run(main())
