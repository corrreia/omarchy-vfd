#!/usr/bin/env python3
"""Turns a picture, or a text file drawn with blocks, into half blocks for the displays: a JSON list of rows of "#" and ".".

    python3 picture.py FILE            the rows, for the plugin
    python3 picture.py FILE --show     the same, to look at in a terminal

Pictures go through ImageMagick. What stands out from the background is what lights up."""
import json, os, shutil, subprocess, sys

HEIGHT, LONGEST = 8, 160   # four lines of two halves each; one wider than twenty goes past
BLOCKS = {"█": (1, 1), "▀": (1, 0), "▄": (0, 1), "■": (1, 1), "▓": (1, 1), "▒": (1, 1), "░": (0, 0), "▌": (1, 1), "▐": (1, 1)}


def from_text(text):
    grid = []
    for line in text.expandtabs().splitlines():
        halves = [BLOCKS.get(c, (0, 0) if c.isspace() else (1, 1)) for c in line]
        grid += [[h[0] for h in halves], [h[1] for h in halves]]
    width = max(map(len, grid), default=0)
    return [row + [0] * (width - len(row)) for row in grid]


def from_image(path):
    tool = shutil.which("magick") or shutil.which("convert")
    if not tool:
        raise ValueError("ImageMagick is not installed")
    def pixels(*how):
        out = subprocess.run([tool, "-background", "none", os.path.abspath(path) + "[0]", "-resize", "800x800", *how, "-depth", "8", "pgm:-"],
                             capture_output=True, timeout=20).stdout
        head = out.split(None, 4)
        if len(head) < 4 or head[0] != b"P5":
            raise ValueError("not a picture ImageMagick can read")
        width, height = int(head[1]), int(head[2])
        data = out[len(out) - width * height:]
        return [data[y * width:(y + 1) * width] for y in range(height)]
    alpha = pixels("-alpha", "extract")
    if min(map(min, alpha)) < 128:   # see-through round the edges: its outline is the drawing
        return [[int(v > 127) for v in row] for row in alpha]
    grey = pixels("-alpha", "off", "-colorspace", "Gray", "-normalize")
    corners = sorted([grey[0][0], grey[0][-1], grey[-1][0], grey[-1][-1]])
    dark = corners[1] + corners[2] < 255
    return [[int((v > 127) == dark) for v in row] for row in grey]


def fit(grid):
    """Cut to what is drawn, then as tall as goes in, each half lit when at least half of what it covers is."""
    rows = [y for y, row in enumerate(grid) if any(row)]
    if not rows:
        raise ValueError("there is nothing drawn in it")
    columns = [x for x in range(len(grid[0])) if any(row[x] for row in grid)]
    grid = [row[columns[0]:columns[-1] + 1] for row in grid[rows[0]:rows[-1] + 1]]
    height, width = len(grid), len(grid[0])
    h = HEIGHT
    w = max(1, round(width / height * h * 2 / 3))   # half a character is six dots wide and four tall
    if 20 < w <= 26:
        h, w = max(1, round(h * 20 / w)), 20   # a little smaller, and all there at once
    w = min(w, LONGEST)
    total = [[0] * (width + 1)]
    for row in grid:
        line, last = [0], total[-1]
        for v in row:
            line.append(line[-1] + v)
        total.append([a + b for a, b in zip(line, last)])
    out = []
    for y in range(h):
        top, bottom = y * height // h, max(y * height // h + 1, (y + 1) * height // h)
        row = ""
        for x in range(w):
            left, right = x * width // w, max(x * width // w + 1, (x + 1) * width // w)
            lit = total[bottom][right] - total[top][right] - total[bottom][left] + total[top][left]
            row += "#" if 2 * lit >= (bottom - top) * (right - left) else "."
        out.append(row)
    return out


def read(path):
    path = os.path.expanduser(path)
    if not os.path.isfile(path):
        raise ValueError("no such file")
    if os.path.getsize(path) > 30_000_000:
        raise ValueError("too large")
    if path.lower().endswith((".txt", ".ans", ".asc")):
        with open(path, encoding="utf-8", errors="replace") as f:
            return fit(from_text(f.read(200_000)))
    return fit(from_image(path))


if __name__ == "__main__":
    try:
        dots = read(sys.argv[1])
    except (IndexError, ValueError, OSError, subprocess.SubprocessError) as e:
        sys.exit("picture.py: " + (str(e) or "give me a file"))
    if "--show" in sys.argv:
        rows = dots + ["." * len(dots[0])] * (len(dots) % 2)
        print("\n".join("".join(" ▀▄█"[(a == "#") + 2 * (b == "#")] for a, b in zip(*pair)) for pair in zip(rows[::2], rows[1::2])))
    else:
        print(json.dumps(dots))
