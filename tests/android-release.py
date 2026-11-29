import pathlib
import subprocess
import time

out = pathlib.Path("dist/android")
def adb(*args):
    return subprocess.run(["adb", *args], check=True, capture_output=True, text=True).stdout

adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
adb("shell", "settings", "put", "system", "user_rotation", "1")
adb("logcat", "-c")
adb("shell", "am", "start", "-W", "-n", "com.beatclash.game/.MainActivity")
for i in range(90):
    lines = adb("logcat", "-d", "-s", "CreatorPkg:V", "LeCodes:V", "AndroidRuntime:E")
    if "BeatClash: arena ready" in lines:
        break
    if "FATAL EXCEPTION" in lines:
        break
    time.sleep(1)
time.sleep(4)
with (out / "android-menu.png").open("wb") as screen:
    subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screen, check=True)
latest = adb("logcat", "-d", "-s", "CreatorPkg:V", "LeCodes:V", "AndroidRuntime:E")
(out / "startup.log").write_text(latest + adb("logcat", "-b", "crash", "-d"), encoding="utf-8")
print(latest[-5000:], flush=True)
assert "BeatClash: arena ready" in latest, "The installed release did not initialize the arena"
assert adb("shell", "pidof", "com.beatclash.game").strip(), "The release exited after launch"
print("APK installed and started its bundled LeCodes game and arena")
