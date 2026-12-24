# What these displays understand

Found by trying things on two real ones: 20x2 characters of 5x7 dots, board marked PC22001P, SyncMOS SM5964 controller, PL-2303 USB-serial adapter (`067b`), LD220-family welcome text. 9600 baud, 8N1, no handshake. Yours may differ.

![The board](images/board.jpg)

| Bytes | Effect |
|---|---|
| `1B 40` | Reset |
| `0C` | Clear |
| `1F 01` | Overwrite mode |
| `1F 43 00` | Cursor off |
| `1F 24 x y` | Move to column x (1-20), row y (1-2) |
| `1F 58 n` | Brightness, 1-4 |
| `1F 72 n` | Reverse, 1 on, 0 off |
| `1F 40` | Self test |
| `1B 74 n` | Character table: 0 cp437, 3 cp860 (has ã and õ), 4 cp863, 5 cp865. 2 is taken to be cp850. One line can mix them |

## Speed

The line carries 960 bytes a second, and nothing tells you when the display falls behind: there is no handshake, and the USB adapter keeps a buffer of its own. Keep it busy and it answers late. `bridge.py` sends at most 480 bytes a second, only the characters that changed, and always the newest picture instead of a queue of old ones.

## Your own characters

    1B 26 01 n n 05 c1 c2 c3 c4 c5     teach the character with code n
    1B 25 01                           use your own characters
    1B 25 00                           back to the built-in ones

- The `05`, a column count, is needed. The manuals for this family leave it out.
- c1 to c5 are the columns, left to right. Bit 6 is the top dot, bit 0 the bottom one.
- **Only one character is remembered.** Teaching another forgets the last, whatever its code.
- What is already on the glass keeps its shape, though. So teach one, draw it everywhere it goes, then teach the next. That is how `bridge.py` gets a screen full of different ones.

## Did not work

The triangles under the characters (`1F 23`) and the point, comma and semicolon commands (`1F 2E`, `1F 2C`, `1F 3B`).
