# VFD for Omarchy

![The panel, with a live picture of both displays](preview.png)

Puts USB 20x2 vacuum fluorescent customer displays (LD220 family, PL-2303 adapter) to work: clock, what's playing, CPU/RAM/temperature/GPU, notifications, or the output of any command.

Needs Omarchy 4.5 or later. No packages to install: QML plus one Python script that uses only the standard library.

    omarchy plugin add https://github.com/corrreia/omarchy-vfd.git --enable

If the panel says there is no permission: `sudo usermod -aG uucp $USER`, then restart.

- **Auto** shows music while something plays, then coding agents while any is busy, then your command if you set one, then system stats.
- Locked session: only a dim clock. Idle for 10 minutes: blank, which also spares the phosphor.
- Notifications are off until you switch them on. Their app and title then show on the bottom display; nothing is stored.

- **Agents** lists the coding agents running in [herdr](https://herdr.dev): working and for how many minutes, done, idle, or waiting for you.
- When one waits for an answer, the bottom display shows its name and question until you deal with it. The question comes from its terminal, so a command it wants to run can appear there. Never while locked; the panel has switches for the alert, the question and the "finished" notice.
- **Music bar**: a wave (made up from the song's name, not its real sound), a line, a solid bar, or just the time.
- **Visualizer** listens to what the computer is playing, never to the microphone, and only while it is on a display.
- The icons and big digits are our own characters, drawn in `Glyphs.js`. Edit a row of dots there and save to see it change.

## The case

A 3D-printable case for two displays, one above the other, is in [`case/`](case/). How the displays really behave, including what their manuals leave out, is in [`DISPLAY.md`](DISPLAY.md).

![The case, front and back](case/case.png)

## From a terminal

    omarchy-shell corrreia.vfd say "Dinner's ready"
    omarchy-shell corrreia.vfd identify
    omarchy-shell corrreia.vfd status

## Settings in shell.json

    omarchy bar set corrreia.vfd command my-script      # first two lines are shown
    omarchy bar set corrreia.vfd commandSeconds 15
    omarchy bar set corrreia.vfd protocol cd5220        # if the text comes out wrong
    omarchy bar set corrreia.vfd encoding ascii         # if accents come out wrong

Every PL-2303 adapter is taken to be a display. If you own another one, name yours in `devices`.

Tests: `python3 test/run.py` (needs node).
