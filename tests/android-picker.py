import pathlib
import sys
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.run(["adb", *args], check=True, capture_output=True, text=True).stdout

def choose_node(root, text):
    for node in root.iter("node"):
        label = (node.get("text", "") + " " + node.get("content-desc", "")).strip().lower()
        if text in label:
            x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
            adb("shell", "input", "tap", str((x + right)//2), str((y + bottom)//2))
            return True
    return False

name = "BeatClash-check.mp3"
fixture = pathlib.Path("/tmp/beatclash-picker-fixture.mp3")
fixture.write_bytes(pathlib.Path("assets/set/ignition.mp3").read_bytes()[:432 * 200])
adb("push", str(fixture), "/sdcard/Download/" + name)
adb("shell", "am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", "file:///sdcard/Download/" + name)
adb("logcat", "-c")
adb("shell", "am", "start", "-n", "com.beatclash.game/.MainActivity")
def diagnostics(*_):
    focus = adb("shell", "dumpsys", "activity", "activities")
    print("\n".join(x for x in focus.splitlines() if "ResumedActivity" in x or "mFocusedApp" in x), flush=True)
    print(adb("logcat", "-b", "crash", "-d")[-7000:], flush=True)
    logs = adb("logcat", "-d")
    print("\n".join(x for x in logs.splitlines() if re.search(r"beatclash|lecodes|AndroidRuntime|FATAL EXCEPTION|UnsatisfiedLinkError|Fatal signal|BEATCLASH_", x, re.I))[-10000:], flush=True)
    sys.__excepthook__(*_)
sys.excepthook = diagnostics
size = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1]
for attempt in range(20):
    time.sleep(2)
    window = adb("shell", "dumpsys", "activity", "activities")
    if any("documentsui" in line.lower() for line in window.splitlines() if "resumedactivity" in line.lower()):
        break
    if attempt == 5:
        messages = adb("logcat", "-d")
        if "BEATCLASH_PICKER_FAIL" in messages or "Fatal signal" in messages:
            raise RuntimeError("Native runtime exited before DocumentsUI opened")
else:
    raise RuntimeError("Android did not open DocumentsUI")
for attempt in range(12):
    adb("shell", "uiautomator", "dump", "/sdcard/beatclash-view.xml")
    root = ET.fromstring(adb("shell", "cat", "/sdcard/beatclash-view.xml"))
    if choose_node(root, "beatclash-check"): break
    if not choose_node(root, "downloads"): choose_node(root, "show roots")
    time.sleep(1)
else:
    raise RuntimeError("MP3 was missing from Android DocumentsUI")
for attempt in range(60):
    time.sleep(2)
    log = adb("logcat", "-d", "-t", "4000")
    lines = [line for line in log.splitlines() if "BEATCLASH_PICKER_" in line]
    if lines:
        print(lines[-1])
        if "BEATCLASH_PICKER_PASS" in lines[-1]: break
        raise RuntimeError("Picker integration failed")
else:
    raise RuntimeError("The selected file did not complete playback and analysis checks")
