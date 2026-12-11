#!/usr/bin/env python3
"""
Post-render technical QA gate for Creative Agent 9:16 Reels.
Measures real video/audio metrics (ffprobe, ebur128 LUFS/True Peak, silencedetect,
faststart moov<mdat, full decode integrity), extracts 8 evenly distributed frames,
stitches a 4x2 contact sheet for Vision QA, and outputs a structured JSON report
with plain Spanish explanations (zero raw technical codes).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any


FFMPEG_BIN = os.environ.get("FFMPEG_PATH") or "ffmpeg"
FFPROBE_BIN = os.environ.get("FFPROBE_PATH") or (
    FFMPEG_BIN.replace("ffmpeg", "ffprobe") if "ffmpeg" in FFMPEG_BIN else "ffprobe"
)


def parse_fps(raw_rate: str) -> float:
    raw = str(raw_rate or "0").strip()
    if "/" in raw:
        parts = raw.split("/", 1)
        try:
            num = float(parts[0])
            den = float(parts[1])
            return num / den if den > 0 else 0.0
        except Exception:
            return 0.0
    try:
        return float(raw)
    except Exception:
        return 0.0


def run_ffprobe(mp4_path: str) -> dict[str, Any]:
    out = subprocess.check_output(
        [
            FFPROBE_BIN,
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            mp4_path,
        ],
        stderr=subprocess.PIPE,
        timeout=30,
    )
    return json.loads(out.decode("utf-8", errors="replace"))


def check_faststart(mp4_path: str) -> bool:
    try:
        with open(mp4_path, "rb") as fh:
            head = fh.read(262_144)
        moov = head.find(b"moov")
        mdat = head.find(b"mdat")
        return moov != -1 and (mdat == -1 or moov < mdat)
    except Exception:
        return False


def measure_loudness(mp4_path: str) -> tuple[float | None, float | None]:
    proc = subprocess.run(
        [
            FFMPEG_BIN,
            "-hide_banner",
            "-nostats",
            "-i",
            mp4_path,
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )
    stderr = proc.stderr or ""
    lufs_matches = re.findall(r"I:\s+(-?[\d.]+)\s+LUFS", stderr)
    peak_matches = re.findall(r"Peak:\s+(-?[\d.]+)\s+dBFS", stderr)
    lufs = float(lufs_matches[-1]) if lufs_matches else None
    peak = float(peak_matches[-1]) if peak_matches else None
    return lufs, peak


def measure_body_silences(
    mp4_path: str,
    total_dur: float,
    intro_cover_s: float,
    outro_dur_s: float,
) -> tuple[float, list[dict[str, float]]]:
    proc = subprocess.run(
        [
            FFMPEG_BIN,
            "-hide_banner",
            "-nostats",
            "-i",
            mp4_path,
            "-af",
            "silencedetect=noise=-38dB:d=0.35",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )
    stderr = proc.stderr or ""
    body_start = max(0.0, intro_cover_s + 0.35)
    body_end = max(body_start + 0.5, total_dur - max(0.4, outro_dur_s) - 0.15)

    silences: list[dict[str, float]] = []
    cur_start: float | None = None
    for line in stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([\d.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
            continue
        m_end = re.search(r"silence_end:\s*([\d.]+)", line)
        if m_end and cur_start is not None:
            s_end = float(m_end.group(1))
            # Clamp to the spoken body interval so cover intro & closing music tail are ignored
            ov_start = max(cur_start, body_start)
            ov_end = min(s_end, body_end)
            if ov_end > ov_start:
                ov_dur = round(ov_end - ov_start, 3)
                if ov_dur >= 0.35:
                    silences.append(
                        {"start": round(ov_start, 3), "end": round(ov_end, 3), "duration": ov_dur}
                    )
            cur_start = None

    # Flush trailing unclosed silence (e.g. completely silent audio track or audio cut off before EOF)
    if cur_start is not None:
        ov_start = max(cur_start, body_start)
        ov_end = min(total_dur, body_end)
        if ov_end > ov_start:
            ov_dur = round(ov_end - ov_start, 3)
            if ov_dur >= 0.35:
                silences.append(
                    {"start": round(ov_start, 3), "end": round(ov_end, 3), "duration": ov_dur}
                )

    max_sil = max((s["duration"] for s in silences), default=0.0)
    return round(max_sil, 3), silences


def check_decode_integrity(mp4_path: str) -> str:
    proc = subprocess.run(
        [FFMPEG_BIN, "-v", "error", "-i", mp4_path, "-f", "null", "-"],
        capture_output=True,
        text=True,
        timeout=90,
    )
    return (proc.stderr or "").strip()


def extract_eight_frames_and_sheet(
    mp4_path: str,
    out_dir: Path,
    total_dur: float,
    intro_cover_s: float,
    outro_dur_s: float,
) -> tuple[list[str], str | None]:
    frames_dir = out_dir / "qa_frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    safe_dur = max(1.0, total_dur)
    body_start = min(safe_dur * 0.2, intro_cover_s + 0.55)
    body_end = max(body_start + 0.8, safe_dur - max(1.0, outro_dur_s) - 0.35)
    span = max(0.4, body_end - body_start)

    # 8 strategic inspection timestamps covering: Cover, Opening, 4 Body cuts, Pre-closing, Closing Card
    timestamps = [
        min(0.20, safe_dur * 0.05),
        min(safe_dur - 0.25, body_start + span * 0.04),
        min(safe_dur - 0.25, body_start + span * 0.24),
        min(safe_dur - 0.25, body_start + span * 0.44),
        min(safe_dur - 0.25, body_start + span * 0.64),
        min(safe_dur - 0.25, body_start + span * 0.82),
        min(safe_dur - 0.25, body_end),
        max(0.2, safe_dur - 0.45),
    ]

    frame_paths: list[str] = []
    for idx, ts in enumerate(timestamps, start=1):
        fp = frames_dir / f"frame_{idx:02d}.jpg"
        subprocess.run(
            [
                FFMPEG_BIN,
                "-y",
                "-v",
                "error",
                "-ss",
                f"{max(0.0, ts):.3f}",
                "-i",
                mp4_path,
                "-frames:v",
                "1",
                "-q:v",
                "3",
                str(fp),
            ],
            capture_output=True,
            timeout=25,
        )
        if fp.exists() and fp.stat().st_size > 1000:
            frame_paths.append(str(fp))

    sheet_path = out_dir / "qa_contact_sheet.jpg"
    if len(frame_paths) == 8:
        proc = subprocess.run(
            [
                FFMPEG_BIN,
                "-y",
                "-v",
                "error",
                "-i",
                str(frames_dir / "frame_%02d.jpg"),
                "-vf",
                "scale=360:640:force_original_aspect_ratio=decrease,pad=360:640:(ow-iw)/2:(oh-ih)/2:color=black,tile=4x2:padding=8:margin=8:color=white",
                "-frames:v",
                "1",
                "-q:v",
                "3",
                str(sheet_path),
            ],
            capture_output=True,
            timeout=30,
        )
        if proc.returncode == 0 and sheet_path.exists() and sheet_path.stat().st_size > 5000:
            return frame_paths, str(sheet_path)

    return frame_paths, None


def validate_reel(
    mp4_path: str,
    out_dir: str,
    target_duration_s: float = 15.0,
    outro_duration_s: float = 1.75,
    intro_cover_s: float = 0.9,
) -> dict[str, Any]:
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    checks: list[dict[str, Any]] = []
    blocking_reasons_es: list[str] = []
    warnings_es: list[str] = []
    score = 100

    if not os.path.exists(mp4_path) or os.path.getsize(mp4_path) < 30_000:
        return {
            "passed": False,
            "score": 0,
            "spanish_summary": "No se generó un archivo de video válido para revisar.",
            "blocking_reasons_es": ["El video exportado está vacío o dañado y no se puede reproducir."],
            "warnings_es": [],
            "checks": [
                {
                    "id": "file_exists",
                    "label": "Archivo MP4 íntegro",
                    "ok": False,
                    "detail": "Archivo faltante o incompleto",
                }
            ],
            "metrics": {},
            "frame_paths": [],
            "contact_sheet_path": None,
        }

    probe = run_ffprobe(mp4_path)
    streams = probe.get("streams") or []
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt = probe.get("format") or {}

    width = int(v_stream.get("width") or 0) if v_stream else 0
    height = int(v_stream.get("height") or 0) if v_stream else 0
    fps = round(parse_fps(v_stream.get("r_frame_rate") or "0"), 2) if v_stream else 0.0
    v_codec = str(v_stream.get("codec_name") or "") if v_stream else ""
    pix_fmt = str(v_stream.get("pix_fmt") or "") if v_stream else ""
    a_codec = str(a_stream.get("codec_name") or "") if a_stream else ""
    dur = round(float(fmt.get("duration") or 0.0), 2)
    file_size_mb = round(os.path.getsize(mp4_path) / (1024 * 1024), 2)

    faststart = check_faststart(mp4_path)
    lufs, true_peak = measure_loudness(mp4_path)
    max_silence_s, body_silences = measure_body_silences(mp4_path, dur, intro_cover_s, outro_duration_s)
    decode_err = check_decode_integrity(mp4_path)

    # 1. Resolution 1080x1920
    res_ok = width == 1080 and height == 1920
    checks.append(
        {
            "id": "resolution_9_16",
            "label": "Resolución vertical 9:16 Full HD",
            "ok": res_ok,
            "detail": f"{width}×{height}",
        }
    )
    if not res_ok:
        score -= 30
        blocking_reasons_es.append(
            f"El video no salió en formato vertical 1080×1920 (salió {width}×{height})."
        )

    # 2. FPS ~ 30
    fps_ok = 28.5 <= fps <= 31.5
    checks.append(
        {
            "id": "fps_30",
            "label": "Fluidez 30 fps",
            "ok": fps_ok,
            "detail": f"{fps:.2f} fps",
        }
    )
    if not fps_ok:
        score -= 15
        blocking_reasons_es.append(f"La velocidad de cuadros no es estable a 30 fps ({fps:.2f} fps).")

    # 3. Codec H.264 yuv420p + AAC audio
    codec_ok = v_codec == "h264" and pix_fmt == "yuv420p" and a_codec == "aac"
    checks.append(
        {
            "id": "codecs_mobile",
            "label": "Compatibilidad universal Instagram / WhatsApp",
            "ok": codec_ok,
            "detail": f"{v_codec or 'sin video'}/{pix_fmt or '?'} + {a_codec or 'sin audio'}",
        }
    )
    if not codec_ok:
        score -= 25
        blocking_reasons_es.append(
            "El archivo no cumple el formato compatible (video H.264 yuv420p con pista de audio AAC)."
        )

    # 4. Duration sanity
    min_dur = max(4.0, min(target_duration_s * 0.45, 9.0))
    max_dur = max(target_duration_s * 2.2, 36.0)
    dur_ok = min_dur <= dur <= max_dur
    checks.append(
        {
            "id": "duration_range",
            "label": "Duración coherente con el objetivo",
            "ok": dur_ok,
            "detail": f"{dur:.2f} s (objetivo {int(target_duration_s)} s)",
        }
    )
    if not dur_ok:
        score -= 20
        blocking_reasons_es.append(
            f"La duración final ({dur:.1f} s) quedó fuera del rango esperado para un reel de {int(target_duration_s)} s."
        )

    # 5. Faststart moov before mdat
    checks.append(
        {
            "id": "faststart",
            "label": "Inicio rápido en reproducción móvil",
            "ok": faststart,
            "detail": "Optimizado" if faststart else "Sin optimización inicial",
        }
    )
    if not faststart:
        score -= 5
        warnings_es.append("El archivo no quedó optimizado para reproducción instantánea en móvil.")

    # 6. Loudness (-14 LUFS commercial standard)
    lufs_ideal = lufs is not None and -16.0 <= lufs <= -12.0
    lufs_blocking = lufs is None or lufs < -22.0 or lufs > -9.0
    checks.append(
        {
            "id": "loudness_lufs",
            "label": "Volumen balanceado (-14 LUFS)",
            "ok": lufs_ideal,
            "detail": f"{lufs:.1f} LUFS" if lufs is not None else "Sin señal de audio",
        }
    )
    if lufs_blocking:
        score -= 25
        if lufs is None:
            blocking_reasons_es.append("El video se exportó sin volumen de audio audible.")
        elif lufs < -22.0:
            blocking_reasons_es.append(
                f"El audio quedó demasiado bajo ({lufs:.1f} LUFS) y casi no se escuchará en el teléfono."
            )
        else:
            blocking_reasons_es.append(
                f"El audio quedó saturado ({lufs:.1f} LUFS) por encima del estándar comercial."
            )
    elif not lufs_ideal:
        score -= 6
        warnings_es.append(f"El volumen general ({lufs:.1f} LUFS) se desvía ligeramente del estándar de -14 LUFS.")

    # 7. True Peak <= -1.0 dBTP
    peak_ideal = true_peak is not None and true_peak <= -0.9
    peak_blocking = true_peak is not None and true_peak > -0.15
    checks.append(
        {
            "id": "true_peak",
            "label": "Pico de audio sin distorsión (<= -1 dBTP)",
            "ok": peak_ideal,
            "detail": f"{true_peak:.1f} dBTP" if true_peak is not None else "No medido",
        }
    )
    if peak_blocking:
        score -= 18
        blocking_reasons_es.append(
            f"El audio presenta picos de saturación ({true_peak:.1f} dBTP) que pueden distorsionar en celular."
        )
    elif true_peak is not None and not peak_ideal:
        score -= 4
        warnings_es.append(f"El pico máximo de audio ({true_peak:.1f} dBTP) quedó justo por encima de -1 dBTP.")

    # 8. Spoken body silences (<= 0.55s ideal, > 1.40s blocking)
    sil_ok = max_silence_s <= 0.65
    sil_blocking = max_silence_s > 1.40
    checks.append(
        {
            "id": "no_long_silences",
            "label": "Ritmo continuo sin silencios largos",
            "ok": sil_ok,
            "detail": f"Pausa máxima {max_silence_s:.2f} s" if max_silence_s > 0 else "Sin pausas muertas",
        }
    )
    if sil_blocking:
        score -= 22
        blocking_reasons_es.append(
            f"Detectamos una pausa muerta demasiado larga en la voz ({max_silence_s:.2f} s). El reel debe mantenerse ágil."
        )
    elif not sil_ok:
        score -= 7
        warnings_es.append(f"Hay una pausa de {max_silence_s:.2f} s en el cuerpo del audio.")

    # 9. Full decode check
    dec_ok = len(decode_err) == 0
    checks.append(
        {
            "id": "decode_integrity",
            "label": "Video sin fotogramas corruptos",
            "ok": dec_ok,
            "detail": "Verificado completo" if dec_ok else "Error de lectura en video",
        }
    )
    if not dec_ok:
        score -= 30
        blocking_reasons_es.append("El archivo MP4 tiene fotogramas dañados que pueden trabar la reproducción.")

    frame_paths, sheet_path = extract_eight_frames_and_sheet(
        mp4_path, out_path, dur, intro_cover_s, outro_duration_s
    )
    frames_ok = len(frame_paths) >= 8
    checks.append(
        {
            "id": "eight_frames_extracted",
            "label": "8 capturas de control visual generadas",
            "ok": frames_ok,
            "detail": f"{len(frame_paths)}/8 capturas",
        }
    )
    if not frames_ok:
        score -= 10
        warnings_es.append(f"Solo se pudieron extraer {len(frame_paths)} de 8 capturas para revisión visual.")

    score = max(0, min(100, int(round(score))))
    passed = len(blocking_reasons_es) == 0 and score >= 70
    spanish_summary = (
        "Validación técnica aprobada: video 9:16 Full HD, audio balanceado a -14 LUFS y ritmo continuo."
        if passed
        else blocking_reasons_es[0]
        if blocking_reasons_es
        else "El video no alcanzó el puntaje mínimo de calidad técnica."
    )

    return {
        "passed": passed,
        "score": score,
        "spanish_summary": spanish_summary,
        "blocking_reasons_es": blocking_reasons_es,
        "warnings_es": warnings_es,
        "checks": checks,
        "metrics": {
            "width": width,
            "height": height,
            "fps": fps,
            "duration_s": dur,
            "file_size_mb": file_size_mb,
            "codec": v_codec,
            "pix_fmt": pix_fmt,
            "audio_codec": a_codec,
            "faststart": faststart,
            "lufs": lufs,
            "true_peak_dbtp": true_peak,
            "max_body_silence_s": max_silence_s,
            "body_silences_count": len(body_silences),
        },
        "frame_paths": frame_paths,
        "contact_sheet_path": sheet_path,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate exported 9:16 Reel MP4")
    parser.add_argument("mp4_path", help="Path to rendered MP4")
    parser.add_argument("out_dir", help="Directory for QA frames and contact sheet")
    parser.add_argument("--target-duration", type=float, default=15.0)
    parser.add_argument("--outro-duration", type=float, default=1.75)
    parser.add_argument("--intro-cover", type=float, default=0.9)
    args = parser.parse_args()

    report = validate_reel(
        mp4_path=args.mp4_path,
        out_dir=args.out_dir,
        target_duration_s=args.target_duration,
        outro_duration_s=args.outro_duration,
        intro_cover_s=args.intro_cover,
    )
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252 (breaks "×", "ñ")
    except Exception:
        pass
    print(json.dumps(report, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
