"""Run: python3 test/games.py   A made-up home, processes and matches; the real games.py."""
import json, os, socket, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import games as G

home = tempfile.mkdtemp()
G.HOME, G.PROC = home, home + "/proc"
steam = home + "/.local/share/Steam"
def put(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w").write(text)
def process(pid, *args, pages=10):
    put("%s/proc/%d/cmdline" % (home, pid), "\0".join(args) + "\0"); put("%s/proc/%d/statm" % (home, pid), "1 %d 1" % pages)
    put("%s/proc/%d/stat" % (home, pid), "%d (a b) c) S " % pid + " ".join(["0"] * 18 + ["5000"] + ["0"] * 9))
def gone(pid):
    for f in os.listdir("%s/proc/%d" % (home, pid)): os.remove("%s/proc/%d/%s" % (home, pid, f))
put(home + "/proc/stat", "cpu 1\nbtime 1000\n")
second = home + "/games disk"
put(steam + "/steamapps/libraryfolders.vdf", '"libraryfolders" { "0" { "path" "%s" } "1" { "path" "%s" } }' % (steam, second))
put(second + "/steamapps/appmanifest_730.acf", '"AppState" { "appid" "730" "name" "Counter-Strike 2" }')
os.makedirs(second + "/steamapps/common/Counter-Strike Global Offensive/game/csgo/cfg")
dota = second + "/steamapps/common/dota 2 beta/game/dota/cfg"; os.makedirs(dota)
for app, name in (("570", "Dota 2"), ("236390", "War Thunder"), ("1551360", "Forza Horizon 5")): put(second + "/steamapps/appmanifest_%s.acf" % app, '"AppState" { "appid" "%s" "name" "%s" }' % (app, name))
ini = second + "/steamapps/common/rocketleague/TAGame/Config/DefaultStatsAPI.ini"
mine = os.path.dirname(ini) + "/TAStatsAPI.ini"
TEXT = "[TAGame.MatchStatsExporter_TA]\r\nPort=49123\r\nPacketSendRate=0\r\n; keep me \u00e7\r\n"
os.makedirs(os.path.dirname(ini)); open(ini, "wb").write(TEXT.encode()); open(mine, "wb").write(TEXT.encode("utf-16"))
both = lambda: [open(f, "rb").read() for f in (ini, mine)]

# which game
assert G.running() is None
process(10, "/usr/bin/bash"); process(11, "C:\\windows\\system32\\services.exe"); process(12, "Z:\\g\\UnityCrashHandler64.exe", pages=999)
assert G.running() is None
process(20, "Z:\\g\\Hades2.exe", "--token=secret", pages=50); assert G.running()["name"] == "Hades2" and "secret" not in json.dumps(G.running())
process(30, "/usr/lib/jvm/bin/java", "-cp", "net/minecraft/client.jar", "--accessToken", "secret"); assert G.running()["name"] == "Minecraft" and "secret" not in json.dumps(G.running())
process(40, "/home/x/reaper", "SteamLaunch", "AppId=730", "--", "cs2"); found = G.running()
assert found == {"id": "730", "name": "Counter-Strike 2", "since": 1000 + 5000 // os.sysconf("SC_CLK_TCK")}, found

# on and off again leaves everything as it was
before = both()
ALL = ("cs2", "rocket", "dota", "thunder", "forza"); assert G.connected() == dict.fromkeys(ALL, False)
G.connect(True); assert G.connected() == dict.fromkeys(ALL, True); key = G.token(); G.connect(True); assert G.token() == key and len(key) == 32
assert "=4\r\n; keep me" in both()[1].decode("utf-16") and both()[0].count(b"\r\n") == before[0].count(b"\r\n")
G.connect(False); assert G.connected() == dict.fromkeys(ALL, False) and both() == before and os.listdir(dota) == [] and not os.path.exists(home + "/.local/state/omarchy-vfd")
G.connect(False); os.makedirs(dota + "/gamestate_integration"); G.connect(True); put(dota + "/gamestate_integration/other.cfg", "x"); G.connect(False); assert os.listdir(dota + "/gamestate_integration") == ["other.cfg"]
G.connect(True); key = G.token()

# the real thing, end to end
code = "import sys; sys.path.insert(0, %r); import games as G; G.HOME, G.PROC = %r, %r; G.main()" % (os.path.dirname(os.path.dirname(os.path.abspath(__file__))), home, home + "/proc")
p = subprocess.Popen([sys.executable, "-c", code], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
seen = []
threading.Thread(target=lambda: [seen.append(json.loads(l)) for l in p.stdout], daemon=True).start()
def until(what, seconds=8):
    end = time.time() + seconds
    while time.time() < end:
        if seen and what(seen[-1]): return seen[-1]["game"]
        time.sleep(.02)
    raise AssertionError(seen[-1:])
def post(token, **body):
    data = json.dumps(dict(body, auth={"token": token})).encode()
    try: return urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:%d" % G.PORT, data), timeout=2).status
    except urllib.error.HTTPError as e: return e.code
match = lambda s: (s["game"] or {}).get("match")
until(lambda s: s["game"] and s["game"]["id"] == "730"); time.sleep(.5)
def cs(me="1", hp=87, **turn):
    return dict(provider={"steamid": "1"}, map={"name": "de_mirage", "phase": "live", "team_ct": {"score": 7}, "team_t": {"score": 5}}, round=dict({"phase": "live"}, **turn),
      player={"steamid": me, "team": "CT", "activity": "playing", "state": {"health": hp, "armor": 50, "money": 4750, "round_kills": 2, "round_killhs": 1},
        "match_stats": {"kills": 12, "assists": 3, "deaths": 8}, "weapons": {"weapon_0": {"state": "holstered"}, "weapon_1": {"ammo_clip": 30, "ammo_reserve": 90, "state": "active"}}})
assert post("wrong", **cs()) == 403; assert not match(seen[-1])
assert post(key, **cs()) == 200; m = until(match)["match"]
assert (m["health"], m["clip"], m["reserve"], m["kills"], m["ct"], m["t"], m["team"]) == (87, 30, 90, 12, 7, 5, "CT"), m
post(key, **cs(me="2", hp=100, bomb="planted")); m = until(lambda s: match(s) and match(s)["bomb"])["match"]; assert m["health"] == 0 and m["kills"] == 12, "watching someone else is not us"
for odd in ({}, {"map": None}, {"map": [], "player": 3}, {"map": {"name": None}, "player": {"state": None, "weapons": {"a": None}}}): assert post(key, **odd) == 200
post(key, provider={"steamid": "1"}, player={"activity": "menu"}); until(lambda s: s["game"] and not match(s))

# Rocket League: pieces cut anywhere, even inside a letter
gone(40); gone(20); gone(30); process(50, "Z:\\rl\\RocketLeague.exe", pages=500)
put(steam + "/config/loginusers.vdf", '"users" { "76561190000000001" { "AccountName" "x" } }')
server = socket.create_server(("127.0.0.1", 49123)); server.settimeout(15); link, _ = server.accept()
def rl(event, data): return json.dumps({"Event": event, "Data": json.dumps(data, ensure_ascii=False)}, ensure_ascii=False).encode()
state = {"Players": [{"Name": "Jo\u00e3o", "PrimaryId": "Steam|76561190000000001|0", "TeamNum": 1, "Goals": 1, "Assists": 0, "Saves": 2, "Shots": 3, "Score": 340}],
         "Game": {"Teams": [{"TeamNum": 0, "Score": 1}, {"TeamNum": 1, "Score": 2}], "TimeSeconds": 192, "bOvertime": False}}
stream = rl("UpdateState", state) + rl("GoalScored", {"Scorer": {"Name": "Jo\u00e3o"}, "GoalSpeed": 87.4})
for i in range(0, len(stream), 7): link.sendall(stream[i:i + 7]); time.sleep(.002)
m = until(lambda s: match(s) and match(s).get("goal"), 12)["match"]
assert (m["blue"], m["orange"], m["clock"], m["goals"], m["team"], m["scorer"]) == (1, 2, 192, 1, 1, "Jo\u00e3o"), m
link.sendall(rl("MatchDestroyed", {})); until(lambda s: s["game"] and not match(s))
gone(50); until(lambda s: s["game"] is None)

# Dota 2
process(60, "/home/x/reaper", "SteamLaunch", "AppId=570", "--", "dota2"); until(lambda s: s["game"] and s["game"]["id"] == "570"); time.sleep(.5)
def dt(**me): return dict(map={"clock_time": 754, "game_state": "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS", "radiant_score": 14, "dire_score": 9, "win_team": "none"},
    player=dict({"activity": "playing", "team_name": "radiant", "kills": 5, "deaths": 1, "assists": 7, "gold": 1830, "kill_streak": 3}, **me), hero={"level": 12, "alive": False, "respawn_seconds": 21, "health_percent": 0})
assert post("wrong", **dt()) == 403 and post(key, **dt()) == 200; m = until(match)["match"]
assert (m["game"], m["radiant"], m["kills"], m["respawn"], m["alive"], m["state"]) == ("dota", 14, 5, 21, False, "game_in_progress"), m
assert post(key, map=dt()["map"], player={"team2": {"player0": {"kills": 9}}}) == 200; until(lambda s: match(s) and "kills" not in match(s))
for odd in ({}, {"map": 3, "player": []}, {"map": {"game_state": None}, "hero": None}): assert post(key, **odd) == 200
until(lambda s: s["game"] and not match(s)); gone(60)

# War Thunder: its page, played by us
import http.server
PAGE = {"/state": {"valid": True, "H, m": 4936, "IAS, km/h": 185, "Vy, m/s": 3.2, "Mfuel, kg": 750, "Mfuel0, kg": 1000}, "/indicators": {"valid": True, "type": "so_4050_vautour", "speed": 51.4}}
class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self): self.send_response(200); self.end_headers(); self.wfile.write(json.dumps(PAGE[self.path]).encode())
    def log_message(self, *a): pass
page = http.server.ThreadingHTTPServer(("127.0.0.1", 8111), Page); threading.Thread(target=page.serve_forever, daemon=True).start()
process(70, "/home/x/WarThunder/linux64/aces"); m = until(match)["match"]; assert (m["kind"], m["speed"], m["height"], m["climb"], m["fuel"]) == ("air", 185, 4936, 3, 75), m
PAGE["/state"] = {"valid": False}; PAGE["/indicators"] = {"valid": True, "army": "tank", "type": "tankModels/us_m4a1", "speed": -12.6, "crew_current": 4, "crew_total": 5}
m = until(lambda s: match(s) and match(s)["kind"] == "ground")["match"]; assert (m["speed"], m["crew"], m["crews"], m["name"]) == (12, 4, 5, "US M4A1"), m
PAGE["/indicators"] = {"valid": False}; until(lambda s: s["game"] and not match(s)); page.shutdown(); page.server_close(); gone(70)

# Forza Horizon
import struct
def fh(on=1, size=324, **v):
    b = bytearray(size); struct.pack_into("<i", b, 0, on); struct.pack_into("<fff", b, 8, 8000, 900, 6000)
    if size == 324: struct.pack_into("<f", b, 256, 50.0); struct.pack_into("<ff", b, 296, 71.23, 71.23); struct.pack_into("<fHB", b, 308, 83.5, 2, 3); b[319] = 4
    return bytes(b)
process(80, "/home/x/reaper", "SteamLaunch", "AppId=1551360", "--", "x"); until(lambda s: s["game"] and s["game"]["id"] == "1551360"); time.sleep(.5)
udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); udp.sendto(fh(), ("127.0.0.1", G.FORZA_PORT)); m = until(match)["match"]
assert (m["speed"], m["revs"], m["gear"], m["place"], m["lap"], m["clock"], m["last"]) == (180, .75, 4, 3, 2, 83, 71.2), m
assert G.forza(b"") is G.forza(fh(size=311)) is G.forza(bytes(b"\xff" * 324)) is None; time.sleep(.3); udp.sendto(fh(on=0), ("127.0.0.1", G.FORZA_PORT)); until(lambda s: s["game"] and not match(s))
gone(80); until(lambda s: s["game"] is None)
p.stdin.close(); p.wait(5); print("ok games")
