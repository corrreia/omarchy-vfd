.pragma library
// Little films for when nothing is going on. Both displays are one stage of four lines, the upper two on one and the
// lower two on the other. Four steps a second, and a film can be asked for any moment in between.
// A display has room for nine shapes of our own at a time, takes a tenth of a second to learn one, and wears a little each
// time. So every film brings a set for each display, learnt while the stage is still empty.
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

// ---------------------------------------------------------------- shapes of our own
var ART = {}, SETS = {}   // { character: seven rows of dots }, { set: [characters] }
// The character for one of ours, seven rows of five dots, in this set. Built-in ones cost nothing.
function piece(set, rows) {
  var key = rows.join("")
  if (key.indexOf("#") < 0) return " "
  if (key.indexOf(".") < 0) return "█"
  if (key === "####################...............") return "▀"
  SETS[set] = SETS[set] || []
  var known = SETS[set].filter(function(char) { return ART[char].join("") === key })[0]
  if (!known) { known = String.fromCharCode(0xE100 + Object.keys(ART).length); ART[known] = rows; SETS[set].push(known) }
  return known
}
function mirror(rows) { return rows.map(function(row) { return row.split("").reverse().join("") }) }
// A drawing one line tall, cut into characters. The sixth column of dots, between two characters, is not seen.
function strip(set, sprite, shift, mirrored) {
  var line = []
  for (var cell = 0; cell * 6 < sprite[0].length + shift; cell++) {
    var rows = sprite.map(function(from) { var row = ""; for (var x = 0; x < 5; x++) row += from.charAt(cell * 6 + x - shift) === "#" ? "#" : "."; return row })
    line.push(piece(set, mirrored ? mirror(rows) : rows))
  }
  return line
}
// Both displays, or either.
function sets(upper, lower) { return [upper, lower || upper].map(function(set) { return SETS[set].join("") }) }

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
var POSES = {}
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
        rows.push(row)
      }
      line.push(piece(set, mirrored ? mirror(rows) : rows))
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
    if (s < acts[i][1] || i === acts.length - 1) { acts[i][2](c, Math.min(s, acts[i][1] - 0.01) - acts[i][0]); return sets(acts[i][3][0], acts[i][3][1]) }
}

// ---------------------------------------------------------------- the others
// A tiling desktop having a busy minute: windows open, fill with text, make room for each other, and one moves to the
// other display.
var PANE = { left: ["#####", "#####", "#....", "#.###", "#....", "#.##.", "#...."], top: ["#####", "#####", ".....", "#####", ".....", "###.#", "....."],
             bare: ["#####", "#####", ".....", ".....", ".....", ".....", "....."], right: ["#####", "#####", "....#", "....#", "....#", "....#", "....#"],
             low: ["#....", "#.###", "#....", "#.#..", "#....", "#....", "#####"], text: [".....", "##.##", ".....", "####.", ".....", ".....", "#####"],
             floor: [".....", ".....", ".....", ".....", ".....", ".....", "#####"], corner: ["....#", "....#", "....#", "....#", "....#", "....#", "#####"],
             cursor: [".....", "####.", "####.", "####.", "####.", ".....", "#####"] }
for (var pane in PANE) PANE[pane] = piece("desk", PANE[pane])
var DESK = [   // when, then the windows there are: [name, left, right, display]
  [0, []],
  [8, [["a", 0, 19, 0]]],
  [36, [["a", 0, 9, 0], ["b", 10, 19, 0]]],
  [64, [["a", 0, 5, 0], ["b", 6, 12, 0], ["c", 13, 19, 0]]],
  [92, [["a", 0, 9, 0], ["b", 10, 19, 0], ["c", 0, 19, 1]]],
  [120, [["a", 0, 9, 0], ["b", 10, 19, 0], ["c", 0, 9, 1], ["d", 10, 19, 1]]],
  [148, [["b", 0, 19, 0], ["c", 0, 9, 1], ["d", 10, 19, 1]]],
  [178, [["b", 0, 19, 0], ["d", 0, 19, 1]]],
  [206, [["b", 0, 19, 0]]],
  [228, []]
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
    var born = 0, inside = right - left - 1
    for (var b = k; b >= 0 && find(DESK[b][1], w[0]); b--) born = DESK[b][0]
    // Text comes in line by line, with a gap here and there; the one opened last has the cursor.
    var typed = Math.floor((s - born - 4) * 1.2), top = PANE.left, low = PANE.low
    for (var i = 0; i < inside; i++) {
      var word = chance(i * 7 + w[0].charCodeAt(0) * 13) < 0.75, more = chance(i * 5 + w[0].charCodeAt(0) * 31) < 0.6 && i < inside - 1
      top += i < typed && word ? PANE.top : PANE.bare
      low += i === typed - inside && w === now[now.length - 1] ? PANE.cursor : i < typed - inside && more ? PANE.text : PANE.floor
    }
    put(c, left, y, top + PANE.right)
    put(c, left, y + 1, low + PANE.corner)
  })
  return sets("desk")
}

