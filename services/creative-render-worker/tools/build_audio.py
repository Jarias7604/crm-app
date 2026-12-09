"""Arias Creative Agent — Commercial Audio Engine (Phase 2 Cloud Run Worker)
Synthesizes Central American commercial neural narration (edge-tts) with word-level timings,
generates 100% royalty-free 118 BPM upbeat commercial music bed + synchronized transition whoosh/tick SFX,
and masters the final broadcast mix at -14 LUFS with warm vocal EQ and sidechain music ducking.

Usage: python3 tools/build_audio.py <input.json> <output_dir>
"""
import asyncio
import base64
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
WORKER_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_ASSETS_DIR = os.path.join(WORKER_ROOT, "assets", "audio")

STUDIO_MUSIC_MAP = {
    "corporate_pop": "music_corporate_pop.mp3",
    "upbeat_acoustic": "music_upbeat_acoustic.mp3",
    "warm_inspiring": "music_warm_inspiring.mp3",
    "clean_piano": "music_clean_piano.mp3",
}

ALLOWED_VOICES = {
    "es-GT-AndresNeural",
    "es-SV-RodrigoNeural",
    "es-SV-LorenaNeural",
    "es-CO-GonzaloNeural",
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
    (re.compile(r"\b24\s*/\s*7\b"), "veinticuatro siete"),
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


def trim_wav_silence(wav_path: str, threshold: float = 0.008, pad_s: float = 0.04) -> None:
    """Trim dead leading/trailing silence in pure numpy so sentences flow naturally without robotic gaps."""
    try:
        with wave.open(wav_path, "rb") as r:
            params = r.getparams()
            raw = r.readframes(params.nframes)
        samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        if samples.size < 2400:
            return
        sr = params.framerate
        active = np.where(np.abs(samples) > threshold)[0]
        if active.size == 0:
            return
        pad = int(sr * pad_s)
        start = max(0, int(active[0]) - pad)
        end = min(samples.size, int(active[-1]) + pad)
        if end - start < int(sr * 0.25):
            return
        trimmed = (samples[start:end] * 32767.0).clip(-32767, 32767).astype("<i2")
        with wave.open(wav_path, "wb") as w:
            w.setparams(params)
            w.writeframes(trimmed.tobytes())
    except Exception:
        pass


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


def prepare_studio_music(dur: float, out_wav: str, mood: str = "corporate_pop", seed: int = 7) -> bool:
    pool = ["music_corporate_pop.mp3", "music_upbeat_acoustic.mp3", "music_warm_inspiring.mp3", "music_clean_piano.mp3"]
    preferred = STUDIO_MUSIC_MAP.get(str(mood or "").strip().lower())
    chosen = preferred if preferred and os.path.exists(os.path.join(AUDIO_ASSETS_DIR, preferred)) else None
    if not chosen:
        existing = [f for f in pool if os.path.exists(os.path.join(AUDIO_ASSETS_DIR, f))]
        if existing:
            chosen = existing[abs(int(seed)) % len(existing)]
    if not chosen:
        return False
    src_mp3 = os.path.join(AUDIO_ASSETS_DIR, chosen)
    fade_out_st = max(0.5, dur - 1.5)
    subprocess.run(
        [
            FFMPEG, "-y", "-v", "error",
            "-stream_loop", "-1",
            "-i", src_mp3,
            "-t", f"{dur:.3f}",
            "-af", f"aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:st=0:d=0.25,afade=t=out:st={fade_out_st:.3f}:d=1.5",
            "-c:a", "pcm_s16le",
            out_wav,
        ],
        check=True,
    )
    return True


def prepare_studio_sfx(timings: dict, dur: float, off: float, out_wav: str) -> bool:
    w1 = os.path.join(AUDIO_ASSETS_DIR, "sfx_whoosh_1.mp3")
    w2 = os.path.join(AUDIO_ASSETS_DIR, "sfx_whoosh_2.mp3")
    p1 = os.path.join(AUDIO_ASSETS_DIR, "sfx_pop_1.mp3")
    p2 = os.path.join(AUDIO_ASSETS_DIR, "sfx_pop_2.mp3")
    if not (os.path.exists(w1) and os.path.exists(p1)):
        return False

    events = []
    sents = timings.get("sentences") or []
    # Crisp broadcast opening stinger (matches Frame 0 kinetic diagonal brand light-sweep!)
    events.append((w1, 0.04, -7.2))
    events.append((p1, 0.24, -9.5))

    for idx, s in enumerate(sents[1:], start=1):
        t_cut = max(0.05, float(s["start"]) + off - 0.22)
        events.append((w1 if idx % 2 == 1 else (w2 if os.path.exists(w2) else w1), t_cut, -6.8))
        # Crisp studio focus-callout pop when pointer/callout card locks onto a metric or feature
        if idx < len(sents) - 1:
            t_pop = max(0.05, float(s["start"]) + off + 0.08)
            events.append((p1 if idx % 2 == 1 else (p2 if os.path.exists(p2) else p1), t_pop, -8.8))
            span = max(0.0, float(s.get("end", s["start"])) - float(s["start"]))
            if span >= 2.6:
                t_mid_focus = float(s["start"]) + off + span * 0.55
                events.append((p2 if os.path.exists(p2) else p1, t_mid_focus, -10.5))
        else:
            # Broadcast closing finale shimmer chime right as the Hero Outro + CTA locks in
            t_outro_pop = max(0.1, float(s["start"]) + off + 0.12)
            events.append((p2 if os.path.exists(p2) else p1, t_outro_pop, -7.8))

    if not events:
        subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{dur:.3f}", "-c:a", "pcm_s16le", out_wav],
            check=True,
        )
        return True

    cmd = [FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    filters = ["[0:a]aformat=sample_rates=48000:channel_layouts=stereo[base]"]
    labels = ["[base]"]
    for i, (fpath, t_s, vol_db) in enumerate(events[:18], start=1):
        cmd.extend(["-i", fpath])
        d_ms = max(0, int(round(t_s * 1000)))
        filters.append(
            f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={vol_db}dB,adelay={d_ms}|{d_ms},apad,atrim=0:{dur:.3f}[s{i}]"
        )
        labels.append(f"[s{i}]")

    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=first:normalize=0,atrim=0:{dur:.3f}[out]")
    cmd.extend(["-filter_complex", ";".join(filters), "-map", "[out]", "-c:a", "pcm_s16le", out_wav])
    subprocess.run(cmd, check=True)
    return True


async def main():
    input_json = sys.argv[1]
    out_dir = sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    cfg = json.load(open(input_json, encoding="utf-8"))
    voice = str(cfg.get("native_edge_voice") or cfg.get("voice_locale") or "es-MX-JorgeNeural").strip()
    if voice not in ALLOWED_VOICES:
        voice = "es-MX-JorgeNeural"

    scenes = cfg.get("scenes") or []
    continuous = cfg.get("continuous_voice") or None
    use_continuous = isinstance(continuous, dict) and bool(continuous.get("audio_b64"))
    pre_scenes = cfg.get("pre_synthesized_scenes") or []
    use_presynth = (not use_continuous) and isinstance(pre_scenes, list) and len(pre_scenes) > 0
    if not scenes and not use_presynth and not use_continuous:
        raise ValueError("No scenes provided for voiceover synthesis")

    keywords = [str(k) for k in (cfg.get("keywords") or []) if str(k).strip()]
    music_mood = str(cfg.get("music_mood") or "corporate_pop").strip()
    off = 0.22
    tail = 1.50
    gap_s = 0.14

    voz_wav = os.path.join(out_dir, "voz.wav")
    sentences_out = []
    words_out = []
    voice_engine_label = "edge_tts"

    if use_continuous:
        raw_mp3 = os.path.join(out_dir, "continuous_voice.mp3")
        with open(raw_mp3, "wb") as f:
            f.write(base64.b64decode(continuous["audio_b64"]))
        subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-i", raw_mp3, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", voz_wav],
            check=True,
        )
        total_voice_dur = probe_duration(voz_wav)
        sentences_out = continuous.get("sentences") or []
        words_out = continuous.get("words") or []
        # Re-anchor final sentence end to exact ffprobe audio duration so card never cuts early
        if sentences_out:
            sentences_out[-1]["end"] = round(max(float(sentences_out[-1].get("end") or 0), total_voice_dur), 4)
        voice_engine_label = str(continuous.get("provider") or "elevenlabs_fal")
    else:
        concat_list = []
        t_cursor = 0.0
        source_items = pre_scenes if use_presynth else scenes
        voice_engine_label = "pre_synthesized" if use_presynth else "edge_tts"
        for idx, sc in enumerate(source_items):
            text = str(sc.get("text") if use_presynth else sc.get("narration") or "").strip()
            if not text:
                continue
            mp3_path = os.path.join(out_dir, f"seg_{idx}.mp3")
            wav_path = os.path.join(out_dir, f"seg_{idx}.wav")

            bw = []
            if use_presynth and sc.get("audio_b64"):
                with open(mp3_path, "wb") as f:
                    f.write(base64.b64decode(sc["audio_b64"]))
                subprocess.run(
                    [FFMPEG, "-y", "-v", "error", "-i", mp3_path, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav_path],
                    check=True,
                )
                seg_dur = probe_duration(wav_path)
                raw_words = sc.get("words") or []
                if isinstance(raw_words, list) and len(raw_words) > 0:
                    for rw in raw_words:
                        wt = str(rw.get("text") or "").strip()
                        ws = max(0.0, float(rw.get("start") or 0.0))
                        we = max(ws + 0.06, float(rw.get("end") or (ws + 0.18)))
                        if wt:
                            bw.append({"text": wt, "offset": ws, "duration": we - ws})
                if not bw:
                    tokens = [tok for tok in text.split() if tok.strip()]
                    step = seg_dur / max(1, len(tokens))
                    bw = [{"text": tok, "offset": wi * step, "duration": step * 0.9} for wi, tok in enumerate(tokens)]
            else:
                rate = "+8%" if idx == 0 else "+7%"
                pitch = "+0Hz"
                bw = await synth_sentence(text, voice, rate, pitch, mp3_path)
                subprocess.run(
                    [FFMPEG, "-y", "-v", "error", "-i", mp3_path, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav_path],
                    check=True,
                )
                trim_wav_silence(wav_path)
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

            if idx < len(source_items) - 1:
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

        subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list_txt, "-c:a", "pcm_s16le", voz_wav],
            check=True,
        )
        total_voice_dur = probe_duration(voz_wav)

    total_dur = round((total_voice_dur + off + tail) * 30.0) / 30.0
    end_s = (sentences_out[-1]["start"] + off - 0.25) if sentences_out else max(2.0, total_dur - 3.5)

    timings = {
        "voice": voice_engine_label if use_continuous else voice,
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

    used_studio_music = prepare_studio_music(total_dur + 1.0, music_wav, mood=music_mood, seed=int(cfg.get("music_seed") or 7))
    if not used_studio_music:
        make_upbeat_music(total_dur + 1.0, music_wav, seed=int(cfg.get("music_seed") or 7))

    used_studio_sfx = prepare_studio_sfx(timings, total_dur, off, sfx_wav)
    if not used_studio_sfx:
        make_sfx(timings, total_dur, off, end_s, sfx_wav, keywords)

    delay_ms = int(off * 1000)
    fade_st = max(0.5, total_dur - 1.4)
    # Silky warm agency broadcast mix (-14 LUFS, smooth musical ducking, zero metallic harshness)
    fc = (
        f"[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=75,"
        f"equalizer=f=145:t=q:w=1.2:g=2.2,"
        f"equalizer=f=2600:t=q:w=1.6:g=1.0,"
        f"acompressor=threshold=-18dB:ratio=2.8:attack=5:release=110:makeup=1.8,"
        f"adelay={delay_ms}|{delay_ms},apad,atrim=0:{total_dur},asplit=2[v][vsc];"
        f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-10.5dB,apad,atrim=0:{total_dur},afade=t=out:st={fade_st}:d=1.4[m];"
        f"[m][vsc]sidechaincompress=threshold=0.035:ratio=2.8:attack=25:release=320[md];"
        f"[2:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=0:{total_dur}[fx];"
        f"[v][md][fx]amix=inputs=3:duration=first:normalize=0[mix];"
        f"[mix]loudnorm=I=-14:TP=-1.5:LRA=6:linear=true,aresample=48000,alimiter=limit=0.84:level=false:attack=2:release=45[out]"
    )
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", "-i", voz_wav, "-i", music_wav, "-i", sfx_wav,
         "-filter_complex", fc, "-map", "[out]", "-c:a", "pcm_s16le", mix_wav],
        check=True,
    )
    print(json.dumps({
        "ok": True,
        "timings_path": timings_path,
        "mix_wav": mix_wav,
        "total_duration": total_dur,
        "voice_engine": voice_engine_label,
        "studio_music": used_studio_music,
        "studio_sfx": used_studio_sfx,
    }))


if __name__ == "__main__":
    asyncio.run(main())
