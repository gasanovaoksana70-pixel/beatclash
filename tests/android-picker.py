import pathlib
import sys
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.run(["adb", *args], check=True, capture_output=True, text=True).stdout

def choose_node(root, text, exact=False, hold=False):
    for node in root.iter("node"):
        value, desc = (node.get(k, "").strip().lower() for k in ("text", "content-desc"))
        match = value == text or desc == text if exact else text in (value + " " + desc)
        if match:
            x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
            pos = [str((x + right)//2), str((y + bottom)//2)]
            if hold:
                adb("shell", "input", "swipe", *pos, *pos, "650")
            else:
                adb("shell", "input", "tap", *pos)
            return True
    return False

web = "--web" in sys.argv
name = "BeatClash-check.mp3"
fixture = pathlib.Path("/tmp/beatclash-picker-fixture.mp3")
fixture.write_bytes(pathlib.Path("assets/set/ignition.mp3").read_bytes()[:432 * 200])
collection = "content://media/external_primary/downloads"
adb("shell", "content", "insert", "--uri", collection, "--bind", "_display_name:s:" + name,
    "--bind", "mime_type:s:audio/mpeg", "--bind", "relative_path:s:Download/")
rows = adb("shell", "content", "query", "--uri", collection, "--projection", "_id:_display_name")
row = next(line for line in rows.splitlines() if name in line)
media_id = re.search(r"_id=(\d+)", row).group(1)
subprocess.run(["adb", "exec-in", "content", "write", "--uri", collection + "/" + media_id],
               input=fixture.read_bytes(), check=True)
adb("logcat", "-c")
adb("shell", "am", "start", "-n", "com.beatclash.game/" + (".PickerWebActivity" if web else ".MainActivity"))
def diagnostics(*_):
    focus = adb("shell", "dumpsys", "activity", "activities")
    print("\n".join(x for x in focus.splitlines() if "ResumedActivity" in x or "mFocusedApp" in x), flush=True)
    print(adb("logcat", "-b", "crash", "-d")[-7000:], flush=True)
    print(adb("logcat", "-d", "-s", "CreatorPkg:D", "BeatClashWeb:V")[-3500:], flush=True)
    logs = adb("logcat", "-d")
    print("\n".join(x for x in logs.splitlines() if re.search(r"beatclash|chromium|lecodes|AndroidRuntime|FATAL EXCEPTION|UnsatisfiedLinkError|Fatal signal|BEATCLASH_", x, re.I))[-10000:], flush=True)
    sys.__excepthook__(*_)
sys.excepthook = diagnostics
size = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1]
for attempt in range(45 if web else 20):
    time.sleep(2)
    window = adb("shell", "dumpsys", "activity", "activities")
    if any("documentsui" in line.lower() for line in window.splitlines() if "resumedactivity" in line.lower()):
        break
    if web and attempt % 2 == 0 and "BEATCLASH_WEB_READY" in adb("logcat", "-d", "-s", "BeatClashWeb:I"):
        adb("shell", "input", "tap", str(int(size[0])//2), str(int(size[1])//2))
    if not web and attempt == 5:
        messages = adb("logcat", "-d")
        if "BEATCLASH_PICKER_FAIL" in messages or re.search(r"Fatal signal.*\.beatclash\.game", messages):
            raise RuntimeError("Native runtime exited before DocumentsUI opened")
else:
    raise RuntimeError("Android did not open DocumentsUI")
previewed = False
selected = False
root = ET.Element("hierarchy")
for attempt in range(20):
    focus = adb("shell", "dumpsys", "activity", "activities")
    active = " ".join(line.lower() for line in focus.splitlines() if "resumedactivity" in line.lower())
    if "audiopreview" in active:
        adb("shell", "input", "keyevent", "4")
        previewed = True
        selected = False
        time.sleep(1)
        continue
    if selected and "com.beatclash.game/" in active:
        break
    xml_path = "/data/local/tmp/beatclash-view.xml"
    report = adb("shell", "uiautomator", "dump", "--compressed", xml_path)
    if "dumped to" not in report.lower():
        print(report.strip(), flush=True)
        time.sleep(1)
        continue
    try:
        root = ET.fromstring(adb("shell", "cat", xml_path))
    except (subprocess.CalledProcessError, ET.ParseError):
        time.sleep(1)
        continue
    if selected and any(choose_node(root, value, exact=True) for value in ("open", "select", "done", "confirm")):
        time.sleep(1)
        continue
    if not selected:
        selected = any(choose_node(root, value, exact=True, hold=previewed) for value in (name.lower(), "beatclash-check"))
        if not selected and not choose_node(root, "downloads", exact=True):
            choose_node(root, "show roots")
    time.sleep(1)
else:
    print([(n.get("text"), n.get("content-desc")) for n in root.iter("node")], flush=True)
    raise RuntimeError("MP3 was missing from Android DocumentsUI")
for attempt in range(60):
    time.sleep(2)
    log = adb("logcat", "-d", "-s", "BeatClashWeb:I" if web else "CreatorPkg:D")
    lines = [line for line in log.splitlines() if "BEATCLASH_PICKER_" in line]
    if lines:
        print(lines[-1])
        if "BEATCLASH_PICKER_PASS" in lines[-1]: break
        raise RuntimeError("Picker integration failed")
else:
    raise RuntimeError("The selected file did not complete playback and analysis checks")
