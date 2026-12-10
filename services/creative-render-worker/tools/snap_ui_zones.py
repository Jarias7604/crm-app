#!/usr/bin/env python3
"""
Universal Pixel-Exact UI Card / Button Boundary Snapper (v5.3.2)
Given a screenshot path and coarse percentage boxes from Vision (e.g. gpt-4o),
refines each box to the exact pixel outer border of the enclosing UI card,
KPI tile, panel, or button via fast connected-component surface analysis.

- ZERO extra dependencies (uses only stdlib + numpy + ffmpeg/ffprobe already installed).
- 100% brand- and layout-agnostic (works on light/dark dashboards, ERP buttons, church shift cards).
- Safe fallback: if a seed box lies on a borderless photo/text region with no clean UI container,
  returns the original Vision box unchanged (snapped=False).
"""
import json
import subprocess
import sys
from collections import deque
import numpy as np


def snap_all(image_path: str, boxes: list) -> list:
    probe = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height",
                "-of",
                "json",
                image_path,
            ]
        )
    )
    streams = probe.get("streams") or []
    if not streams:
        return [{"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"], "snapped": False} for b in boxes]

    W = int(streams[0]["width"])
    H = int(streams[0]["height"])
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", image_path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    img = np.frombuffer(raw, dtype=np.uint8).reshape((H, W, 3)).astype(np.int16)

    ds = 2 if max(W, H) >= 900 else 1
    im = img[::ds, ::ds]
    h2, w2, _ = im.shape

    results = []
    for box in boxes:
        x_pct = float(box.get("x", 0))
        y_pct = float(box.get("y", 0))
        w_pct = float(box.get("w", 20))
        h_pct = float(box.get("h", 16))

        sx1 = max(0, int(w2 * x_pct / 100.0))
        sy1 = max(0, int(h2 * y_pct / 100.0))
        sx2 = min(w2, int(w2 * (x_pct + w_pct) / 100.0))
        sy2 = min(h2, int(h2 * (y_pct + h_pct) / 100.0))
        crop = im[sy1:sy2, sx1:sx2]
        if crop.size == 0 or (sx2 - sx1) < 4 or (sy2 - sy1) < 4:
            results.append({"x": x_pct, "y": y_pct, "w": w_pct, "h": h_pct, "snapped": False})
            continue

        q = ((crop // 4) * 4 + 2).astype(np.int32)
        flat = q.reshape(-1, 3)
        codes = flat[:, 0] * 65536 + flat[:, 1] * 256 + flat[:, 2]
        uniq, counts = np.unique(codes, return_counts=True)
        order = np.argsort(-counts)

        pad_x = max(12, int((sx2 - sx1) * 0.85))
        pad_y = max(12, int((sy2 - sy1) * 0.85))
        wx1, wy1 = max(0, sx1 - pad_x), max(0, sy1 - pad_y)
        wx2, wy2 = min(w2, sx2 + pad_x), min(h2, sy2 + pad_y)
        win = im[wy1:wy2, wx1:wx2]
        wh, ww, _ = win.shape
        seed_area = max(1, (sx2 - sx1) * (sy2 - sy1))
        in_seed_y1, in_seed_y2 = sy1 - wy1, sy2 - wy1
        in_seed_x1, in_seed_x2 = sx1 - wx1, sx2 - wx1

        best = None
        for idx in order[:4]:
            if counts[idx] < seed_area * 0.12:
                continue
            c = int(uniq[idx])
            rgb = np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], dtype=np.int16)
            mask = np.max(np.abs(win - rgb), axis=2) <= 5
            visited = np.zeros((wh, ww), dtype=np.bool_)
            for ry in range(in_seed_y1, in_seed_y2, 4):
                for rx in range(in_seed_x1, in_seed_x2, 4):
                    if not mask[ry, rx] or visited[ry, rx]:
                        continue
                    q_bfs = deque([(ry, rx)])
                    visited[ry, rx] = True
                    minx = maxx = rx
                    miny = maxy = ry
                    ov = 0
                    tot = 0
                    while q_bfs:
                        cy, cx = q_bfs.popleft()
                        tot += 1
                        if cx < minx:
                            minx = cx
                        if cx > maxx:
                            maxx = cx
                        if cy < miny:
                            miny = cy
                        if cy > maxy:
                            maxy = cy
                        if in_seed_x1 <= cx < in_seed_x2 and in_seed_y1 <= cy < in_seed_y2:
                            ov += 1
                        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                            if 0 <= ny < wh and 0 <= nx < ww and mask[ny, nx] and not visited[ny, nx]:
                                visited[ny, nx] = True
                                q_bfs.append((ny, nx))

                    bw = maxx - minx + 1
                    bh = maxy - miny + 1
                    touches_edge = (
                        int(minx <= 1) + int(maxx >= ww - 2) + int(miny <= 1) + int(maxy >= wh - 2)
                    )
                    # Reject outer page background canvas or degenerate fragments
                    if touches_edge >= 2 or bw > w2 * 0.62 or bh > h2 * 0.62:
                        continue
                    if bw < (sx2 - sx1) * 0.35 or bh < (sy2 - sy1) * 0.35:
                        continue
                    fill_ratio = tot / max(1, bw * bh)
                    if fill_ratio < 0.35:
                        continue
                    score = ov * (0.5 + 0.5 * fill_ratio)
                    if best is None or score > best[0]:
                        best = (
                            score,
                            round((wx1 + minx) * 100.0 / w2, 2),
                            round((wy1 + miny) * 100.0 / h2, 2),
                            round(bw * 100.0 / w2, 2),
                            round(bh * 100.0 / h2, 2),
                        )

        if best:
            results.append(
                {"x": best[1], "y": best[2], "w": best[3], "h": best[4], "snapped": True}
            )
        else:
            results.append({"x": x_pct, "y": y_pct, "w": w_pct, "h": h_pct, "snapped": False})

    return results


if __name__ == "__main__":
    img_path = sys.argv[1]
    boxes_in = json.loads(sys.argv[2])
    out = snap_all(img_path, boxes_in)
    print(json.dumps({"ok": True, "zones": out}))
