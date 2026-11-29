"""Tap labels actually drawn by the installed release, including the LeCodes canvas."""
import base64
import csv
import io
import pathlib
import re
import subprocess
import time
from difflib import SequenceMatcher
from PIL import Image, ImageOps

OUT = pathlib.Path("test-output")
OUT.mkdir(exist_ok=True)

def shell(*args):
    return subprocess.check_output(["adb", "shell", *args], text=True)

def screen(name):
    path = OUT / (name + ".png")
    path.write_bytes(subprocess.check_output(["adb", "exec-out", "screencap", "-p"]))
    return path

def normalize(value):
    return re.sub(r"[^а-яa-z0-9]+", "", value.lower().replace("ё", "е"))

def words(path, mode):
    data = subprocess.check_output(["tesseract", str(path), "stdout", "--psm", mode, "-l", "rus+eng", "tsv"],
                                   text=True, stderr=subprocess.DEVNULL)
    return [r for r in csv.DictReader(io.StringIO(data), delimiter="\t") if r["text"].strip()]

def outlined_first_button(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    ys = []
    for y in range(h // 7, h * 7 // 8):
        colors = [im.getpixel((x, y)) for x in range(w * 44 // 100, w * 56 // 100, 4)]
        hits = sum(r >= 215 and g >= 168 and r - b > 36 and g - b > 10 for r, g, b in colors)
        if hits >= 0.85 * len(colors):
            ys.append(y)
    bands = []
    for y in ys:
        if not bands or y > bands[-1][-1] + 1:
            bands.append([])
        bands[-1].append(y)
    for top, bottom in zip(bands, bands[1:]):
        if h * 0.025 < bottom[0] - top[-1] < h * 0.16:
            return w // 2, (top[-1] + bottom[0]) // 2
    return None

def primary_button(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    for y in range(h // 5, h - 16, 4):
        run = []
        for x in range(w // 2, w - 16, 4):
            r, g, b = im.getpixel((x, y))
            if abs(r - 185) < 16 and abs(g - 38) < 16 and abs(b - 91) < 16:
                run.append(x)
            else:
                if len(run) * 4 > w * 0.12:
                    return (run[0] + run[-1]) // 2, min(h - 12, y + 12)
                run = []
    return None

def emit_frame(path):
    small = Image.open(path).convert("RGB")
    small.thumbnail((900, 500))
    encoded = io.BytesIO()
    small.save(encoded, "JPEG", quality=60)
    print("SCREEN_JPEG " + base64.b64encode(encoded.getvalue()).decode(), flush=True)

def tap(label, step):
    options = [normalize(word) for word in label]
    seen = []
    for attempt in range(6):
        view = screen(step)
        ocr = view
        if attempt % 2:
            ocr = OUT / "contrast.png"
            ImageOps.grayscale(Image.open(view)).point(lambda v: 0 if v > 157 else 255).save(ocr)
        if step == "04-local-track":
            point = primary_button(view)
            if point:
                shell("input", "tap", *(str(n) for n in point))
                print("Tapped the primary battle button", point, flush=True)
                time.sleep(1)
                return
        rows = words(ocr, "11" if attempt < 4 else "6")
        seen = [r["text"] for r in rows]
        for word in options:
            best = max(rows, key=lambda r: SequenceMatcher(None, normalize(r["text"]), word).ratio(), default=None)
            if best is None or SequenceMatcher(None, normalize(best["text"]), word).ratio() < 0.78:
                continue
            x = int(best["left"]) + int(best["width"]) // 2
            y = int(best["top"]) + int(best["height"]) // 2
            shell("input", "tap", str(x), str(y))
            print("Tapped", best["text"], "at", x, y, flush=True)
            time.sleep(0.8)
            return
        if step == "02-mode" and attempt >= 1:
            point = outlined_first_button(view)
            if point:
                shell("input", "tap", *(str(n) for n in point))
                print("Tapped first outlined mode button", point, flush=True)
                time.sleep(1)
                return
        if step == "04-local-track" and attempt >= 2:
            w, h = Image.open(view).size
            shell("input", "swipe", str(w*4//5), str(h*4//5), str(w*4//5), str(h//3), "500")
        time.sleep(1)
    emit_frame(view)
    raise RuntimeError(step + " missing. Visible text: " + " ".join(seen))

def open_solo_picker():
    for _ in range(60):
        logs = subprocess.check_output(["adb", "logcat", "-d", "-s", "CreatorPkg:D"], text=True)
        if "BeatClash: arena ready" in logs:
            break
        time.sleep(1)
    tap(["Играть"], "01-main-menu")
    tap(["ботом"], "02-mode")
    tap(["Выбрать", "MP3"], "03-track")

def start_and_check_audio():
    tap(["Начать"], "04-local-track")
    uid = re.search(r"uid:(\d+)", shell("cmd", "package", "list", "packages", "-U", "com.beatclash.game")).group(1)
    for _ in range(15):
        state = shell("dumpsys", "audio")
        players = [line for line in state.splitlines() if uid in line and "state:started" in line.lower().replace(" ", "")]
        if players:
            print("Release is playing audio using Android AudioManager", flush=True)
            screen("05-native-match")
            return
        time.sleep(1)
    (OUT / "audio.txt").write_text(state, encoding="utf-8")
    print("\\n".join(line for line in state.splitlines() if uid in line or "state:started" in line.lower())[-3500:], flush=True)
    emit_frame(screen("05-match-audio"))
    raise RuntimeError("Android AudioManager did not report playback from the game's UID")