// Two paddles and a ball, over both displays. Nobody ever quite wins. The ball has six places in a character.
var BALLS = [0, 1, 2, 3, 4, 5].map(function(place) {
  var rows = []
  for (var y = 0; y < 7; y++) rows.push(y >= (place >> 1) * 2 && y < (place >> 1) * 2 + 3 ? (place % 2 ? "..###" : "###..") : ".....")
  return piece("ball", rows)
})
var PADDLES = [piece("ball", ["...##", "...##", "...##", "...##", "...##", "...##", "...##"]), piece("ball", ["##...", "##...", "##...", "##...", "##...", "##...", "##..."])]
var NET = piece("ball", ["....#", "....#", ".....", ".....", "....#", "....#", "....."])
function ball(c, s) {
  function fold(v, most) { v = v % (2 * most); return v > most ? 2 * most - v : v }
  var x = 2 + Math.floor(fold(s * 1.7 + 9, 35.99)), high = fold(s * 0.62 + 3, 11.99), y = Math.floor(high)
  function paddle(side, late) { var top = Math.max(0, Math.min(2, Math.round(high / 3 - 1 + late))); put(c, side * 19, top, PADDLES[side]); put(c, side * 19, top + 1, PADDLES[side]) }
  for (var line = 0; line < 4; line++) put(c, 9, line, NET)
  paddle(0, x < 14 ? 0 : 0.8 * Math.sin(s / 9))
  paddle(1, x > 25 ? 0 : 0.8 * Math.sin(s / 7))
  put(c, x >> 1, Math.floor(y / 3), BALLS[y % 3 * 2 + x % 2])
  return sets("ball")
}

// A winter night: the moon above, a tree and a snowman below, and snow that settles.
var STAR = ["..#..", "#.#.#", ".###.", "#.#.#", "..#.."], CRUMB = [".#...", "###..", ".#..."], NONE = "....."
var MOON = ["....####...", "..####.....", ".####......", ".###.......", "####.......", "####.......", "####.......", "####.......", "####......#", ".####...##.", ".#########.", "..#######..", "....###...."]
var FLAKES = {}, SKY = cut("snow above", MOON, 0, false)
;["snow above", "snow below"].forEach(function(set) {
  FLAKES[set] = [[piece(set, STAR.concat([NONE, NONE])), piece(set, [NONE, NONE].concat(STAR))],
                 [0, 2, 4].map(function(top) { var rows = []; for (var y = 0; y < 7; y++) rows.push(CRUMB[y - top] || NONE); return piece(set, rows) })]
})
var TREE = [piece("snow below", ["..#..", "..#..", ".###.", ".###.", "#####", ".###.", "#####"]), piece("snow below", [".###.", "#####", ".###.", "#####", "#####", "..#..", "..#.."])]
var SNOWMAN = [piece("snow below", [".###.", ".###.", "#####", ".###.", "#.#.#", "#####", ".###."]), piece("snow below", [".###.", "#####", "##.##", "#####", "##.##", "#####", ".###."])]
function snow(c, s) {
  var ground = [], flakes = 13, x, i
  for (i = 0; i < 2; i++) put(c, 15, i, SKY[i].join(""))
  for (x = 0; x < COLS; x++) ground.push(0)
  for (i = 0; i < flakes; i++) {
    var steps = i % 3 ? 3 : 2, pace = 0.24 + chance(i) * 0.22, fall = Math.ceil(4 / pace), first = Math.floor(chance(i + 50) * fall)
    for (var from = first, k = 0; from <= s; from += fall, k++) {
      var seed = i * 31 + k * 7, age = s - from
      x = Math.floor(chance(seed + 3) * COLS)
      if (age >= fall) { ground[x] += 0.25; continue }
      var high = age * pace, line = Math.min(3, Math.floor(high))
      put(c, x, line, FLAKES[line < 2 ? "snow above" : "snow below"][steps - 2][Math.min(steps - 1, Math.floor((high - line) * steps))])
    }
  }
  var melt = Math.max(0, s - LENGTH + 20) / 4
  for (x = 0; x < COLS; x++) {
    var deep = Math.round(Math.min(3, (ground[x] * 2 + (ground[x - 1] || 0) + (ground[x + 1] || 0)) / 4) - melt)
    if (deep > 0) c[3][x] = ["_", "▄", "█"][deep - 1]
  }
  ;[2, 4, 17].forEach(function(at) { c[2][at] = TREE[0]; c[3][at] = TREE[1] })
  if (s > 70) c[3][11] = SNOWMAN[1]   // somebody is building one
  if (s > 100) c[2][11] = SNOWMAN[0]
  return sets("snow above", "snow below")
}

