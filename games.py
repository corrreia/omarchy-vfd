#!/usr/bin/env python3
"""Which game is running, and how it is going. Standard library only.

stdout               one JSON object a line, whenever something changed
stdin                nothing; it leaves when that closes
--connect, --disconnect   switch on, or off again, what the games themselves offer for this

It never looks inside a game. Counter-Strike 2 posts to us (Valve's Game State Integration) and Rocket League lets us
listen (Psyonix's Stats API), both on this computer alone and both only once their own settings files ask for it.
Dota 2 posts like Counter-Strike. War Thunder has a page of its own on this computer, the one behind "open map in
browser", and Forza Horizon sends its dials wherever its settings say; those two need no file, so ON remembers the switch.
Any other game just gets its name and how long it has been running.
"""
import codecs, glob, http.client, http.server, json, os, re, secrets, select, socket, struct, sys, threading, time

HOME = os.path.expanduser("~")
PROC = "/proc"
CS2, ROCKET, DOTA, THUNDER = "730", "252950", "570", "236390"
PORT = 47730          # Counter-Strike 2 and Dota 2 post here
FORZA_PORT = 47731    # to be typed into Forza Horizon's own settings
THUNDER_PORT = 8111   # War Thunder's
FORZA = re.compile(r"(?i)^forza horizon [456]\b")
ON = ".local/state/omarchy-vfd/games"
CFG = "gamestate_integration_omarchy_vfd.cfg"
RATE = 4  # Rocket League updates a second; the displays change no faster
HELPERS = re.compile(r"(?i)crash|launcher|helper|service|setup|install|redist|unins|webview|overlay|anticheat|battleye|"
                     r"^(steam|explorer|cmd|conhost|start|wine\w*|plugplay|rpcss|svchost|tabtip|xalia|epicgames\w*|eos\w*|eadesktop|battle\.net|agent)\.exe$")


def read(path, limit=400000):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read(limit)
    except OSError:
        return ""


# ---------------------------------------------------------------- where things are installed
def libraries():
    found = []
    for root in (HOME + "/.local/share/Steam", HOME + "/.steam/steam", HOME + "/.var/app/com.valvesoftware.Steam/.local/share/Steam"):
        for path in [root] + re.findall(r'"path"\s+"([^"]+)"', read(root + "/steamapps/libraryfolders.vdf")):
            apps = os.path.realpath(path) + "/steamapps"
            if os.path.isdir(apps) and apps not in found:
                found.append(apps)
    return found


def steam_name(app):
    for apps in libraries():
        name = re.search(r'"name"\s+"([^"]+)"', read("%s/appmanifest_%s.acf" % (apps, app)))
        if name:
            return name.group(1)
    return ""


def cs2_folders():
    return [p for a in libraries() for p in [a + "/common/Counter-Strike Global Offensive/game/csgo/cfg"] if os.path.isdir(p)]


def dota_folders():
    return [p for a in libraries() for p in [a + "/common/dota 2 beta/game/dota/cfg"] if os.path.isdir(p)]


def posting():
    """Where each game that posts to us looks for the file asking it to, and what it is asked for."""
    counter = ("provider", "map", "round", "player_id", "player_state", "player_weapons", "player_match_stats")
    return [(CS2, folder + "/" + CFG, counter) for folder in cs2_folders()] \
        + [(DOTA, folder + "/gamestate_integration/" + CFG, ("provider", "map", "player", "hero")) for folder in dota_folders()]


def switched_on():
    return os.path.exists(os.path.join(HOME, ON))


