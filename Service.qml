import QtQuick
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Mpris
import qs.Commons as Commons
import "Vfd.js" as Vfd

// One for the whole shell: decides what each display shows and feeds the serial bridge.
Item {
  id: root
  visible: false

  property var shell: null
  // Pushed in by the bar widget, which is where shell.json keeps them.
  property var settings: ({})
  property bool sessionLocked: false

  readonly property var defaults: ({
    top: "clock", bottom: "auto", swap: false, brightness: 3, notifications: false, agentAlerts: true, agentQuestion: true, agentFinished: true,
    musicBar: "wave", idleMinutes: 10,
    command: "", commandSeconds: 30, protocol: "epson", encoding: "auto", devices: ""
  })
  function setting(key) {
    var value = settings ? settings[key] : undefined
    return value === undefined || value === null ? defaults[key] : value
  }

  // What the displays show, top one first: [[line, line], [line, line]]
  property var screens: [Vfd.blank(), Vfd.blank()]
  property var displays: []
  property var stats: ({})
  property var history: []       // CPU, newest last
  property string bridgeError: ""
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

  // Ticks since this text first showed, so a new song scrolls from its beginning.
  property var laps: ({})
  function lap(slot, text) {
    if (!laps[slot] || laps[slot].text !== text) laps[slot] = { text: text, from: tick }
    return tick - laps[slot].from
  }

  function screenFor(mode, state, now) {
    switch (Vfd.resolve(mode, state)) {
    case "off": return Vfd.blank()
    case "media": return Vfd.media({
        title: player.trackTitle, artist: player.trackArtist, playing: player.isPlaying, style: setting("musicBar"),
        position: player.positionSupported ? player.position : 0,
        length: player.lengthSupported ? player.length : 0
      }, lap("media", player.trackArtist + player.trackTitle))
    case "spectrum": return bars
    case "system": return Vfd.system(stats)
    case "graph": return Vfd.graph("CPU", history)
    case "agents": return Vfd.agents(agents, { none: strings.t("agent.none"), blocked: strings.t("agent.blocked"),
        done: strings.t("agent.done"), idle: strings.t("agent.idle") }, tick, now.getTime())
    case "bigclock": return Vfd.bigclock(Qt.formatTime(now, "HH:mm"), now.getSeconds() % 2 === 0)
    case "command": return Vfd.text(commandLines, lap("command", commandLines.join()))
    default:
      var locale = Qt.locale(Commons.I18n.formatLocale)
      return Vfd.clock(Qt.formatTime(now, "HH:mm:ss"), locale.standaloneDayName(now.getDay(), Locale.LongFormat),
                       now.getDate(), locale.standaloneMonthName(now.getMonth(), Locale.LongFormat))
    }
  }

  function render() {
    tick++
    var now = new Date(), next
    // Nobody at the desk: an agent that has waited ten minutes stops lighting the display.
    var asking = idle ? waiting.filter(function(a) { return now.getTime() / 1000 - a.since < 600 }) : waiting
    var asker = asking.length ? asking[Math.floor(tick / 60) % asking.length] : null
    var alarm = asker ? Vfd.needs(setting("agentQuestion") ? asker : { name: asker.name }, strings.t("agent.needs"), lap("needs", asker.key + asker.asks)) : null
    if (banner && now.getTime() > banner.until) banner = null
    if (identifying) next = [Vfd.text(["TOP", "1"], 0), Vfd.text(["BOTTOM", "2"], 0)]
    else if (sessionLocked) next = [screenFor(setting("top") === "bigclock" ? "bigclock" : "clock", {}, now), Vfd.blank()]   // nothing private on a locked desk
    else if (idle && !banner) next = [Vfd.blank(), alarm || Vfd.blank()]
    else {
      var state = { playing: !!(player && player.isPlaying), hasMedia: !!player, hasCommand: commandLines.length > 0,
                    agentsBusy: agents.some(function(a) { return a.state === "working" || a.state === "blocked" }) }
      next = [screenFor(setting("top"), state, now), screenFor(setting("bottom"), state, now)]
      if (banner) next[1] = Vfd.text(banner.lines, tick - banner.started)
      else if (alarm) next[1] = alarm
    }
    if (JSON.stringify(next) !== JSON.stringify(screens)) screens = next
    send()
  }

  property string lastSent: ""
  function send() {
    if (!bridge.running) return
    // With one display plugged in it plays the top one.
    var normal = !identifying && !sessionLocked && !idle
    var out = [normal && setting("top") === "spectrum" ? "spectrum" : screens[0],
               normal && !banner && !waiting.length && setting("bottom") === "spectrum" ? "spectrum" : screens[1]]
    var order = setting("swap") && displays.length > 1 ? [out[1], out[0]] : out
    var level = sessionLocked ? 1 : Math.max(1, Math.min(4, Number(setting("brightness")) || 3))
    var frame = JSON.stringify({ screens: order, brightness: level })
    if (frame === lastSent) return
    lastSent = frame
    bridge.write(frame + "\n")
  }

  function announce(lines, seconds) {
    banner = { lines: lines, until: Date.now() + seconds * 1000, started: tick + 1 }
    render()
  }
  function identify() { identifying = true; identifyTimer.restart(); render() }

  Timer { interval: 250; repeat: true; running: true; triggeredOnStart: true; onTriggered: root.render() }
  Timer { id: identifyTimer; interval: 5000; onTriggered: root.identifying = false }

  // ---------------------------------------------------------------- serial
  readonly property var bridgeCommand: ["python3", decodeURIComponent(String(Qt.resolvedUrl("bridge.py")).replace(/^file:\/\//, "")),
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
          else if (message.type === "agents") root.updateAgents(message.agents)
          else if (message.type === "stats") {
            root.stats = message
            if (message.cpu !== null) root.history = root.history.concat([message.cpu]).slice(-Vfd.COLS)
          }
        } catch (e) {}
      }
    }
    stderr: SplitParser { onRead: function(line) { root.bridgeError = line } }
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

  // omarchy-shell corrreia.vfd say "Dinner's ready"
  Commons.ShellIpc {
    target: "corrreia.vfd"
    function say(message: string): string {
      var lines = String(message).slice(0, 400).split("\n")
      root.announce(lines.length > 1 ? [lines[0], lines[1]] : ["", lines[0]], 10)
      return "ok"
    }
    function identify(): string { root.identify(); return "ok" }
    function status(): string { return JSON.stringify({ displays: root.displays, screens: root.screens, agents: root.agents, error: root.bridgeError }) }
  }
}
