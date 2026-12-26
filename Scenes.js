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
  walk: [[
    "............#...#", "............##.##", "#...........#####", "#...........#.#.#", "#...........#####", "##..........#####",
    ".################", ".##############..", ".##############..", ".##############..", ".##.##....##.##..", ".#...#....#...#..", ".#...#....#...#.."
  ], [
    "............#...#", "............##.##", ".#..........#####", "#...........#.#.#", "#...........#####", "##..........#####",
    ".################", ".##############..", ".##############..", ".##############..", "...##......##....", "...##......##....", "...##......##...."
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

// Strolls along the top, sits down, jumps to the display below, turns round and falls asleep; its Zs float back up.
function cat(c, s) {
  function put(pose, frame, x, floor, left) {
    var sprite = CAT[pose][frame % CAT[pose].length]
    draw(c, left ? mirror(sprite) : sprite, x, floor - sprite.length + 1)
  }
  if (s < 34) return put("walk", s >> 1, -17 + 2 * s, FLOORS[0])
  if (s < 56) return put("sit", s % 9 < 2 ? 1 : 0, 51, FLOORS[0])
  if (s < 70) return put("walk", s >> 1, 51 + 2 * (s - 56), FLOORS[0])
  if (s < 78) { var j = s - 70; return put("leap", 0, 79 + 2 * j, FLOORS[0] - 5 * j + 1.32 * j * j) }
  if (s < 84) return put("sit", 0, 95, FLOORS[1])
  if (s < 110) return put("walk", s >> 1, 95 - 2 * (s - 84), FLOORS[1], true)
  if (s < 208) {
    put("sleep", s >> 3, 43, FLOORS[1], true)
    for (var n = 0; n < 3; n++) {
      var age = s - 118 - 22 * n
      if (age >= 0) { age %= 66; draw(c, Z, 38 - age / 8 + 2 * Math.sin(age / 5), 36 - age * 0.75) }
    }
    return
  }
  if (s < 214) return put("sit", 0, 43, FLOORS[1])
  put("walk", s >> 1, 43 - 2.4 * (s - 214), FLOORS[1], true)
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

// Moment n, in steps, of one film, or of all of them in a row when it has no name: { screens: [[line, line], [line, line]], art: { character: seven rows of dots } }.
function play(n, name) {
  var c = canvas(), art = {}, known = {}, count = 0, lines = []
  FILMS[FILMS[name] ? name : NAMES[Math.floor(n / LENGTH) % NAMES.length]](c, n % LENGTH)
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