def rocket_files():
    """Its settings files: the one it reads at launch, and the template that one is made from."""
    roots, prefixes = [a + "/common/rocketleague" for a in libraries()], [a + "/compatdata/%s/pfx" % ROCKET for a in libraries()]
    for heroic in (HOME + "/.config/heroic", HOME + "/.var/app/com.heroicgameslauncher.hgl/config/heroic"):
        try:
            for app, game in json.loads(read(heroic + "/legendaryConfig/legendary/installed.json") or "{}").items():
                if "rocket league" in str(game.get("title", "")).lower():
                    roots.append(str(game.get("install_path", "")))
                    prefix = json.loads(read(heroic + "/GamesConfig/%s.json" % app) or "{}").get(app, {}).get("winePrefix")
                    prefixes += [prefix, prefix + "/pfx"] if prefix else []
        except (ValueError, AttributeError):
            pass
    files = []
    for root in roots:
        folder = root + "/TAGame/Config"
        if os.path.isdir(folder):
            mine = [p for p in (folder + "/TAStatsAPI.ini", folder + "/DefaultStatsAPI.ini") if os.path.exists(p)]
            files += mine or [folder + "/DefaultStatsAPI.ini"]
    for prefix in prefixes:
        files += glob.glob(glob.escape(prefix) + "/drive_c/users/*/Documents/My Games/Rocket League/TAGame/Config/TAStatsAPI.ini")
    return files


def read_ini(path):
    """(text, encoding), so that it can go back exactly as it came: Windows line ends, and UTF-16 as older engines write."""
    try:
        with open(path, "rb") as f:
            raw = f.read(400000)
    except OSError:
        return "", "utf-8"
    for encoding in ("utf-16",) if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8", "latin-1"):
        try:
            return raw.decode(encoding), encoding
        except UnicodeDecodeError:
            pass
    return "", ""


def setting(text, key, default):
    found = re.search(r"(?im)^\s*%s\s*=\s*([\d.]+)" % key, text)
    return float(found.group(1)) if found else default


def token(game=None):
    for app, path, _ in posting():
        found = game in (None, app) and re.search(r'"token"\s+"([^"]+)"', read(path))
        if found:
            return found.group(1)
    return ""


def installed():
    return [m for a in libraries() for f in glob.glob(glob.escape(a) + "/appmanifest_*.acf") for m in re.findall(r'"name"\s+"([^"]+)"', read(f))]


def connected():
    """None when there is no such game here."""
    rocket, names = rocket_files(), installed()
    return {"cs2": bool(token(CS2)) if cs2_folders() else None,
            "dota": bool(token(DOTA)) if dota_folders() else None,
            "thunder": switched_on() if "War Thunder" in names else None,
            "forza": switched_on() if any(FORZA.match(n) for n in names) else None,
            "rocket": all(setting(read_ini(f)[0], "PacketSendRate", 0) > 0 for f in rocket) if rocket else None}


def connect(on):
    key = token() or secrets.token_hex(16)  # before the file is opened, which empties it
    mark = os.path.join(HOME, ON)
    if on:
        os.makedirs(os.path.dirname(mark), exist_ok=True)
        open(mark, "w").close()
    elif os.path.exists(mark):
        os.remove(mark)
        os.rmdir(os.path.dirname(mark))
    for app, path, parts in posting():
        if on:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write('"omarchy-vfd"\n{\n  "uri" "http://127.0.0.1:%d"\n  "timeout" "1.0"\n  "buffer" "0.1"\n  "throttle" "0.25"\n'
                        '  "heartbeat" "5.0"\n  "auth"\n  {\n    "token" "%s"\n  }\n  "data"\n  {\n%s  }\n}\n' % (PORT, key,
                        "".join('    "%s" "1"\n' % k for k in parts)))
        elif os.path.exists(path):
            os.remove(path)
            if app == DOTA and not os.listdir(os.path.dirname(path)):
                os.rmdir(os.path.dirname(path))
    for path in rocket_files():
        text, encoding = read_ini(path)
        if not encoding:
            continue  # not something we understand; leave it be
        now = setting(text, "PacketSendRate", 0)
        if on and now > 0 or not on and now != RATE:
            continue  # someone else's setting stays as it is
        line = "PacketSendRate=%d" % (RATE if on else 0)
        if re.search(r"(?im)^\s*PacketSendRate\s*=", text):
            text = re.sub(r"(?im)^\s*PacketSendRate\s*=[^\r\n]*", line, text)
        elif "[TAGame.MatchStatsExporter_TA]" in text:
            text = text.replace("[TAGame.MatchStatsExporter_TA]", "[TAGame.MatchStatsExporter_TA]\n" + line, 1)
        else:
            text = text.rstrip("\n") + ("\n\n" if text.strip() else "") + "[TAGame.MatchStatsExporter_TA]\nPort=49123\n" + line + "\n"
        with open(path, "wb") as f:
            f.write(text.encode(encoding))


