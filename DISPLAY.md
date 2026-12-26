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

Manuals of its relatives say more is possible, none of it tried on these yet:

- They run at 19200 baud too, chosen by a command and not by a switch. Which command is not agreed on: `02 05 42 32 03` in [one](https://manuals.plus/m/fbb4b754ff1a46ffe3d05f41202325586d9ce0ac7aeedc4ee760803b46d6ce25.pdf), `02 05 42 37 03` in [another](https://server.ics.gr/files/downloads/customer_displays/sunpos/VFD220%20Commands%20Manual.pdf), where that `32` means 2400. It may be kept in EEPROM, so be ready to look for the display at every speed afterwards.
- A handshake line says "not ready" when 128 bytes or less are free in its buffer ([LD240 manual](https://server.ics.gr/files/downloads/customer_displays/ld240/VFD%20User%20Manual_V2.5.pdf)). Whether it reaches the USB adapter shows in `omarchy-shell corrreia.vfd status`, under `health`, `lines`: more than one value there means it moves.

## Your own characters

    1B 26 01 n n 05 c1 c2 c3 c4 c5     teach the character with code n
    1B 25 01                           use your own characters
    1B 25 00                           back to the built-in ones

- **Each one is a write to memory that wears out.** One taught before the USB cable was pulled was still there afterwards, without teaching it again.
- **It takes about 110 ms**, whatever the speed of the line. Sent 20 a second, a display had done 9 seconds' worth after 20 seconds. The rest waits in a long queue, so nothing is lost, only late.
- Where it is kept is not certain. The big ISSI chip is ordinary RAM (IS61C256AL, 32 KB) and forgets without power. That leaves the controller's own flash, or the little eight-legged chip beside it (U44), whose markings the photo does not show. The time taken speaks for a small EEPROM: ten bytes at some ten milliseconds each. Those usually last hundreds of thousands of writes or more. The controller's flash would not: for its successor, the SM5964A, the [data sheet](https://dtsheet.com/doc/1346215/issfd-m020_f_sm5964a..) gives 10,000.
- So `bridge.py` waits for each one to be learnt, uses built-in characters for whatever moves, and leaves the ones on the glass alone when it redraws the rest. Should they stop working one day, take the characters out of `Glyphs.js`.
- The `05`, a column count, is needed. The manuals for this family leave it out.
- c1 to c5 are the columns, left to right. Bit 6 is the top dot, bit 0 the bottom one.
- Only one character is remembered. Teaching another forgets the last, whatever its code. What is already on the glass keeps its shape.

## Did not work

The triangles under the characters (`1F 23`) and the point, comma and semicolon commands (`1F 2E`, `1F 2C`, `1F 3B`).
