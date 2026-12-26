.pragma library
// Little films for when nothing is going on. Both displays are one stage of four lines, the upper two on one and the
// lower two on the other. Four steps a second, and a film can be asked for any moment in between.
// A display has room for nine shapes of our own at a time, takes a tenth of a second to learn one, and wears a little each
// time. So films use built-in characters, but for the cat, which has its shapes learnt before they are needed.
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
// Seventeen dots wide and thirteen tall. It walks half a character at a time: legs apart when it stands square on the
// characters, together when it is halfway between them. That makes nine shapes a way; sitting and sleeping are another set.
// Each display has nine places of its own. While the cat is on one, the other learns what comes next, and the one it is on
// only learns while it sits still. So the changes go unseen.
var APART = [
  ".#..........#...#", "#...........##.##", "#...........#####", "#...........#.#.#", "#...........#####", "##..........#####",
  ".################", ".##############..", ".##############..", ".##############..", ".#.#........#.#..", ".#.#........#.#..", ".#.#........#.#.."]
var TOGETHER = APART.slice(0, 10).concat(["....##....##.....", "....##....##.....", "....##....##....."])
var SITTING = [
  "#...#.......", "##.##.......", "#####.......", "#.#.#.......", "#####.......", ".####.......",
  ".####.......", ".######.....", ".#######....", ".#######..#.", ".#.#####..#.", ".#.#####..#.", ".#.########."]
var TAIL_DOWN = SITTING.slice(0, 9).concat([".#######....", ".#.#####....", ".#.#####....", ".#.########."])
var BLINK = SITTING.slice(0, 3).concat(["#####"], SITTING.slice(4))
var ASLEEP = ["", "", "", "", "", "", "......######.....", "...##########....", "..#############.#", ".################", ".###########.##.#", ".################", "..##############."]
var BREATH = ["", "", "", "", "", "", "", "...##########....", "..#############.#", ".################", ".###########.##.#", ".################", "..##############."]
var ART = {}, SETS = {}, POSES = {}
// Cuts a drawing into characters: [the upper line, the lower line]. Its feet are on the lowest dot, and the two rows
// between the lines are not seen. Shapes that are not built in get a character of their own in that set.
function cut(set, sprite, shift, mirrored) {
  return [-3, 6].map(function(first) {
    var line = []
    for (var cell = 0; cell < 4; cell++) {
      var rows = []
      for (var y = 0; y < 7; y++) {
        var row = ""
        for (var x = 0; x < 5; x++) row += (sprite[first + y] || "").charAt(cell * 6 + x - shift) === "#" ? "#" : "."
        rows.push(mirrored ? row.split("").reverse().join("") : row)
      }
      var key = rows.join("")
      if (key.indexOf("#") < 0) { line.push(" "); continue }
      if (key.indexOf(".") < 0) { line.push("█"); continue }
      if (key === "####################...............") { line.push("▀"); continue }
      var known = SETS[set].filter(function(char) { return ART[char].join("") === key })[0]
      if (!known) { known = String.fromCharCode(0xE100 + Object.keys(ART).length); ART[known] = rows; SETS[set].push(known) }
      line.push(known)
    }
    return line
  })
}
["right", "left"].forEach(function(way) {
  var left = way === "left"
  SETS[way] = []
  POSES[way] = [cut(way, APART, 0, left), cut(way, TOGETHER, 3, left)]
  // The tail swings: it stays in its character while the cat moves on by half of one.
  POSES[way][1][0][0] = POSES[way][0][0][0]
  SETS[way] = SETS[way].filter(function(char) { return POSES[way].some(function(p) { return p[0].concat(p[1]).indexOf(char) >= 0 }) })
  SETS["rest " + way] = []
  POSES["sit " + way] = [SITTING, TAIL_DOWN, BLINK].map(function(sprite) { return cut("rest " + way, sprite, 0, false) })
  POSES["nap " + way] = [ASLEEP, BREATH].map(function(sprite) { return cut("rest " + way, sprite, 0, left) })
})
function drawPose(c, pose, cell, y, left) {
  for (var line = 0; line < 2; line++)
    for (var i = 0; i < 4; i++) if (pose[line][i] !== " ") put(c, left ? COLS - 1 - cell - i : cell + i, y + line, pose[line][i])
}

