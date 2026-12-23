.pragma library
// Everything that decides what 20x2 characters look like. No QML types in here, so it runs under node too.

var COLS = 20
var MODES = ["auto", "clock", "bigclock", "media", "spectrum", "system", "graph", "agents", "command", "off"]

function clean(text) {
  return String(text === undefined || text === null ? "" : text).replace(/[\x00-\x1f\x7f]+/g, " ").replace(/ +/g, " ").trim()
}
function pad(text, width) {
  var t = String(text)
  while (t.length < width) t += " "
  return t.slice(0, width)
}
function padLeft(text, width) {
  var t = String(text)
  while (t.length < width) t = " " + t
  return t.slice(-width)
}
function center(text, width) {
  var w = width || COLS, t = String(text).slice(0, w)
  return pad(new Array(Math.floor((w - t.length) / 2) + 1).join(" ") + t, w)
}
// Holds still at the start of every lap so the beginning can be read. Centered when it fits.
function marquee(text, tick, width) {
  var t = clean(text), w = width || COLS
  if (t.length <= w) return center(t, w)
  var loop = t + "   *   ", hold = 8
  var step = tick % (loop.length + hold)
  var at = step < hold ? 0 : step - hold
  return (loop + loop).slice(at, at + w)
}
function time(seconds) {
  var s = Math.max(0, Math.floor(Number(seconds) || 0)), h = Math.floor(s / 3600)
  var m = Math.floor(s / 60) % 60, r = s % 60
  return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (r < 10 ? "0" : "") + r
}
// A column of dots at a time, five to a character.
function bar(part, width) {
  var dots = Math.max(0, Math.min(width * 5, Math.round(width * 5 * part))), out = ""
  for (var i = 0; i < width; i++) {
    var here = dots - 5 * i
    out += here >= 5 ? "█" : here > 0 ? "▏▎▍▊"[here - 1] : "─"
  }
  return out
}
// Progress as a sound wave of its own for every song: made up from the title, not the real audio.
function wave(part, width, seed) {
  var hash = 7, done = Math.max(0, Math.min(width * 3, Math.round(width * 3 * part))), out = ""
  for (var c = 0; c < seed.length; c++) hash = (hash * 31 + seed.charCodeAt(c)) % 1000003
  for (var i = 0; i < width; i++) {
    hash = (hash * 137 + 911) % 1000003
    var here = Math.min(3, done - 3 * i)
    out += here > 0 ? String.fromCharCode(0xE000 + (hash >> 4) % 8 * 3 + here) : "\ue000"
  }
  return out
}
function line(part, width) {
  var at = Math.max(0, Math.min(width - 1, Math.floor(width * part))), out = ""
  for (var i = 0; i < width; i++) out += i < at ? "━" : i === at ? "●" : "\ue000"
  return out
}
var LEVELS = " ▁▂▃▄▅▆█"
function level(part) { return LEVELS[Math.max(1, Math.min(7, Math.ceil((Number(part) || 0) * 7)))] }
// Digits three characters wide and both lines tall, from the rounded pieces in Glyphs.js.
var DIGITS = { "0": ["╭▔╮", "╰▂╯"], "1": ["▔█ ", "▂█▂"], "2": ["══╮", "╰▂▂"], "3": ["══╮", "▂▂╯"], "4": ["╰▂█", "  █"],
               "5": ["█══", "▂▂╯"], "6": ["╭══", "╰▂╯"], "7": ["▔▔█", "  █"], "8": ["╭═╮", "╰▂╯"], "9": ["╭═╮", "▂▂╯"] }
function bigclock(hhmm, colon) {
  var rows = ["", ""]
  for (var i = 0; i < hhmm.length; i++) {
    var d = DIGITS[hhmm[i]]
    for (var r = 0; r < 2; r++) rows[r] += (i ? " " : "") + (d ? d[r] : colon ? "■" : " ")
  }
  return [center(rows[0]), center(rows[1])]
}
// The last half minute, fourteen dots high, newest on the right.
function graph(name, values) {
  var width = 15, rows = ["", ""], last = values.length ? values[values.length - 1] : null
  var shown = values.slice(-width)
  while (shown.length < width) shown.unshift(0)
  for (var i = 0; i < width; i++) {
    var high = Math.max(1, Math.min(14, Math.ceil(shown[i] / 100 * 14)))
    rows[0] += LEVELS[Math.max(0, high - 7)]
    rows[1] += LEVELS[Math.min(7, high)]
  }
  return [pad(name, 5) + rows[0], pad(percent(last), 5) + rows[1]]
}
function blank() { return [pad("", COLS), pad("", COLS)] }

