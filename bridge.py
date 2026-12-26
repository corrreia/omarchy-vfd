#!/usr/bin/env python3
"""Owns the serial side of the VFD plugin. Standard library only.

stdin   one JSON object a line: {"screens": [["top","bottom"], ...], "brightness": 1-4}
        where a screen may be "spectrum" instead, which is drawn here to keep up with the sound,
        and "art" may hold characters for this picture only: {"character": [seven rows of "#" and "."]};
        "sets" then says which of them each display should know by now, nine at most
stdout  one JSON object a line: {"type": "status", ...} {"type": "stats", ...} and {"type": "agents", ...}

Only PL-2303 adapters (USB vendor 067b) are opened unless --devices names paths, so it
never writes to a Zigbee stick or a dev board that happens to be plugged in.
"""
import argparse, cmath, errno, faulthandler, fcntl, glob, json, math, operator, os, re, select, signal, socket, struct, subprocess, sys, termios, threading, time, unicodedata

COLS, VENDOR = 20, "067b"
SWAPS = {"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-",
         "\u2026": "...", "\u20ac": "EUR", "\u2022": "*", "\u00df": "ss", "\u00d8": "O", "\u00f8": "o",
         "█": "#", "━": "=", "●": "O", "─": "-", "\ue000": ".", "▄": "#", "▀": "#", "∙": ".", "°": "o",
         "┌": "+", "┐": "+", "└": "+", "┘": "+", **{chr(0xE001 + i): "#" for i in range(24)}}


talking = threading.Lock()


def say(**message):
    try:
        with talking:
            print(json.dumps(message), flush=True)
    except BrokenPipeError:
        sys.exit(0)


# ESC t numbers, seen working on the displays. The power-on one first; a line may mix them.
TABLES = [(0, "cp437"), (3, "cp860"), (2, "cp850"), (5, "cp865"), (4, "cp863")]


def columns(rows):
    """Seven rows of dots as five column bytes."""
    return bytes(sum((TOP_DOT >> y if TOP_DOT > 1 else 1 << y) for y in range(7) if rows[y][x] == "#") for x in range(5))


def load_glyphs():
    """{character: five column bytes}, from the table the panel uses too."""
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "Glyphs.js"), encoding="utf-8") as f:
            art = json.loads(f.read().split("var GLYPHS =", 1)[1])
        return {char: columns(rows) for char, rows in art.items()}
    except (OSError, ValueError, IndexError, AttributeError, TypeError):
        return {}


def load_sets():
    """The ones that are taught together, as column bytes."""
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "Glyphs.js"), encoding="utf-8") as f:
            sets = json.loads(f.read().split("var SETS =", 1)[1].split("var GLYPHS", 1)[0])
        return [[GLYPHS[c] for c in group][:Memory.SIZE] for group in sets]
    except (OSError, ValueError, IndexError, KeyError):
        return []


# The bit that lights the top dot of a column. Seen upright on the displays.
TOP_DOT = 64
UNDERSCORE = bytes([TOP_DOT >> 6 if TOP_DOT > 1 else 64]) * 5
GLYPHS = load_glyphs()


def cell(char, tables):
    """(table, byte) for a character the display can draw, else None."""
    if " " <= char <= "~":
        return None, ord(char)
    if ord(char) < 0xA0:
        return None, 0x20
    if tables and char == "▁":
        return None, 0x5F  # the built-in underscore is that same bottom row, and needs no teaching
    if tables and char in GLYPHS:
        return "own", GLYPHS[char]
    for number, name in tables:
        try:
            return number, char.encode(name)[0]
        except UnicodeEncodeError:
            pass
    return None


def layout(text, charset, art={}):
    """Exactly COLS cells of (table, byte), or ("own", five column bytes) for one of ours."""
    tables = [] if charset == "ascii" else TABLES
    cells = []
    for char in unicodedata.normalize("NFC", str(text)):
        if char in art:
            try:
                shape = columns(art[char])
            except (IndexError, TypeError):
                shape = bytes(5)
            cells.append((None, 0x23) if not tables else (None, 0x5F) if shape == UNDERSCORE else ("own", shape))
            continue
        found = cell(char, tables)
        if found:
            cells.append(found)
            continue
        char = SWAPS.get(char, char)
        plain = unicodedata.normalize("NFKD", char).encode("ascii", "ignore")
        # Drop bare combining marks, show anything else unknown as "?"
        cells += [(None, c) for c in (plain or (b"" if unicodedata.combining(char) else b"?"))]
    return (cells + [(None, 0x20)] * COLS)[:COLS]