# ---------------------------------------------------------------- what is running
def started(pid):
    try:
        ticks = int(read("%s/%s/stat" % (PROC, pid)).rpartition(")")[2].split()[19])
        boot = int(re.search(r"(?m)^btime (\d+)", read(PROC + "/stat")).group(1))
        return boot + ticks // os.sysconf("SC_CLK_TCK")
    except (IndexError, ValueError, AttributeError):
        return int(time.time())


def running():
    """{id, name, since} of the game, or None. Only names and ids are taken from command lines, never the rest:
    some launchers put sign-in tokens there."""
    others = []
    for pid in os.listdir(PROC):
        if not pid.isdigit():
            continue
        try:
            with open("%s/%s/cmdline" % (PROC, pid), "rb") as f:
                args = f.read(60000).decode("utf-8", "replace").split("\0")
        except OSError:
            continue
        if "SteamLaunch" in args[:4]:  # Steam's own wrapper, there for as long as the game is
            app = next((a[6:] for a in args[:6] if a.startswith("AppId=")), "")
            if app.isdigit() and app != "0":
                return {"id": app, "name": steam_name(app) or "Steam", "since": started(pid)}
        first, exe = args[0], args[0].replace("\\", "/").rpartition("/")[2]
        if exe == "aces" and "warthunder" in first.lower().replace(" ", ""):  # its own launcher, without Steam
            return {"id": THUNDER, "name": "War Thunder", "since": started(pid)}
        if exe in ("java", "javaw") and any("minecraft" in a.lower() for a in args):
            others.append((10 ** 12, "minecraft", "Minecraft", pid))
        elif exe == "retroarch":
            others.append((10 ** 12, "retroarch", "RetroArch", pid))
        elif re.match(r"(?i)[a-z]:\\", first) and exe.lower().endswith(".exe") and "\\windows\\" not in first.lower() and not HELPERS.search(exe):
            size = read("%s/%s/statm" % (PROC, pid)).split()
            rocket = exe.lower() == "rocketleague.exe"
            others.append((int(size[1]) if len(size) > 1 else 0, ROCKET if rocket else exe[:-4], "Rocket League" if rocket else exe[:-4], pid))
    if not others:
        return None
    _, game, name, pid = max(others)
    return {"id": game, "name": name, "since": started(pid)}


# ---------------------------------------------------------------- Counter-Strike 2
def number(value, default=0):
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else default


