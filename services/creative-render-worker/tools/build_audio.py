"""CRM Creative Agent — Commercial Audio Engine (Phase 2 Cloud Run Worker)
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

COMMERCIAL_SFX_FILES = {
    "click": "sfx_click.wav",
    "notification": "sfx_notification.wav",
    "transition": "sfx_transition.wav",
    "confirm": "sfx_confirm.wav",
}

# Exact frame offset in LuminousBrandEndCard when the CTA pill springs onto screen (15f @ 30fps = 0.50s inside <=2.0s closing)
CTA_BUTTON_ENTER_OFFSET_S = 15.0 / 30.0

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
    "pt-BR-AntonioNeural",
    "pt-BR-FranciscaNeural",
}

# Universal language-level non-brand Spanish acronyms & symbols only.
# Brand/product-specific pronunciation MUST come from each tenant's Brand Kit `pronunciation_rules`.
SPOKEN_MAP = [
    (re.compile(r"\bERP\b"), "e erre pe"),
    (re.compile(r"\bCRM\b"), "ce erre eme"),
    (re.compile(r"\bPOS\b"), "punto de venta"),
    (re.compile(r"\bKPIs\b"), "indicadores clave"),
    (re.compile(r"\bKPI\b"), "indicador clave"),
    (re.compile(r"\bROI\b"), "retorno de inversión"),
    (re.compile(r"\bQR\b"), "cu erre"),
    (re.compile(r"\bSaaS\b", re.I), "sas"),
    (re.compile(r"\bIA\b"), "inteligencia artificial"),
    (re.compile(r"\bWhatsApp\b", re.I), "Guatsap"),
    (re.compile(r"\b24\s*/\s*7\b"), "veinticuatro siete"),
    (re.compile(r"(\d+)\s*%"), r"\1 por ciento"),
    (re.compile(r"\bCAPI\b"), "capi"),
]


def normalize_pronunciation_rules(raw) -> list:
    rules = []
    seen = set()
    if isinstance(raw, list):
        for item in raw:
            if not isinstance(item, dict):
                continue
            term = str(item.get("term") or item.get("word") or "").strip()[:64]
            spoken = str(item.get("spoken") or item.get("phonetic") or "").strip()[:96]
            if not term or not spoken:
                continue
            key = term.lower()
            if key in seen:
                continue
            seen.add(key)
            rules.append((term, spoken))
    elif isinstance(raw, dict):
        for k, v in raw.items():
            term = str(k or "").strip()[:64]
            spoken = str(v or "").strip()[:96]
            if term and spoken and term.lower() not in seen:
                seen.add(term.lower())
                rules.append((term, spoken))
    rules.sort(key=lambda pair: len(pair[0]), reverse=True)
    return rules[:40]


def to_spoken(text: str, pronunciation_rules=None) -> str:
    out = str(text or "").strip()
    for term, spoken in normalize_pronunciation_rules(pronunciation_rules):
        escaped = re.escape(term)
        rx = re.compile(rf"(?i)(?<![^\W_]){escaped}(?![^\W_])")
        out = rx.sub(lambda _m, rep=spoken: rep, out)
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


def tighten_segment_silences(
    wav_path: str,
    word_events: list[dict],
    max_word_gap: float = 0.22,
    max_sentence_gap: float = 0.30,
) -> tuple[list[dict], float]:
    """Mechanical silence compaction (direct port of tighten_voice.py):
    caps every internal pause <= 0.22s (<= 0.30s on sentence/clause breaks) with 6ms anti-click
    ramps and returns exact recalculated word timings + tightened duration so ZERO silences > 0.35s survive!"""
    if not word_events or not os.path.exists(wav_path):
        return word_events, probe_duration(wav_path)
    try:
        with wave.open(wav_path, "rb") as r:
            params = r.getparams()
            raw = r.readframes(params.nframes)
        sr = int(params.framerate or 48000)
        x = np.frombuffer(raw, dtype="<i2").astype(np.float32)
        total_len_s = len(x) / float(sr)
        if len(x) < int(0.25 * sr):
            return word_events, total_len_s

        valid_words = [dict(w) for w in word_events if str(w.get("text") or "").strip()]
        if not valid_words:
            return word_events, total_len_s

        out_chunks = []
        new_words = []
        t_cur = 0.0
        first_off = max(0.0, float(valid_words[0].get("offset", 0.0)))
        lead = min(0.035, first_off)
        start0 = max(0.0, first_off - lead)

        for i, w in enumerate(valid_words):
            a = max(0.0, float(w.get("offset", 0.0)))
            d = max(0.05, float(w.get("duration", 0.14)))
            e = min(total_len_s, a + d)
            nxt = max(e, float(valid_words[i + 1].get("offset", e))) if i + 1 < len(valid_words) else total_len_s
            gap = max(0.0, nxt - e)
            limit = max_sentence_gap if gap > 0.42 else max_word_gap
            keep = min(gap, limit) if i + 1 < len(valid_words) else min(gap, 0.08)

            seg_start = a if i > 0 else start0
            seg_end = min(total_len_s, e + keep)
            i0 = max(0, min(len(x), int(round(seg_start * sr))))
            i1 = max(i0 + 1, min(len(x), int(round(seg_end * sr))))
            seg = x[i0:i1].copy()
            if seg.size == 0:
                continue

            # 6ms fade-out on trimmed boundary to eliminate clicks
            if gap > keep + 0.015:
                fade_n = min(len(seg), int(0.006 * sr))
                if fade_n > 1:
                    seg[-fade_n:] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)

            new_off = t_cur + max(0.0, a - seg_start)
            new_words.append({
                "text": w["text"],
                "offset": round(new_off, 4),
                "duration": round(max(0.05, e - a), 4),
            })
            out_chunks.append(seg)
            t_cur += len(seg) / float(sr)

        if not out_chunks:
            return word_events, total_len_s

        y = np.concatenate(out_chunks)
        with wave.open(wav_path, "wb") as wf:
            wf.setparams(params)
            wf.writeframes(y.clip(-32767, 32767).astype("<i2").tobytes())
        return new_words, round(len(y) / float(sr), 4)
    except Exception:
        return word_events, probe_duration(wav_path)


def compute_sentence_prosody(idx: int, total_sc: int, voice_style: str, base_rate_num: int) -> tuple[str, str]:
    """Narrative-beat prosody curve: Hook energetic -> Pain deliberate -> Solution/Proof bright -> CTA decisive."""
    style = str(voice_style or "comercial").strip().lower()
    is_last = total_sc > 1 and idx == total_sc - 1
    if style == "sobria":
        if idx == 0:
            delta_r, pitch = -1, "+0Hz"
        elif idx == 1:
            delta_r, pitch = -4, "-1Hz"
        elif is_last:
            delta_r, pitch = -2, "+1Hz"
        else:
            delta_r, pitch = (-2, "-1Hz") if idx % 2 == 1 else (-1, "+0Hz")
    elif style == "conversacional":
        if idx == 0:
            delta_r, pitch = 2, "+2Hz"
        elif idx == 1:
            delta_r, pitch = -2, "-1Hz"
        elif is_last:
            delta_r, pitch = 1, "+2Hz"
        else:
            delta_r, pitch = (1, "+1Hz") if idx % 2 == 0 else (-1, "+0Hz")
    else:
        # Comercial dinámico
        if idx == 0:
            delta_r, pitch = 3, "+3Hz"
        elif idx == 1:
            delta_r, pitch = -2, "-1Hz"
        elif is_last:
            delta_r, pitch = 1, "+3Hz"
        else:
            delta_r, pitch = (2, "+2Hz") if idx % 2 == 0 else (0, "+1Hz")
    final_r = max(-18, min(18, int(base_rate_num) + delta_r))
    return f"{'+' if final_r >= 0 else ''}{final_r}%", pitch


def compute_agile_cut_times(off: float, end_s: float, min_shot: float = 2.0, ideal_shot: float = 2.5) -> list[float]:
    """Returns evenly-paced visual cut timestamps every 2.0-3.0s across the spoken body so whoosh SFX
    and Remotion visual shot cuts lock onto the exact same frame."""
    body_dur = max(0.0, float(end_s) - float(off))
    if body_dur < min_shot * 1.8:
        return []
    n_shots = max(2, int(round(body_dur / ideal_shot)))
    step = body_dur / float(n_shots)
    while step < min_shot and n_shots > 2:
        n_shots -= 1
        step = body_dur / float(n_shots)
    return [round(float(off) + i * step, 3) for i in range(1, n_shots)]


def compute_scene_shot_plan(sentences, words, off: float, end_s: float, max_shot: float = 4.2) -> list:
    """v4 phrase-locked shots: one cut at the START of every spoken phrase (scene) so the image always
    shows what the voice is saying. Long phrases get a punch-in sub-shot of the SAME scene at a word
    boundary (prefer after a comma) near the middle, so pacing stays agile without changing subject."""
    plan = []
    sents = [s for s in (sentences or []) if str(s.get("text") or "").strip()]
    if not sents:
        return plan
    for k, s in enumerate(sents):
        idx = int(s.get("index", k))
        s_start = off + float(s.get("start") or 0.0)
        s_end = off + float(s.get("end") or 0.0)
        if s_start >= end_s - 0.6:
            break
        shot_start = 0.0 if k == 0 else round(max(0.0, s_start - 0.04), 3)
        plan.append({"start_s": shot_start, "scene_index": idx, "sub": 0})
        dur = min(s_end, end_s) - s_start
        n_sub = int(dur // max_shot)
        if n_sub <= 0:
            continue
        s_words = [w for w in (words or []) if int(w.get("s", -1)) == idx]
        if len(s_words) < 4:
            continue
        for j in range(1, n_sub + 1):
            target = s_start + dur * j / (n_sub + 1)
            best, best_score = None, None
            for wi in range(1, len(s_words)):
                w = s_words[wi]
                ws = off + float(w.get("start") or 0.0)
                if ws - s_start < 1.4 or (min(s_end, end_s) - ws) < 1.4:
                    continue
                prev_txt = str(s_words[wi - 1].get("text") or "")
                score = abs(ws - target) - (0.45 if prev_txt.endswith((",", ";", ":")) else 0.0)
                if best_score is None or score < best_score:
                    best, best_score = ws, score
            if best is not None and best - plan[-1]["start_s"] >= 1.4:
                plan.append({"start_s": round(best - 0.03, 3), "scene_index": idx, "sub": j})
    return plan


def resolve_music_mood_by_finish(music_mood: str, creative_finish: str) -> str:
    """When music_mood is 'auto' or empty, selects soundtrack energy directly from creative_finish."""
    m = str(music_mood or "").strip().lower()
    if m in ("corporate_pop", "upbeat_acoustic", "warm_inspiring", "clean_piano"):
        return m
    fin = str(creative_finish or "dinamico_comercial").strip().lower()
    if fin == "sobrio":
        return "clean_piano"
    if fin == "limpio":
        return "upbeat_acoustic"
    return "corporate_pop"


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


async def synth_sentence(text: str, voice: str, rate: str, pitch: str, mp3_path: str, pronunciation_rules=None, brand_name: str = ""):
    norm_rules = normalize_pronunciation_rules(pronunciation_rules)
    spoken = to_spoken(text, norm_rules)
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

    # Build dynamic reverse map from tenant's pronunciation_rules so karaoke subtitles ALWAYS restore
    # the exact written brand/term spelling even when spoken phonetically across 1..N tokens!
    # Priority: exact brand_name match & terms actually present in the written sentence come FIRST.
    clean_brand_name = str(brand_name or "").replace("™", "").replace("®", "").strip()
    reverse_pron_rules = []
    for term, spk in norm_rules:
        spk_toks = [norm(t) for t in re.split(r"[\s\-]+", spk) if norm(t)]
        if spk_toks:
            display_term = clean_brand_name if (clean_brand_name and term.lower() == clean_brand_name.lower()) else term
            in_written_exact = 1 if display_term in text else 0
            in_written_ci = 1 if display_term.lower() in text.lower() else 0
            is_exact_brand = 1 if (clean_brand_name and display_term == clean_brand_name) else 0
            reverse_pron_rules.append((spk_toks, display_term, is_exact_brand, in_written_exact, in_written_ci))
    reverse_pron_rules.sort(key=lambda item: (item[2], item[3], item[4], len(item[0])), reverse=True)

    # Merge spelled-out acronyms & tenant pronunciation tokens back into clean visual words
    merged = []
    j = 0
    while j < len(word_events):
        matched_dynamic = False
        for spk_toks, orig_term, *_ in reverse_pron_rules:
            k = len(spk_toks)
            if j + k <= len(word_events):
                ev_toks = [norm(word_events[j + m]["text"]) for m in range(k)]
                if ev_toks == spk_toks:
                    end_o = word_events[j + k - 1]["offset"] + word_events[j + k - 1]["duration"]
                    merged.append({
                        "text": orig_term,
                        "offset": word_events[j]["offset"],
                        "duration": max(0.05, end_o - word_events[j]["offset"]),
                    })
                    j += k
                    matched_dynamic = True
                    break
        if matched_dynamic:
            continue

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
        if j + 1 < len(word_events):
            w1 = word_events[j + 1]["text"].lower()
            if w0 == "cu" and w1.startswith("erre"):
                end_o = word_events[j + 1]["offset"] + word_events[j + 1]["duration"]
                merged.append({"text": "QR", "offset": word_events[j]["offset"], "duration": max(0.05, end_o - word_events[j]["offset"])})
                j += 2
                continue
        # Restore universal non-brand visual spelling ("Guatsap" -> "WhatsApp", "sas" -> "SaaS")
        clean_tok = word_events[j]["text"]
        w0_norm = norm(w0)
        if w0_norm == "guatsap":
            clean_tok = "WhatsApp"
        elif w0_norm == "sas":
            clean_tok = "SaaS"
        merged.append({**word_events[j], "text": clean_tok})
        j += 1

    # Fallback if a voice doesn't emit WordBoundary events: distribute original words evenly
    if not merged:
        dur = probe_duration(mp3_path)
        tokens = [tok for tok in text.split() if tok.strip()]
        step = dur / max(1, len(tokens))
        merged = [{"text": tok, "offset": idx * step, "duration": step * 0.9} for idx, tok in enumerate(tokens)]

    return merged


def make_upbeat_music(dur: float, out_wav: str, seed: int = 7, bpm: float = 118.0, transp: int = 0, prog_idx: int = 0):
    """Claude V3 upbeat commercial music engine: 3 major progressions, transposition,
    sidechain pump, 16th-note pluck arpeggio, pulsing bass, 4/4 kick/clap/hat & convolution reverb."""
    rng = np.random.default_rng(seed)
    SR = 44100
    n = int(SR * dur)
    beat = 60.0 / float(bpm)
    bar = 4.0 * beat
    hz = lambda m: 440.0 * (2.0 ** ((m - 69) / 12.0))
    P0 = [[50, 62, 66, 69, 74], [45, 61, 64, 69, 73], [47, 62, 66, 71, 74], [43, 62, 67, 71, 74]]
    P1 = [[50, 62, 66, 69, 74], [47, 62, 66, 71, 74], [43, 62, 67, 71, 74], [45, 61, 64, 69, 73]]
    P2 = [[47, 62, 66, 71, 74], [43, 62, 67, 71, 74], [50, 62, 66, 69, 74], [45, 61, 64, 69, 73]]
    prog = [[m + int(transp) for m in ch] for ch in [P0, P1, P2][int(prog_idx) % 3]]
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


def make_warm_piano_music(dur: float, out_wav: str, t_build: float = 8.0, seed: int = 1, transp: int = 0):
    """Warm emotional acoustic music engine: intimate acoustic piano + lush string pads;
    after t_build enters soft hopeful bass, pulse & shimmer arpeggio with warm hall reverb."""
    rng = np.random.default_rng(seed)
    SR = 44100
    n = int(SR * dur)
    t = np.arange(n) / SR
    bpm = 84.0
    beat = 60.0 / bpm
    bar = beat * 4.0
    hz = lambda m: 440.0 * (2.0 ** ((m - 69 + int(transp)) / 12.0))
    # D, A/C#, Bm, G — luminous & inspiring progression
    prog = [
        [50, 57, 62, 66, 69, 74],
        [49, 57, 61, 64, 69, 73],
        [47, 54, 62, 66, 69, 74],
        [43, 55, 62, 67, 71, 74],
    ]
    L = np.zeros(n)
    R = np.zeros(n)

    def add(s, j, pan):
        k = min(n, j + len(s))
        if 0 <= j < n and k > j:
            L[j:k] += s[:k - j] * (1.0 - pan)
            R[j:k] += s[:k - j] * pan

    def piano(m, ts, vel, pan):
        ln = int(2.6 * SR)
        x = np.arange(ln) / SR
        f = hz(m)
        s = sum(
            a * np.sin(2 * np.pi * f * h * x * (1.0 + 0.0004 * h * h)) * np.exp(-x * (1.6 + h * 0.9))
            for h, a in [(1, 1.0), (2, 0.45), (3, 0.22), (4, 0.12), (5, 0.06)]
        )
        s *= np.minimum(1.0, x / 0.003) * vel
        add(s, int(ts * SR), pan)

    nb = int(dur / bar) + 1
    for b in range(nb):
        t0 = b * bar
        ch = prog[b % 4]
        after = t0 >= t_build - 0.01
        i0 = int(t0 * SR)
        ln = int((bar + 1.2) * SR)
        x = np.arange(ln) / SR
        e = np.minimum(1.0, x / 1.2) * np.clip((bar + 1.2 - x) / 1.2, 0.0, 1.0)
        g = 0.030 if not after else 0.042
        for k_idx, m in enumerate(ch[1:]):
            f = hz(m)
            s = np.zeros(ln)
            for d in (-0.003, 0.0, 0.003):
                s += np.sin(2 * np.pi * f * (1.0 + d) * x + rng.random() * 6.0)
            s *= e * g * (1.0 + 0.15 * np.sin(2 * np.pi * 5.0 * x) * 0.1)
            add(s, i0, 0.25 + 0.5 * k_idx / 4.0)

        pat = [2, 3, 4, 3] if not after else [2, 3, 4, 5, 4, 3, 4, 5]
        step = beat if not after else beat / 2.0
        for q, ix in enumerate(pat):
            piano(ch[ix] + 12, t0 + q * step, 0.07 if q else 0.09, 0.4 if q % 2 else 0.6)
        piano(ch[0], t0, 0.08, 0.5)

        if after:
            ln_b = int(bar * SR)
            xb = np.arange(ln_b) / SR
            fb = hz(ch[0] - 12)
            add((np.sin(2 * np.pi * fb * xb) + 0.3 * np.sin(4 * np.pi * fb * xb)) * np.minimum(1.0, xb / 0.02) * np.exp(-xb * 0.6) * 0.10, i0, 0.5)
            for q in (0, 2):
                ln_k = int(0.4 * SR)
                xk = np.arange(ln_k) / SR
                add(np.sin(2 * np.pi * (50.0 + 50.0 * np.exp(-xk * 28.0)) * xk) * np.exp(-xk * 8.0) * 0.13, int((t0 + q * beat) * SR), 0.5)
            for q in range(8):
                ln_h = int(0.05 * SR)
                sh = np.diff(np.concatenate([[0], rng.standard_normal(ln_h)])) * np.exp(-np.arange(ln_h) / SR * 70.0) * 0.008
                add(sh, int((t0 + q * beat / 2.0 + beat / 4.0) * SR), 0.5)

    ir_len = int(2.4 * SR)
    ir = rng.standard_normal(ir_len) * np.exp(-np.arange(ir_len) / SR * 2.6)
    ir /= np.sqrt((ir ** 2).sum())

    def conv(x_sig):
        N = 1 << int(np.ceil(np.log2(len(x_sig) + ir_len)))
        return np.fft.irfft(np.fft.rfft(x_sig, N) * np.fft.rfft(ir, N), N)[:len(x_sig)]

    L = L + 0.45 * conv(L)
    R = R + 0.45 * conv(R)
    fade = np.minimum(1.0, t / 0.6) * np.clip((dur - t) / 2.2, 0.0, 1.0)
    L *= fade
    R *= fade
    pk = max(abs(L).max(), abs(R).max(), 1e-6)
    L /= pk / 0.72
    R /= pk / 0.72
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.stack([L, R], 1) * 32767).clip(-32767, 32767).astype("<i2").tobytes())


def load_commercial_sfx_wav(sfx_id: str, target_sr: int = 48000):
    """Load one of our 4 bundled commercial-safe stereo WAVs (click, notification, transition, confirm)."""
    fname = COMMERCIAL_SFX_FILES.get(str(sfx_id or "").strip().lower())
    if not fname:
        return None
    fpath = os.path.join(AUDIO_ASSETS_DIR, fname)
    if not os.path.exists(fpath):
        return None
    try:
        with wave.open(fpath, "rb") as w:
            ch = w.getnchannels()
            sr = w.getframerate()
            raw = w.readframes(w.getnframes())
        arr = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        if ch == 2:
            arr = arr.reshape(-1, 2)
            L, R = arr[:, 0], arr[:, 1]
        else:
            L = R = arr
        if sr != target_sr and len(L) > 8:
            new_len = max(8, int(round(len(L) * (target_sr / float(sr)))))
            xp = np.linspace(0.0, 1.0, len(L))
            xnew = np.linspace(0.0, 1.0, new_len)
            L = np.interp(xnew, xp, L).astype(np.float32)
            R = np.interp(xnew, xp, R).astype(np.float32)
        return L, R
    except Exception:
        return None


def resolve_word_trigger_time(timings: dict, scene_idx_0: int, trigger_word: str, off: float, offset_ms: float = 0.0) -> float:
    """Resolve exact millisecond timestamp of a spoken trigger word or multi-word phrase (e.g. 'por cobrar', 'turno confirmado')."""
    words = timings.get("words") or []
    sents = timings.get("sentences") or []
    raw_phrase = str(trigger_word or "").strip()
    phrase_tokens = [norm(tok) for tok in re.split(r"\s+", raw_phrase) if norm(tok)]
    tw_norm = norm(raw_phrase)
    scene_words = [w for w in words if int(w.get("s", -1)) == int(scene_idx_0)]

    if phrase_tokens and scene_words:
        # 0) Multi-word consecutive phrase match (e.g. "por cobrar", "turno confirmado", "emitir factura")
        if len(phrase_tokens) >= 2:
            m_len = len(phrase_tokens)
            for i in range(0, len(scene_words) - m_len + 1):
                ok = True
                for j in range(m_len):
                    wn = norm(scene_words[i + j].get("text") or "")
                    pt = phrase_tokens[j]
                    if wn != pt and not (len(pt) >= 4 and wn.startswith(pt[: min(len(pt), 6)])):
                        ok = False
                        break
                if ok:
                    return max(0.02, float(scene_words[i]["start"]) + off + (offset_ms / 1000.0))
        # 1) Exact normalized single-word match inside this scene
        for w in scene_words:
            wn = norm(w.get("text") or "")
            if wn == tw_norm or (len(phrase_tokens) == 1 and wn == phrase_tokens[0]):
                return max(0.02, float(w["start"]) + off + (offset_ms / 1000.0))
        # 2) Stem/prefix match (e.g. "lotes" <-> "lote", "administracion" <-> "administrativo")
        key_tok = phrase_tokens[-1] if phrase_tokens else tw_norm
        stem = key_tok[: min(len(key_tok), 6)] if len(key_tok) >= 5 else key_tok
        for w in scene_words:
            wn = norm(w.get("text") or "")
            if len(stem) >= 4 and (wn.startswith(stem) or stem.startswith(wn[:5])):
                return max(0.02, float(w["start"]) + off + (offset_ms / 1000.0))

    # Fallback: exact sentence start inside this scene
    if 0 <= scene_idx_0 < len(sents):
        return max(0.02, float(sents[scene_idx_0]["start"]) + off + (offset_ms / 1000.0))
    return max(0.02, off + (offset_ms / 1000.0))


def make_sfx(
    timings: dict,
    dur: float,
    off: float,
    endt: float,
    out_wav: str,
    keywords: list[str],
    scene_directives: list[dict] | None = None,
    motion_cues: list[dict] | None = None,
    focus_highlights: list[dict] | None = None,
    cta_sfx: dict | None = None,
    creative_finish: str = "dinamico_comercial",
) -> list[dict]:
    """Commercial Broadcast SFX Engine v5.2:
    - Uses bundled 48kHz stereo commercial-safe SFX library (click, notification, transition, confirm)
    - Supports exact word-synchronized SFX cues (e.g. soft click on 'cierre' as calendar enters)
    - Supports full per-scene user overrides (add, swap, move offset/trigger, adjust volume, or remove!)
    - Synchronizes CTA button entry SFX to the exact CTA button appearance frame (+0.80s after outro start)
    - Returns structured sfx_audit list for transparent verification.
    """
    SR = 48000
    n = int(SR * dur)
    L = np.zeros(n, dtype=np.float64)
    R = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(5)
    sfx_cache: dict[str, tuple | None] = {}
    sfx_audit: list[dict] = []

    def mix_wav_clip(sfx_id: str, t_s: float, volume: float = 0.72, pan_bias: float = 0.5):
        sid = str(sfx_id or "").strip().lower()
        if not sid or sid == "none":
            return False
        if sid not in sfx_cache:
            sfx_cache[sid] = load_commercial_sfx_wav(sid, SR)
        clip = sfx_cache[sid]
        gain = max(0.05, min(1.25, float(volume))) * 0.34
        if clip is not None:
            cL, cR = clip
            j = int(max(0.0, t_s) * SR)
            k = min(n, j + len(cL))
            if 0 <= j < n and k > j:
                ln = k - j
                wL = 1.0 + (0.5 - pan_bias) * 0.25
                wR = 1.0 + (pan_bias - 0.5) * 0.25
                L[j:k] += cL[:ln] * gain * wL
                R[j:k] += cR[:ln] * gain * wR
                return True
            return False
        # Deterministic fallback if WAV asset missing
        if sid == "transition":
            whoosh(t_s, gain=gain * 0.42)
            return True
        if sid == "confirm":
            tick(t_s, f=1046.5, gain=gain * 0.38, pan=0.45)
            tick(t_s + 0.08, f=1568.0, gain=gain * 0.42, pan=0.55)
            return True
        if sid == "notification":
            tick(t_s, f=880.0, gain=gain * 0.35, pan=0.45)
            tick(t_s + 0.08, f=1318.5, gain=gain * 0.40, pan=0.55)
            return True
        tick(t_s, f=1180.0, gain=gain * 0.42, pan=pan_bias)
        return True

    def whoosh(t, gain=0.10, ln_s=0.46, pan_a=0.28, pan_b=0.72):
        ln = int(ln_s * SR)
        x = np.arange(ln) / SR
        noise = rng.standard_normal(ln)
        y = np.zeros(ln)
        a = 0.0
        for i in range(ln):
            c = 0.02 + 0.22 * (np.sin(np.pi * i / ln) ** 2)
            a += c * (noise[i] - a)
            y[i] = a
        e = np.sin(np.pi * np.clip(x / ln_s, 0.0, 1.0)) ** 2
        s = y * e * gain / (np.abs(y).max() + 1e-9) * 3.6
        j = int(t * SR)
        k = min(n, j + ln)
        if 0 <= j < n and k > j:
            pan = np.linspace(pan_a, pan_b, k - j)
            L[j:k] += s[:k - j] * (1.0 - pan)
            R[j:k] += s[:k - j] * pan

    def tick(t, f=1568.0, gain=0.075, pan=0.5):
        ln = int(0.13 * SR)
        x = np.arange(ln) / SR
        s = (
            np.sin(2 * np.pi * f * x) * np.exp(-x * 46.0) * gain
            + np.sin(2 * np.pi * f * 1.5 * x) * np.exp(-x * 62.0) * gain * 0.38
        )
        j = int(t * SR)
        k = min(n, j + ln)
        if 0 <= j < n and k > j:
            L[j:k] += s[:k - j] * (1.0 - pan) * 1.4
            R[j:k] += s[:k - j] * pan * 1.4

    sents = timings.get("sentences") or []
    directives = list(scene_directives or [])
    cues_all = list(motion_cues or [])
    outro_start_s = min(max(1.0, dur - 3.0), max(4.0, float(endt)))
    cta_appear_s = min(max(0.5, dur - 0.6), outro_start_s + CTA_BUTTON_ENTER_OFFSET_S)

    has_structured_directives = len(directives) > 0

    if has_structured_directives:
        # Per-scene precision mode (supports BOTH Automático and manual user overrides!)
        placed_keys: set[tuple] = set()
        for idx, s in enumerate(sents):
            d = directives[idx] if idx < len(directives) and isinstance(directives[idx], dict) else {}
            sfx_cfg = d.get("sfx") if isinstance(d.get("sfx"), dict) else None
            if sfx_cfg is not None:
                sid = str(sfx_cfg.get("sfx_id") or "none").strip().lower()
                enabled = sfx_cfg.get("enabled", True) is not False and sid != "none"
                if enabled:
                    tw = str(sfx_cfg.get("trigger_word") or "").strip()
                    off_ms = float(sfx_cfg.get("offset_ms") or 0.0)
                    vol = max(0.1, min(1.0, float(sfx_cfg.get("volume", 0.72))))
                    t_s = resolve_word_trigger_time(timings, idx, tw, off, off_ms)
                    if mix_wav_clip(sid, t_s, volume=vol, pan_bias=0.45 if idx % 2 == 0 else 0.55):
                        placed_keys.add((idx, round(t_s, 1)))
                        sfx_audit.append({
                            "target": "scene",
                            "scene_index": idx + 1,
                            "sfx_id": sid,
                            "trigger_word": tw or None,
                            "resolved_s": round(t_s, 3),
                            "volume": round(vol, 2),
                            "source": "user_override" if sfx_cfg.get("user_edited") else "auto",
                        })

            # Secondary synchronized motion cues within this scene (e.g. 'ventas' then 'administración' cards!)
            sc_cues = d.get("motion_cues") if isinstance(d.get("motion_cues"), list) else []
            scene_sfx_disabled = isinstance(sfx_cfg, dict) and (sfx_cfg.get("enabled") is False or str(sfx_cfg.get("sfx_id") or "").lower() == "none")
            if not scene_sfx_disabled:
                for c_idx, cue in enumerate(sc_cues):
                    if not isinstance(cue, dict):
                        continue
                    c_sid = str(cue.get("sfx_id") or "").strip().lower()
                    if not c_sid or c_sid == "none":
                        continue
                    c_tw = str(cue.get("trigger_word") or "").strip()
                    t_c = resolve_word_trigger_time(timings, idx, c_tw, off, 0.0)
                    # Avoid double-triggering the exact same timestamp already covered by scene's primary SFX
                    if (idx, round(t_c, 1)) in placed_keys:
                        continue
                    placed_keys.add((idx, round(t_c, 1)))
                    c_vol = 0.64 if c_idx == 0 else 0.58
                    if mix_wav_clip(c_sid, t_c, volume=c_vol, pan_bias=0.44 if c_idx % 2 == 0 else 0.56):
                        sfx_audit.append({
                            "target": "motion_cue",
                            "scene_index": idx + 1,
                            "sfx_id": c_sid,
                            "trigger_word": c_tw or None,
                            "resolved_s": round(t_c, 3),
                            "volume": round(c_vol, 2),
                            "source": "auto",
                        })

        # Also process any top-level motion_cues not already attached inside scene_directives
        for cue in cues_all:
            if not isinstance(cue, dict):
                continue
            sc_i = max(0, int(cue.get("scene_index") or 1) - 1)
            d = directives[sc_i] if sc_i < len(directives) and isinstance(directives[sc_i], dict) else {}
            sfx_cfg = d.get("sfx") if isinstance(d.get("sfx"), dict) else None
            if isinstance(sfx_cfg, dict) and (sfx_cfg.get("enabled") is False or str(sfx_cfg.get("sfx_id") or "").lower() == "none"):
                continue
            c_sid = str(cue.get("sfx_id") or "").strip().lower()
            if not c_sid or c_sid == "none":
                continue
            c_tw = str(cue.get("trigger_word") or "").strip()
            t_c = resolve_word_trigger_time(timings, sc_i, c_tw, off, 0.0)
            if (sc_i, round(t_c, 1)) in placed_keys:
                continue
            placed_keys.add((sc_i, round(t_c, 1)))
            if mix_wav_clip(c_sid, t_c, volume=0.62, pan_bias=0.5):
                sfx_audit.append({
                    "target": "motion_cue",
                    "scene_index": sc_i + 1,
                    "sfx_id": c_sid,
                    "trigger_word": c_tw or None,
                    "resolved_s": round(t_c, 3),
                    "volume": 0.62,
                    "source": "auto",
                })

        # Subtle synchronized UI click SFX as sequential focus borders trace across cards/elements
        fh_all = list(focus_highlights or [])
        for fh_idx, fh in enumerate(fh_all):
            if not isinstance(fh, dict) or fh.get("enabled") is False:
                continue
            sc_i = max(0, int(fh.get("scene_index") or 1) - 1)
            d = directives[sc_i] if sc_i < len(directives) and isinstance(directives[sc_i], dict) else {}
            if str(d.get("focus_highlight_mode") or "").lower() == "off":
                continue
            sfx_cfg = d.get("sfx") if isinstance(d.get("sfx"), dict) else None
            if isinstance(sfx_cfg, dict) and (sfx_cfg.get("enabled") is False or str(sfx_cfg.get("sfx_id") or "").lower() == "none"):
                continue
            manual_ms = fh.get("start_offset_ms")
            tw = str(fh.get("trigger_word") or "").strip()
            if isinstance(manual_ms, (int, float)) and manual_ms >= 0:
                base_s = float(sents[sc_i]["start"]) + off if 0 <= sc_i < len(sents) else off
                t_f = max(0.02, base_s + float(manual_ms) / 1000.0)
            else:
                t_f = resolve_word_trigger_time(timings, sc_i, tw, off, 0.0)
            # Avoid colliding within 0.20s of an already-placed SFX in the same scene
            if any(k_sc == sc_i and abs(k_t - round(t_f, 1)) <= 0.21 for (k_sc, k_t) in placed_keys):
                continue
            placed_keys.add((sc_i, round(t_f, 1)))
            if mix_wav_clip("click", t_f, volume=0.52, pan_bias=0.45 if fh_idx % 2 == 0 else 0.55):
                sfx_audit.append({
                    "target": "focus_highlight",
                    "scene_index": sc_i + 1,
                    "sfx_id": "click",
                    "trigger_word": tw or None,
                    "resolved_s": round(t_f, 3),
                    "volume": 0.52,
                    "source": "user_override" if fh.get("source") == "manual" else "auto",
                })

        # Subtle luminous End Card iris shimmer right as the closing finale opens (when not Sobrio & CTA audio active)
        def luminous_finale_shimmer(t_start: float, gain: float = 0.065) -> None:
            for note_i, freq in enumerate((523.25, 659.25, 783.99, 1046.5)):
                t_n = t_start + note_i * 0.055
                d_n = 0.42
                i0 = int(t_n * SR)
                n_s = int(d_n * SR)
                if 0 <= i0 < n and n_s > 0:
                    t_arr = np.arange(min(n_s, n - i0)) / SR
                    env = np.minimum(1.0, t_arr / 0.012) * np.exp(-t_arr * 6.5)
                    tone = (np.sin(2 * np.pi * freq * t_arr) + 0.25 * np.sin(2 * np.pi * freq * 2.0 * t_arr)) * env * gain
                    L[i0 : i0 + len(t_arr)] += tone * (0.85 if note_i % 2 == 0 else 1.0)
                    R[i0 : i0 + len(t_arr)] += tone * (1.0 if note_i % 2 == 0 else 0.85)

        # CTA Button entry SFX synchronized to EXACT button appearance frame!
        cta_cfg = cta_sfx if isinstance(cta_sfx, dict) else {"sfx_id": "confirm", "offset_ms": 0, "volume": 0.74, "enabled": True}
        cta_sid = str(cta_cfg.get("sfx_id") or "confirm").strip().lower()
        cta_enabled = cta_cfg.get("enabled", True) is not False and cta_sid != "none"
        if cta_enabled:
            if creative_finish != "sobrio":
                luminous_finale_shimmer(max(0.1, endt + 0.06), gain=0.055)
            cta_off_ms = float(cta_cfg.get("offset_ms") or 0.0)
            cta_vol = max(0.1, min(1.0, float(cta_cfg.get("volume", 0.74))))
            t_cta = max(0.1, min(dur - 0.15, cta_appear_s + (cta_off_ms / 1000.0)))
            if mix_wav_clip(cta_sid, t_cta, volume=cta_vol, pan_bias=0.5):
                sfx_audit.append({
                    "target": "cta",
                    "sfx_id": cta_sid,
                    "trigger_word": None,
                    "resolved_s": round(t_cta, 3),
                    "volume": round(cta_vol, 2),
                    "source": "user_override" if cta_cfg.get("user_edited") else "auto",
                })
    else:
        # Legacy fallback mode (if older callers omit scene_directives)
        mix_wav_clip("transition", 0.04, volume=0.58, pan_bias=0.5)
        for idx, s in enumerate(sents[1:], start=1):
            t_cut = max(0.05, float(s["start"]) + off - 0.24)
            if idx < len(sents) - 1:
                mix_wav_clip("transition" if creative_finish != "sobrio" else "click", t_cut, volume=0.52)
        mix_wav_clip("confirm", cta_appear_s, volume=0.72, pan_bias=0.5)
        sfx_audit.append({
            "target": "cta",
            "sfx_id": "confirm",
            "trigger_word": None,
            "resolved_s": round(cta_appear_s, 3),
            "volume": 0.72,
            "source": "auto",
        })

    # Agile 2-3s visual cut whooshes + synchronized keyword ticks (matching Reference V3/V4 pacing!)
    cut_times_s = timings.get("cut_times_s") or []
    whoosh_gain = 0.09 if creative_finish == "sobrio" else (0.13 if creative_finish == "limpio" else 0.16)
    tick_gain = 0.07 if creative_finish == "sobrio" else (0.10 if creative_finish == "limpio" else 0.13)

    for c_idx, t_cut in enumerate(cut_times_s):
        tc = max(0.06, min(dur - 0.25, float(t_cut) - 0.12))
        whoosh(tc, gain=whoosh_gain, ln_s=0.38, pan_a=0.32 if c_idx % 2 == 0 else 0.68, pan_b=0.68 if c_idx % 2 == 0 else 0.32)
        sfx_audit.append({
            "target": "shot_cut",
            "sfx_id": "transition",
            "trigger_word": None,
            "resolved_s": round(tc, 3),
            "volume": round(whoosh_gain, 2),
            "source": "auto",
        })

    kw_norm_set = {norm(k) for k in (keywords or []) if norm(k)}
    last_kw_tick_s = -1.0
    for w in timings.get("words") or []:
        wn = norm(w.get("text") or "")
        if not wn or wn not in kw_norm_set:
            continue
        t_kw = float(w.get("start") or 0.0) + off
        if t_kw <= 0.15 or t_kw >= outro_start_s - 0.1 or (t_kw - last_kw_tick_s) < 0.30:
            continue
        last_kw_tick_s = t_kw
        tick(t_kw, f=1568.0, gain=tick_gain, pan=0.5)
        sfx_audit.append({
            "target": "keyword_tick",
            "sfx_id": "click",
            "trigger_word": str(w.get("text") or ""),
            "resolved_s": round(t_kw, 3),
            "volume": round(tick_gain, 2),
            "source": "auto",
        })

    data = (np.stack([L, R], 1) * 32767).clip(-32767, 32767).astype("<i2")
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    return sfx_audit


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
    brand_name = str(cfg.get("brand_name") or "").strip()
    pronunciation_rules = normalize_pronunciation_rules(cfg.get("pronunciation_rules"))
    creative_finish = str(cfg.get("creative_finish") or "dinamico_comercial").strip().lower()
    music_mood = resolve_music_mood_by_finish(str(cfg.get("music_mood") or "auto"), creative_finish)
    off = 0.25
    tail = 1.75
    gap_cycle = [0.16, 0.14, 0.16, 0.14, 0.16]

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
        # Compact long silences (>0.22s mid-phrase / >0.30s sentence) on continuous ElevenLabs voice too!
        if words_out:
            cont_events = [
                {
                    "text": w.get("text", ""),
                    "offset": float(w.get("start", 0.0)),
                    "duration": max(0.05, float(w.get("end", 0.0)) - float(w.get("start", 0.0))),
                    "s": int(w.get("s", 0)),
                }
                for w in words_out
                if str(w.get("text") or "").strip()
            ]
            tight_ev, total_voice_dur = tighten_segment_silences(voz_wav, cont_events, max_word_gap=0.22, max_sentence_gap=0.30)
            if len(tight_ev) == len(cont_events):
                words_out = [
                    {
                        "s": cont_events[i]["s"],
                        "text": tight_ev[i]["text"],
                        "start": round(tight_ev[i]["offset"], 4),
                        "end": round(tight_ev[i]["offset"] + tight_ev[i]["duration"], 4),
                    }
                    for i in range(len(tight_ev))
                ]
                for sc_obj in sentences_out:
                    sc_idx = int(sc_obj.get("index", 0))
                    sc_w = [w for w in words_out if w["s"] == sc_idx]
                    if sc_w:
                        sc_obj["start"] = sc_w[0]["start"]
                        sc_obj["end"] = sc_w[-1]["end"]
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
                # Narrative-beat per-sentence prosody curve (Hook -> Pain -> Solution -> Proof -> CTA)
                base_rate_str = str(cfg.get("native_edge_rate") or "+0%").strip()
                m_rate = re.match(r"^([+-]?\d+)%$", base_rate_str)
                base_rate_num = max(-15, min(15, int(m_rate.group(1)))) if m_rate else 0
                voice_style = str(cfg.get("voice_style") or "comercial").strip().lower()
                total_sc = len(source_items)
                rate, pitch = compute_sentence_prosody(idx, total_sc, voice_style, base_rate_num)
                bw = await synth_sentence(text, voice, rate, pitch, mp3_path, pronunciation_rules=pronunciation_rules, brand_name=brand_name)
                subprocess.run(
                    [FFMPEG, "-y", "-v", "error", "-i", mp3_path, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav_path],
                    check=True,
                )
                bw, seg_dur = tighten_segment_silences(wav_path, bw, max_word_gap=0.22, max_sentence_gap=0.30)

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
                cur_gap = gap_cycle[idx % len(gap_cycle)]
                gap_wav = os.path.join(out_dir, f"gap_{idx}.wav")
                subprocess.run(
                    [FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", str(cur_gap), "-c:a", "pcm_s16le", gap_wav],
                    check=True,
                )
                concat_list.append(gap_wav)
                t_cursor += cur_gap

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
    # Closing card starts right as spoken narration finishes so closing card stays <= 2.0s!
    end_s = max(2.0, min(total_dur - 1.55, total_voice_dur + off - 0.10))
    shot_plan = compute_scene_shot_plan(sentences_out, words_out, off, end_s)
    if len(shot_plan) >= 2:
        cut_times_s = [p["start_s"] for p in shot_plan[1:]]
    else:
        cut_times_s = compute_agile_cut_times(off, end_s, min_shot=2.0, ideal_shot=2.5)

    timings = {
        "voice": voice_engine_label if use_continuous else voice,
        "offset": off,
        "tail": tail,
        "voice_duration": round(total_voice_dur, 4),
        "total_duration": round(total_dur, 4),
        "end_from_s": round(end_s, 4),
        "cut_times_s": cut_times_s,
        "shot_plan": shot_plan,
        "sentences": sentences_out,
        "words": words_out,
    }
    timings_path = os.path.join(out_dir, "timings.json")
    with open(timings_path, "w", encoding="utf-8") as tf:
        json.dump(timings, tf, ensure_ascii=False, indent=2)

    music_wav = os.path.join(out_dir, "music.wav")
    sfx_wav = os.path.join(out_dir, "sfx.wav")
    mix_wav = os.path.join(out_dir, "mix.wav")

    m_seed = int(cfg.get("music_seed") or 7)
    used_studio_music = False
    if music_mood in ("warm_inspiring", "clean_piano"):
        # Warm piano + strings with emotional build at ~35% of the Reel
        t_build = round(max(3.5, total_voice_dur * 0.36), 2)
        make_warm_piano_music(total_dur + 1.0, music_wav, t_build=t_build, seed=m_seed, transp=(m_seed % 5) - 2)
    elif music_mood == "upbeat_acoustic":
        used_studio_music = prepare_studio_music(total_dur + 1.0, music_wav, mood=music_mood, seed=m_seed)
        if not used_studio_music:
            make_upbeat_music(total_dur + 1.0, music_wav, seed=m_seed, bpm=116.0, transp=(m_seed % 5) - 2, prog_idx=m_seed % 3)
    else:
        # Upbeat commercial engine (pump + pluck + bass + reverb)
        make_upbeat_music(total_dur + 1.0, music_wav, seed=m_seed, bpm=118.0, transp=(m_seed % 5) - 2, prog_idx=m_seed % 3)

    # Commercial SFX Engine v5.2: word-synced motion cues + per-scene overrides + exact CTA sync!
    scene_directives = cfg.get("scene_directives") if isinstance(cfg.get("scene_directives"), list) else scenes
    motion_cues = cfg.get("motion_cues") if isinstance(cfg.get("motion_cues"), list) else []
    focus_highlights = cfg.get("focus_highlights") if isinstance(cfg.get("focus_highlights"), list) else []
    cta_sfx_cfg = cfg.get("cta_sfx") if isinstance(cfg.get("cta_sfx"), dict) else None

    sfx_audit = make_sfx(
        timings,
        total_dur,
        off,
        end_s,
        sfx_wav,
        keywords,
        scene_directives=scene_directives,
        motion_cues=motion_cues,
        focus_highlights=focus_highlights,
        cta_sfx=cta_sfx_cfg,
        creative_finish=creative_finish,
    )
    timings["sfx_audit"] = sfx_audit
    with open(timings_path, "w", encoding="utf-8") as tf:
        json.dump(timings, tf, ensure_ascii=False, indent=2)
    used_studio_sfx = True

    delay_ms = int(off * 1000)
    fade_st = max(0.5, total_dur - 1.6)
    raw_mix_vol = cfg.get("music_mix_volume")
    if isinstance(raw_mix_vol, (int, float)) and 0.05 <= float(raw_mix_vol) <= 0.55:
        # Map 0.05..0.55 slider smoothly to -23dB..-11dB (default 0.22 -> -16.2dB)
        music_db = round(-24.0 + (float(raw_mix_vol) / 0.55) * 13.0, 1)
    else:
        music_db = -16.0 if music_mood in ("warm_inspiring", "clean_piano") else -16.8
    # Broadcast Mix (-14 LUFS, warm crisp vocal EQ, responsive sidechain music ducking whenever narrator speaks!)
    fc = (
        f"[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=70,"
        f"equalizer=f=150:t=q:w=1.2:g=1.8,"
        f"equalizer=f=3000:t=q:w=1.2:g=2.0,"
        f"acompressor=threshold=-20dB:ratio=3:attack=5:release=120:makeup=2,"
        f"adelay={delay_ms}|{delay_ms},apad,atrim=0:{total_dur},asplit=2[v][vsc];"
        f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={music_db}dB,apad,atrim=0:{total_dur},afade=t=out:st={fade_st}:d=1.6[m];"
        f"[m][vsc]sidechaincompress=threshold=0.022:ratio=6.0:attack=18:release=360[md];"
        f"[2:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=0:{total_dur}[fx];"
        f"[v][md][fx]amix=inputs=3:duration=first:normalize=0[mix];"
        f"[mix]loudnorm=I=-14:TP=-1.5:LRA=9:linear=true,aresample=48000,alimiter=limit=0.84:level=false:attack=2:release=50[out]"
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