class Memory:
    """The nine places a display has for characters of ours. Each command fills them from the first on, and more than nine
    are refused. Every write goes to memory that wears out and takes a tenth of a second, so what is there is used again.

    What a page needs is a set in Glyphs.js, so that it is learnt at once and not one by one."""
    SIZE, FIRST = 9, 0x27  # the codes they borrow: ' ( ) * + , - . /

    def __init__(self):
        self.places, self.writes, self.recent = [], 0, []  # `recent`: what was shown, the latest last

    def code(self, shape):
        return self.FIRST + self.places.index(shape)

    def seen(self, shapes):
        self.recent = [s for s in self.recent if s not in shapes][-4 * self.SIZE:] + shapes

    def missing(self, shapes):
        return [s for s in shapes if s not in self.places]

    def learn(self, shapes):
        shapes = shapes[:self.SIZE]
        self.places[:len(shapes)] = shapes
        self.writes += len(shapes)
        # ESC & 1 from to, a column count once (undocumented for this family, but needed), then the columns of them all.
        return b"\x1b&\x01" + bytes([self.FIRST, self.FIRST + len(shapes) - 1, 5]) + b"".join(shapes)

    def prepare(self, shapes, together=()):
        """Bytes that teach what is missing of these, and of the set they belong to or the one a film brings. Only that: the
        rest stays where it is, and what is still of use is not written over."""
        new = self.missing(shapes)
        if not new and not self.missing(together):
            return b""
        group = list(together) or max(SETS, key=lambda g: (sum(s in g for s in new), sum(s in self.places for s in g)), default=[])  # serves the most of them
        if not together and not any(s in group for s in new):
            group = []
        want = (list(shapes) + [s for s in group if s not in shapes])[:self.SIZE]
        back = [self.recent.index(s) for s in new if s in self.recent]
        if back:  # one that was here a moment ago: if all that was shown since fits as well, let it stay this time
            both = want + [s for s in self.recent[min(back):] if s not in want]
            want = both if len(both) <= self.SIZE else want
        new, kept = self.missing(want), []
        while len(kept) != sum(s in want for s in self.places[:len(new) + len(kept)]):  # these are in the way: along they come
            kept = [s for s in self.places[:len(new) + len(kept)] if s in want]
        if len(new) + len(self.places) <= self.SIZE:  # still room: the others move up, and all of them stay
            kept = list(self.places)
        return self.learn(new + kept)


SETS = load_sets()


