.pragma library
// Little films for when nothing is going on. Both displays are one window, 119 dots wide: the gaps between characters,
// between lines and between the displays are part of it, so things pass behind them. Time runs in steps, four a second,
// and a film can be asked for any moment in between.
// A display remembers one character of ours at a time but keeps what is on the glass, so any dot can be lit; what
// counts is how many characters change in a step. Keep that to about seven a display.
var COLS = 20, WIDTH = 119, HEIGHT = 50, TOPS = [0, 9, 34, 43]   // where each of the four lines begins
var FLOORS = [15, 49]                                            // the lowest dot of either display
var LENGTH = 240                                                 // steps in a film: a minute

var CAT = {
  // Few characters change as it walks: the tail stays level with the back, out of the upper line, and the body is plain.
  walk: [[
    "............#...#", "............##.##", "............#####", "............#.#.#", "............#####", "#...........#####",
    "#################", ".################", "..###############", "..#############..", "..##.##...##.##..", "..#...#...#...#..", "..#...#...#...#.."
  ], [
    "............#...#", "............##.##", "............#####", "............#.#.#", "............#####", "#...........#####",
    "#################", ".################", "..###############", "..#############..", "...####....####..", "....##......##...", "....##......##..."
  ]],
  sit: [[
    ".#...#.......", ".##.##.......", ".#####.......", ".#.#.#.......", ".#####.......", "..####.......", "..#####......", "..######.....",
    "..#######....", "..#######...#", "..#.#####...#", "..#.#####..##", "..#.########."
  ], [
    ".#...#.......", ".##.##.......", ".#####.......", ".#####.......", ".#####.......", "..####.......", "..#####......", "..######.....",
    "..#######....", "..#######....", "..#.#####....", "..#.#####....", "..#.#########"
  ]],
  leap: [[
    "............#...#", "............##.##", "............#####", "#...........#.#.#", "##..........#####", ".##.........#####",
    "..###############", "...############..", "..#############..", ".####......####..", "##............##.", "#..............##", "................."
  ]],
  sleep: [[
    ".................", ".................", ".................", ".................", ".................", ".................",
    "......######.....", "...##########....", "..#############.#", ".################", ".###########.##.#", ".################", "..##############."
  ], [
    ".................", ".................", ".................", ".................", ".................", ".................",
    ".................", ".....########....", "..#############.#", ".################", ".###########.##.#", ".################", "..##############."
  ]]
}
var Z = ["####", "..#.", ".#..", "####"]
var BALL = [".###.", "#####", "#####", "#####", ".###."], FLAT = [".#####.", "#######", ".#####."]
var FISH = [["#...####...", "##.######..", ".#######.#.", ".##########", ".#########.", "##.######..", "#...####..."],
            [".#..####...", ".#.######..", ".#######.#.", ".##########", ".#########.", ".#.######..", ".#..####..."]]
var BUBBLE = [".#.", "#.#", ".#."]