// Fish go by, one way above and the other below, and bubbles rise from one display to the next.
var FISH = [["......###..", "#....#####.", "##..#####.#", ".##########", "##..#######", "#....#####.", "......###.."],
            ["......###..", ".....#####.", "#...#####.#", "###########", "#...#######", ".....#####.", "......###.."]]   // its tail beats
var FRY = [".....", ".....", "#.##.", "###.#", "#.##.", ".....", "....."]
var SEA = {}
;["sea above", "sea below"].forEach(function(set, below) {
  SEA[set] = { fish: [strip(set, FISH[0], 0, !below), strip(set, FISH[1], 3, !below)], fry: piece(set, below ? FRY : mirror(FRY)),
               bubble: piece(set, [".....", ".....", "..#..", ".#.#.", "..#..", ".....", "....."]) }
})
SEA.ring = piece("sea above", [".....", ".###.", "#..##", "#...#", "#...#", ".###.", "....."])
SEA.weed = [["..#..", ".##..", ".#...", ".##..", "..##.", "...#.", "..##."], ["..#..", "..##.", "...#.", "..##.", ".##..", ".#...", ".##.."]].map(function(rows) { return piece("sea below", rows) })
var SWIM = [[3, 1.1, 0], [0, 0.9, 6], [1, 1.5, 62, true], [2, 1.3, 58], [1, 0.8, 96], [3, 1.6, 104, true], [2, 0.9, 128], [0, 1.4, 140], [3, 1.2, 172], [1, 1.1, 178], [0, 1.7, 196, true]]   // line, speed, when, a small one
function sea(c, s) {
  [3, 8, 9, 15].forEach(function(x) { put(c, x, 3, SEA.weed[(Math.floor(s / 5) + x) % 2]) })
  for (var n = 0; n < 9; n++) {
    var age = s - 10 - n * 24
    if (age >= 0 && age < 26) { var line = 3 - Math.floor(age / 6.5); put(c, 1 + chance(n + 7) * 17 + Math.sin(age / 3) * 0.7, line, line ? SEA[line < 2 ? "sea above" : "sea below"].bubble : SEA.ring) }
  }
  SWIM.forEach(function(f) {
    if (s < f[2]) return
    var below = f[0] > 1, kind = SEA[below ? "sea below" : "sea above"], half = Math.floor((s - f[2]) * f[1]) - 5, cells = f[3] ? [kind.fry] : kind.fish[(half % 2 + 2) % 2]
    cells.forEach(function(char, i) { var x = Math.floor(half / 2) + i; put(c, below ? x : COLS - 1 - x, f[0], char) })
  })
  return sets("sea above", "sea below")
}

