"""Runs bridge.py against two fake displays (ptys that understand the commands) and Vfd.js under node."""
import json, os, pty, re, subprocess, sys, time, tty, select
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)

class Fake:
    def __init__(s, cd): s.m, s.s = pty.openpty(); tty.setraw(s.s); s.path = os.ttyname(s.s); s.buf = b""; s.cd = cd; s.bright = None
    NAMES = {0: "cp437", 2: "cp850", 3: "cp860", 4: "cp863", 5: "cp865"}
    def pump(s, secs=.4):
        end = time.time() + secs
        while time.time() < end:
            if select.select([s.m], [], [], .05)[0]: s.buf += os.read(s.m, 4096)
        rows, x, y, b, i = [[" "] * 20, [" "] * 20], 0, 0, s.buf, 0
        table, own, places, s.taught = "ascii", False, [], 0
        while i < len(b):
            if b[i:i+2] == b"\x1b@": i += 2; rows = [[" "] * 20, [" "] * 20]
            elif s.cd and b[i:i+2] == b"\x1bQ": rows[b[i+2] - 65][:] = b[i+3:i+23].decode("ascii"); assert b[i+23] == 13; i += 24
            elif s.cd and b[i:i+2] == b"\x1b\x11": i += 2
            elif s.cd and b[i:i+2] == b"\x1b_": i += 3
            elif s.cd and b[i:i+2] == b"\x1b*": s.bright = b[i+2]; i += 3
            elif b[i:i+2] == b"\x1b%": own = b[i+2] == 1; i += 3
            elif b[i:i+2] == b"\x1b&":  # as seen on the real ones: nine places, filled from the first on; more is refused
                k = b[i+4] - b[i+3] + 1; assert b[i+2] == 1 and b[i+5] == 5 and 1 <= k <= 9, b[i:i+6]
                places[:k] = [(b[i+3] + n, b[i+6+5*n:i+11+5*n]) for n in range(k)]; s.taught += k; i += 6 + 5 * k
            elif b[i:i+2] == b"\x1bt": table = s.NAMES[b[i+2]]; i += 3
            elif b[i:i+2] == b"\x1f\x01": i += 2
            elif b[i:i+2] == b"\x1fC": i += 3
            elif b[i:i+2] == b"\x1fX": s.bright = b[i+2]; i += 3
            elif b[i:i+2] == b"\x1f$": x, y = b[i+2] - 1, b[i+3] - 1; i += 4
            elif b[i] == 12: rows = [[" "] * 20, [" "] * 20]; i += 1
            else:
                assert b[i] >= 32, (i, b[i:i+6]); rows[y][x] = names.get(next((d for c, d in places if c == b[i]), None), "¿") if own else b[i:i+1].decode(table); i += 1; x += 1
                if x == 20: x, y = 0, 1 - y
        return ["".join(r) for r in rows]

sys.path.insert(0, root); import bridge; names = {v: k for k, v in bridge.GLYPHS.items()}; assert len(bridge.GLYPHS) > 15 and [len(g) for g in bridge.SETS] == [2, 3, 3, 9, 7, 3, 5]

