.pragma library
// Little films for when nothing is going on. Both displays are one stage of four lines, the upper two on one and the
// lower two on the other. Four steps a second, and a film can be asked for any moment in between.
// A display has room for nine shapes of our own at a time, takes a tenth of a second to learn one, and wears a little each
// time. So a film uses built-in characters and one set of up to nine, learnt when it begins.
var COLS = 20, WIDTH = 119
var LENGTH = 240   // steps in a film: a minute

function stage() { return [0, 1, 2, 3].map(function() { return "                    ".split("") }) }
// A space leaves what is behind it alone.
function put(c, x, y, text) {
  x = Math.round(x)
  if (!c[y]) return
  for (var i = 0; i < text.length; i++) if (text.charAt(i) !== " " && x + i >= 0 && x + i < COLS) c[y][x + i] = text.charAt(i)
}
// The same "random" number for the same question, so that a film can be worked out from any step.
function chance(n) { var v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

// ---------------------------------------------------------------- the cat makes up its mind as it goes
// A seed gives one whole visit, and the next seed another. It is three characters wide and two lines tall, put together
// from pieces that look the same from either side, so that one set serves it both ways.
var CAT = {
  "\ue100": ["#...#", "##.##", "#####", "#.#.#", "#####", "##.##", ".###."],   // its face
  "\ue101": ["#...#", "##.##", "#####", "#####", "#...#", "#####", ".###."],   // eyes shut
  "\ue102": ["#...#", "##.##", "#.#.#", "#.#.#", "#####", "#...#", ".###."],   // wide awake
  "\ue103": ["#####", "#####", "#####", "#####", ".#.#.", ".#.#.", ".#.#."],   // legs apart
  "\ue104": ["#####", "#####", "#####", "#####", "..##.", "..##.", "..##."],   // legs together
  "\ue105": [".###.", "#####", "#####", "#####", "#####", "#####", "##.##"],   // sitting
  "\ue106": [".....", ".....", ".###.", "#####", "#####", "#####", "#####"],   // curled up
  "\ue107": [".....", ".....", "...##", ".####", "#####", "#####", ".#.#."],   // a mouse running right
  "\ue108": [".....", ".....", "##...", "####.", "#####", "#####", ".#.#."]    // and left
}
var FACE = "\ue100", SHUT = "\ue101", WIDE = "\ue102", APART = "\ue103", CLOSE = "\ue104", SITTING = "\ue105", CURLED = "\ue106"
function drawCat(c, x, y, left, pose, face, step) {
  if (pose === "sleep") return put(c, x, y + 1, left ? face + "▄" + CURLED : CURLED + "▄" + face)
  if (pose === "sit") {
    put(c, x + 1, y, face)
    return put(c, x, y + 1, left ? " " + SITTING + (step ? "~" : "_") : (step ? "~" : "_") + SITTING)
  }
  var tail = step ? "(" : ")"
  put(c, x, y, left ? face + " " + tail : tail + " " + face)
  put(c, x, y + 1, (step ? APART : CLOSE) + "▀" + (step ? CLOSE : APART))
}
var visits = {}
function visit(seed) {
  if (visits[seed]) return visits[seed]
  var acts = [], at = 0, asked = 0, x, y, left, last = "", napped = false, hunted = false, jumps = 0
  function any() { return chance(seed * 97.3 + asked++) }
  function add(steps, paint) { acts.push([at, at + steps, paint]); at += steps }
  function go(to, speed) {
    var from = x, line = y, back = to < from, steps = Math.max(1, Math.ceil(Math.abs(to - from) / speed))
    add(steps, function(c, t) {
      var gone = Math.min(Math.abs(to - from), Math.floor(t * speed))
      drawCat(c, from + (back ? -gone : gone), line, back, "walk", FACE, gone % 2)
    })
    x = to
    left = back
  }
  function sit(steps, face, extra) {
    var here = x, line = y, side = left
    add(steps, function(c, t) {
      drawCat(c, here, line, side, face === SHUT ? "sleep" : "sit", face || (t % 10 < 1.5 ? SHUT : FACE), t % 6 < 3)
      if (extra) extra(c, t, here, line)
    })
  }
  // From one display to the other, past the gap between them.
  function jump() {
    if (x > 11) left = true
    else if (x < 6) left = false
    var from = x, start = y, end = y ? 0 : 2, side = left
    sit(3, WIDE)
    add(5, function(c, t) { drawCat(c, from + (side ? -1 : 1) * Math.round(t), Math.round(start + (end - start) * Math.min(1, t / 4)), side, "walk", WIDE, 1) })
    x += side ? -5 : 5
    y = end
    jumps++
  }
  function mouse(c, x, line, left) { put(c, x, line + 1, left ? "\ue108~" : "~\ue107") }
  var tricks = {
    stroll: function() { var to = Math.floor(any() * 18); go(Math.abs(to - x) < 5 ? (x > 8 ? x - 7 : x + 7) : to, any() < 0.3 ? 2 : 1) },
    look: function() { sit(6 + any() * 6); left = !left; sit(5); left = !left; sit(5) },
    jump: jump,
    // Round and round after its own tail, then too dizzy to stand.
    tail: function() {
      var here = x, line = y, turns = 14 + 2 * Math.floor(any() * 4)
      add(turns, function(c, t) { drawCat(c, here, line, Math.floor(t) % 2 === 1, "walk", FACE, Math.floor(t / 2) % 2) })
      sit(10, WIDE, function(c, t, x, line) { put(c, x, line, Math.floor(t) % 2 ? "* ∙" : "∙ *") })
    },
    fright: function() {
      sit(6)
      sit(5, WIDE, function(c, t, x, line) { put(c, x + 2, line, "!") })
      go(left ? Math.min(17, x + 11) : Math.max(0, x - 11), 3)
    },
    // The mouse gets away, and then strolls by on the other display.
    hunt: function() {
      hunted = true
      var way = x < 9, line = y, other = y ? 0 : 2, from = x, end = way ? 17 : 0
      left = !way
      sit(4)
      go(end, 1.5)
      var paint = acts[acts.length - 1][2]
      acts[acts.length - 1][2] = function(c, t) { paint(c, t); mouse(c, way ? from + 4 + Math.floor(t * 1.7) : from - 3 - Math.floor(t * 1.7), line, !way) }
      sit(9, WIDE, function(c, t, x, line) { put(c, way ? x : x + 2, line, "?") })
      left = !left
      sit(26, "", function(c, t) { mouse(c, way ? COLS - Math.floor(t) : Math.floor(t) - 2, other, way) })
    },
    // Out at one side, in at the other, on the other display.
    portal: function() {
      var out = x > 8
      go(out ? COLS : -3, 1.5)
      y = y ? 0 : 2
      x = out ? -3 : COLS
      go(out ? 2 + Math.floor(any() * 7) : 15 - Math.floor(any() * 7), 1)
    },
    nap: function() {
      napped = true
      sit(44 + Math.floor(any() * 24), SHUT, function(c, t, x, line) {
        var where = left ? x + 1 : x
        if (t > 6) put(c, where, line, ["z", "zZ", "zZz", " Zz"][Math.floor(t / 3) % 4])
        if (line && t > 12) put(c, where + 1 + Math.floor(t / 3) % 3, 1 - Math.floor(t / 6) % 2, "z")   // up through the gap
      })
      sit(5)
    }
  }
  y = any() < 0.5 ? 0 : 2
  left = any() < 0.5
  x = left ? COLS : -3
  go(left ? 15 - Math.floor(any() * 8) : 2 + Math.floor(any() * 8), 1)
  while (at < LENGTH - 44) {
    var room = LENGTH - 32 - at, bag = ["stroll", "stroll", "jump", "jump", "look", "tail", "fright"]
    if (room > 80 && !napped) bag.push("nap")
    if (room > 75 && !hunted) bag.push("hunt", "hunt", "hunt")
    if (room > 60) bag.push("portal")
    var trick = !jumps && at > 40 ? "jump" : bag[Math.floor(any() * bag.length)]
    if (trick !== last) tricks[last = trick]()
  }
  if (at < LENGTH - 32) sit(LENGTH - 28 - at)
  go(x < 9 ? -3 : COLS, 1)
  visits = {}
  return visits[seed] = acts
}
function cat(c, s, seed) {
  var acts = visit(seed)
  for (var i = 0; i < acts.length; i++) if (s >= acts[i][0] && s < acts[i][1]) return acts[i][2](c, s - acts[i][0])
}

// ---------------------------------------------------------------- the others
// A tiling desktop having a busy minute: windows open, make room for each other, and one moves to the other display.
var DESK = [   // when, then the windows there are: [name, left, right, display]
  [0, []],
  [6, [["btop", 0, 19, 0]]],
  [30, [["btop", 0, 9, 0], ["nvim", 10, 19, 0]]],
  [58, [["btop", 0, 5, 0], ["nvim", 6, 12, 0], ["~", 13, 19, 0]]],
  [88, [["btop", 0, 9, 0], ["nvim", 10, 19, 0], ["~", 0, 19, 1]]],
  [116, [["btop", 0, 9, 0], ["nvim", 10, 19, 0], ["~", 0, 9, 1], ["mpv", 10, 19, 1]]],
  [146, [["nvim", 0, 19, 0], ["~", 0, 9, 1], ["mpv", 10, 19, 1]]],
  [176, [["nvim", 0, 19, 0], ["mpv", 0, 19, 1]]],
  [204, [["nvim", 0, 19, 0]]],
  [226, []]
]
function desk(c, s) {
  var k = 0
  while (k + 1 < DESK.length && DESK[k + 1][0] <= s) k++
  var now = DESK[k][1], was = k ? DESK[k - 1][1] : [], part = Math.min(1, (s - DESK[k][0]) / 4)
  part = part * (2 - part)
  function find(list, name) { return list.filter(function(w) { return w[0] === name })[0] }
  function point(w) { var x = (w[1] + w[2]) / 2; return [w[0], x, x, w[3]] }   // where one opens and closes
  var seen = part < 1 ? now.concat(was.filter(function(w) { return !find(now, w[0]) })) : now
  seen.forEach(function(w) {
    var to = find(now, w[0]) || point(w), from = find(was, w[0])
    if (!from || from[3] !== w[3]) from = point(w)
    var left = Math.round(from[1] + (to[1] - from[1]) * part), right = Math.round(from[2] + (to[2] - from[2]) * part), y = w[3] * 2
    if (right - left < 1) return
    var inside = right - left - 1, name = w[0].slice(0, inside), work = ""
    for (var i = 0; i < inside; i++) work += "─"
    put(c, left, y, "┌" + (name + work).slice(0, inside) + "┐")
    put(c, left, y + 1, "└" + work + "┘")
  })
}

// Two paddles and a ball, over both displays. Nobody ever quite wins.
function ball(c, s) {
  // Eight half lines tall: the ball lights the upper or the lower half of a character.
  function fold(v, most) { v = v % (2 * most); return v > most ? 2 * most - v : v }
  var x = 1 + Math.floor(fold(s * 1.1 + 4, 17)), y = Math.floor(fold(s * 0.43 + 2, 7.99))
  var ahead = fold(s * 0.43 + 2, 7.99) / 2 - 0.5
  function paddle(col, late) { var top = Math.max(0, Math.min(2, Math.round(ahead + late))); put(c, col, top, "█"); put(c, col, top + 1, "█") }
  paddle(0, 0.5 * Math.sin(s / 7))
  paddle(19, 0.5 * Math.sin(s / 5))
  put(c, x, Math.floor(y / 2), y % 2 ? "▄" : "▀")
}

// Snow falls past both displays and settles on the lower one.
function snow(c, s) {
  var ground = [], flakes = 12, x, i
  for (x = 0; x < COLS; x++) ground.push(0)
  for (i = 0; i < flakes; i++) {
    var pace = 0.22 + chance(i) * 0.25, fall = Math.ceil(4.5 / pace), first = Math.floor(chance(i + 50) * fall)
    for (var from = first, k = 0; from <= s; from += fall, k++) {
      var seed = i * 31 + k * 7, age = s - from
      x = Math.floor(chance(seed + 3) * COLS)
      if (age < fall) put(c, x + Math.sin(age / 5 + i) * 0.8, Math.floor(age * pace), ["*", "∙", "°"][i % 3])
      else ground[x] += 0.45
    }
  }
  var melt = Math.max(0, s - LENGTH + 20) / 4
  for (x = 0; x < COLS; x++) {
    var deep = Math.round(Math.min(3, (ground[x] * 2 + (ground[x - 1] || 0) + (ground[x + 1] || 0)) / 4) - melt)
    if (deep > 0) c[3][x] = ["▁", "▄", "█"][deep - 1]
  }
}

// Fish go by, and bubbles rise from one display to the next.
var FISH = [["><(((°>", 3, 0.4, 0], ["<°)))><", 1, -0.33, 40], ["><>", 2, 0.7, 70], ["<><", 0, -0.55, 110], ["><((((°>", 3, 0.3, 130], ["><>", 1, 0.6, 165], ["<°)))><", 2, -0.45, 175]]
function sea(c, s) {
  for (var n = 0; n < 9; n++) {
    var age = s - 10 - n * 24
    if (age >= 0 && age < 26) put(c, 1 + chance(n + 7) * 17 + Math.sin(age / 3) * 0.7, 3 - Math.floor(age / 6.5), age < 8 ? "∙" : age < 17 ? "°" : "o")
  }
  FISH.forEach(function(f) {
    if (s < f[3]) return
    var gone = Math.floor((s - f[3]) * Math.abs(f[2]))
    put(c, f[2] > 0 ? gone - f[0].length : COLS - gone, f[1], f[0])
  })
}

// Somebody is typing on the display above; the answer comes on the one below.
var TALK = [["make coffee", "make: *** no beans"], ["uptime", "too long. go to bed"], ["ls ~/ideas", "one more than before"], ["exit", "there is no exit"]]
function shell(c, s) {
  var part = LENGTH / TALK.length, talk = TALK[Math.floor(s / part) % TALK.length], t = s % part, cursor = Math.floor(s / 2) % 2 ? "_" : " "
  var typed = Math.max(0, Math.min(talk[0].length, Math.floor((t - 4) * 0.8))), done = 6 + talk[0].length / 0.8
  put(c, 0, 1, "~ > " + talk[0].slice(0, typed) + (t < done ? cursor : ""))
  if (t > done + 3) put(c, 0, 2, talk[1].slice(0, Math.floor((t - done - 3) * 2)))
}

// A picture of your own (rows of dots from picture.py) puts itself together character by character, and comes apart again.
// A low one visits each display in turn; a tall one takes both, without counting the frame between them.
function picture(c, s, dots, art) {
  var lit = {}, known = {}, count = 0
  var low = dots.length <= 16, half = s % (LENGTH / 2), second = s >= LENGTH / 2, left = Math.floor((WIDTH - dots[0].length) / 2)
  var top = Math.floor(((low ? 16 : 32) - dots.length) / 2), shown = half < 100 ? half / 44 : (118 - half) / 16
  for (var y = 0; y < dots.length; y++) {
    var row = top + y + (low && second ? 16 : 0), l = Math.floor(row / 8), inside = row % 8
    if (inside === 7) continue   // between two lines
    for (var x = 0; x < dots[y].length; x++) {
      if (dots[y].charAt(x) !== "#" || (left + x) % 6 === 5) continue   // the last: between two characters
      var col = Math.floor((left + x) / 6), turn = low || second ? (second ? COLS - 1 - col : col) / COLS * 0.7 + chance(col * 4 + l) * 0.3 : chance(col * 4 + l + 9)
      if (turn < shown) lit[l + ":" + col] = lit[l + ":" + col] || {}, lit[l + ":" + col][inside * 5 + (left + x) % 6] = true
    }
  }
  for (var cell in lit) {
    var rows = [], at = cell.split(":")
    for (var r = 0; r < 7; r++) { var line = ""; for (var d = 0; d < 5; d++) line += lit[cell][r * 5 + d] ? "#" : "."; rows.push(line) }
    var key = rows.join("")
    if (key.indexOf(".") < 0) { c[at[0]][at[1]] = "█"; continue }
    if (!known[key]) { known[key] = String.fromCharCode(0xE100 + count++); art[known[key]] = rows }
    c[at[0]][at[1]] = known[key]
  }
}

var FILMS = { cat: cat, desk: desk, ball: ball, shell: shell, sea: sea, snow: snow }
var NAMES = ["cat", "desk", "ball", "shell", "sea", "snow"]

// Moment n, in steps, of one film, or of all of them in a row when it has no name. Another seed gives another visit
// from the cat. Returns { screens: [[line, line], [line, line]], art: { character: seven rows of dots } }.
function play(n, name, dots, seed) {
  var c = stage(), art = {}, all = dots ? NAMES.concat("picture") : NAMES, which = all.indexOf(name) >= 0 ? name : all[Math.floor(n / LENGTH) % all.length]
  if (which === "picture") picture(c, n % LENGTH, dots, art)
  else {
    if (which === "cat") art = CAT
    FILMS[which](c, n % LENGTH, (seed || 0) + Math.floor(n / LENGTH))
  }
  var lines = c.map(function(row) { return row.join("") })
  return { screens: [[lines[0], lines[1]], [lines[2], lines[3]]], art: art }
}