// Somebody is typing on the display above; the answer comes on the one below.
var TALK = [["make coffee", "make: *** no beans"], ["uptime", "too long. go to bed"], ["ls ~/ideas", "one more than before"], ["exit", "there is no exit"]]
function shell(c, s) {
  var part = LENGTH / TALK.length, talk = TALK[Math.floor(s / part) % TALK.length], t = s % part, cursor = Math.floor(s / 2) % 2 ? "_" : " "
  var typed = Math.max(0, Math.min(talk[0].length, Math.floor((t - 4) * 0.8))), done = 6 + talk[0].length / 0.8
  put(c, 0, 1, "~ > " + talk[0].slice(0, typed) + (t < done ? cursor : ""))
  if (t > done + 3) put(c, 0, 2, talk[1].slice(0, Math.floor((t - done - 3) * 2)))
}

// ---------------------------------------------------------------- effects from Omarchy's screensaver
// After four of the effects it plays, which come from TerminalTextEffects by ChrisBuilds; written anew for four short lines.
// What they bring in is the time, large on one display, and the date on the other. Half way they change places.
var DIGIT = ["╭", "▔", "╮", "╰", "▂", "╯", "═"]   // what the large digits are made of, from Glyphs.js
var RUNES = [["#####", "....#", "..#.#", "..##.", "..#..", ".#...", "#...."], ["..#..", "#####", "#...#", "....#", "...#.", "..#..", ".#..."]].map(function(rows) { return piece("matrix", rows) })
SETS.matrix = SETS.matrix.concat(DIGIT)
SETS.decrypt = SETS.matrix
SETS.waves = DIGIT.concat("▆")
SETS.beams = DIGIT.concat("▎")
var CIPHER = "0123456789#$%&@?=+<>*" + RUNES.join("") + RUNES.join("")
function cipher(x, y, t) { return CIPHER.charAt(Math.floor(chance(x * 7.7 + y * 131 + t * 17.3) * CIPHER.length)) }
var TURN = LENGTH / 2, LEAVE = TURN - 22   // it is there until LEAVE
// Calls paint(x, y, character of the text, moment, a seed) for every place; what it returns is shown.
function effect(set, paint) {
  return function(c, s, seed, words) {
    var second = s >= TURN, t = s % TURN, text = stage(), blocks = second ? [words.small, words.big] : [words.big, words.small]
    blocks.forEach(function(lines, k) { lines.forEach(function(line, r) { put(text, Math.floor((COLS - line.trim().length) / 2), k * 2 + r, line.trim()) }) })
    // The two lines of a large digit must stay in step, spaces and all.
    words.big.forEach(function(line, r) { for (var x = 0; x < COLS; x++) text[(second ? 2 : 0) + r][x] = line.charAt(x) || " " })
    for (var y = 0; y < 4; y++) for (var x = 0; x < COLS; x++) c[y][x] = paint(x, y, text[y][x], t, seed * 3 + (second ? 50 : 0))
    return sets(set)
  }
}
// Rain in columns; out of it the text appears, and the rain takes it again.
var matrix = effect("matrix", function(x, y, char, t, seed) {
  var here = chance(x * 5 + y * 41 + seed), shown = t > 40 + here * 24 && t < LEAVE + here * 12
  if (shown && char !== " ") return char
  if (t > 58 && t < LEAVE - 6 || t > TURN - 3) return " "
  var pace = 0.45 + chance(x + seed) * 0.6, round = 7 + Math.floor(chance(x + 60 + seed) * 7), tail = 2 + Math.floor(chance(x + 90 + seed) * 2)
  var from = t < 60 ? 6 : LEAVE - 6, age = (t - from) * pace - chance(x * 3 + seed) * 12
  if (age < 0) return " "
  var behind = Math.floor(age % round) - y
  return behind < 0 || behind > tail ? " " : behind === tail ? "∙" : cipher(x, y, Math.floor(age / round) + (chance(x + y * 9 + Math.floor(t / 3)) < 0.15 ? t : 0))
})
// Typed as nonsense, which then gives way to what it says, here and there.
var decrypt = effect("decrypt", function(x, y, char, t, seed) {
  if (char === " ") return " "
  var here = chance(x * 5 + y * 41 + seed), typed = 7 + ((y % 2) * COLS + x) * 0.45, solved = 34 + here * 30, lost = LEAVE + here * 8, gone = LEAVE + 10 + chance(x + y * 29) * 8
  if (t < typed || t > gone) return " "
  if (t >= solved && t < lost) return char
  return cipher(x, y, Math.floor(t + here * 2 >> 1))
})
// Beams run along the lines and down the columns, and leave the text where they have been.
var beams = effect("beams", function(x, y, char, t, seed) {
  var leaving = t >= LEAVE, from = leaving ? LEAVE : 8, shown = leaving
  var start = from + chance(y + seed) * (leaving ? 5 : 22), speed = (leaving ? 1.8 : 0.8) + chance(y + 9 + seed) * 0.8, along = chance(y + 20 + seed) < 0.5 ? x : COLS - 1 - x
  var ahead = Math.floor((t - start) * speed) - along
  if (ahead >= 0 && ahead < 5 && t >= start) return ahead < 3 ? "▂" : "_"
  if (ahead >= 5) shown = !leaving
  if (!leaving) {
    var column = 10 + chance(x * 3 + 70 + seed) * 34, down = Math.floor((t - column) * 0.9) - (chance(x + 33 + seed) < 0.5 ? y : 3 - y)
    if (chance(x + 120 + seed) < 0.45) {
      if (down === 0 || down === 1) return down ? "▎" : "▌"
      if (down > 1) shown = true
    }
  }
  return shown ? char : " "
})
// Waves roll over both displays, against each other, and the last one leaves the text behind.
var HEIGHTS = ["_", "▂", "▄", "▆", "█", "▆", "▄", "▂", "_", " "]
var waves = effect("waves", function(x, y, char, t) {
  var along = y < 2 ? x : COLS - 1 - x, leaving = t >= LEAVE, at = Math.floor((t - (leaving ? LEAVE : 7)) * (leaving ? 2 : 1.25)) - along * 0.8 | 0
  var last = HEIGHTS.length * (leaving ? 1 : 4)
  if ((t - (leaving ? LEAVE : 7)) * (leaving ? 2 : 1.25) < along * 0.8) return leaving ? char : " "
  return at >= last ? (leaving ? " " : char) : HEIGHTS[at % HEIGHTS.length]
})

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

