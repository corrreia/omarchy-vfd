#!/usr/bin/env python3
"""Gathers what Omarchy already reports, for the displays. Standard library only, and it only ever reads.

stdin   one JSON object a line: {"want": ["weather", "network", "machine", "updates"], "lang": "pt"}
stdout  one JSON object a line, whenever something changed: the whole state

Always read, as they are small local files: agent limits, reminders, theme, stay-awake, screen recording, hooks.
Read only when wanted: the weather (asks wttr.in, as Omarchy's own panel does), network speed, version, updates.
"""
import datetime, glob, json, os, select, shutil, subprocess, sys, threading, time, urllib.parse, urllib.request

HOME = os.path.expanduser("~")
STATE = os.path.join(HOME, ".local/state/omarchy")
RUNTIME = os.environ.get("XDG_RUNTIME_DIR") or os.path.join(os.environ.get("XDG_STATE_HOME") or HOME + "/.local/state", "omarchy")
HOOKS = ["post-boot", "post-update", "font-set", "battery-low"]


def read(path, limit=2000000):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read(limit)
    except OSError:
        return ""


def loads(text):
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def run(command, seconds):
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=seconds, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired):
        return None


def epoch(iso):
    try:
        return int(datetime.datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


def limits():
    """[{name, span, percent, resets}] from the records behind Omarchy's agents panel."""
    found = []
    for path in sorted(glob.glob(STATE + "/agents/usage/*.json")):
        record = loads(read(path))
        if not record.get("ready"):
            continue
        for limit in record.get("limits") or []:
            try:
                percent = max(0, min(100, round(float(limit["percent"]) * 100)))
            except (KeyError, TypeError, ValueError):
                continue
            label = (str(limit.get("title") or "") + " " + str(limit.get("label") or "")).lower()
            span = "5h" if "session" in label or "5-hour" in label else "7d" if "week" in label or "7-day" in label \
                else "1m" if "month" in label else "24h" if "dai" in label else ""
            if span:  # a limit for one model alone would only repeat its account
                found.append({"name": str(record.get("name") or record.get("id") or "?")[:20], "span": span,
                              "percent": percent, "resets": epoch(limit.get("resetsAt") or "")})
    best = {}
    for item in found:  # the fullest, when several share a span
        key = item["name"], item["span"]
        if key not in best or item["percent"] > best[key]["percent"]:
            best[key] = item
    return list(best.values())[:12]


def reminders():
    """[{at, text}], soonest first: the timers `omarchy reminder` sets, and the message files beside them."""
    out = run(["systemctl", "--user", "list-timers", "--all", "--output=json", "omarchy-reminder-*.timer"], 5)
    found = []
    try:
        for timer in json.loads(out.stdout) if out else []:
            unit, at = str(timer["unit"])[:-6], int(timer["next"] or 0) // 1000000
            if at > time.time():
                found.append({"at": at, "text": read("%s/omarchy-reminders/%s.message" % (os.environ.get("XDG_RUNTIME_DIR") or "/tmp", unit), 200)})
    except (ValueError, KeyError, TypeError):
        pass
    return sorted(found, key=lambda r: r["at"])[:8]


def recording():
    """When the running screen recording began, or 0."""
    path = os.path.join(RUNTIME, "omarchy-screenrecord-pid")
    pid = read(path, 20).split()
    try:
        return int(os.stat(path).st_mtime) if pid and pid[0].isdigit() and os.path.exists("/proc/" + pid[0]) else 0
    except OSError:
        return 0


def network(last={}):
    """Bytes a second, down and up, over the real network cards."""
    now, down, up = time.monotonic(), 0, 0
    for line in read("/proc/net/dev").splitlines()[2:]:
        name, _, rest = line.partition(":")
        if os.path.exists("/sys/class/net/%s/device" % name.strip()):
            n = rest.split()
            down, up = down + int(n[0]), up + int(n[8])
    before = last.get("at")
    seconds = now - before[0] if before else 0
    last["at"] = now, down, up
    if not before or not 0.5 < seconds < 10:
        return {"down": 0, "up": 0}
    return {"down": max(0, int((down - before[1]) / seconds)), "up": max(0, int((up - before[2]) / seconds))}


def machine(cache={}):
    if "version" not in cache:
        out = run(["omarchy-version"], 10)
        cache["version"] = out.stdout.strip()[:20] if out and out.returncode == 0 else ""
    disk = shutil.disk_usage(HOME)
    up = read("/proc/uptime").split()
    return {"version": cache["version"], "disk": round(100 * disk.used / max(1, disk.used + disk.free)),
            "minutes": int(float(up[0]) // 60) if up else 0}


def weather(lang):
    def get(url):
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=15) as f:
            return json.loads(f.read(4000000))
    place = loads(read(STATE + "/settings/weather.json")) or get("https://geo.omarchy.org/")
    name = str(place.get("name") or "")
    where = "%s,%s" % (place["latitude"], place["longitude"]) if place.get("latitude") is not None else name
    report = get("https://wttr.in/%s?format=j1&lang=%s" % (urllib.parse.quote(where), urllib.parse.quote(lang)))
    now, today = report["current_condition"][0], report["weather"][0]
    unit = "F" if place.get("country") == "US" else "C"
    text = (now.get("lang_" + lang) or now.get("weatherDesc") or [{}])[0].get("value", "")
    ahead = [int(h.get("chanceofrain") or 0) for h in today["hourly"] if int(h["time"]) // 100 + 3 > time.localtime().tm_hour]
    return {"name": name[:40], "temp": int(now["temp_" + unit]), "unit": unit, "text": text.strip()[:60], "code": int(now["weatherCode"]),
            "low": int(today["mintemp" + unit]), "high": int(today["maxtemp" + unit]), "rain": max(ahead or [0])}


class Slow:
    """Something that may take a while, on a thread of its own so the rest keeps its beat."""

    def __init__(self, work, every, retry):
        self.work, self.every, self.retry, self.value, self.due, self.busy = work, every, retry, None, 0.0, False

    def poll(self, *args):
        if not self.busy and time.monotonic() >= self.due:
            self.busy = True
            threading.Thread(target=self.go, args=args, daemon=True).start()
        return self.value

    def go(self, *args):
        try:
            self.value = self.work(*args)
            self.due = time.monotonic() + self.every
        except Exception:
            self.due = time.monotonic() + self.retry
        self.busy = False


def updates():
    out = run(["omarchy-update-available"], 120)
    if out is None or out.returncode == 2:
        raise OSError("could not check")
    return out.returncode == 0


def main():
    want, lang, pending, last = set(), "en", b"", None
    sky, news = Slow(weather, 1800, 120), Slow(updates, 21600, 900)
    news.due = time.monotonic() + 60  # not in the middle of logging in
    slow_state, next_slow = {}, 0.0
    while True:
        now = time.monotonic()
        if now >= next_slow:
            next_slow = now + 10
            slow_state = {"limits": limits(), "reminders": reminders(),
                          "hooks": all(os.path.exists("%s/.config/omarchy/hooks/%s.d/vfd" % (HOME, h)) for h in HOOKS)}
            if "machine" in want:
                slow_state["machine"] = machine()
        state = dict(slow_state, theme=read(STATE + "/current/theme.name", 100).strip(), recording=recording(),
                     awake=os.path.exists(STATE + "/indicators/stay-awake"),
                     network=network() if "network" in want else None,
                     weather=sky.poll(lang) if "weather" in want else None,
                     updates=news.poll() if "updates" in want else None)
        if state != last:
            last = state
            try:
                print(json.dumps(state), flush=True)
            except BrokenPipeError:
                return
        if select.select([0], [], [], 2)[0]:
            chunk = os.read(0, 65536)
            if not chunk:
                return
            pending += chunk
            *lines, pending = pending.split(b"\n")
            for line in lines:
                value = loads(line)
                if set(value.get("want") or []) - want:
                    next_slow = 0.0
                want = set(value.get("want") or [])
                if value.get("lang", lang) != lang:
                    lang, sky.due = str(value["lang"])[:5], 0.0


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