for proto in ("epson", "cd5220"):
    a, b = Fake(proto == "cd5220"), Fake(proto == "cd5220")
    p = subprocess.Popen([sys.executable, root + "/bridge.py", "--devices", a.path + "," + b.path, "--protocol", proto], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    def frame(s, n): p.stdin.write((json.dumps({"screens": s, "brightness": n}) + "\n").encode()); p.stdin.flush()
    pt = proto == "epson"
    frame([["16:04:32", "TERÇA 23 MARÇO"], ["Ação – “olá” 日", "█▌♪▀■─ ãõÃÕ Åø ▁╭"]], 4)
    want = [["16:04:32", "TERÇA 23 MARÇO"], ['Ação - "olá" ?', "█▌♪▀■─ ãõÃÕ Åø _╭"]] if pt else [["16:04:32", "TERCA 23 MARCO"], ['Acao - "ola" ?', None]]
    for fake, lines in zip((a, b), want):
        got = fake.pump(1.5)
        for g, w in zip(got, lines): assert w is None or g == w.ljust(20), (g, w)
    assert b.bright == 4
    n = len(a.buf); frame([["16:04:33", "TERÇA 23 MARÇO"], ["", ""]], 4); a.pump(); assert 0 < len(a.buf) - n <= 24, "only the changed line is sent"
    frame([["\x1b@\x0c bad", ""], ["", ""]], 1); assert a.pump()[0] == " @  bad".ljust(20), "control characters never reach the display"
    if pt:  # far more shapes than the one it remembers
        many = "".join((list(names.values()) * 2)[:40]); frame([[many[:20], many[20:]], ["", ""]], 1); assert a.pump(1.2) == [many[:20].replace("▁", "_"), many[20:].replace("▁", "_")]
        time.sleep(4)  # learning those takes it a while, and it is left alone meanwhile
        # A flood: no more is sent than the display can take in, and the newest picture is not stuck behind old ones.
        n = len(a.buf); began = time.time()
        for i in range(60): frame([[("%02d" % i) * 10, ("%02d" % (99 - i)) * 10], ["", ""]], 1); time.sleep(.02)
        a.pump(.05); spent = time.time() - began; sent = len(a.buf) - n
        assert sent <= bridge.Display.PACE * spent + 60, ("sent", sent, "in", spent)
        assert a.pump(.15) == ["59" * 10, "40" * 10], "the last one, within a fifth of a second"
    if pt:  # the redraw every so often leaves ours alone, and puts the rest right
        frame([["♪ abc", ""], ["", ""]], 1); a.pump(1); n = len(a.buf); a.pump(16); again = a.buf[n:]
        assert b"abc" in again and b"\x1b&" not in again, again
        # A set is learnt once, all together, and whatever fits together ends up staying: the third time round nothing is learnt.
        before = a.taught
        for i, line in enumerate(["╭▔╮ ╰▂╯", "══╮", "♪ ╰▂█", "╭═╮ ▂▂╯", "⏸ ╭▔╮"] * 3):
            if i == 10: before = a.taught
            frame([[line, ""], ["", ""]], 1); assert a.pump(2 if i < 10 else .5)[0].rstrip() == line, (i, line, a.pump(.5))
        assert a.taught == before, (before, a.taught)
    p.stdin.close(); p.wait(5); assert a.pump() == [" " * 20] * 2, "cleared on exit"
    out = [json.loads(l) for l in p.stdout.read().decode().splitlines()]
    assert [d["ok"] for d in next(m for m in out if m["type"] == "status")["displays"]] == [True, True]
    assert any(m["type"] == "stats" and m["ram"] for m in out)
    print("ok bridge", proto)
# A stand-in for herdr's socket: one request a connection, like the real one.
import socket, tempfile, threading
RULE = "─" * 40
SCREENS = {"w1:p2": f"some output, ok?\n{RULE}\n Bash command\n\n   npm test\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n\n Esc to cancel",
           "w1:p3": f"{RULE}\n ☐ Base de dados\n\n│ Qual queres usar, D1 ou KV? │\n\n❯ 1. D1\n  2. KV\n", "w1:p4": "nothing here"}
def fake_herdr(folder, listing):
    os.makedirs(folder + "/herdr"); s = socket.socket(socket.AF_UNIX); s.bind(folder + "/herdr/herdr.sock"); s.listen()
    def serve():
        while True:
            c, _ = s.accept(); q = json.loads(c.makefile().readline()); assert set(q) == {"id", "method", "params"}
            r = {"type": "agent_list", "agents": listing()} if q["method"] == "agent.list" else {"type": "pane_read", "read": {"text": SCREENS[q["params"]["target"]]}}
            assert q["method"] in ("agent.list", "agent.read"), "only ever reads"
            c.sendall((json.dumps({"id": q["id"], "result": r}) + "\n").encode()); c.close()
    threading.Thread(target=serve, daemon=True).start()
def agent(n, state, cwd, seq=1, **more): return {"terminal_id": "t%d" % n, "agent": "claude", "agent_status": state, "pane_id": "w1:p%d" % n, "cwd": cwd, "state_change_seq": seq, **more}
if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["XDG_CONFIG_HOME"] = tmp; watch = bridge.Agents(); assert watch.read() == []
        now = [agent(1, "working", "/w/atlas"), agent(2, "blocked", "/w/site/"), agent(3, "blocked", "/w/api"), agent(4, "blocked", "/w/x", name="revisor"), agent(5, "unknown", "/")]
        fake_herdr(tmp, lambda: now); got = watch.read()
        assert [(a["name"], a["state"], a["asks"]) for a in got] == [("atlas", "working", ""), ("site", "blocked", "Bash command: npm test"), ("api", "blocked", "Qual queres usar, D1 ou KV?"), ("revisor", "blocked", "")], got
        assert watch.read() == got, "steady while nothing changes"; print("ok agents")
    m, s = json.load(open(root + "/manifest.json"))["version"], open(root + "/Service.qml").read(); assert 'version: "%s"' % m in s, "status tells the version"

js = open(root + "/Vfd.js").read().replace(".pragma library", "") + r'''
const A=require("assert"); const ok=s=>s.forEach(l=>A.equal(l.length,20,JSON.stringify(l)));
const days=["segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado","domingo","Wednesday","Donnerstag"], months=["fevereiro","setembro","novembro","dezembro","September"];
for(const d of days)for(const m of months)ok(clock("23:59:59",d,31,m));
A.equal(clock("16:04:32","quarta-feira",23,"dezembro")[1].trim(),"QUARTA 23 DEZEMBRO");
for(let t=0;t<200;t++){ok(media({title:"A very long song title indeed",artist:"Some artist",playing:true,position:t*40,length:7800},t));ok(text(["short","a much longer line that must scroll"],t))}
ok(media({title:"x",playing:true,position:3,length:0},0));ok(system({}));ok(system({cpu:100,ram:7.4,temp:104.6,gpu:0}));
A.equal(resolve("auto",{playing:true}),"auto");A.equal(resolve("media",{}),"clock");
A.deepEqual(notification(JSON.stringify({type:"method_call",member:"Notify",interface:"org.freedesktop.Notifications",payload:{data:["Telegram",0,"","Olá\nmundo","body"]}})),["✉ TELEGRAM","Olá mundo"]);
A.equal(notification("junk"),null);
for(let h=0;h<24;h++)ok(bigclock((h<10?"0":"")+h+":"+(10+h*2),h%2));for(const v of [[],[100],[0,30,60,90,100]])ok(graph("CPU",v));for(const t of Object.values(DIGITS))for(const r of t)A.equal(r.length,3);for(let p=-.1;p<=1.1;p+=.03)for(const f of [bar,line,wave])A.equal(f(p,9,"x").length,9);for(const style of ["wave","line","bar","none",undefined])ok(media({title:"a",playing:true,position:50,length:99,style},0));
A.notEqual(wave(1,10,"a"),wave(1,10,"b"));
const W={none:"SEM AGENTES",blocked:"PRECISA",done:"pronto",idle:"parado"},L=[{name:"atlas",state:"working",since:0},{name:"atlas",state:"idle",since:0},{name:"um-nome-mesmo-muito-comprido",state:"blocked",since:0},{name:"api",state:"done",since:0}];
for(let t=0;t<40;t++){ok(agents(L,W,t,72e4));ok(agents([],W,t,0));ok(agents(L.slice(0,1),W,t,9e9));ok(needs({name:"atlas",asks:"Bash command: npm test"},"x",t))}
A.equal(agents(L,W,0,72e4)[0][0],"⚠");
const now=1.8e12,N=now/1000,WX={name:"Santa Maria da Feira do Norte",temp:-12,unit:"C",text:"Aguaceiros fracos com trovoada e granizo",code:176,low:-19,high:-12,rain:100};
const LM=[{name:"Claude",span:"5h",percent:100,resets:N+8000},{name:"OpenCode Go",span:"24h",percent:0,resets:0},{name:"Codex",span:"7d",percent:7,resets:N+5e5}];
for(let t=0;t<130;t++){ok(weather(WX,true,t));ok(limits(LM,t,now));ok(limits(LM.slice(0,1),t,now));ok(omarchy({version:"4.6.2-1",minutes:99999,disk:100},t%2,{up:"LIGADO",disk:"DISCO",updates:"HÁ ATUALIZAÇÕES"},t));ok(windowed("special:scratch","com.very.long.ApplicationName","a title that is long enough to scroll",t));ok(reminder({at:N+99999,text:"tirar o bolo do forno já"},"x","18:45",t,now))}
for(const h of [[],[{down:0,up:0}],[{down:1.2e9,up:999499},{down:12.4e6,up:300}]])ok(network(h));for(const v of [0,.5,1,1.5])for(const m of [true,false])ok(volume(v,m,{volume:"VOLUME",muted:"SEM SOM"}));
const ALL="clock,bigclock,media,spectrum,agents,system,network,reminder,limits,weather,omarchy,command".split(","),none={reminderIn:-1},slot_=()=>({mode:"",until:0});
// Runs both displays for a while: { mode: [seconds shown, times it came up] } for each.
function live(s,secs,top,bottom,allowed){const slots=[slot_(),slot_()],seen={},got=[{},{}],was=["",""];for(let t=1000;t<1000+secs;t+=.25){const m=pair(top,bottom,s);for(const n of [1,0])if(m[n]==="auto")m[n]=pick(slots[n],seen,s,allowed||ALL,m[1-n]==="auto"?slots[1-n].mode:m[1-n],"",t,10);
if(m[0]!=="off")A.notEqual(topic(m[0]),topic(m[1]),"same on both: "+m);for(const n of [0,1]){const g=got[n][m[n]]=got[n][m[n]]||[0,0];g[0]+=.25;if(m[n]!==was[n])g[1]++;was[n]=m[n]}}return got}
const calm={...none,hasWeather:true,hasLimits:true,limit:20,updates:true},music={...calm,playing:true,hasMedia:true};
let g=live(calm,3600,"clock","auto")[1];A.deepEqual(Object.keys(g).sort(),["limits","omarchy","system","weather"]);A(g.weather[1]===4&&g.limits[1]===3&&g.omarchy[1]===1,JSON.stringify(g));A(g.system[0]>3400);g=live(calm,3600,"weather","auto")[1];A(g.clock[0]>500&&g.bigclock[0]>500&&g.system[0]>1000,JSON.stringify(g));g=live(calm,900,"weather","auto",["bigclock"])[1];A.deepEqual(g,{bigclock:[900,1]});g=live(calm,900,"weather","auto",["clock"])[1];A.deepEqual(g,{clock:[900,1]});
g=live(music,3600,"clock","auto")[1];A(g.media[0]>g.spectrum[0]&&g.spectrum[0]>900&&g.weather[1]<=4&&!g.system,JSON.stringify(g));
for(const s of [none,calm,music,{...music,agentsBusy:true,down:9e6,cpu:99,rain:80,limit:90},{...music,video:true},{...calm,reminderIn:100,hasReminder:true},{...calm,reminderIn:2000,hasReminder:true}])
 for(const [a,b] of [["auto","auto"],["clock","auto"],["clock","clock"],["bigclock","clock"],["system","graph"],["clock","weather"],["media","media"],["clock,weather","auto"],["auto","system"],["auto","clock"]])live(s,400,a,b);
g=live({...calm,reminderIn:100,hasReminder:true},60,"clock","auto")[1];A.deepEqual(Object.keys(g),["reminder"]);A.deepEqual(Object.keys(live(music,300,"clock","auto",["media"])[1]),["media"]);
A.deepEqual(pair("clock","clock",none),["clock","auto"]);A.deepEqual(pair("clock","bigclock",none),["auto","bigclock"]);A.deepEqual(pair("bigclock","clock",none),["bigclock","auto"]);A.deepEqual(pair("system","graph",none),["auto","graph"]);A.deepEqual(pair("bigclock","auto",none),["bigclock","auto"]);A.deepEqual(pair("weather","bigclock",none),["auto","bigclock"]);A.deepEqual(pair("clock","weather",none),["clock","auto"]);A.deepEqual(pair("weather","clock",none),["auto","clock"]);
{const s=slot_(),n={};pick(s,n,calm,ALL,"clock","",1,10);A.equal(pick(s,n,music,ALL,"clock","media",2,10),"media");A.equal(pick(s,n,music,ALL,"clock","",20,10),"media");A.notEqual(pick(s,n,calm,ALL,"clock","",21,10),"media")}
const K=(m,w)=>mediaKind(m,w);
A.equal(K({app:"Spotify spotify",id:"/com/spotify/track/4uLU6hMCjMI75M1A2tKUQC",title:"x"}),"music");A.equal(K({app:"Spotify",id:"/com/spotify/episode/512ojhOuo1ktJprKbVcKyQ"}),"podcast");
A.equal(K({app:"Mozilla Firefox",url:"https://www.youtube.com/watch?v=1",title:"x"}),"video");A.equal(K({app:"Mozilla Firefox",url:"https://music.youtube.com/watch?v=1"}),"music");
A.equal(K({app:"Brave",title:"How to print",album:""},["How to print - YouTube - Brave"]),"video");A.equal(K({app:"Chromium",title:"Teardrop",album:"Mezzanine"},["GitHub"]),"music");A.equal(K({app:"Chromium",title:"Teardrop"},["Teardrop | YouTube Music"]),"music");A.equal(K({app:"Chromium",title:"Some clip"},[]),"video");
A.equal(K({app:"mpv",url:"file:///home/a/film.mkv"}),"video");A.equal(K({app:"mpv",url:"file:///home/a/song.flac"}),"music");A.equal(K({app:"cliamp"}),"music");
ok(media({title:"x",kind:"video",playing:true,position:3,length:9},0));
for(const length of [9223372036854.775807,Infinity,360001])for(const position of [0,11,359999,9e12,Infinity])for(let t=0;t<9;t++){const m=media({title:"x",kind:"video",playing:true,position,length,live:"EM DIRETO"},t);ok(m);A(/DIRETO/.test(m[1])&&!/\\d{5}/.test(m[1]),m[1])}
A.equal(media({title:"x",playing:true,position:11,length:9223372036854.78},0)[1],"◉ LIVE          0:11");A(/10:00:00$/.test(media({title:"x",playing:true,position:5,length:36000},0)[1]));A.equal(media({title:"x",kind:"video",playing:true},0)[0][0],"\ue020");
const GW={dead:"MORTO",bomb:"BOMBA ARMADA",blue:"AZU",orange:"LAR",over:"FIM DO JOGO",overtime:"PROLONGAMENTO",victory:"VITÓRIA!",defeat:"DERROTA",draw:"EMPATE",roundWon:"RONDA GANHA",roundLost:"RONDA PERDIDA",kill:"KILL",goal:"GOLO"},ST={cpu:34,gpu:97,temp:71};
const C={game:"cs2",team:"CT",health:100,armor:100,money:16000,roundKills:0,headshots:0,kills:32,deaths:18,assists:13,clip:100,reserve:200,phase:"live",turn:"live",ct:12,t:11,winner:"",bomb:false},gg=m=>({id:"1",name:"Counter-Strike 2: um nome comprido",since:N-4000,match:m});
for(let t=0;t<40;t++)for(const m of [null,C,{...C,bomb:true},{...C,health:0,clip:-1},{...C,turn:"freezetime"},{game:"cs2",ct:0,t:0},{game:"rocket",blue:12,orange:10,clock:300,team:-1},{game:"rocket",blue:12,orange:10,clock:65,overtime:true,team:0,goals:10,assists:9,saves:12,shots:20,score:1240}]){ok(game(gg(m),ST,GW,t,now));ok(game(gg(m),{cpu:null,gpu:null,temp:null},GW,t,now))}
A.equal(game(gg({...C,health:87,armor:50,clip:30,reserve:90,kills:12,deaths:8,assists:3,ct:7,t:5}),ST,GW,0,now)[1],"K12 D8 A3     CT 7:5");A(!/GPU/.test(game(gg(null),{cpu:3,gpu:null},GW,0,now)[1]));
const gn=(a,b)=>{const n=gameNews({...C,...a},{...C,...b},GW);if(n)ok(text(n.lines,0));return n&&n.lines[0]};
A.equal(gn({},{}),null);A.equal(gn({},{roundKills:1}),"KILL");A.equal(gn({roundKills:4},{roundKills:5}),"ACE!");A.equal(gn({},{turn:"over",winner:"T"}),"RONDA PERDIDA");A.equal(gn({},{phase:"gameover",ct:13,t:11}),"VITÓRIA!");A.equal(gn({},{phase:"warmup",roundKills:3}),null);A.equal(gameNews(null,C,GW),null);
A.equal(gameNews({game:"rocket",goal:0},{game:"rocket",goal:1,scorer:"João",speed:87},GW).lines[1],"João  87 km/h");
{const w={...GW,fuel:"COMB",crew:"TRIP"};
for(let t=0;t<60;t++)for(const m of [{game:"thunder",kind:"air",name:"X",speed:2400,height:15200,climb:-120,fuel:100},{game:"thunder",kind:"air",name:"X",speed:0,height:0,climb:0,fuel:-1},{game:"thunder",kind:"ground",name:"US M4A1 76W SHERMAN VERY LONG",speed:62,crew:10,crews:10},{game:"thunder",kind:"ground",name:"",speed:0,crew:-1,crews:-1}])ok(game(gg(m),ST,w,t,now));}
const GA=ALL.concat("game");g=live({...music,game:true,gaming:true,agentsBusy:true},600,"auto","auto",GA);A.deepEqual(Object.keys(g[1]),["game"]);A(!g[0].game&&g[0].media[0]>100,JSON.stringify(g));
g=live({...music,game:true,gaming:true},300,"clock","auto",GA);A.deepEqual(Object.keys(g[1]),["game"]);A(Object.keys(live({...music,game:true},600,"clock","auto",GA)[1]).length>3);A(!("game" in live({...music,game:true,gaming:true},300,"clock","auto")[1]));A.equal(resolve("game",{}),"auto");
console.log("ok Vfd.js"); console.log(clock("16:04:32","quarta-feira",23,"dezembro").concat(bigclock("16:28",true),bigclock("03:47",true),bigclock("19:56",true),graph("CPU",[5,10,30,60,80,100,70,40,20,55]),media({title:"Teardrop",artist:"Massive Attack",playing:true,position:83,length:330},0),system({cpu:12,ram:43,temp:54,gpu:31}),agents(L,W,0,72e4),agents(L,W,16,72e4),needs({name:"atlas",asks:"Bash command: npm test"},"",0)).map(l=>"|"+l+"|").join("\n"))
'''
films = open(root + "/Scenes.js").read().replace(".pragma library", "") + r'''
const WORDS={big:["  ▔█  ╭══ ■ ╭═╮ ══╮  ","  ▂█▂ ╰▂╯ ■ ╰▂╯ ▂▂╯  "].map(l=>l.slice(0,20)),small:["SÁBADO","26 DEZEMBRO"]};const A=require("assert"),all=[],visited=new Set();let odd=0;
function run(name,dots,seed){const lit=[0,0];for(let n=0;n<LENGTH;n+=.5){const p=play(n,name,dots,seed,WORDS);p.screens.forEach((d,k)=>{d.forEach(l=>{A.equal(l.length,20);for(const c of l)if(c>="\ue100"&&c<"\uf000")A(p.art[c],name+n)});if(d.join("").trim())lit[k]++});all.push(p)}A(lit[0]>8&&lit[1]>8,name+" uses both displays "+seed+" "+lit)}
for(const [name,dots] of NAMES.map(n=>[n]).concat([["picture",TALL],["picture",LOW]]))run(name,dots,0);
for(let seed=1;seed<41;seed++)run("cat",null,seed);
for(let seed=0;seed<400;seed++){const v=visit(seed);let end=0;for(const [from,to] of v){A(from===end&&to>from);end=to}if(end>LENGTH)odd++;visited.add(v.map(a=>a[1]).join())}A(visited.size>390&&odd===0,"visits "+visited.size+" "+odd);
A.deepEqual(play(LENGTH+3),play(3,NAMES[1]));process.stdout.write(JSON.stringify(all))'''
sys.path.insert(0, root); import picture, tempfile as tf
with tf.TemporaryDirectory() as t:  # a made-up shape: a ring with a bar, as text and as pictures
    open(t + "/a.txt", "w").write("▄██████▄\n██    ██\n██ ██ ██\n▀██████▀\n"); ring = picture.read(t + "/a.txt")
    assert len(ring) <= 31 and len(ring[0]) <= 119 and ring[0][0] == "." and ring[0][len(ring[0]) // 2] == "#", ring
    if picture.shutil.which("magick") or picture.shutil.which("convert"):
        import subprocess as sp; tool = picture.shutil.which("magick") or "convert"
        for i, (back, ink) in enumerate([("white", "black"), ("black", "white"), ("none", "red")]):
            sp.run([tool, "-size", "300x200", "xc:" + back, "-fill", ink, "-draw", "rectangle 50,50 99,149", "-draw", "rectangle 200,50 249,149", t + "/%d.png" % i], check=True)
            got = picture.read(t + "/%d.png" % i); mid = got[len(got) // 2]; assert mid[0] == mid[-1] == "#" and mid[len(mid) // 2] == ".", (back, got)
    for bad in ("/none.png", "/a.bad"):
        open(t + "/a.bad", "w").write("junk")
        try: picture.read(t + bad); assert 0
        except ValueError: pass
WIDE = ["#" * 100 if y in (0, 11) else "##" + "." * 96 + "##" for y in range(12)]
films = films.replace("const A=", "const TALL=%s,LOW=%s;const A=" % (json.dumps(ring), json.dumps(WIDE)), 1)
found = subprocess.run(["node", "-e", films], capture_output=True, text=True); assert not found.returncode, found.stderr[-600:]
films = json.loads(found.stdout)
if __name__ == "__main__":  # what each display is sent: little text, and shapes of our own only for a picture, no faster than it learns them
    p = bridge.Protocol("epson", "auto"); m = bridge.Memory(); by_film = {}
    for n in (0, 1):
        shown, sizes = None, []
        for f in films:
            before = m.writes; picture_ = [bridge.layout(l, "auto", f["art"]) for l in f["screens"][n]]
            sizes.append(len(p.draw(shown, picture_, m))); shown = picture_
            assert f["art"] or m.writes == before
    # Whatever a film needs is there before it shows, and a display only learns while nothing on it moves.
    cats, writes = [f for f in films if f.get("sets")], [0, 0]; assert len(cats) == 49 * 480
    for n in (0, 1):
        m, shown, busy = bridge.Memory(), None, 0
        for k, f in enumerate(cats):
            picture_ = [bridge.layout(l, "auto", f["art"]) for l in f["screens"][n]]; own = [c[1] for row in picture_ for c in row if c[0] == "own"]
            changed = [c for a, b in zip(shown or picture_, picture_) for c, d in zip(b, a) if c != d]
            assert not (busy > 0 and changed), ("moves while it learns", n, k % 480 / 2, k // 480)
            before = m.writes; p.draw(shown, picture_, m, [bridge.columns(f["art"][c]) if c in f["art"] else bridge.GLYPHS[c] for c in f["sets"][n]]); shown = picture_; busy -= 1
            if m.writes > before: busy = 8 * bridge.Display.TEACHING * (m.writes - before)
            assert m.writes - before <= 9, (m.writes - before, k)
            assert all(c in f["sets"][n] or c < "\ue100" for l in f["screens"][n] for c in l) or not 0 < k // 480 < 9, k   # the cat stands still in its old shapes meanwhile
            assert len(f["sets"][n]) <= 9
        writes[n] = round(m.writes / 49)
    print("ok films with shapes, learnt in each:", writes)
    assert bridge.layout("\ue100", "ascii", {"\ue100": ["#####"] * 7})[0] == (None, 0x23); print("ok films", round(sum(sizes) / (len(films) / 8)), "bytes/s")
print(subprocess.run(["node", "-e", js], check=True, capture_output=True, text=True).stdout)
