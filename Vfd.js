.pragma library
// Everything that decides what 20x2 characters look like. No QML types in here, so it runs under node too.

var COLS = 20
var MODES = ["auto", "clock", "bigclock", "media", "spectrum", "system", "graph", "network", "omarchy",
             "window", "weather", "reminder", "game", "agents", "limits", "command", "off"]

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
    out += here >= 4 ? "█" : here > 1 ? "▌" : "─"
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
var LEVELS = " ▁▁▄▄▄██"
function level(part) { return LEVELS[Math.max(1, Math.min(7, Math.ceil((Number(part) || 0) * 7)))] }
// Digits three characters wide and both lines tall. The triple bar stands in for a middle and a lower stroke.
var DIGITS = { "0": ["█▀█", "█▄█"], "1": ["▀█ ", "▄█▄"], "2": ["▀▀█", "█▄▄"], "3": ["▀▀█", "≡≡█"], "4": ["█▄█", "  █"],
               "5": ["█▀▀", "▄▄█"], "6": ["█▄▄", "█▄█"], "7": ["▀▀█", "  █"], "8": ["█▀█", "█≡█"], "9": ["█▀█", "▀▀█"] }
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
// Players only say that something plays, so this goes by who plays it, from where, and what it is tagged with.
// m: { app, url, id, title, artist, album }; windows: titles of the open windows
function mediaKind(m, windows) {
  var app = clean(m.app).toLowerCase(), url = clean(m.url).toLowerCase(), id = clean(m.id).toLowerCase(), title = clean(m.title).toLowerCase()
  if (/[:/]episode[:/]/.test(url + " " + id) || /podcast|gpodder|audiobook|cozy/.test(app + " " + url)) return "podcast"
  if (/music\.youtube|spotify|soundcloud|bandcamp|deezer|tidal|music\.apple|\.(mp3|flac|ogg|opus|m4a|wav|aac)$/.test(url)) return "music"
  if (/youtube|youtu\.be|twitch|netflix|vimeo|primevideo|disneyplus|hbomax|max\.com|rtp\.pt|sic\.pt|\.(mp4|mkv|webm|avi|mov|m4v|ts)$/.test(url)) return "video"
  if (/spotify|cliamp|rhythmbox|elisa|strawberry|amberol|lollypop|clementine|mpd|cmus|ncspot|tidal|deezer|feishin|quodlibet|youtube.?music|speaker/.test(app)) return "music"
  if (/mpv|vlc|celluloid|totem|showtime|haruna|jellyfin|plex|kodi|stremio|freetube|streamlink/.test(app)) return m.album ? "music" : "video"
  // A browser hides the address, but the tab it plays in is often a window's title.
  var tab = title.length > 2 ? (windows || []).map(function(w) { return clean(w).toLowerCase() }).filter(function(w) { return w.indexOf(title.slice(0, 40)) >= 0 }).join(" ") : ""
  if (/youtube music|spotify|soundcloud|bandcamp|deezer|tidal/.test(tab)) return "music"
  if (/youtube|twitch|netflix|vimeo|prime video|disney\+|hbo max|rtp play/.test(tab)) return "video"
  // Music sites tag an album; video sites do not.
  if (/firefox|chrom|brave|vivaldi|opera|edge|browser|zen|ladybird|plasma/.test(app)) return m.album ? "music" : "video"
  return "music"
}
function media(m, tick) {
  var name = clean(m.artist) ? clean(m.artist) + " - " + clean(m.title) : clean(m.title)
  var top = (!m.playing ? "⏸ " : m.kind === "video" ? "\ue020 " : m.kind === "podcast" ? "\ue021 " : "♪ ") + marquee(name, tick, COLS - 2)
  // A live stream has no end, which players report as the largest number they know: millions of hours.
  if (m.length > 360000) return [top, split((tick % 8 < 4 || !m.playing ? "◉ " : "  ") + (m.live || "LIVE"), m.position > 0 && m.position < 360000 ? time(m.position) : "")]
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
// Two rows with a title on the left and something on the right; the title gives way.
function split(left, right) { return pad(clean(left), COLS - right.length - 1) + " " + right }
function span(seconds) {
  var m = Math.max(0, Math.floor(seconds / 60)), h = Math.floor(m / 60)
  return h >= 24 ? Math.floor(h / 24) + "d" + h % 24 + "h" : h ? h + "h" + (m % 60 < 10 ? "0" : "") + m % 60 : m + "m"
}
function sky(code) {
  if (code === 113) return "☀"
  if (code === 116 || code === 119 || code === 122) return "☁"
  if (code === 143 || code === 248 || code === 260) return "≈"
  if ([200, 386, 389, 392, 395].indexOf(code) >= 0) return "⚡"
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].indexOf(code) >= 0) return "❄"
  return "☂"
}
// The place and temperature, over what it is like and then the day's range, six seconds each.
function weather(w, night, tick) {
  var icon = sky(w.code)
  var top = split((icon === "☀" && night ? "☾" : icon) + " " + clean(w.name).toUpperCase(), w.temp + "°" + w.unit)
  if (tick % 48 < 24 && clean(w.text)) return [top, clean(w.text).length <= COLS ? center(clean(w.text)) : pad(clean(w.text), COLS)]
  return [top, center("↓" + w.low + "° ↑" + w.high + "°  ☂ " + w.rain + "%")]
}
// What is left of each subscription's allowance: how full, then when it starts over.
function limits(list, tick, now) {
  var pages = Math.ceil(list.length / 2), page = Math.floor(tick / 32) % pages, resets = tick % 32 >= 20
  var rows = list.slice(page * 2, page * 2 + 2).map(function(l) {
    var name = pad(clean(l.name).toUpperCase(), 6) + " " + pad(l.span, 3)
    return resets && l.resets > now / 1000 ? name + padLeft("◔ " + span(l.resets - now / 1000), COLS - name.length)
                                           : name + bar(l.percent / 100, 6) + padLeft(l.percent + "%", 4)
  })
  return [rows[0], rows[1] || pad("", COLS)]
}
function rate(bytes) {
  var n = bytes / 1000, units = ["K", "M", "G"], i = 0
  while (n >= 999.5 && i < 2) { n /= 1000; i++ }
  return (n < 10 && i ? n.toFixed(1) : String(Math.round(n))) + units[i]
}
// Down and up, each beside its last few readings on a scale of its own.
function network(history) {
  var now = history.length ? history[history.length - 1] : { down: 0, up: 0 }
  return ["down", "up"].map(function(key) {
    var values = history.slice(-13).map(function(h) { return h[key] })
    while (values.length < 13) values.unshift(0)
    var most = Math.max.apply(null, values.concat([50000]))
    return (key === "down" ? "↓" : "↑") + padLeft(rate(now[key]), 5) + " " + values.map(function(v) { return level(v / most) }).join("")
  })
}
function omarchy(m, updates, words, tick) {
  var top = updates && tick % 32 >= 16 ? center(words.updates) : center(("OMARCHY " + (m.version || "").replace(/-\d+$/, "")).trim())
  return [top, split(words.up + " " + span(m.minutes * 60), words.disk + " " + m.disk + "%")]
}
function windowed(workspace, app, title, tick) {
  var name = clean(app).split(".").pop()
  return [split("▣ " + clean(workspace), name.slice(0, 14)), marquee(title, tick)]
}
function reminder(r, fallback, at, tick, now) {
  return ["◔ " + marquee(r.text || fallback, tick, COLS - 2), center(time(r.at - now / 1000) + "  (" + at + ")")]
}
// The game: its own numbers where it gives any, else its name, how long it has been on, and how hard the computer works.
function game(g, stats, words, tick, now) {
  var m = g.match
  if (m && m.game === "cs2" && m.kills !== undefined) {
    var own = m.team === "CT" ? m.ct : m.t, other = m.team === "CT" ? m.t : m.ct
    var left = m.health > 0 ? "♥" + m.health + " \ue022" + m.armor : "\ue023 " + words.dead
    // Money while there is something to buy, bullets once it is under way.
    var right = m.turn === "live" && m.clip >= 0 && m.health > 0 ? m.clip + "/" + Math.max(0, m.reserve) : "$" + m.money
    return [m.bomb && tick % 8 < 4 ? center("⚠ " + words.bomb + " ⚠") : split(left, right),
            split("K" + m.kills + " D" + m.deaths + " A" + m.assists, m.team + " " + own + ":" + other)]
  }
  if (m && m.game === "rocket") {
    var top = split(words.blue + " " + m.blue + "-" + m.orange + " " + words.orange, (m.overtime ? "+" : "") + time(m.clock))
    if (m.goals === undefined) return [top, center(m.over ? words.over : m.overtime ? words.overtime : g.name)]
    return [top, split("\ue024" + m.goals + " A" + m.assists + " S" + m.saves, m.score + "P")]
  }
  if (m && m.game === "dota") {
    var score = split(m.team === "dire" ? "DIRE " + m.dire + "-" + m.radiant : "RADIANT " + m.radiant + "-" + m.dire, (m.clock < 0 ? "-" : "") + time(Math.abs(m.clock)))
    if (m.kills === undefined) return [score, center(m.state === "post_game" ? words.over : g.name)]
    return [score, split("K" + m.kills + " D" + m.deaths + " A" + m.assists, m.alive ? m.gold + "G" : "\ue023 " + m.respawn + "s")]
  }
  if (m && m.game === "thunder") {
    if (m.kind === "air") return [split(m.speed + " km/h", m.height + " m"), split((m.climb > 0 ? "+" : "") + m.climb + " m/s", m.fuel >= 0 ? words.fuel + " " + m.fuel + "%" : "")]
    var crew = m.crew >= 0 ? words.crew + " " + m.crew + (m.crews > 0 ? "/" + m.crews : "") : ""
    return [crew ? split(m.speed + " km/h", crew) : center(m.speed + " km/h"), center(clean(m.name))]
  }
  if (m && m.game === "forza") {
    var gear = m.gear === 0 ? "R" : m.gear > 10 ? "N" : String(m.gear)
    // The lap and the place only mean something in a race; the revs are worth a look at any time.
    return [split(m.speed + " km/h", gear), m.place > 0 && tick % 40 < 16 ? split("P" + m.place + "  " + words.lap + " " + (m.lap + 1), time(m.clock)) : bar(Math.min(1, m.revs), COLS)]
  }
  var last = [stats.gpu !== null && stats.gpu >= 0 ? "GPU " + Math.round(stats.gpu) + "%" : "", stats.cpu !== null && stats.cpu >= 0 ? "CPU " + Math.round(stats.cpu) + "%" : "", stats.temp > 0 ? Math.round(stats.temp) + "°" : ""].filter(Boolean)
  var on = span(now / 1000 - g.since)
  return [marquee(g.name, tick, COLS - on.length - 1) + " " + on, center(last.join(" "))]
}
// What just happened in it that deserves a shout: { lines, seconds } or null.
function gameNews(was, m, words) {
  if (!was || !m || was.game !== m.game) return null
  if (m.game === "cs2") {
    if (m.kills === undefined || m.phase === "warmup") return null
    var own = m.team === "CT" ? m.ct : m.t, other = m.team === "CT" ? m.t : m.ct, score = own + " : " + other
    if (m.phase === "gameover" && was.phase !== "gameover") return { lines: [own > other ? words.victory : own < other ? words.defeat : words.draw, score], seconds: 10 }
    if (m.turn === "over" && was.turn !== "over" && m.winner) return { lines: [m.winner === m.team ? words.roundWon : words.roundLost, score], seconds: 4 }
    if (m.roundKills > was.roundKills && m.health > 0)
      return { lines: [["", words.kill, words.kill + " x2", words.kill + " x3", words.kill + " x4", "ACE!"][Math.min(5, m.roundKills)], m.headshots > was.headshots ? "HEADSHOT" : "♥" + m.health], seconds: m.roundKills >= 5 ? 5 : 2 }
  }
  if (m.game === "rocket") {
    if ((m.goal || 0) > (was.goal || 0)) return { lines: ["\ue024 " + words.goal + " \ue024", m.scorer + (m.speed > 0 ? "  " + Math.round(m.speed) + " km/h" : "")], seconds: 4 }
    if (m.over && !was.over && m.team >= 0) return { lines: [(m.team === 0) === (m.blue > m.orange) ? words.victory : words.defeat, m.blue + " - " + m.orange], seconds: 10 }
  }
  if (m.game === "dota" && m.kills !== undefined && was.kills !== undefined) {
    if (m.state === "post_game" && was.state !== "post_game" && (m.winner === "radiant" || m.winner === "dire"))
      return { lines: [m.winner === m.team ? words.victory : words.defeat, m.radiant + " - " + m.dire], seconds: 10 }
    if (m.kills > was.kills) return { lines: [words.kill + (m.streak > 1 ? " x" + m.streak : ""), "K" + m.kills + " D" + m.deaths + " A" + m.assists], seconds: 2 }
  }
  if (m.game === "forza" && m.place > 0 && m.lap === was.lap + 1 && m.last > 0)
    return { lines: [words.lap + " " + m.lap + "  " + time(m.last) + "." + Math.floor(m.last * 10 + 0.01) % 10, m.best > 0 && m.last <= m.best ? words.best : ""], seconds: 4 }
  return null
}
function volume(part, muted, words) {
  return [split(muted ? words.muted : words.volume, Math.round(part * 100) + "%"), bar(muted ? 0 : Math.min(1, part), COLS)]
}
function text(lines, tick) { return [marquee(lines[0], tick), marquee(lines[1], tick)] }