var FILMS = { cat: cat, desk: desk, ball: ball, shell: shell, sea: sea, snow: snow, matrix: matrix, decrypt: decrypt, beams: beams, waves: waves }
var NAMES = ["cat", "desk", "matrix", "ball", "beams", "shell", "decrypt", "sea", "waves", "snow"]

// Moment n, in steps, of one film, or of all of them in a row when it has no name. Another seed gives another visit
// from the cat. `words` is { big: [line, line], small: [line, line] }, the time and the date. Returns { screens: [[line, line], [line, line]], art: { character: seven rows of dots },
// sets: [the characters the upper display should know, the lower one] }.
function play(n, name, dots, seed, words) {
  words = words || { big: ["", ""], small: ["", ""] }
  var c = stage(), art = {}, known, all = dots ? NAMES.concat("picture") : NAMES, turn = Math.floor(n / LENGTH), which = all.indexOf(name) >= 0 ? name : all[turn % all.length]
  if (which === "picture") picture(c, n % LENGTH, dots, art)
  else {
    known = FILMS[which](c, n % LENGTH, (seed || 0) + turn, words)
    // The stage stays empty for a moment: time to learn the shapes. One that needs none lets the next one learn ahead.
    if (known && which !== "cat" && n % LENGTH < 6) c = stage()
    if (!known && !name) { var next = FILMS[all[(turn + 1) % all.length]]; known = next && next(stage(), 0, (seed || 0) + turn + 1, words) }
    if (known) art = ART
  }
  var lines = c.map(function(row) { return row.join("") })
  return { screens: [[lines[0], lines[1]], [lines[2], lines[3]]], art: art, sets: known }
}