class Counter:
    """Turns Valve's posts into the few numbers a display has room for."""

    def __init__(self):
        self.mine = {}

    def take(self, post):
        def part(value, key):
            found = value.get(key)
            return found if isinstance(found, dict) else {}
        world, player, turn = part(post, "map"), part(post, "player"), part(post, "round")
        if not world or player.get("activity") == "menu":
            self.mine = {}
            return None
        # When dead we are shown whoever we are watching, so our own numbers are the last ones that were ours.
        me = player.get("steamid") == part(post, "provider").get("steamid")
        if me:
            state, stats = part(player, "state"), part(player, "match_stats")
            gun = next((w for w in part(player, "weapons").values() if isinstance(w, dict) and w.get("state") in ("active", "reloading")), {})
            self.mine = {"team": str(player.get("team", ""))[:2], "health": number(state.get("health")), "armor": number(state.get("armor")),
                         "money": number(state.get("money")), "roundKills": number(state.get("round_kills")), "headshots": number(state.get("round_killhs")),
                         "kills": number(stats.get("kills")), "deaths": number(stats.get("deaths")), "assists": number(stats.get("assists")),
                         "clip": number(gun.get("ammo_clip"), -1), "reserve": number(gun.get("ammo_reserve"), -1)}
        elif self.mine:
            self.mine = dict(self.mine, health=0, clip=-1)
        return dict(self.mine, game="cs2", map=str(world.get("name", ""))[:40], phase=str(world.get("phase", ""))[:20], turn=str(turn.get("phase", ""))[:20],
                    winner=str(turn.get("win_team", ""))[:2], bomb=turn.get("bomb") == "planted",
                    ct=number(part(world, "team_ct").get("score")), t=number(part(world, "team_t").get("score")))


class Dota:
    def take(self, post):
        world, player, hero = (post.get(k) if isinstance(post.get(k), dict) else {} for k in ("map", "player", "hero"))
        prefix, _, state = str(world.get("game_state", "")).lower().partition("dota_gamerules_state_")
        if prefix or not state or player.get("activity") == "menu":
            return None
        match = {"game": "dota", "state": state[:30], "clock": number(world.get("clock_time")), "radiant": number(world.get("radiant_score")),
                 "dire": number(world.get("dire_score")), "winner": str(world.get("win_team", ""))[:10], "paused": world.get("paused") is True}
        if "kills" in player:  # watching a match, the players come sorted by team instead, and none is us
            match.update(team=str(player.get("team_name", ""))[:10], kills=number(player.get("kills")), deaths=number(player.get("deaths")),
                         assists=number(player.get("assists")), gold=number(player.get("gold")), streak=number(player.get("kill_streak")),
                         level=number(hero.get("level")), health=number(hero.get("health_percent")), alive=hero.get("alive") is not False,
                         respawn=number(hero.get("respawn_seconds")))
        return match


