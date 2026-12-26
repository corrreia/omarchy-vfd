# VFD for Omarchy

![Two displays in the printed case](images/case.jpg)

Puts USB 20x2 vacuum fluorescent customer displays (LD220 family, PL-2303 adapter) to work: clock, what's playing, weather, system stats, coding agents, and what Omarchy has to say.

![The clock, and a song with its wave](images/music.jpg)

Made for one desk and shared as it is, in case it helps on yours.

## Install

Needs Omarchy 4.5 or later and at least one display (two at most). No packages to install: QML plus two Python scripts that use only the standard library. It is not in Omarchy's plugin directory, so clone it yourself:

    git clone https://github.com/corrreia/omarchy-vfd ~/.config/omarchy/plugins/corrreia.vfd
    omarchy plugin validate ~/.config/omarchy/plugins/corrreia.vfd
    omarchy plugin enable corrreia.vfd

A "V" appears in the bar; click it for the panel. Plugins run with everything your user can reach, so have a look at the code first. To update, `git pull` in that folder.

If the panel says there is no permission: `sudo usermod -aG uucp $USER`, then restart.

## The panel

Both displays, live, and what each one shows. Pick a fixed thing, or Auto. It speaks English and Portuguese, following Omarchy's language.

<img src="images/panel.png" alt="The panel: both displays live, and what the bottom one can show" width="420">

| What Auto may use | What pops up | Settings |
|---|---|---|
| ![Auto](images/panel-auto.png) | ![Alerts](images/panel-alerts.png) | ![Settings](images/panel-settings.png) |

## What the displays can show