class Protocol:
    def __init__(self, name, charset):
        self.cd = name == "cd5220"
        self.charset = "ascii" if self.cd else charset  # the tables above are ESC/POS ones

    def start(self):
        return b"\x1b@" + self.modes() + b"\x0c"

    def modes(self):
        """Overwrite mode, cursor off, character table. Safe to repeat over a picture."""
        table = b"" if self.charset == "ascii" else b"\x1bt" + bytes([TABLES[0][0]])
        return (b"\x1b\x11\x1b_\x00" if self.cd else b"\x1f\x01\x1fC\x00") + table

    def brightness(self, level):
        return (b"\x1b*" if self.cd else b"\x1fX") + bytes([max(1, min(4, int(level)))])

    def draw(self, before, after, memory, together=()):
        """Bytes that turn one picture (two rows of cells, or None) into another. What is on the glass keeps its shape, so a
        picture may use more of our own than fit in the memory; `together` are up to nine that a film is about to use."""
        if self.cd:
            return b"".join(b"\x1bQ" + b"AB"[row:row + 1] + bytes(c for _, c in after[row]) + b"\r"
                            for row in (0, 1) if not before or before[row] != after[row])
        def plain(row, x):
            return after[row][x][0] in (None, TABLES[0][0])

        changed = [(row, x) for row in (0, 1) for x in range(COLS) if not before or before[row][x] != after[row][x]]
        # Moving takes four bytes, so a short gap is cheaper to draw again than to jump.
        for (row, x), (other, y) in list(zip(changed, changed[1:])):
            if row == other and 1 < y - x <= 4 and all(plain(row, z) for z in range(x, y + 1)):
                changed += [(row, z) for z in range(x + 1, y)]
        changed.sort()
        out, table, last, own = bytearray(), TABLES[0][0], None, {}
        for row, x in changed:
            if after[row][x][0] == "own":
                own.setdefault(after[row][x][1], []).append((row, x))
        # What is about to be needed comes last when this picture can do without it: then nobody sees the display busy.
        later = memory.missing(together) and not memory.missing(own)
        if not later:  # before anything is drawn, so that it then shows all at once
            out += memory.prepare(list(own), together)
        memory.seen(list(dict.fromkeys(value for row in after for number, value in row if number == "own")))

        def move(row, x):
            nonlocal last
            if last != (row, x - 1):
                out.extend(b"\x1f$" + bytes([x + 1, row + 1]))
            last = (row, x)

        for row, x in changed:
            number, value = after[row][x]
            if number == "own":
                continue
            move(row, x)
            if number not in (None, table):
                table = number
                out += b"\x1bt" + bytes([number])
            out.append(value)
        if table != TABLES[0][0]:
            out += b"\x1bt" + bytes([TABLES[0][0]])
        left = list(own)
        while left:  # once round, unless a picture has more shapes than there are places
            new = memory.missing(left)
            if len(new) == len(left):
                out += memory.learn(new)
            out += b"\x1b%\x01"
            for shape in [s for s in left if s in memory.places]:
                for row, x in own[shape]:
                    move(row, x)
                    out.append(memory.code(shape))
                left.remove(shape)
            out += b"\x1b%\x00"
        if later:
            out += memory.prepare((), together)
        return bytes(out)


