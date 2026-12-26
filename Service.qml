import QtQuick
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Mpris
import Quickshell.Services.Pipewire
import Quickshell.Hyprland
import qs.Commons as Commons
import "Vfd.js" as Vfd
import "Scenes.js" as Scenes

// One for the whole shell: decides what each display shows and feeds the serial bridge.
Item {
  id: root
  visible: false

  property var shell: null
  // Pushed in by the bar widget, which is where shell.json keeps them.
  property var settings: ({})
  property bool sessionLocked: false

  readonly property var defaults: ({
    enabled: true, top: "clock", bottom: "auto", rotateSeconds: 10, smart: "clock,bigclock,media,spectrum,agents,system,network,reminder,limits,weather,omarchy,command", events: "volume,song,theme,recording,reminder,limits,system", swap: false, brightness: 3, notifications: false, agentAlerts: true, agentQuestion: true, agentFinished: true, gameAuto: true, gameEvents: true,
    musicBar: "wave", idleMinutes: 10, filmMinutes: 2, picture: "",
    command: "", commandSeconds: 30, protocol: "epson", encoding: "auto", devices: ""
  })
  function setting(key) {
    var value = settings ? settings[key] : undefined
    if ((key === "top" || key === "bottom") && String(value).indexOf(",") >= 0) return "auto"   // lists, from before Auto did this
    return value === undefined || value === null ? defaults[key] : value
  }

  // What the displays show, top one first: [[line, line], [line, line]]
  property var screens: [Vfd.blank(), Vfd.blank()]
  property var art: ({})         // characters drawn for this picture only: { character: seven rows of dots }
  property var sets              // what a film wants either display to know: [characters, characters]
  property var displays: []
  property var stats: ({})
  property var history: []       // CPU, newest last
  property string bridgeError: ""
  property var health: ({})
  property var bridgeLog: []     // its last words, kept over a restart
  readonly property int connected: displays.filter(function(d) { return d.ok }).length
  readonly property bool needsPermission: displays.some(function(d) { return d.error === "permission" })

  property int tick: 0
  property var bars: Vfd.blank() // the spectrum as the bridge last drew it, for the panel
  property var commandLines: []
  property var banner: null      // { lines, until, started }
  property bool identifying: false
  property var agents: []        // from herdr: { key, name, kind, state, since, asks }
  readonly property var waiting: setting("agentAlerts") ? agents.filter(function(a) { return a.state === "blocked" }) : []
  function updateAgents(next) {
    var before = {}
    agents.forEach(function(a) { before[a.key] = a.state })
    var finished = next.filter(function(a) { return a.state === "done" && before[a.key] === "working" })
    agents = next
    if (finished.length && setting("agentFinished") && !sessionLocked)
      announce(["✓ " + finished[0].name.toUpperCase(), strings.t("agent.finished")], 6)
  }
  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }
  readonly property bool idle: idleMonitor.enabled && idleMonitor.isIdle

  readonly property var player: {
    var list = Mpris.players ? Mpris.players.values : [], paused = null
    for (var i = 0; i < list.length; i++) {
      var p = list[i]
      if (!p || !p.trackTitle) continue
      if (p.isPlaying) return p
      if (!paused) paused = p
    }
    return paused
  }

  readonly property string mediaKind: {
    if (!player) return "music"
    var data = player.metadata || {}, list = ToplevelManager.toplevels ? ToplevelManager.toplevels.values : [], titles = []
    for (var i = 0; i < list.length; i++) titles.push(list[i].title)
    return Vfd.mediaKind({ app: [player.identity, player.desktopEntry, player.dbusName].join(" "), url: data["xesam:url"], id: data["mpris:trackid"],
                           title: player.trackTitle, album: player.trackAlbum || data["xesam:album"] }, titles)
  }

  // Ticks since this text first showed, so a new song scrolls from its beginning.
  property var laps: ({})
  function lap(slot, text) {
    if (!laps[slot] || laps[slot].text !== text) laps[slot] = { text: text, from: tick }
    return tick - laps[slot].from
  }

  // ---------------------------------------------------------------- what Omarchy reports, from watch.py
  property var omarchy: ({ limits: [], reminders: [], theme: "", recording: 0, awake: false, hooks: false })
  property var traffic: []       // { down, up }, newest last
  readonly property var smart: String(setting("smart")).split(",").concat(setting("gameAuto") ? ["game"] : [])
  readonly property var pages: {
    var list = [String(setting("top")), String(setting("bottom"))]
    return list.indexOf("auto") >= 0 ? list.concat(smart) : list
  }
  function says(event) { return String(setting("events")).split(",").indexOf(event) >= 0 }
  function words(keys) {
    var out = {}
    for (var key in keys) out[key] = strings.t(keys[key])
    return out
  }

  function updateOmarchy(next) {
    var was = omarchy
    if (next.network) traffic = traffic.concat([next.network]).slice(-13)
    omarchy = next
    if (!seenOmarchy) { seenOmarchy = true; return }
    var now = Date.now() / 1000
    if (says("theme") && next.theme && next.theme !== was.theme)
      flash("theme", [strings.t("event.theme"), next.theme.replace(/-/g, " ").toUpperCase()], 4)
    if (says("recording") && !!next.recording !== !!was.recording)
      flash("recording", next.recording ? ["◉ REC", strings.t("event.recording")] : [strings.t("event.recorded"), Vfd.time(now - was.recording)], 4)
    if (says("system") && next.awake !== was.awake) flash("awake", [strings.t(next.awake ? "event.awake" : "event.sleepy"), ""], 3)
    if (says("system") && next.updates && !was.updates) flash("updates", ["OMARCHY", strings.t("event.updates")], 8)
    if (says("limits")) next.limits.forEach(function(l) {
      var old = was.limits.filter(function(o) { return o.name === l.name && o.span === l.span })[0]
      if (old && old.percent < 90 && l.percent >= 90) flash("limits", ["⚠ " + l.name.toUpperCase() + " " + l.span, strings.t("event.limit").arg(l.percent)], 10)
    })
    // One that has gone was either due just now or cleared before its time.
    if (says("reminder")) was.reminders.forEach(function(r) {
      if (r.at <= now + 2 && r.at > now - 30 && !next.reminders.some(function(n) { return n.at === r.at && n.text === r.text }))
        flash("reminder", ["◔ " + strings.t("event.reminder"), r.text || strings.t("event.timeUp")], 30)
    })
  }
  property bool seenOmarchy: false
  // Averaged over the last few readings, so a single burst is no event.
  function flow(key) {
    var last = traffic.slice(-4)
    return last.length < 4 ? 0 : last.reduce(function(sum, t) { return sum + t[key] }, 0) / last.length
  }

  readonly property var needs: {
    var list = []
    if (pages.indexOf("weather") >= 0) list.push("weather")
    if (pages.indexOf("network") >= 0) list.push("network")
    if (pages.indexOf("omarchy") >= 0) list.push("machine")
    if (pages.indexOf("omarchy") >= 0 || says("system")) list.push("updates")
    return list
  }
  readonly property string wanted: JSON.stringify({ want: needs, lang: String(Commons.I18n.formatLocale).slice(0, 2) })
  onWantedChanged: if (watch.running) watch.write(wanted + "\n")
  Process {
    id: watch
    command: ["python3", root.here("watch.py")]
    running: !watchRetry.running
    stdinEnabled: true
    stdout: SplitParser { onRead: function(line) { try { root.updateOmarchy(JSON.parse(line)) } catch (e) { console.warn("vfd:", e) } } }
    onStarted: write(root.wanted + "\n")
    onExited: watchRetry.start()
  }
  Timer { id: watchRetry; interval: 5000 }

  // The volume, live while it is being turned. A new output only sets where to start from.
  readonly property var sink: Pipewire.defaultAudioSink
  readonly property real volume: sink && sink.audio && !isNaN(sink.audio.volume) ? sink.audio.volume : -1
  readonly property bool muted: !!(sink && sink.audio && sink.audio.muted)
  readonly property string volumeKey: volume < 0 ? "" : Math.round(volume * 100) + (muted ? "m" : "")
  property var heard: ({ sink: null, key: "" })
  PwObjectTracker { objects: root.sink ? [root.sink] : [] }
  onVolumeKeyChanged: {
    var before = heard
    heard = { sink: sink, key: volumeKey }
    if (volumeKey && before.key && before.sink === sink && says("volume"))
      flash("volume", Vfd.volume(volume, muted, words({ volume: "event.volume", muted: "event.muted" })), 2)
  }

  // ---------------------------------------------------------------- the game, from games.py
  property var games: ({ game: null, links: {} })
  readonly property var gameWords: words({ dead: "game.dead", bomb: "game.bomb", blue: "game.blue", orange: "game.orange", over: "game.over", overtime: "game.overtime",
      victory: "game.victory", defeat: "game.defeat", draw: "game.draw", roundWon: "game.roundWon", roundLost: "game.roundLost", kill: "game.kill", goal: "game.goal",
      fuel: "game.fuel", crew: "game.crew" })
  // Playing right now, not just left open behind something else.
  readonly property bool gaming: !!games.game && (!!games.game.match || !!(ToplevelManager.activeToplevel && ToplevelManager.activeToplevel.fullscreen))
  function updateGames(next) {
    var was = games.game ? games.game.match : null, news = Vfd.gameNews(was, next.game ? next.game.match : null, gameWords)
    games = next
    if (news && setting("gameEvents")) flash("game", news.lines, news.seconds)
  }
  function connectGames(on) {
    linkProc.command = ["python3", here("games.py"), on ? "--connect" : "--disconnect"]
    linkProc.running = true
  }
  Process { id: linkProc; onExited: gamesProc.running = false }   // comes back and looks again
  Process {
    id: gamesProc
    command: ["python3", root.here("games.py")]
    running: !gamesRetry.running
    stdinEnabled: true
    stdout: SplitParser { onRead: function(line) { try { root.updateGames(JSON.parse(line)) } catch (e) { console.warn("vfd:", e) } } }
    onExited: { root.games = { game: null, links: root.games.links }; gamesRetry.start() }
  }
  Timer { id: gamesRetry; interval: 2000 }

  readonly property string workspace: Hyprland.focusedWorkspace ? String(Hyprland.focusedWorkspace.name) : ""
  property string wasWorkspace: ""
  onWorkspaceChanged: {
    if (workspace && wasWorkspace && says("workspace")) flash("workspace", [strings.t("event.workspace"), "▣ " + workspace], 2)
    wasWorkspace = workspace
  }

  // For the hooks Omarchy runs; hook.sh passes them on.
  function hook(name, detail) {
    if (!says("system") || ["post-boot", "post-update", "font-set", "battery-low"].indexOf(name) < 0) return
    flash("hook", [strings.t("hook." + name), Vfd.clean(detail).slice(0, 40) + (name === "battery-low" && detail ? "%" : "")], 8)
  }
  function setHooks(on) {
    hooksProc.command = ["bash", "-c", on
      ? "t=$(mktemp -d) && cp -- \"$1\" \"$t/vfd\" && for h in post-boot post-update font-set battery-low; do omarchy-hook-install $h \"$t/vfd\"; done; rm -r -- \"$t\""
      : "cd ~/.config/omarchy/hooks && rm -f post-boot.d/vfd post-update.d/vfd font-set.d/vfd battery-low.d/vfd", "vfd", here("hook.sh")]
    hooksProc.running = true
  }
  Process { id: hooksProc; onExited: watch.running = false }   // comes back and looks again

  function screenFor(mode, now) {
    switch (mode) {
    case "off": return Vfd.blank()
    case "media": return Vfd.media({
        kind: mediaKind,
        title: player.trackTitle, artist: player.trackArtist, playing: player.isPlaying, style: setting("musicBar"), live: strings.t("media.live"),
        position: player.positionSupported ? player.position : 0,
        length: player.lengthSupported ? player.length : 0
      }, lap("media", player.trackArtist + player.trackTitle))
    case "spectrum": return bars
    case "system": return Vfd.system(stats)
    case "graph": return Vfd.graph("CPU", history)
    case "network": return Vfd.network(traffic)
    case "omarchy": return Vfd.omarchy(omarchy.machine || { version: "", minutes: 0, disk: 0 }, omarchy.updates === true,
        words({ up: "machine.up", disk: "machine.disk", updates: "event.updates" }), tick)
    case "window":
      var top = ToplevelManager.activeToplevel, title = top ? String(top.title || "") : ""
      return Vfd.windowed(workspace, top ? top.appId : "", title, lap("window", title))
    case "game": return Vfd.game(games.game, stats, gameWords, tick, now.getTime())
    case "weather": return Vfd.weather(omarchy.weather, now.getHours() < 7 || now.getHours() >= 20, tick)
    case "reminder":
      var r = omarchy.reminders[0]
      return Vfd.reminder(r, strings.t("event.reminder"), Qt.formatTime(new Date(r.at * 1000), "HH:mm"), lap("reminder", r.at + r.text), now.getTime())
    case "limits": return Vfd.limits(omarchy.limits, tick, now.getTime())
    case "agents": return Vfd.agents(agents, { none: strings.t("agent.none"), blocked: strings.t("agent.blocked"),
        done: strings.t("agent.done"), idle: strings.t("agent.idle") }, tick, now.getTime())
    case "bigclock": return Vfd.bigclock(Qt.formatTime(now, "HH:mm"), now.getSeconds() % 2 === 0)
    case "command": return Vfd.text(commandLines, lap("command", commandLines.join()))
    default:
      var locale = Qt.locale(Commons.I18n.formatLocale)
      if (omarchy.recording && !sessionLocked && says("recording"))
        return [Vfd.center(Qt.formatTime(now, "HH:mm:ss")), Vfd.center((tick % 4 < 2 ? "◉" : " ") + " REC " + Vfd.time(now.getTime() / 1000 - omarchy.recording))]
      return Vfd.clock(Qt.formatTime(now, "HH:mm:ss"), locale.standaloneDayName(now.getDay(), Locale.LongFormat),
                       now.getDate(), locale.standaloneMonthName(now.getMonth(), Locale.LongFormat))
    }
  }

  // What each display showing "auto" is at, and what began since last time.
  property var slots: [{ mode: "", until: 0 }, { mode: "", until: 0 }]
  property var seen: ({})
  property var before: ({ song: "", agents: false, game: false })
  function whatBegan(state) {
    var song = state.playing ? player.trackArtist + player.trackTitle : ""
    var began = state.game && !before.game ? "game" : song && song !== before.song ? "media" : state.agentsBusy && !before.agents ? "agents" : ""
    before = { song: song, agents: state.agentsBusy, game: state.game }
    return began
  }

  // Whatever goes wrong while working out a picture, the displays keep moving and "off" stays off.
  property string trouble: ""
  function render() {
    if (!filming || (half = !half)) tick++   // twice the pictures while a film runs, but the rest keeps its pace
    try { compose() } catch (e) {
      if (trouble !== String(e)) console.warn("vfd:", e, e.stack)
      trouble = String(e) + " " + String(e.stack || "").split("\n")[0]
      banner = null
      stopFilm()
      var clock = [Vfd.center(Qt.formatTime(new Date(), "HH:mm:ss")), ""]
      screens = [setting("enabled") && !idle ? clock : Vfd.blank(), Vfd.blank()]
      send([false, false])
    }
  }
  // ---------------------------------------------------------------- little films, from Scenes.js
  property bool half: false
  property bool filming: false
  property double filmFrom: 0
  property double filmUntil: 0   // for one that was asked for
  property string filmName: ""   // empty: all of them in turn
  readonly property var films: dots ? Scenes.NAMES.concat("picture") : Scenes.NAMES
  // A picture of your own, turned into dots by picture.py.
  property var dots: null
  property string pictureError: ""
  readonly property string pictureFile: String(setting("picture"))
  onPictureFileChanged: loadPicture()
  function loadPicture() {
    if (pictureProc.running) { pictureProc.again = true; return }
    pictureError = ""
    if (!pictureFile) { dots = null; return }
    pictureProc.command = ["timeout", "30", "python3", here("picture.py"), pictureFile]
    pictureProc.running = true
  }
  Process {
    id: pictureProc
    property bool again: false
    stdout: StdioCollector { waitForEnd: true; onStreamFinished: { try { root.dots = JSON.parse(text) } catch (e) { root.dots = null } } }
    stderr: SplitParser { onRead: function(line) { root.pictureError = line } }
    onExited: if (again) { again = false; root.loadPicture() }
  }
  // One minute of the film with this name, or of the next one. Again while it runs stops it.
  function animate(name) {
    if (filming && (!name || name === filmName)) { halt(); return }
    var next = films.indexOf(name) >= 0 ? name : films[(films.indexOf(lastFilm) + 1) % films.length]
    filmName = lastFilm = next
    filmFrom = Date.now()
    filmSeed = Math.floor(Math.random() * 100000)
    filmUntil = filmFrom + Scenes.LENGTH * 250
    render()
  }
  property string lastFilm: ""
  property int filmSeed: 0
  // Stopped by hand: none starts by itself for a while either.
  property double heldUntil: 0
  function halt() { stopFilm(); heldUntil = Date.now() + 600000; render() }
  function stopFilm() { filming = false; filmUntil = 0; filmName = "" }
  // Nobody has touched anything for a while and there is nothing worth telling.
  function quiet(now) {
    if (now < heldUntil || !filmMonitor.enabled || !filmMonitor.isIdle || idle || omarchy.recording) return false
    if (sessionLocked) return true   // there is only the clock to give way
    return !(player && player.isPlaying) && !games.game && !banner && !waiting.length
      && !agents.some(function(a) { return a.state === "working" }) && !(omarchy.reminders.length && omarchy.reminders[0].at - now / 1000 < 300)
  }
  // The time and the date, for the effects that bring in text.
  function filmWords() {
    var locale = Qt.locale(Commons.I18n.formatLocale)
    var now = new Date(), line = Vfd.clock("", locale.standaloneDayName(now.getDay(), Locale.LongFormat), now.getDate(), locale.standaloneMonthName(now.getMonth(), Locale.LongFormat))[1].trim(), at = line.indexOf(" ")
    return { big: Vfd.bigclock(Qt.formatTime(now, "HH:mm"), true), small: [line.slice(0, at), line.slice(at + 1)] }
  }
  function film(now) {
    var asked = filmUntil > now, on = !identifying && setting("enabled") && (asked || quiet(now))
    if (!on) { if (filming || filmUntil) stopFilm(); return null }
    if (!asked && (!filming || filmName)) { filmName = ""; filmSeed = Math.floor(Math.random() * 100000); filmFrom = now - Math.floor(Math.random() * films.length) * Scenes.LENGTH * 250 }
    filming = true
    return Scenes.play(Math.max(0, Math.round((now - filmFrom) / 125) / 2), filmName, sessionLocked ? null : dots, filmSeed, filmWords())   // your own picture is nobody else's business
  }

  function compose() {
    var now = new Date(), next, live = [false, false], scene = film(now.getTime())
    // Nobody at the desk: an agent that has waited ten minutes stops lighting the display.
    var asking = idle ? waiting.filter(function(a) { return now.getTime() / 1000 - a.since < 600 }) : waiting
    var asker = asking.length ? asking[Math.floor(tick / 60) % asking.length] : null
    var alarm = asker ? Vfd.needs(setting("agentQuestion") ? asker : { name: asker.name }, strings.t("agent.needs"), lap("needs", asker.key + asker.asks)) : null
    if (banner && now.getTime() > banner.until) banner = null
    if (identifying) next = [Vfd.text(["TOP", "1"], 0), Vfd.text(["BOTTOM", "2"], 0)]
    else if (!setting("enabled")) next = [Vfd.blank(), Vfd.blank()]
    else if (scene) {
      next = scene.screens
      if (alarm && !sessionLocked) next[1] = alarm
      if (banner && !sessionLocked) next[alarm ? 0 : 1] = Vfd.text(banner.lines, tick - banner.started)
    }
    else if (sessionLocked) next = [idle ? Vfd.blank() : screenFor(setting("top") === "bigclock" ? "bigclock" : "clock", now), Vfd.blank()]   // nothing private on a locked desk
    else if (idle && !banner) next = [Vfd.blank(), alarm || Vfd.blank()]
    else {
      var state = { playing: !!(player && player.isPlaying), hasMedia: !!player, hasCommand: commandLines.length > 0,
                    hasWeather: !!omarchy.weather, hasLimits: omarchy.limits.length > 0, hasReminder: omarchy.reminders.length > 0 && omarchy.reminders[0].at * 1000 > now.getTime(),
                    reminderIn: omarchy.reminders.length > 0 ? omarchy.reminders[0].at - now.getTime() / 1000 : -1,
                    video: mediaKind !== "music", cpu: stats.cpu || 0, gpu: stats.gpu || 0, temp: stats.temp || 0,
                    down: flow("down"), up: flow("up"), rain: omarchy.weather ? omarchy.weather.rain : 0, updates: omarchy.updates === true,
                    limit: omarchy.limits.reduce(function(most, l) { return Math.max(most, l.percent) }, 0),
                    game: !!games.game, gaming: gaming,
                    agentsBusy: agents.some(function(a) { return a.state === "working" || a.state === "blocked" }) }
      if (gaming && state.reminderIn > 60 && state.reminderIn <= 300) state.reminderIn = 301   // not over the game until the last minute
      var every = Math.max(3, Number(setting("rotateSeconds")) || 10), seconds = now.getTime() / 1000
      var modes = Vfd.pair(String(setting("top")), String(setting("bottom")), state)
      var began = whatBegan(state)
      // The bottom one chooses first, unless it is fixed: it is where things happen.
      for (var n = 1; n >= 0; n--)
        if (modes[n] === "auto") modes[n] = Vfd.pick(slots[n], seen, state, smart, modes[1 - n] === "auto" ? slots[1 - n].mode : modes[1 - n], began, seconds, every)
      next = [screenFor(modes[0], now), screenFor(modes[1], now)]
      // A new song shows itself where music may show; elsewhere it is worth a few seconds.
      if (began === "media" && says("song") && !banner && modes.indexOf("media") < 0)
        banner = { kind: "song", lines: [player.trackTitle, player.trackArtist || ""], until: now.getTime() + 5000, started: tick }
      // An agent's question keeps its place, so anything else goes above it.
      // So does a game in play, and everything goes above that, but for its own news.
      var playing = gaming && modes[1] === "game", alarmAt = playing ? 0 : 1
      var bannerAt = !banner ? -1 : playing ? (banner.kind === "game" ? 1 : 0) : alarm ? 0 : 1
      if (alarm) next[alarmAt] = alarm
      if (banner) next[bannerAt] = Vfd.text(banner.lines, tick - banner.started)
      live = [0, 1].map(function(n) { return modes[n] === "spectrum" && n !== bannerAt && !(alarm && n === alarmAt) })
    }
    sets = scene ? scene.sets : undefined
    var drawn = scene ? scene.art : {}
    if (JSON.stringify(drawn) !== JSON.stringify(art)) art = drawn
    if (JSON.stringify(next) !== JSON.stringify(screens)) screens = next
    send(live)
  }

  property string lastSent: ""
  function send(live) {
    if (!bridge.running) return
    // With one display plugged in it plays the top one.
    var out = [live[0] ? "spectrum" : screens[0], live[1] ? "spectrum" : screens[1]]
    var order = setting("swap") && displays.length > 1 ? [out[1], out[0]] : out
    var level = sessionLocked ? 1 : Math.max(1, Math.min(4, Number(setting("brightness")) || 3))
    var frame = JSON.stringify({ screens: order, art: filming ? art : undefined, sets: filming && sets ? (order === out ? sets : [sets[1], sets[0]]) : undefined, brightness: level })
    if (frame === lastSent) return
    lastSent = frame
    bridge.write(frame + "\n")
  }

  function announce(lines, seconds) { flash("", lines, seconds) }
  // A short word on the bottom display. The same kind again updates it in place.
  function flash(kind, lines, seconds) {
    if (sessionLocked || !setting("enabled")) return
    banner = { kind: kind, lines: lines, until: Date.now() + seconds * 1000, started: kind && banner && banner.kind === kind ? banner.started : tick + 1 }
    render()
  }
  function identify() { identifying = true; identifyTimer.restart(); render() }

  Timer { interval: root.filming ? 125 : 250; repeat: true; running: true; triggeredOnStart: true; onTriggered: root.render() }
  Timer { id: identifyTimer; interval: 5000; onTriggered: root.identifying = false }

  // ---------------------------------------------------------------- serial
  function here(file) { return decodeURIComponent(String(Qt.resolvedUrl(file)).replace(/^file:\/\//, "")) }
  readonly property var bridgeCommand: ["python3", here("bridge.py"),
    "--devices", String(setting("devices")),
    "--protocol", setting("protocol") === "cd5220" ? "cd5220" : "epson",
    "--encoding", setting("encoding") === "ascii" ? "ascii" : "auto"]
  readonly property string bridgeKey: JSON.stringify(bridgeCommand)
  onBridgeKeyChanged: if (bridge.running) bridge.running = false   // onExited brings it back

  Process {
    id: bridge
    stdinEnabled: true
    stdout: SplitParser {
      onRead: function(line) {
        try {
          var message = JSON.parse(line)
          if (message.type === "status") { root.displays = message.displays; root.lastSent = "" }
          else if (message.type === "bars") root.bars = message.rows
          else if (message.type === "health") root.health = message
          else if (message.type === "agents") root.updateAgents(message.agents)
          else if (message.type === "stats") {
            root.stats = message
            if (message.cpu !== null) root.history = root.history.concat([message.cpu]).slice(-Vfd.COLS)
          }
        } catch (e) {}
      }
    }
    stderr: SplitParser { onRead: function(line) { root.bridgeError = line; root.bridgeLog = root.bridgeLog.concat([line]).slice(-40) } }
    onStarted: { root.bridgeError = ""; root.lastSent = "" }
    onExited: { root.displays = []; root.agents = []; restart.start() }
  }
  function startBridge() { bridge.command = bridgeCommand; bridge.running = true }
  Timer { id: restart; interval: 1000; onTriggered: root.startBridge() }
  Component.onCompleted: startBridge()

  // ---------------------------------------------------------------- your own command
  readonly property string userCommand: String(setting("command"))
  onUserCommandChanged: { commandLines = []; if (userCommand) commandTimer.restart() }
  Timer {
    id: commandTimer
    interval: Math.max(2, Number(root.setting("commandSeconds")) || 30) * 1000
    repeat: true
    triggeredOnStart: true
    running: root.userCommand !== ""
    onTriggered: if (!commandProc.running) {
      commandProc.command = ["timeout", "20", "bash", "-c", root.userCommand]
      commandProc.running = true
    }
  }
  Process {
    id: commandProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var lines = String(text || "").slice(0, 2000).split("\n").map(Vfd.clean).filter(function(l) { return l !== "" }).slice(0, 2)
        root.commandLines = root.userCommand && lines.length ? [lines[0], lines[1] || ""] : []
      }
    }
  }

  // ---------------------------------------------------------------- notifications, only while switched on
  Process {
    id: watcher
    running: root.setting("notifications") === true && !watcherRetry.running
    command: ["busctl", "--user", "--json=short", "--match", "type='method_call',interface='org.freedesktop.Notifications',member='Notify'", "monitor"]
    stdout: SplitParser {
      onRead: function(line) {
        var note = Vfd.notification(line)
        if (note && !root.sessionLocked) root.announce(note, 8)
      }
    }
    onExited: watcherRetry.start()
  }
  Timer { id: watcherRetry; interval: 5000 }

  IdleMonitor {
    id: idleMonitor
    enabled: Number(root.setting("idleMinutes")) > 0
    timeout: Math.max(1, Number(root.setting("idleMinutes")) || 10) * 60
    respectInhibitors: true
  }

  IdleMonitor {
    id: filmMonitor
    enabled: Number(root.setting("filmMinutes")) > 0
    timeout: Math.max(1, Number(root.setting("filmMinutes")) || 2) * 60
    respectInhibitors: true
  }

  // omarchy-shell corrreia.vfd say "Dinner's ready"
  Commons.ShellIpc {
    target: "corrreia.vfd"
    function say(message: string): string {
      var lines = String(message).slice(0, 400).split("\n")
      root.announce(lines.length > 1 ? [lines[0], lines[1]] : ["", lines[0]], 10)
      return "ok"
    }
    function hook(name: string, detail: string): string { root.hook(name, detail); return "ok" }
    function animate(name: string): string {
      if (name === "stop") { root.halt(); return "ok" }
      if (name && root.films.indexOf(name) < 0) return "one of: " + root.films.join(" ") + " stop"
      root.animate(name)
      return "ok"
    }
    function identify(): string { root.identify(); return "ok" }
    function status(): string { return JSON.stringify({ displays: root.displays, screens: root.screens, agents: root.agents, omarchy: root.omarchy, error: root.bridgeError,
                              games: root.games, version: "2.15.0", health: root.health, trouble: root.trouble, picture: root.pictureError || (root.dots ? "ok" : ""), log: root.bridgeLog }) }
  }
}