| | |
|---|---|
| General | Clock, big clock, weather, the next reminder, or nothing |
| Music | What is playing, or a visualizer |
| Computer | CPU, RAM, temperature and GPU; a CPU graph; network speed; the open window; Omarchy's version, uptime and disk; the game you are playing; your own command |
| Agents | What the coding agents in [herdr](https://herdr.dev) are up to, or how much of each subscription is used |

- Each display is set to one thing, or to **Auto**, which looks at what is going on and changes with it. A new song, or an agent setting off, shows at once. What is happening as you watch (music, the visualizer, busy agents) goes round and round. Everything else comes by only as often as it is worth another look: a hot computer or a download every half minute, a reminder within the hour every five minutes, the weather every quarter of an hour (five minutes when rain is likely), subscriptions every twenty minutes (four when nearly used up), the clock every five, updates once an hour. In between it rests on the system stats and the clock. A reminder in its last five minutes has a display to itself. You choose what Auto may use, and its pace.
- **Games**: while you play, Auto keeps the game on one display and sends everything else to the other. Any Steam game, and most others, show their name, time played and how hard the computer works. Some show much more, once you flip **Connect to games** under Alerts and restart the game:
  - *Counter-Strike 2*: health, armour, money or bullets, kills, deaths, assists, score, bomb, and a shout for kills, aces and rounds.
  - *Rocket League*: score, clock, goals with their speed, and your own goals, assists, saves and points.
  - *Dota 2*: score, clock, kills, deaths, assists, gold, time to respawn, and a shout for kills and the result. Add `-gamestateintegration` to its launch options on Steam.
  - *War Thunder*: speed, height, climb and fuel in the air; speed and crew on the ground.
  - *Forza Horizon 4, 5 and 6*: speed, gear, revs, place, lap and lap times. In its settings, under HUD and Gameplay, set Data Out to on, with address `127.0.0.1` and port `47731`.
- **The two displays never show the same**, whatever they are set to. If they would, one of them does as Auto does instead. A big clock wins over a plain one.
- Music, videos and podcasts get an icon of their own. Players do not say which it is, so it is worked out from the program, the address, the album and the window's title. It can be wrong.
- The **music bar** is a wave (made up from the song's name, not its real sound), a line, a solid bar, or just the time.
- The **visualizer** listens to what the computer is playing, never to the microphone, and only while it is on a display.

## What they tell you about

Each has its own switch: volume, a new song, theme, screen recording (with a running time under the clock), reminders, workspace, updates, a subscription that passes 90%, agents that finish, and agents that wait for you.

- An agent's question stays until you deal with it. It comes from its terminal, so a command it wants to run can appear there. You can show just the name instead.
- Notifications are off until you switch them on. Their app and title then show; nothing is stored.
- **Connect to Omarchy's hooks** puts a small file named `vfd` in `~/.config/omarchy/hooks/` for `post-boot`, `post-update`, `font-set` and `battery-low`. Switching it off takes them away again.

## When nothing is going on

![Two of the animations](images/films.gif)

After two minutes without a key or the mouse, and with no music, game, busy agent or reminder about to go off, the two displays become one window for little films: a cat that does something else on every visit (it jumps between them, chases a mouse or its own tail, naps, gets a fright), a tiling desktop having a busy minute, a ball, a terminal with opinions, fish and snow. Touch anything and they are gone. Watch one straight away under **Try an animation** in the panel's Settings, or give one a key in Hyprland with the command below.

**A picture of your own** can join them: any image, or a text file drawn with blocks. It is turned into dots, puts itself together and comes apart again. Simple shapes with few details work best; `python3 picture.py FILE --show` shows how it will look.

    omarchy bar set corrreia.vfd picture ~/Pictures/mine.png

**Speed**, in the panel, is the most a display is ever sent, in bytes a second (the line itself carries 960). More makes the busy films smoother. Its test loads the top display and leaves the bottom one alone while both count seconds: raise it until they stop counting together, then go one back.

They are worked out dot by dot in `Scenes.js`, about eight pictures a second. A display remembers one character of ours at a time, but what is on the glass stays, so each changed character is taught, drawn and forgotten.

Locked session: only a dim clock. Idle for 10 minutes: blank, which also spares the phosphor.

## What it reads

`games.py` finds the game among the running processes. The switch uses what the games themselves offer, Valve's [Game State Integration](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration) and Psyonix's [Stats API](https://www.rocketleague.com/en/developer/stats-api): it adds one file to CS2's `cfg` folder and sets `PacketSendRate` in Rocket League's `TAStatsAPI.ini`, and takes both back when switched off. Dota 2 gets the same kind of file as CS2. War Thunder is asked through the page it serves on this computer (`localhost:8111`, its "open map in browser"), and Forza sends its [Data Out](https://support.forza.net/hc/en-us/articles/51744149102611-Forza-Horizon-6-Data-Out-Documentation) here. Nothing reads the game's memory, and it all stays on your computer.

`watch.py` reads the files Omarchy keeps under `~/.local/state/omarchy`, its reminder timers, and `/proc`. It goes online only for the weather, while a display shows it or Auto may (`wttr.in`, and `geo.omarchy.org` when you set no place, like Omarchy's own panel), and for `omarchy-update-available`, every six hours.

The icons and big digits are our own characters, drawn in `Glyphs.js`. Edit a row of dots there and save to see it change.

## The case

A 3D-printable case for two displays, one above the other, is in [`case/`](case/). How the displays really behave, including what their manuals leave out, is in [`DISPLAY.md`](DISPLAY.md).

![The case, front and back](images/case-drawing.png)

## From a terminal

    omarchy-shell corrreia.vfd say "Dinner's ready"
    omarchy-shell corrreia.vfd animate cat    # desk, ball, shell, sea, snow, picture, "" for the next one, or stop
    omarchy-shell corrreia.vfd identify
    omarchy-shell corrreia.vfd status

## Settings in shell.json

    omarchy bar set corrreia.vfd command my-script      # first two lines are shown
    omarchy bar set corrreia.vfd commandSeconds 15
    omarchy bar set corrreia.vfd protocol cd5220        # if the text comes out wrong
    omarchy bar set corrreia.vfd encoding ascii         # if accents come out wrong

Every PL-2303 adapter is taken to be a display. If you own another one, name yours in `devices`.

Tests: `python3 test/run.py` (needs node).