class Display:
    # Bytes a second it is trusted with. The line carries 960, but nothing says when the display falls behind (no
    # handshake, and the adapter's own buffer is invisible from here), so there is slack for it to catch up in.
    PACE = 480
    TEACHING = 0.115  # seconds one character of ours keeps it busy: it goes to permanent memory

    def __init__(self, path, protocol, speed):
        self.path, self.protocol, self.shown, self.level, self.memory = path, protocol, None, None, Memory()
        self.redraw, self.reteach, self.seen = time.monotonic() + 15, time.monotonic() + 3600, set()
        self.sent, self.free, self.waiting = 0, 0.0, False  # when it will have dealt with what was sent
        self.fd = os.open(path, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        try:
            fcntl.ioctl(self.fd, termios.TIOCEXCL)  # two of us on one display would undo each other
            attrs = termios.tcgetattr(self.fd)
            attrs[0] = attrs[1] = attrs[3] = 0
            attrs[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
            attrs[4] = attrs[5] = getattr(termios, "B%d" % speed)
            termios.tcsetattr(self.fd, termios.TCSANOW, attrs)
            self.write(protocol.start())
            self.free += 0.3  # a reset takes it a moment
        except Exception:
            os.close(self.fd)
            raise

    def write(self, data, taught=0):
        self.free = max(self.free, time.monotonic()) + len(data) / self.PACE + taught * self.TEACHING
        self.sent += len(data)
        deadline = time.monotonic() + 0.2  # at this pace there is always room, unless something is wrong
        while data:
            _, ready, _ = select.select([], [self.fd], [], max(0, deadline - time.monotonic()))
            if not ready:
                raise OSError(errno.ETIMEDOUT, "display stopped accepting data")
            data = data[os.write(self.fd, data):]

    def show(self, lines, level, art={}, known=""):
        """Draws, or leaves it for later when it is still busy: the newest picture then goes, not a queue of old ones."""
        self.seen.add(self.lines())
        self.waiting = time.monotonic() < self.free
        if self.waiting:
            return
        # A full redraw now and then puts right whatever a knock or a glitch did to the picture.
        if time.monotonic() >= self.redraw:
            self.redraw = time.monotonic() + 15
            self.level = None
            if time.monotonic() >= self.reteach:
                self.reteach, self.shown, self.memory = time.monotonic() + 3600, None, Memory()
            elif self.shown:  # ours stay as they are: each is a write to memory that wears out
                self.shown = [[c if c[0] == "own" else None for c in row] for row in self.shown]
            self.write(self.protocol.modes())
        if level != self.level:
            self.write(self.protocol.brightness(level))
            self.level = level
        picture = [layout(lines[row] if row < len(lines) else "", self.protocol.charset, art) for row in (0, 1)]
        together = [columns(art[c]) if c in art else GLYPHS[c] for c in known if c in art or c in GLYPHS]
        if picture != self.shown or self.memory.missing(together):
            before = self.memory.writes
            data = self.protocol.draw(self.shown, picture, self.memory, together)
            self.write(data, self.memory.writes - before)
            self.shown = picture

    def lines(self):
        """The handshake lines as they are now. Manuals of this family promise one that drops when its buffer fills up."""
        try:
            now = struct.unpack("I", fcntl.ioctl(self.fd, termios.TIOCMGET, struct.pack("I", 0)))[0]
            return "".join(name for name, bit in (("C", termios.TIOCM_CTS), ("S", termios.TIOCM_DSR), ("D", termios.TIOCM_CAR)) if now & bit) or "-"
        except OSError:
            return "?"

    def queued(self):
        """Bytes the system still holds for it. More than a few hundred means the adapter is not keeping up."""
        try:
            return struct.unpack("i", fcntl.ioctl(self.fd, termios.TIOCOUTQ, b"\0" * 4))[0]
        except OSError:
            return -1

    def close(self, clear=False):
        try:
            if clear:
                self.write(b"\x0c")
                time.sleep(0.05)
            else:
                termios.tcflush(self.fd, termios.TCOFLUSH)  # or closing waits half a minute for a stuck adapter
        except (OSError, termios.error):
            pass
        try:
            os.close(self.fd)
        except OSError:
            pass


def usb_vendor(path):
    node = os.path.realpath("/sys/class/tty/%s/device" % os.path.basename(os.path.realpath(path)))
    while len(node) > 1:
        try:
            with open(os.path.join(node, "idVendor")) as f:
                return f.read().strip().lower()
        except OSError:
            node = os.path.dirname(node)
    return ""


def find():
    """By USB port, so each display keeps its place across reboots. One path per tty."""
    seen, found = set(), []
    for path in sorted(glob.glob("/dev/serial/by-path/*")) + sorted(glob.glob("/dev/ttyUSB*")):
        real = os.path.realpath(path)
        if real not in seen and usb_vendor(path) == VENDOR:
            seen.add(real)
            found.append(path)
    return found[:2]


class Spectrum:
    """Twenty bands of whatever is playing, from the sound card's monitor. Runs only while a display shows it."""
    # A short window, so the bars show what is heard now; and they are down again before the next beat.
    RATE, SIZE, FPS, FALL = 11025, 512, 16, 45

    def __init__(self):
        self.proc, self.data, self.retry, self.peak, self.levels = None, b"", 0.0, 1.0, [0.0] * COLS
        self.next = self.drawn = self.heard = 0.0
        self.window = [0.5 - 0.5 * math.cos(2 * math.pi * i / (self.SIZE - 1)) for i in range(self.SIZE)]
        edges = [50 * 100 ** (i / COLS) * self.SIZE / self.RATE for i in range(COLS + 1)]
        # Treble carries less energy, so it gets a lift.
        self.bands = [(int(lo + 0.5), max(int(lo + 0.5) + 1, int(hi + 0.5)), (i + 2) ** 0.5)
                      for i, (lo, hi) in enumerate(zip(edges, edges[1:]))]

    @staticmethod
    def fft(x):
        if len(x) == 1:
            return x
        even, odd = Spectrum.fft(x[::2]), Spectrum.fft(x[1::2])
        turned = list(map(operator.mul, TURNS[len(x)], odd))
        return list(map(operator.add, even, turned)) + list(map(operator.sub, even, turned))

    def run(self, wanted):
        if self.proc and self.proc.poll() is not None:
            self.proc, self.retry = None, time.monotonic() + 5
        if wanted and not self.proc and time.monotonic() >= self.retry:
            try:
                self.proc = subprocess.Popen(
                    ["parec", "--device=@DEFAULT_MONITOR@", "--rate=%d" % self.RATE, "--channels=1", "--format=s16le",
                     "--latency-msec=15",
                     # Outputs only. Without it, a name the sound server cannot place falls back to the microphone.
                     "--property=stream.capture.sink=true"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
                os.set_blocking(self.proc.stdout.fileno(), False)
            except OSError:
                self.retry = time.monotonic() + 30
        elif not wanted and self.proc:
            self.stop()

    def stop(self):
        if self.proc:
            # It has nothing to save, and waiting for it to leave by itself once froze both displays for good.
            self.proc.kill()
            self.proc.stdout.close()
            threading.Thread(target=self.proc.wait, daemon=True).start()
        self.proc, self.data, self.levels = None, b"", [0.0] * COLS

    def feed(self):
        try:
            new, now = self.proc.stdout.read() or b"", time.monotonic()
            if new:
                self.heard = now
            elif now - self.heard > 0.3:
                self.data = b""  # it went quiet without saying so; do not leave the last bars standing
            self.data = (self.data + new)[-2 * self.SIZE:]
        except OSError:
            pass

    def rows(self):
        """Fourteen dots high over both lines; bars jump up and sink back."""
        count = len(self.data) // 2
        wave = struct.unpack("<%dh" % count, self.data[:2 * count])
        if count < self.SIZE:
            wave = (0,) * (self.SIZE - count) + wave
        bins = list(map(abs, self.fft(list(map(operator.mul, wave, self.window)))))
        found = [max(bins[lo:hi]) * gain for lo, hi, gain in self.bands]
        # Follow the volume, but do not blow silence up into noise.
        now = time.monotonic()
        passed, self.drawn = min(0.5, now - self.drawn), now
        self.peak = max(max(found), self.peak * 0.86 ** passed, 20000.0)
        for i, value in enumerate(found):
            db = 20 * math.log10(max(value, 1.0) / self.peak)
            self.levels[i] = max(14 * (1 + db / 36), self.levels[i] - self.FALL * passed, 0.0)
        heights = [min(14, int(level + 0.5)) for level in self.levels]
        return ["".join(LEVELS[max(0, h - 7)] for h in heights), "".join(LEVELS[min(7, h)] for h in heights)]


TURNS = {n: [cmath.exp(-2j * math.pi * k / n) for k in range(n // 2)] for n in (2 ** i for i in range(1, 10))}
LEVELS = " ▁▁▄▄▆▆█"


class Agents:
    """What the coding agents in herdr are up to. Asks its local socket; only ever reads."""

    def __init__(self):
        self.seen, self.asking = {}, {}

    @staticmethod
    def sockets():
        base = os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "herdr")
        return [os.path.join(base, "herdr.sock")] + sorted(glob.glob(os.path.join(base, "sessions", "*", "herdr.sock")))[:8]

    @staticmethod
    def ask(path, method, params):
        """One request a connection, one JSON line back. None when herdr is not running."""
        data, deadline = b"", time.monotonic() + 0.5
        try:
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(0.5)
                s.connect(path)
                s.sendall((json.dumps({"id": "vfd", "method": method, "params": params}) + "\n").encode())
                while not data.endswith(b"\n") and len(data) < 4000000 and time.monotonic() < deadline:
                    chunk = s.recv(65536)
                    if not chunk:
                        break
                    data += chunk
            return json.loads(data).get("result")
        except (OSError, ValueError, AttributeError):
            return None

    @staticmethod
    def question(screen):
        """The question at the bottom of an agent's terminal, or what it wants permission for."""
        lines = [re.sub(r"^[\s│┃|❯>]+|[\s│┃|]+$", "", l) for l in str(screen).split("\n")][-60:]
        at = next((i for i in range(len(lines) - 1, -1, -1) if lines[i].endswith("?")), None)
        if at is None:
            return ""
        if not re.match(r"(?i)(do you want|would you like|allow|proceed|continue|are you sure)", lines[at]):
            return lines[at][:160]
        above = []
        for line in reversed(lines[max(0, at - 14):at]):
            if re.match(r"[─━═╌╭┌▔-]{3}", line):
                break
            if line:
                above.insert(0, line)
        return ": ".join(above[:2])[:160] or lines[at][:160]

    def read(self):
        found, keys = [], set()
        for path in self.sockets():
            result = self.ask(path, "agent.list", {}) if os.path.exists(path) else None
            for a in (result or {}).get("agents") or []:
                state, pane = a.get("agent_status"), a.get("pane_id")
                if state not in ("working", "blocked", "done", "idle") or not pane:
                    continue
                key = path + pane
                keys.add(key)
                mark = (state, a.get("state_change_seq"))
                if self.seen.get(key, (None,))[0] != mark:
                    self.seen[key] = (mark, int(time.time()))
                    self.asking.pop(key, None)
                if state == "blocked" and not self.asking.get(key):
                    screen = self.ask(path, "agent.read", {"target": pane, "source": "visible"})
                    self.asking[key] = self.question(((screen or {}).get("read") or {}).get("text") or "")
                folder = os.path.basename(str(a.get("foreground_cwd") or a.get("cwd") or "").rstrip("/"))
                kind = str(a.get("display_agent") or a.get("agent") or "agent")
                found.append({"key": key, "name": str(a.get("name") or folder or kind)[:40], "kind": kind[:20], "state": state,
                              "since": self.seen[key][1], "asks": self.asking.get(key, "") if state == "blocked" else ""})
        self.seen = {k: v for k, v in self.seen.items() if k in keys}
        return found[:32]


def regularly(seconds, work):
    """On a thread of its own: nvidia-smi can take its time, and the bars must not wait for it."""
    def loop():
        while True:
            work()
            time.sleep(seconds)
    threading.Thread(target=loop, daemon=True).start()


class Stats:
    def __init__(self):
        self.last = None
        self.nvidia = True

    @staticmethod
    def temperature():
        best = None
        for name in glob.glob("/sys/class/hwmon/hwmon*/name"):
            try:
                with open(name) as f:
                    if f.read().strip() not in ("k10temp", "coretemp", "zenpower"):
                        continue
                with open(os.path.join(os.path.dirname(name), "temp1_input")) as f:
                    best = int(f.read()) / 1000
            except (OSError, ValueError):
                pass
        return best

    def gpu(self):
        for path in glob.glob("/sys/class/drm/card*/device/gpu_busy_percent"):
            try:
                with open(path) as f:
                    return float(f.read())
            except (OSError, ValueError):
                pass
        if self.nvidia:
            try:
                out = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"],
                                     capture_output=True, text=True, timeout=2)
                return float(out.stdout.split("\n")[0])
            except FileNotFoundError:
                self.nvidia = False
            except (OSError, ValueError, subprocess.TimeoutExpired):
                pass
        return None

    def read(self):
        cpu = ram = None
        try:
            with open("/proc/stat") as f:
                n = [int(x) for x in f.readline().split()[1:9]]
            now = (sum(n), n[3] + n[4])
            if self.last and now[0] > self.last[0]:
                cpu = 100 * (1 - (now[1] - self.last[1]) / (now[0] - self.last[0]))
            self.last = now
            with open("/proc/meminfo") as f:
                mem = {l.split(":")[0]: int(l.split()[1]) for l in f}
            ram = 100 * (1 - mem["MemAvailable"] / mem["MemTotal"])
        except (OSError, ValueError, KeyError, IndexError):
            pass
        return {"cpu": cpu, "ram": ram, "temp": self.temperature(), "gpu": self.gpu()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--devices", default="", help="comma separated paths; empty finds PL-2303 adapters")
    ap.add_argument("--protocol", default="epson", choices=["epson", "cd5220"])
    ap.add_argument("--encoding", default="auto", choices=["auto", "ascii"])
    ap.add_argument("--speed", type=int, default=9600, choices=[9600, 19200])
    args = ap.parse_args()
    wanted = [p.strip() for p in args.devices.split(",") if p.strip()][:2]
    protocol = Protocol(args.protocol, args.encoding)
    displays, errors, frame, pending = {}, {}, None, b""
    spectrum, bars, stats, agents, last_agents = Spectrum(), ["", ""], Stats(), Agents(), None
    next_scan, retry = 0.0, {}
    last_status = None
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    def paint():
        if not frame:
            return
        screens, level = frame.get("screens") or [], frame.get("brightness", 3)
        for index, path in enumerate(order):
            display = displays.get(path)
            if display is None:
                continue
            try:
                lines = screens[index] if index < len(screens) else ["", ""]
                display.show(bars if lines == "spectrum" else lines, level, frame.get("art") or {},
                             (frame.get("sets") or [""] * len(order))[index] if index < 2 else "")
            except (OSError, termios.error) as e:
                errors[path] = os.strerror(e.errno) if getattr(e, "errno", None) else str(e)
                display.close()
                del displays[path]
                retry[path] = time.monotonic() + 5

    def look():
        nonlocal last_agents
        found = agents.read()
        if found != last_agents:
            last_agents = found
            say(type="agents", agents=found)

    regularly(2, lambda: say(type="stats", **stats.read()))
    regularly(1, look)
    order = []
    try:
        while True:
            now = time.monotonic()
            if now >= next_scan:
                next_scan = now + 2
                # Should this loop ever stop coming round, say where, and leave: the plugin starts a new one.
                faulthandler.dump_traceback_later(10, exit=True)
                order = wanted or find()
                for path in [p for p in displays if p not in order or not os.path.exists(p)]:
                    displays.pop(path).close()
                for path in order:
                    if path in displays or now < retry.get(path, 0):
                        continue
                    try:
                        displays[path] = Display(path, protocol, args.speed)
                        errors.pop(path, None)
                    except (OSError, termios.error) as e:
                        code = e.errno if isinstance(e, OSError) else None
                        errors[path] = "permission" if code == errno.EACCES else "missing" if code == errno.ENOENT else str(e)
                paint()
                # For `omarchy-shell corrreia.vfd status`: where a delay would be hiding.
                loud = max(map(abs, struct.unpack("<%dh" % (len(spectrum.data) // 2), spectrum.data[:len(spectrum.data) // 2 * 2])), default=0)
                say(type="health", sent=[displays[p].sent if p in displays else -1 for p in order],
                    queued=[displays[p].queued() if p in displays else -1 for p in order],
                    lines=[sorted(displays[p].seen) if p in displays else [] for p in order], pace=[displays[p].PACE if p in displays else 0 for p in order],
                    listening=spectrum.proc is not None, loudness=loud, quiet=round(now - spectrum.heard, 1) if spectrum.proc else None)
            status = [{"path": p, "ok": p in displays, "error": errors.get(p, "")} for p in order]
            if status != last_status:
                last_status = status
                say(type="status", displays=status)
            listening = bool(frame) and "spectrum" in (frame.get("screens") or [])
            spectrum.run(listening)
            # Worked out only once the display can take it, so that it never gets a picture that has been lying about.
            ready_at = min([d.free for p, d in displays.items() if frame and p in order
                            and order.index(p) < len(frame.get("screens") or []) and frame["screens"][order.index(p)] == "spectrum"] or [0.0])
            if listening and now >= max(spectrum.next, ready_at):
                spectrum.next = now + 1 / spectrum.FPS
                if spectrum.proc:
                    spectrum.feed()
                    bars = spectrum.rows()
                else:
                    bars = [" " * COLS, "▁" * COLS]
                say(type="bars", rows=bars)
                paint()
            if any(d.waiting and time.monotonic() >= d.free for d in displays.values()):
                paint()
            due = [next_scan] + ([max(spectrum.next, ready_at)] if listening else []) \
                + [d.free for d in displays.values() if d.waiting]
            wait = max(0.0, min(due) - time.monotonic())
            ready, _, _ = select.select([0], [], [], wait)
            if ready:
                chunk = os.read(0, 65536)
                if not chunk:
                    break
                pending += chunk
                *lines, pending = pending.split(b"\n")
                for line in lines[-1:]:  # only the newest frame matters
                    try:
                        value = json.loads(line)
                        if isinstance(value, dict):
                            frame = value
                    except ValueError:
                        pass
                paint()
    finally:
        faulthandler.dump_traceback_later(3, exit=True)
        spectrum.stop()
        for display in displays.values():
            display.close(clear=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
