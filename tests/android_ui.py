"""Tap labels actually drawn by the installed release, including the LeCodes canvas."""
import csv
import io
import pathlib
import re
import subprocess
import time
from difflib import SequenceMatcher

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

def tap(label, step):
    options = [normalize(word) for word in label]
    seen = []
    for attempt in range(6):
        view = screen(step)
        rows = words(view, "11" if attempt % 2 == 0 else "6")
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
        time.sleep(1)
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
    tap(["Начать", "баттл"], "04-local-track")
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
    screen("05-match-audio")
    raise RuntimeError("Android AudioManager did not report playback from the game's UID")