// now: "16:04:32"; day/month: localized names
function clock(now, day, date, month) {
  var d = clean(day).split("-")[0].toUpperCase(), m = clean(month).toUpperCase()
  var line = d + " " + date + " " + m
  if (line.length > COLS) line = d + " " + date + " " + m.slice(0, 3)
  if (line.length > COLS) line = d.slice(0, 3) + " " + date + " " + m.slice(0, 3)
  return [center(now), center(line)]
}
function media(m, tick) {
  var name = clean(m.artist) ? clean(m.artist) + " - " + clean(m.title) : clean(m.title)
  var top = (m.playing ? "♪ " : "⏸ ") + marquee(name, tick, COLS - 2)
  if (!(m.length > 0)) return [top, center(time(m.position))]
  var left = time(m.position), right = time(m.length)
  var width = COLS - left.length - right.length - 2, part = m.position / m.length
  if (width < 3 || m.style === "none") return [top, center(left + "/" + right)]
  return [top, left + " " + (m.style === "line" ? line(part, width) : m.style === "bar" ? bar(part, width) : wave(part, width, name)) + " " + right]
}
function percent(v) { return v === null || v === undefined || isNaN(v) ? " --%" : padLeft(Math.round(v), 3) + "%" }
function degrees(v) { return v === null || v === undefined || isNaN(v) ? " --C" : padLeft(Math.round(v), 3) + "C" }
function system(s) {
  s = s || {}
  return ["CPU" + percent(s.cpu).padStart(5) + level(s.cpu / 100) + "  " + "RAM" + percent(s.ram).padStart(5) + level(s.ram / 100),
          "TMP" + degrees(s.temp).padStart(5) + level((s.temp - 30) / 65) + "  " + "GPU" + percent(s.gpu).padStart(5) + level(s.gpu / 100)]
}
// Two agents a page, the ones that need you first. words: localized state names.
function agents(list, words, tick, now) {
  if (!list.length) return [center(words.none), pad("", COLS)]
  var order = ["blocked", "done", "working", "idle"], total = {}, count = {}
  list.forEach(function(a) { total[a.name] = (total[a.name] || 0) + 1 })
  var rows = list.map(function(a) {
    var n = count[a.name] = (count[a.name] || 0) + 1
    return { a: a, tail: total[a.name] > 1 ? " " + n : "" }
  }).sort(function(x, y) { return order.indexOf(x.a.state) - order.indexOf(y.a.state) }).map(function(r) {
    var a = r.a, icon = a.state === "working" ? "|/-\\"[tick % 4] : { blocked: "⚠", done: "✓", idle: "⏸" }[a.state]
    var minutes = Math.max(0, Math.floor((now / 1000 - a.since) / 60))
    var right = a.state === "working" ? (minutes < 60 ? minutes + "m" : Math.floor(minutes / 60) + "h") : clean(words[a.state]).slice(0, 8)
    var width = COLS - 3 - right.length
    return icon + " " + pad(clean(a.name).slice(0, width - r.tail.length) + r.tail, width) + " " + right
  })
  var page = Math.floor(tick / 16) % Math.ceil(rows.length / 2)
  return [rows[page * 2], rows[page * 2 + 1] || pad("", COLS)]
}
// "⚠ NAME" over the question.
function needs(a, fallback, tick) { return ["⚠ " + pad(clean(a.name).toUpperCase(), COLS - 2), marquee(a.asks || fallback, tick)] }
function text(lines, tick) { return [marquee(lines[0], tick), marquee(lines[1], tick)] }

// Picks what "auto" means right now.
function resolve(mode, state) {
  if (MODES.indexOf(mode) < 0) mode = "auto"
  if (mode === "media" && !state.hasMedia) return "clock"
  if (mode === "command" && !state.hasCommand) return "system"
  if (mode !== "auto") return mode
  if (state.playing) return "media"
  if (state.agentsBusy) return "agents"
  return state.hasCommand ? "command" : "system"
}

// One line of `busctl --json=short monitor`: [app, summary], or null for anything else.
function notification(line) {
  try {
    var m = JSON.parse(line)
    if (m.type !== "method_call" || m.member !== "Notify" || m.interface !== "org.freedesktop.Notifications") return null
    var d = m.payload.data
    var summary = clean(d[3]).slice(0, 120)
    return summary ? ["✉ " + (clean(d[0]).slice(0, COLS - 2).toUpperCase() || "NOTIFICATION"), summary] : null
  } catch (e) { return null }
}