var visits = {}
// One visit: what is painted when, and what either display should know by then.
function visit(seed) {
  if (visits[seed]) return visits[seed]
  var acts = [], at = 0, asked = 0, y = 0, way, half, head, knows = [null, null], last = null, napped = false
  function any() { return chance(seed * 97.3 + asked++) }
  function other() { return way === "left" ? "right" : "left" }
  function add(steps, paint) { acts.push([at, at + steps, paint, knows.slice()]); at += steps; last = function(c) { paint(c, steps - 0.01) } }
  function know(line, set) {
    if (knows[line / 2] === set) return
    knows[line / 2] = set
    if (line === y && last) { var still = last; add(6, function(c) { still(c) }); last = still }
  }
  // Half a character a step. `half` counts from the side it came from.
  function walk(cell) {
    know(y, way)
    var from = half, line = y, left = way === "left", mine = way
    if (2 * cell <= from) return
    add(2 * cell - from, function(c, t) { var h = from + Math.floor(t); drawPose(c, POSES[mine][(h % 2 + 2) % 2], Math.floor(h / 2), line, left) })
    half = 2 * cell
    head = left ? COLS - 3 - cell : cell + 2
  }
  function sit(steps, next) {
    know(y, "rest " + way)
    if (next) know(y ? 0 : 2, next)
    var line = y, where = head, mine = way
    add(steps, function(c, t) { drawPose(c, POSES["sit " + mine][t % 13 < 1.5 && t > 2 ? 2 : Math.floor(t / 3) % 2], where, line) })
  }
  function turn(to) { way = to; half = 2 * (way === "left" ? COLS - 3 - head : head - 2) }
  function jump() {
    know(y, way)
    var from = half / 2, start = y, end = y ? 0 : 2, left = way === "left", mine = way
    add(5, function(c, t) { var k = Math.min(2, Math.floor(t / 1.5)); drawPose(c, POSES[mine][0], from + k, start + (end - start) / 2 * k, left) })
    y = end
    half += 4
    head += left ? -2 : 2
  }
  function nap(steps) {
    know(y, "rest " + way)
    var line = y, cell = half / 2, left = way === "left", mine = way, over = left ? head : head - 1
    add(steps, function(c, t) {
      drawPose(c, POSES["nap " + mine][Math.floor(t / 5) % 2], cell, line, left)
      for (var n = 0; n < 2; n++) {   // up it floats, through the gap and out at the top
        var age = t - 6 - 9 * n
        if (age >= 0) { age %= 18; put(c, over + Math.round(Math.sin(age / 3) + age / 9), line - Math.floor(age / 5), age > 9 ? "Z" : "z") }
      }
    })
    napped = true
  }
  function room() { return way === "left" ? head : COLS - 1 - head }   // in front of it

  // In at the top, a rest, on again, and down it jumps.
  way = seed % 2 ? "left" : "right"
  half = -6
  knows = [way, way]
  add(6, function() {})   // time to learn it
  walk(3 + Math.floor(any() * 3))
  sit(14 + any() * 10, way)
  walk(half / 2 + 3 + Math.floor(any() * 4))
  jump()
  sit(10 + any() * 6)
  // Then to and fro, with a nap, and sometimes back up.
  while (at < LENGTH - 88) {
    if (room() < 7 || any() < 0.4 && head > 6 && head < 13) turn(other())
    walk(Math.min(14, half / 2 + 4 + Math.floor(any() * 7)))
    if (!napped && at < LENGTH - 122 && any() < 0.75) nap(50 + any() * 20)
    var again = at < LENGTH - 92 && room() >= 4 && any() < 0.35
    sit(10 + any() * 8, again ? way : null)
    if (again) { jump(); sit(8 + any() * 6) }
  }
  if (room() > 11) turn(other())
  if (at < LENGTH - 46) sit(LENGTH - 40 - at)
  walk(COLS + 1)
  visits = {}
  return visits[seed] = acts
}
function cat(c, s, seed) {
  var acts = visit(seed)
  for (var i = 0; i < acts.length; i++)
    if (s < acts[i][1] || i === acts.length - 1) { acts[i][2](c, Math.min(s, acts[i][1] - 0.01) - acts[i][0]); return acts[i][3].map(function(set) { return SETS[set].join("") }) }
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
// from the cat. Returns { screens: [[line, line], [line, line]], art: { character: seven rows of dots },
// sets: [the characters the upper display should know, the lower one] }.
function play(n, name, dots, seed) {
  var c = stage(), art = {}, sets, all = dots ? NAMES.concat("picture") : NAMES, which = all.indexOf(name) >= 0 ? name : all[Math.floor(n / LENGTH) % all.length]
  if (which === "picture") picture(c, n % LENGTH, dots, art)
  else {
    sets = FILMS[which](c, n % LENGTH, (seed || 0) + Math.floor(n / LENGTH))
    if (sets) art = ART
  }
  var lines = c.map(function(row) { return row.join("") })
  return { screens: [[lines[0], lines[1]], [lines[2], lines[3]]], art: art, sets: sets }
}