def listen_posts(news, secret, counter):
    class Handler(http.server.BaseHTTPRequestHandler):
        timeout = 10

        def do_POST(self):
            try:
                size = int(self.headers.get("Content-Length") or 0)
                post = json.loads(self.rfile.read(size)) if 0 < size < 1000000 else {}
                # The token keeps a web page from posting made-up matches to us.
                good = isinstance(post, dict) and secrets.compare_digest(str((post.get("auth") or {}).get("token", "")).encode(), secret.encode())
            except (ValueError, AttributeError):
                good = False
            self.send_response(200 if good else 403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            if good:
                news(counter.take(post))

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def stop():
        server.shutdown()
        server.server_close()
    return stop


# ---------------------------------------------------------------- Rocket League
def steam_ids():
    return [i for a in libraries() for i in re.findall(r'"(\d{17})"\s*\{', read(os.path.dirname(a) + "/config/loginusers.vdf"))]


class Rocket:
    def __init__(self, ids):
        self.ids, self.last = ids, None

    def take(self, event, data):
        if event == "MatchDestroyed":
            self.last = None
        elif event == "UpdateState" and isinstance(data.get("Game"), dict):
            game = data["Game"]
            score = {number(t.get("TeamNum")): number(t.get("Score")) for t in game.get("Teams") or [] if isinstance(t, dict)}
            players = [p for p in data.get("Players") or [] if isinstance(p, dict)]
            target = game.get("Target") if isinstance(game.get("Target"), dict) else {}
            me = next((p for p in players if any(i in str(p.get("PrimaryId", "")) for i in self.ids)), None) \
                or next((p for p in players if target.get("Name") and p.get("Name") == target["Name"] and p.get("Shortcut") == target.get("Shortcut")), None)
            self.last = {"game": "rocket", "blue": score.get(0, 0), "orange": score.get(1, 0), "clock": number(game.get("TimeSeconds")),
                         "overtime": game.get("bOvertime") is True, "over": game.get("bHasWinner") is True, "team": number(me.get("TeamNum"), -1) if me else -1}
            if me:
                self.last.update(goals=number(me.get("Goals")), assists=number(me.get("Assists")), saves=number(me.get("Saves")),
                                 shots=number(me.get("Shots")), score=number(me.get("Score")))
        elif event == "GoalScored" and self.last and isinstance(data.get("Scorer"), dict):
            self.last = dict(self.last, scorer=str(data["Scorer"].get("Name", ""))[:30], speed=number(data.get("GoalSpeed")),
                             goal=self.last.get("goal", 0) + 1)
        return self.last


def split_stream(text):
    """(messages, what is left): Rocket League sends one object after the other with nothing in between."""
    found, decoder = [], json.JSONDecoder()
    while True:
        text = text.lstrip(" \r\n\t\0")
        if not text:
            return found, ""
        try:
            message, end = decoder.raw_decode(text)
        except ValueError:
            return found, text if text[0] == "{" and len(text) < 1000000 else ""
        found.append(message)
        text = text[end:]


# ---------------------------------------------------------------- War Thunder and Forza Horizon
def thunder(state, dials):
    """What its page tells, in the few numbers there is room for. Which ones there are depends on the vehicle."""
    if dials.get("valid") is not True:
        return None
    army, kind = str(dials.get("army", "")), re.sub(r"^.*/", "", str(dials.get("type", "")))
    match = {"game": "thunder", "name": kind.replace("_", " ").upper()[:30]}
    if state.get("valid") is True and "H, m" in state and army != "tank":
        full = number(state.get("Mfuel0, kg"))
        return dict(match, kind="air", speed=number(state.get("IAS, km/h")), height=number(state.get("H, m")), climb=number(state.get("Vy, m/s")),
                    fuel=round(100 * number(state.get("Mfuel, kg")) / full) if full > 0 else -1)
    return dict(match, kind="ground", speed=abs(number(dials.get("speed"))), crew=number(dials.get("crew_current"), -1), crews=number(dials.get("crew_total"), -1))


def listen_thunder(news):
    going = [True]

    def ask(what):
        link = http.client.HTTPConnection("127.0.0.1", THUNDER_PORT, timeout=2)
        try:
            link.request("GET", what)
            found = json.loads(link.getresponse().read(200000))
            return found if isinstance(found, dict) else {}
        finally:
            link.close()

    def loop():
        while going[0]:
            try:
                news(thunder(ask("/state"), ask("/indicators")))
                time.sleep(0.5)
            except (OSError, ValueError, http.client.HTTPException):
                news(None)
                time.sleep(3)
    threading.Thread(target=loop, daemon=True).start()
    return lambda: going.__setitem__(0, False)


def forza(packet):
    """The 324 bytes of Forza Horizon's Data Out: little-endian, and laid out as its makers document."""
    if len(packet) != 324 or struct.unpack_from("<i", packet, 0)[0] != 1:  # 0 in menus, and while paused
        return None
    most, now = struct.unpack_from("<f4xf", packet, 8)
    speed, best, last = (struct.unpack_from("<f", packet, at)[0] for at in (256, 296, 300))
    clock, lap, place = struct.unpack_from("<fHB", packet, 308)
    if not all(abs(v) < 1e6 for v in (most, now, speed, best, last, clock)):
        return None
    return {"game": "forza", "speed": round(abs(speed) * 3.6), "revs": round(20 * now / most) / 20 if most > 0 else 0, "gear": packet[319],
            "place": place, "lap": lap, "clock": int(clock), "best": round(best, 1), "last": round(last, 1)}


def listen_forza(news):
    going, link = [True], socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        link.bind(("127.0.0.1", FORZA_PORT))
    except OSError:
        link.close()
        raise
    link.settimeout(1)

    def loop():
        due = 0.0
        while going[0]:
            try:
                packet = link.recv(2048)
            except TimeoutError:
                continue
            except OSError:
                break
            if time.monotonic() >= due:  # it sends one a frame
                due = time.monotonic() + 0.25
                news(forza(packet))
        link.close()
    threading.Thread(target=loop, daemon=True).start()
    return lambda: going.__setitem__(0, False)


def listen_rocket(news, port):
    going, rocket = [True], Rocket(steam_ids())

    def loop():
        while going[0]:
            try:
                with socket.create_connection(("127.0.0.1", port), 2) as s:
                    s.settimeout(1)
                    text, decoder = "", codecs.getincrementaldecoder("utf-8")("replace")
                    while going[0]:
                        try:
                            chunk = s.recv(65536)
                        except TimeoutError:
                            continue
                        if not chunk:
                            break
                        messages, text = split_stream(text + decoder.decode(chunk))
                        for m in messages:
                            data = m.get("Data") if isinstance(m, dict) else None
                            try:
                                data = json.loads(data) if isinstance(data, str) else data
                            except ValueError:
                                continue
                            if isinstance(data, dict):
                                news(rocket.take(m.get("Event"), data))
            except OSError:
                pass
            news(None)
            time.sleep(3)
    threading.Thread(target=loop, daemon=True).start()
    return lambda: going.__setitem__(0, False)


# ---------------------------------------------------------------- the loop
def main():
    wake_r, wake_w = os.pipe()
    os.set_blocking(wake_w, False)
    match, heard, game, stop, listening = [None], [0.0], None, None, None
    links, next_look, next_links, last = {}, 0.0, 0.0, None

    def news(value):
        heard[0] = time.monotonic()
        if value != match[0]:
            match[0] = value
            try:
                os.write(wake_w, b"x")
            except BlockingIOError:
                pass

    while True:
        now = time.monotonic()
        if now >= next_links:
            next_links, links = now + 10, connected()
        if now >= next_look:
            next_look, found = now + 3, running()
            if (found or {}).get("id") != (game or {}).get("id"):
                game = found
            kind = {CS2: "cs2", ROCKET: "rocket", DOTA: "dota", THUNDER: "thunder"}.get(game["id"], "forza" if FORZA.match(game["name"]) else None) if game else None
            wanted = kind if links.get(kind) or kind == "thunder" and switched_on() else None
            if wanted != listening:
                if stop:
                    stop()
                stop, listening, match[0] = None, None, None
                try:
                    if wanted in ("cs2", "dota"):
                        stop = listen_posts(news, token(game["id"]), Counter() if wanted == "cs2" else Dota())
                    elif wanted == "thunder":
                        stop = listen_thunder(news)
                    elif wanted == "forza":
                        stop = listen_forza(news)
                    elif wanted == "rocket":
                        stop = listen_rocket(news, int(setting("\n".join(read_ini(f)[0] for f in rocket_files()), "Port", 49123)))
                    listening = wanted
                except OSError:
                    pass  # the port is taken; try again at the next look
        if match[0] and now - heard[0] > 20:
            match[0] = None
        state = {"game": dict(game, match=match[0]) if game else None, "links": links}
        if state != last:
            last = state
            try:
                print(json.dumps(state), flush=True)
            except BrokenPipeError:
                return
        ready = select.select([0, wake_r], [], [], 1)[0]
        if 0 in ready and not os.read(0, 4096):
            return
        if wake_r in ready:
            os.read(wake_r, 4096)
            time.sleep(0.1)


if __name__ == "__main__":
    try:
        if "--connect" in sys.argv or "--disconnect" in sys.argv:
            connect("--connect" in sys.argv)
        else:
            main()
    except KeyboardInterrupt:
        pass