function mirror(sprite) { return sprite.map(function(row) { return row.split("").reverse().join("") }) }
function canvas() { return { lit: {}, text: {} } }
function dot(c, x, y) { if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) c.lit[Math.round(y) * WIDTH + Math.round(x)] = true }
function draw(c, sprite, x, y) {
  for (var r = 0; r < sprite.length; r++)
    for (var i = 0; i < sprite[r].length; i++) if (sprite[r].charAt(i) === "#") dot(c, Math.round(x) + i, Math.round(y) + r)
}
// The same "random" number for the same question, so that a film can be worked out from any step.
function chance(n) { var v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

// The cat makes up its mind as it goes: a seed gives one whole visit, and the next seed another.
var MOUSE = ["...##.", ".#####", "######", "#....."], ASKS = [".##.", "#..#", "..#.", "....", "..#."], STARTLED = ["#", "#", "#", ".", "#"]
var visits = {}
function visit(seed) {
  if (visits[seed]) return visits[seed]
  var acts = [], at = 0, asked = 0, x, level = 0, left, last = "", napped = false, hunted = false, jumps = 0
  function any() { return chance(seed * 97.3 + asked++) }
  function add(steps, paint) { acts.push([at, at + steps, paint]); at += steps }
  function put(c, pose, frame, x, floor, left) {
    var sprite = CAT[pose][frame % CAT[pose].length]
    draw(c, left ? mirror(sprite) : sprite, x, floor - sprite.length + 1)
  }
  function go(to, speed) {
    var from = x, floor = FLOORS[level], back = to < from, steps = Math.max(1, Math.ceil(Math.abs(to - from) / speed))
    add(steps, function(c, t) { put(c, "walk", Math.floor(t * speed / 4), from + (back ? -1 : 1) * Math.min(Math.abs(to - from), t * speed), floor, back) })
    x = to
    left = back
  }
  function sit(steps, extra) {
    var here = x + 2, floor = FLOORS[level], side = left
    add(steps, function(c, t) { put(c, "sit", t % 9 < 2 ? 1 : 0, here, floor, side); if (extra) extra(c, t, here, floor) })
  }
  function jump() {
    var from = x, start = FLOORS[level], end = FLOORS[1 - level]
    if (x > 78) left = true
    else if (x < 24) left = false
    var side = left
    add(8, function(c, t) { var u = t / 8; put(c, "leap", 0, from + (side ? -20 : 20) * u, start + (end - start) * u - 28 * u * (1 - u), side) })
    x += left ? -20 : 20
    level = 1 - level
    jumps++
  }
  var tricks = {
    stroll: function() { var to = 4 + any() * 94; go(Math.abs(to - x) < 20 ? (x > 50 ? x - 30 : x + 30) : to, any() < 0.3 ? 3.2 : 2) },
    look: function() { sit(6 + any() * 8); left = !left; sit(5); left = !left; sit(6) },
    jump: jump,
    // Round and round after its own tail, then too dizzy to stand.
    tail: function() {
      var here = x, floor = FLOORS[level], turns = 14 + 2 * Math.floor(any() * 5)
      add(turns, function(c, t) { var way = Math.floor(t / 2) % 2; put(c, "walk", Math.floor(t), here + (way ? -2 : 2), floor, way === 1) })
      sit(10, function(c, t, x, floor) { for (var i = 0; i < 3; i++) dot(c, x + 4 + 6 * Math.cos(t / 2 + i * 2.1), floor - 14 + 1.5 * Math.sin(t / 2 + i * 2.1)) })
    },
    // Something gives it a fright: straight up in the air.
    fright: function() {
      sit(6)
      var here = x, floor = FLOORS[level], side = left
      add(7, function(c, t) { put(c, "leap", 0, here, floor - 28 * (t / 7) * (1 - t / 7), side); draw(c, STARTLED, side ? here + 20 : here - 4, floor - 11) })
      go(left ? Math.min(98, x + 34) : Math.max(4, x - 34), 4)
    },
    // The mouse gets away, and then goes by on the other display.
    hunt: function() {
      hunted = true
      var way = x < 50, floor = FLOORS[level], other = FLOORS[1 - level], from = x, end = way ? 98 : 4
      function mouse(c, x, floor, left) { draw(c, left ? mirror(MOUSE) : MOUSE, x, floor - 3) }
      left = !way
      sit(5)
      var begun = at
      go(end, 3.4)
      acts[acts.length - 1][2] = (function(paint) { return function(c, t) { paint(c, t); mouse(c, (way ? from + 21 : from - 10) + (way ? 3.6 : -3.6) * t, floor, !way) } })(acts[acts.length - 1][2])
      sit(10, function(c, t, x, floor) { draw(c, ASKS, way ? x - 6 : x + 14, floor - 12) })
      left = !left
      sit(38, function(c, t) { mouse(c, way ? WIDTH - 3.4 * t : -6 + 3.4 * t, other, way) })
    },
    // Out at one side, in at the other, on the other display.
    portal: function() {
      var out = x > 50
      go(out ? WIDTH + 2 : -19, 2.6)
      level = 1 - level
      x = out ? -19 : WIDTH + 2
      go(out ? 12 + any() * 30 : 88 - any() * 30, 2)
    },
    nap: function() {
      napped = true
      var here = x, floor = FLOORS[level], side = left, steps = 44 + Math.floor(any() * 24)
      add(steps, function(c, t) {
        put(c, "sleep", Math.floor(t / 8), here, floor, side)
        for (var n = 0; n < 2; n++) { var age = t - 8 - 20 * n; if (age >= 0) draw(c, Z, here + (side ? -5 : 18) + 2 * Math.sin(age / 5), floor - 13 - age * 0.75) }
      })
      sit(5)
    }
  }
  level = any() < 0.5 ? 0 : 1
  left = any() < 0.5
  x = left ? WIDTH + 2 : -19
  go(left ? 90 - any() * 40 : 10 + any() * 40, 2)
  while (at < LENGTH - 36) {
    var room = LENGTH - 26 - at, bag = ["stroll", "stroll", "jump", "jump", "look", "tail", "fright"]
    if (room > 75 && !napped) bag.push("nap")
    if (room > 90 && !hunted) bag.push("hunt", "hunt", "hunt")
    if (room > 70) bag.push("portal")
    var trick = !jumps && at > 45 ? "jump" : bag[Math.floor(any() * bag.length)]
    if (trick === last || (trick === "look" && last === "nap")) continue
    if (at + (trick === "tail" ? 34 : trick === "fright" || trick === "look" ? 26 : trick === "stroll" ? 48 : 8) > LENGTH - 24) trick = last === "jump" ? "" : "jump"
    if (!trick) break
    tricks[last = trick]()
  }
  var home = x < 50 ? -19 : WIDTH + 2
  if (at < LENGTH - 30) sit(LENGTH - 26 - at)
  go(home, Math.max(2, Math.abs(home - x) / Math.max(1, LENGTH - 1 - at)))
  visits = {}
  return visits[seed] = acts
}
function cat(c, s, seed) {
  var acts = visit(seed)
  for (var i = 0; i < acts.length; i++) if (s >= acts[i][0] && s < acts[i][1]) return acts[i][2](c, s - acts[i][0])
}

// One ball, both displays: it drops through the gap, bounces back up through it, and gets a kick when it tires.
function ball(c, s) {
  var x = 6, y = -6, dx = 2.1, dy = 0, flat = false
  for (var i = 0; i < 2 * s; i++) {   // half steps
    flat = false
    dy += 0.275
    x += dx / 2
    y += dy / 2
    if (x < 0 || x > WIDTH - 5) { dx = -dx; x = Math.max(0, Math.min(WIDTH - 5, x)) }
    if (y > FLOORS[1] - 4) {
      y = FLOORS[1] - 4
      dy = dy < 3.4 ? -7.1 : -dy * 0.86
      flat = true
    }
  }
  if (s > LENGTH - 14 && y < 0) return
  if (flat) draw(c, FLAT, x - 1, FLOORS[1] - 2)
  else draw(c, BALL, x, y)
}

// Snow falls past both displays and settles on the lower one.
function snow(c, s) {
  var ground = [], flakes = 11, x, i
  for (x = 0; x < WIDTH; x++) ground.push(0)
  for (i = 0; i < flakes; i++) {
    var pace = 0.8 + chance(i) * 0.7, fall = Math.ceil((HEIGHT + 4) / pace), first = Math.floor(chance(i + 50) * fall)
    for (var from = -first, k = 0; from <= s; from += fall, k++) {
      var seed = i * 31 + k * 7, age = s - from
      x = Math.round(3 + chance(seed + 3) * (WIDTH - 7))
      if (age < fall) { if (from >= 0) draw(c, i % 3 ? ["##", "##"] : [".#.", "###", ".#."], x + 2 * Math.sin(age / 6 + i), age * pace - 3) }
      else if (from >= 0) for (var w = -5; w <= 5; w++) if (x + w >= 0 && x + w < WIDTH) ground[x + w] += Math.max(0, 1.2 - Math.abs(w) / 5)
    }
  }
  var melt = Math.max(0, s - LENGTH + 20) / 3
  for (x = 0; x < WIDTH; x++) for (i = 0; i < Math.min(6, Math.round(ground[x] - melt)); i++) dot(c, x, FLOORS[1] - i)
}

// A fish below, another above going the other way, and bubbles that rise from one display to the next.
function sea(c, s) {
  // Each keeps to one line: split over two, a fish is hard to make out.
  draw(c, FISH[(s >> 2) % 2], -12 + 1.1 * s, TOPS[3])
  if (s > 60) draw(c, mirror(FISH[(s >> 2) % 2]), WIDTH + 8 - 0.9 * (s - 60), TOPS[1])
  if (s > 150) draw(c, FISH[(s >> 2) % 2], -12 + 1.6 * (s - 150), TOPS[2])
  for (var n = 0; n < 8; n++) {
    var born = 18 + n * 24, age = s - born
    if (age >= 0 && age < 62) draw(c, n % 2 ? BUBBLE : ["##", "##"], Math.min(WIDTH - 4, -2 + 1.1 * born % (WIDTH - 10)) + 2 * Math.sin(age / 4), 42 - age * 0.8)
  }
}

// A tiling desktop having a busy minute: windows open, make room for each other, and one moves to the other display.
var DESK = [   // when, then the windows there are: [name, left, top, right, bottom]
  [0, []],
  [6, [["a", 0, 0, 118, 15]]],
  [36, [["a", 0, 0, 58, 15], ["b", 60, 0, 118, 15]]],
  [66, [["a", 0, 0, 58, 15], ["b", 60, 0, 118, 6], ["c", 60, 9, 118, 15]]],
  [96, [["a", 0, 0, 58, 15], ["b", 60, 0, 118, 15], ["c", 0, 34, 118, 49]]],
  [126, [["a", 0, 0, 58, 15], ["b", 60, 0, 118, 15], ["c", 0, 34, 58, 49], ["d", 60, 34, 118, 49]]],
  [156, [["b", 0, 0, 118, 15], ["c", 0, 34, 58, 49], ["d", 60, 34, 118, 49]]],
  [186, [["b", 0, 0, 118, 15], ["d", 0, 34, 118, 49]]],
  [212, [["b", 0, 0, 118, 15]]],
  [226, []]
]
function desk(c, s) {
  var k = 0
  while (k + 1 < DESK.length && DESK[k + 1][0] <= s) k++
  var now = DESK[k][1], was = k ? DESK[k - 1][1] : [], part = Math.min(1, (s - DESK[k][0]) / 3)
  part = part * (2 - part)
  function find(list, name) { return list.filter(function(w) { return w[0] === name })[0] }
  function point(w) { var x = (w[1] + w[3]) / 2, y = (w[2] + w[4]) / 2; return [w[0], x, y, x, y] }   // where one opens and closes
  now.concat(part < 1 ? was.filter(function(w) { return !find(now, w[0]) }) : []).forEach(function(w) {
    var to = find(now, w[0]) || point(w), from = find(was, w[0]) || point(w), box = [0]
    for (var i = 1; i < 5; i++) box.push(Math.round(from[i] + (to[i] - from[i]) * part))
    for (var x = box[1]; x <= box[3]; x++) { dot(c, x, box[2]); dot(c, x, box[4]) }
    for (var y = box[2]; y <= box[4]; y++) { dot(c, box[1], y); dot(c, box[3], y) }
    if (part < 1) return
    // Something is being typed in it.
    var born = 0
    for (var b = 0; b <= k; b++) if (find(DESK[b][1], w[0])) { born = DESK[b][0]; break }
    var typed = Math.min(box[3] - box[1] - 8, Math.floor((s - born) / 2) * 3), at = box[2] + 3
    for (x = 0; x < typed; x++) if (x % 18 < 14) dot(c, box[1] + 4 + x, at)
  })
}

// Somebody is typing on the display above; the answer comes on the one below.
var TALK = [["make coffee", "make: *** no beans"], ["uptime", "too long. go to bed"], ["ls ~/ideas", "one more than before"], ["exit", "there is no exit"]]
function shell(c, s) {
  var part = LENGTH / TALK.length, talk = TALK[Math.floor(s / part) % TALK.length], t = s % part, cursor = Math.floor(s / 2) % 2 ? "_" : " "
  var typed = Math.max(0, Math.min(talk[0].length, Math.floor((t - 4) * 0.8))), done = 6 + talk[0].length / 0.8
  c.text[1] = "~ > " + talk[0].slice(0, typed) + (t < done ? cursor : "")
  if (t > done + 3) c.text[2] = talk[1].slice(0, Math.floor((t - done - 3) * 2))
}

var FILMS = { cat: cat, desk: desk, ball: ball, shell: shell, sea: sea, snow: snow }
var NAMES = ["cat", "desk", "ball", "shell", "sea", "snow"]

// A picture of your own (rows of dots from picture.py) puts itself together character by character, and comes apart again.
// A low one visits each display in turn; a tall one takes both, without counting the frame between them.
function picture(c, s, dots) {
  var low = dots.length <= 16, half = s % (LENGTH / 2), second = s >= LENGTH / 2, left = Math.floor((WIDTH - dots[0].length) / 2)
  var top = Math.floor(((low ? 16 : 32) - dots.length) / 2), shown = half < 100 ? half / 36 : (118 - half) / 16
  for (var y = 0; y < dots.length; y++) {
    var row = top + y + (low && second ? 16 : 0), l = Math.floor(row / 8), inside = row % 8
    if (inside === 7) continue   // between two lines
    for (var x = 0; x < dots[y].length; x++) {
      if (dots[y].charAt(x) !== "#") continue
      var col = Math.floor((left + x) / 6), turn = low || second ? (second ? COLS - 1 - col : col) / COLS * 0.7 + chance(col * 4 + l) * 0.3 : chance(col * 4 + l + 9)
      if (turn < shown) dot(c, left + x, TOPS[l] + inside)
    }
  }
}

// How much can a display take in? The upper one gets as many new shapes as the pace allows, the lower one next to nothing,
// and both count seconds. While they count together, the upper one keeps up.
function test(c, s, shapes) {
  var picture = Math.floor(s * 2), count = String(Math.floor(s / 4))
  for (var col = 6; col < 6 + (shapes || 8); col++)
    for (var y = 0; y < 7; y++) for (var x = 0; x < 5; x++) if (chance(picture * 281 + col * 35 + y * 5 + x) < 0.5) dot(c, col * 6 + x, y)
  c.text[1] = c.text[3] = "         " + (count.length < 2 ? "0" : "") + count
}

// Moment n, in steps, of one film, or of all of them in a row when it has no name.
// Another seed gives another visit from the cat. { screens: [[line, line], [line, line]], art: { character: seven rows of dots } }.
function play(n, name, dots, seed) {
  var c = canvas(), art = {}, known = {}, count = 0, lines = []
  var all = dots ? NAMES.concat("picture") : NAMES, which = all.indexOf(name) >= 0 ? name : all[Math.floor(n / LENGTH) % all.length]
  if (name === "test") test(c, n % LENGTH, seed)
  else if (which === "picture") picture(c, n % LENGTH, dots)
  else FILMS[which](c, n % LENGTH, (seed || 0) + Math.floor(n / LENGTH))
  for (var l = 0; l < 4; l++) {
    var line = ""
    if (c.text[l] !== undefined) { lines.push((c.text[l] + "                    ").slice(0, COLS)); continue }
    for (var col = 0; col < COLS; col++) {
      var rows = []
      for (var y = 0; y < 7; y++) {
        var row = ""
        for (var x = 0; x < 5; x++) row += c.lit[(TOPS[l] + y) * WIDTH + col * 6 + x] ? "#" : "."
        rows.push(row)
      }
      var key = rows.join("")
      if (key.indexOf("#") < 0) line += " "
      else if (key.indexOf(".") < 0) line += "█"
      else {
        if (!known[key]) { known[key] = String.fromCharCode(0xE100 + count++); art[known[key]] = rows }
        line += known[key]
      }
    }
    lines.push(line)
  }
  return { screens: [[lines[0], lines[1]], [lines[2], lines[3]]], art: art }
}