// A mode with nothing to say gives way to one that has. "auto" is left for pick() below.
function resolve(mode, state) {
  if (MODES.indexOf(mode) < 0) mode = "auto"
  if (mode === "media" && !state.hasMedia) return "clock"
  if (mode === "command" && !state.hasCommand) return "system"
  if (mode === "game" && !state.game) return "auto"
  if (mode === "weather" && !state.hasWeather || mode === "reminder" && !state.hasReminder || mode === "limits" && !state.hasLimits) return "clock"
  return mode
}

// Two displays never show the same thing, and these come down to the same thing.
function topic(mode) { return mode === "bigclock" ? "clock" : mode === "graph" ? "system" : mode }

// What is worth a look right now. share: how long it deserves next to the others. gap: seconds before it is worth
// another look, 0 for what is happening as you watch. The weather does not change every ten seconds.
function interest(s) {
  if (s.reminderIn >= 0 && s.reminderIn <= 300) return [{ mode: "reminder", share: 1, gap: 0 }]
  var list = []
  function add(mode, share, gap) { list.push({ mode: mode, share: share, gap: gap }) }
  if (s.playing) { add("media", 2.5, 0); if (!s.video) add("spectrum", 1.5, 0) }
  if (s.game) add("game", 2.5, 0)
  if (s.agentsBusy) add("agents", 2, 0)
  if (s.cpu > 70 || s.gpu > 70 || s.temp > 80) add("system", 1.5, 30)
  if (s.down > 2000000 || s.up > 2000000) add("network", 1, 30)
  if (s.hasCommand) add("command", 1, 60)
  if (s.reminderIn >= 0 && s.reminderIn <= 3600) add("reminder", 0.7, 300)
  if (s.hasWeather) add("weather", 1.2, s.rain >= 60 ? 300 : 900)
  if (s.hasLimits) add("limits", 0.8, s.limit >= 75 ? 240 : 1200)
  if (s.updates) add("omarchy", 0.6, 3600)
  add("clock", 0.7, 300)
  add("bigclock", 0.7, 300)
  return list
}
// What an "auto" display shows. slot remembers between calls: { mode, until }; seen, shared by both: { mode: when }.
// allowed: modes it may use; taken: what the other display shows; jump: something that just began, shown at once.
function pick(slot, seen, state, allowed, taken, jump, now, base) {
  if (taken === "reminder") { var rest = {}; for (var key in state) rest[key] = state[key]; rest.reminderIn = -1; state = rest }
  var urgent = state.reminderIn >= 0 && state.reminderIn <= 300
  function may(mode) { return topic(mode) !== topic(taken) && (allowed.indexOf(mode) >= 0 || urgent && mode === "reminder") }
  // Two faces of one clock: they take turns, and together count as one page.
  var face = may("bigclock") && (!may("clock") || (seen.bigclock || 0) < (seen.clock || 0)) ? "bigclock" : "clock"
  function when(mode) { return topic(mode) !== "clock" || seen.clock === undefined && seen.bigclock === undefined ? seen[mode] : Math.max(seen.clock || 0, seen.bigclock || 0) }
  var pool = interest(state).filter(function(p) { return may(p.mode) && (topic(p.mode) !== "clock" || p.mode === face) })
  // In the middle of a game that is the one thing to show; whatever else there is goes to the other display.
  if (state.gaming && !urgent && may("game")) pool = [{ mode: "game", share: 1, gap: 0 }]
  function find(mode) { return pool.filter(function(p) { return p.mode === mode })[0] }
  var next = jump && slot.mode !== jump ? find(jump) : null
  if (urgent && slot.mode !== "reminder") next = find("reminder") || next
  if (state.gaming && !urgent && slot.mode !== "game") next = find("game") || next
  var over = !slot.mode || topic(slot.mode) === topic(taken) || resolve(slot.mode, state) !== slot.mode
    || slot.mode !== "clock" && slot.mode !== "off" && !may(slot.mode) || !state.playing && (slot.mode === "media" || slot.mode === "spectrum")
  if (!next && !over && now < slot.until) { seen[slot.mode] = now; return slot.mode }
  // Otherwise, of what is due, whichever has not been seen for longest; on a tie, the one higher up.
  function order(a, b) { return (when(a) === undefined ? -1 : when(a)) - (when(b) === undefined ? -1 : when(b)) }
  if (!next) next = pool.filter(function(p) { return !p.gap || when(p.mode) === undefined || now - when(p.mode) >= p.gap * base / 10 })
    .sort(function(a, b) { return order(a.mode, b.mode) || pool.indexOf(a) - pool.indexOf(b) })[0]
  // Nothing new to say: rest on something that is good to have there anyway.
  if (!next) next = { share: 0.7, mode: ["system", face].filter(may).sort(order)[0] || (topic(taken) !== "clock" ? "clock" : "off") }
  slot.mode = next.mode
  slot.until = now + base * next.share
  seen[next.mode] = now
  return next.mode
}

// Both displays, [top, bottom], each fixed or "auto". Where they would say the same, the one that was not asked for
// exactly that gives way.
function pair(top, bottom, state) {
  var t = resolve(top, state), b = resolve(bottom, state)
  if (t === "auto" || t === "off" || topic(t) !== topic(b)) return [t, b]
  // Both were asked for, as with a clock and a big clock: the big clock, or the graph, is the one that was picked specially.
  if (top === t && bottom === b && t !== b) return b === "bigclock" || b === "graph" ? ["auto", b] : [t, "auto"]
  return top === t ? [t, "auto"] : ["auto", b]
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
