import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Glyphs.js" as Art

BarWidget {
  id: root
  moduleName: "corrreia.vfd"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  readonly property var service: bar && bar.shell ? bar.shell.serviceFor(moduleName) : null
  readonly property int connected: service ? service.connected : 0
  readonly property bool sessionLocked: !!(bar && bar.sessionLocked)
  property bool popupOpen: false
  function close() { popupOpen = false }

  // shell.json hands settings to the widget; the service does the work.
  function push() {
    if (!service) return
    service.settings = settings || {}
    service.sessionLocked = sessionLocked
  }
  onServiceChanged: push()
  onSettingsChanged: push()
  onSessionLockedChanged: push()
  Component.onCompleted: push()

  function value(key) { return service ? service.setting(key) : "" }
  function save(key, next) {
    var copy = JSON.parse(JSON.stringify(settings || {}))
    copy[key] = next
    if (bar && bar.shell) bar.shell.updateEntryInline(moduleName, copy)
  }

  property string tab: "bottom"
  readonly property color faint: Qt.rgba(Commons.Color.popups.text.r, Commons.Color.popups.text.g, Commons.Color.popups.text.b, 0.2)

  // What a display can show, by subject. Codepoints are Material Design Icons, which Nerd Fonts carry.
  readonly property var groups: [
    { name: "basic", modes: ["auto", "clock", "bigclock", "weather", "reminder", "off"] },
    { name: "media", modes: ["media", "spectrum"] },
    { name: "pc", modes: ["system", "graph", "network", "window", "omarchy", "game", "command"] },
    { name: "agents", modes: ["agents", "limits"] }
  ]
  readonly property var icons: ({
    auto: 0xF0068, clock: 0xF0150, bigclock: 0xF0E97, weather: 0xF0595, reminder: 0xF0020, off: 0xF0906, media: 0xF0387, spectrum: 0xF0EA2,
    system: 0xF061A, graph: 0xF012A, network: 0xF04E2, window: 0xF0614, omarchy: 0xF033D, command: 0xF018D, agents: 0xF06A9, limits: 0xF029A,
    game: 0xF0297, volume: 0xF057E, song: 0xF0387, theme: 0xF03D8, recording: 0xF0EC3, workspace: 0xF056E, updates: 0xF06B0, notifications: 0xF009F,
    agentAlerts: 0xF009F, agentQuestion: 0xF0625, agentFinished: 0xF05E1
  })
  function icon(name) { return icons[name] ? String.fromCodePoint(icons[name]) : "" }

  function says(event) { return String(value("events")).split(",").indexOf(event) >= 0 }
  function flip(event) { flipIn("events", event) }
  function flipIn(key, event) {
    var list = String(value(key)).split(",").filter(function(e) { return e !== "" }), at = list.indexOf(event)
    if (at < 0) list.push(event)
    else list.splice(at, 1)
    save(key, list.join(","))
  }

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  // A "V" in lit dots, the way the display draws its letters. Five rows, as seven blur at bar size.
  readonly property string dots: "1000110001100010101000100"

  BarIconButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    active: !!(root.service && root.service.needsPermission)
    opacity: root.connected > 0 || active ? 1 : 0.5
    tooltipText: root.statusText
    onPressed: root.popupOpen = !root.popupOpen
    iconComponent: Component { DotV { width: button.iconSize; height: width; color: button.active ? button.activeColor : button.foreground } }
  }

  component DotV: Item {
    id: matrix
    property color color
    readonly property real dot: Math.max(2, width / 5 * 0.72)
    Repeater {
      model: 25
      Rectangle {
        required property int index
        x: (index % 5) * (matrix.width - matrix.dot) / 4
        y: Math.floor(index / 5) * (matrix.height - matrix.dot) / 4
        width: matrix.dot
        height: matrix.dot
        radius: matrix.dot / 2
        antialiasing: true
        visible: root.dots.charAt(index) === "1"
        color: matrix.color
      }
    }
  }

  readonly property string statusText: !service ? strings.t("starting")
    : service.needsPermission ? strings.t("permission")
    : connected === 0 ? strings.t("none")
    : strings.tn("connected", connected).arg(connected)

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(460))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    Column {
      id: column
      width: parent.width
      spacing: Style.space(12)

      component Label: Text {
        textFormat: Text.PlainText
        color: Commons.Color.popups.text
        font.family: Style.font.family
        font.pixelSize: Style.font.body
        wrapMode: Text.WordWrap
      }
      component Hint: Label { opacity: 0.6; font.pixelSize: Style.font.caption }
      component Header: PanelSectionHeader { foreground: Commons.Color.popups.text }
      // One of a grid: three to a row, so they line up from group to group.
      component Tile: Button {
        property string glyph: ""
        width: Math.floor((column.width - 2 * Style.space(6)) / 3)
        height: Style.space(30)
        iconText: root.icon(glyph)
        iconSize: Style.font.body
        foreground: Commons.Color.popups.text
        fontSize: Style.font.caption
        bordered: true
        leftAlign: true
      }
      component Choice: Button { foreground: Commons.Color.popups.text; fontSize: Style.font.caption; bordered: true }
      component Setting: Item {
        id: setting
        property string label: ""
        default property alias choices: choices.data
        width: column.width
        height: Math.max(settingLabel.implicitHeight, choices.implicitHeight)
        Label { id: settingLabel; text: setting.label; anchors.verticalCenter: parent.verticalCenter }
        Row { id: choices; spacing: Style.space(4); anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter }
      }

      PanelHero {
        title: "VFD"
        meta: root.value("enabled") ? root.statusText : strings.t("off")
        foreground: Commons.Color.popups.text
        iconComponent: Component { DotV { width: Style.font.display; height: width; color: Commons.Color.popups.text } }
        trailingControl: Component {
          ToggleSwitch {
            checked: root.value("enabled") === true
            foreground: Commons.Color.popups.text
            onToggled: root.save("enabled", !checked)
          }
        }
      }

      Repeater {
        model: ["top", "bottom"]

        Column {
          id: display
          required property string modelData
          required property int index
          width: column.width

          // The display itself, live. Its own colors, since that is what the glass looks like.
          Rectangle {
            width: parent.width
            height: glass.implicitHeight + Style.space(18)
            radius: Style.cornerRadius
            color: "#07100e"
            border.width: root.tab === display.modelData ? 2 : 1
            border.color: root.tab === display.modelData ? Commons.Color.accent : root.faint
            opacity: root.value("enabled") ? 1 : 0.4
            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.tab = display.modelData }

            Column {
              id: glass
              anchors.centerIn: parent
              spacing: Style.space(3)
              Repeater {
                model: 2
                Row {
                  id: line
                  required property int index
                  LayoutMirroring.enabled: false
                  Repeater {
                    model: 20
                    Text {
                      id: glyph
                      required property int index
                      readonly property string character: root.service ? root.service.screens[display.index][line.index].charAt(index) : ""
                      // Blocks are drawn, since the font's leave gaps in cells this wide.
                      readonly property int block: "█▄▀▌".indexOf(character || " ")
                      readonly property var art: Art.GLYPHS[character] || (root.service && root.service.art[character]) || null
                      textFormat: Text.PlainText
                      width: Math.floor((column.width - Style.space(28)) / 20)
                      horizontalAlignment: Text.AlignHCenter
                      text: block < 0 && !art ? character : " "
                      color: "#7dffe0"
                      font.family: Style.font.family
                      font.pixelSize: Style.font.subtitle
                      font.bold: true
                      Rectangle {
                        visible: glyph.block >= 0
                        width: (glyph.block === 3 ? 0.5 : 1) * (parent.width - 2)
                        height: parent.height * (glyph.block === 1 || glyph.block === 2 ? 0.5 : 1)
                        y: glyph.block === 1 ? parent.height / 2 : 0
                        color: glyph.color
                      }
                      Loader {
                        active: glyph.art !== null && root.popupOpen
                        anchors.fill: parent
                        anchors.rightMargin: 2
                        sourceComponent: Component {
                          Item {
                            id: matrix
                            Repeater {
                              model: 35
                              Rectangle {
                                required property int index
                                x: (index % 5) * matrix.width / 5
                                y: Math.floor(index / 5) * matrix.height / 7
                                width: matrix.width / 5
                                height: matrix.height / 7
                                color: glyph.color
                                visible: glyph.art !== null && glyph.art[Math.floor(index / 5)].charAt(index % 5) === "#"
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      Row {
        spacing: Style.space(6)
        Repeater {
          model: ["top", "bottom", "auto", "alerts", "settings"]
          Choice {
            required property string modelData
            width: Math.floor((column.width - 4 * Style.space(6)) / 5)
            horizontalPadding: Style.space(4)
            text: strings.t("tab." + modelData)
            bordered: false
            selected: root.tab === modelData
            onClicked: root.tab = modelData
          }
        }
      }
      PanelSeparator { width: parent.width; foreground: Commons.Color.popups.text }

      // ---------------------------------------------------------------- one display
      Column {
        visible: root.tab === "top" || root.tab === "bottom"
        width: parent.width
        spacing: Style.space(10)
        Repeater {
          model: root.groups
          Column {
            id: group
            required property var modelData
            width: column.width
            spacing: Style.space(6)
            Header { text: strings.t("group." + group.modelData.name) }
            Flow {
              width: parent.width
              spacing: Style.space(6)
              Repeater {
                model: group.modelData.modes
                Tile {
                  required property string modelData
                  // A command only shows up once there is one to run.
                  visible: modelData !== "command" || String(root.value("command")) !== ""
                  glyph: modelData
                  text: strings.t("mode." + modelData)
                  selected: root.value(root.tab) === modelData
                  onClicked: root.save(root.tab, modelData)
                }
              }
            }
          }
        }
      }

      // ---------------------------------------------------------------- what "auto" may choose from
      Column {
        visible: root.tab === "auto"
        width: parent.width
        spacing: Style.space(10)
        Hint { width: parent.width; text: strings.t("auto.hint") }
        Flow {
          width: parent.width
          spacing: Style.space(6)
          Repeater {
            model: ["clock", "bigclock", "media", "spectrum", "agents", "limits", "system", "network", "weather", "reminder", "omarchy", "command"]
            Tile {
              required property string modelData
              visible: modelData !== "command" || String(root.value("command")) !== ""
              glyph: modelData
              text: strings.t("mode." + modelData)
              selected: String(root.value("smart")).split(",").indexOf(modelData) >= 0
              onClicked: root.flipIn("smart", modelData)
            }
          }
          Tile {
            glyph: "game"
            text: strings.t("mode.game")
            selected: root.value("gameAuto") === true
            onClicked: root.save("gameAuto", !selected)
          }
        }
        PanelSeparator { width: parent.width; foreground: Commons.Color.popups.text }
        Setting {
          label: strings.t("pace")
          Repeater {
            model: [20, 10, 5]
            Choice {
              required property int modelData
              text: strings.t("pace." + modelData)
              selected: Number(root.value("rotateSeconds")) === modelData
              onClicked: root.save("rotateSeconds", modelData)
            }
          }
        }
        Hint {
          visible: root.value("top") !== "auto" && root.value("bottom") !== "auto"
          width: parent.width
          text: strings.t("auto.unused")
        }
      }

      // ---------------------------------------------------------------- alerts
      Column {
        visible: root.tab === "alerts"
        width: parent.width
        spacing: Style.space(10)
        Hint { width: parent.width; text: strings.t("alerts.hint") }
        Header { text: strings.t("alerts.system") }
        Flow {
          width: parent.width
          spacing: Style.space(6)
          Repeater {
            model: ["volume", "song", "theme", "recording", "reminder", "workspace", "system"]
            Tile {
              required property string modelData
              width: Math.floor((column.width - Style.space(6)) / 2)
              glyph: modelData === "system" ? "updates" : modelData
              text: strings.t("alert." + modelData)
              selected: root.says(modelData)
              onClicked: root.flip(modelData)
            }
          }
          Tile {
            width: Math.floor((column.width - Style.space(6)) / 2)
            glyph: "notifications"
            text: strings.t("alert.notifications")
            selected: root.value("notifications") === true
            onClicked: root.save("notifications", !selected)
          }
        }
        Header { text: strings.t("alerts.agents") }
        Flow {
          width: parent.width
          spacing: Style.space(6)
          Repeater {
            model: ["agentAlerts", "agentQuestion", "agentFinished"]
            Tile {
              required property string modelData
              width: Math.floor((column.width - Style.space(6)) / 2)
              visible: modelData !== "agentQuestion" || root.value("agentAlerts") === true
              glyph: modelData
              text: strings.t(modelData)
              selected: root.value(modelData) === true
              onClicked: root.save(modelData, !selected)
            }
          }
          Tile {
            width: Math.floor((column.width - Style.space(6)) / 2)
            glyph: "limits"
            text: strings.t("alert.limits")
            selected: root.says("limits")
            onClicked: root.flip("limits")
          }
        }
        Header { text: strings.t("mode.game") }
        Tile {
          width: Math.floor((column.width - Style.space(6)) / 2)
          glyph: "game"
          text: strings.t("alert.game")
          selected: root.value("gameEvents") === true
          onClicked: root.save("gameEvents", !selected)
        }
        Setting {
          id: links
          readonly property var state: root.service ? root.service.games.links : ({})
          readonly property var here: [state.cs2, state.rocket, state.dota, state.thunder, state.forza].filter(function(l) { return l === true || l === false })
          visible: here.length > 0
          label: strings.t("games")
          ToggleSwitch {
            checked: links.here.length > 0 && links.here.indexOf(false) < 0
            foreground: Commons.Color.popups.text
            onToggled: if (root.service) root.service.connectGames(!checked)
          }
        }
        Hint { width: parent.width; visible: links.visible; text: strings.t("games.hint") }
        Hint { width: parent.width; visible: links.state.dota === true; text: strings.t("games.dota") }
        Hint { width: parent.width; visible: links.state.forza === true; text: strings.t("games.forza") }
        PanelSeparator { width: parent.width; foreground: Commons.Color.popups.text }
        Setting {
          label: strings.t("hooks")
          ToggleSwitch {
            checked: !!(root.service && root.service.omarchy.hooks)
            foreground: Commons.Color.popups.text
            onToggled: if (root.service) root.service.setHooks(!checked)
          }
        }
        Hint { width: parent.width; text: strings.t("hooks.hint") }
      }

      // ---------------------------------------------------------------- settings
      Column {
        visible: root.tab === "settings"
        width: parent.width
        spacing: Style.space(10)
        Setting {
          label: strings.t("brightness")
          Repeater {
            model: 4
            Choice {
              required property int index
              text: String(index + 1)
              selected: Number(root.value("brightness")) === index + 1
              onClicked: root.save("brightness", index + 1)
            }
          }
        }
        Setting {
          label: strings.t("musicBar")
          Repeater {
            model: ["wave", "line", "bar", "none"]
            Choice {
              required property string modelData
              text: strings.t("musicBar." + modelData)
              selected: root.value("musicBar") === modelData
              onClicked: root.save("musicBar", modelData)
            }
          }
        }
        Setting {
          label: strings.t("idle")
          Repeater {
            model: [5, 10, 30, 0]
            Choice {
              required property int modelData
              text: modelData ? strings.t("minutes").arg(modelData) : strings.t("never")
              selected: Number(root.value("idleMinutes")) === modelData
              onClicked: root.save("idleMinutes", modelData)
            }
          }
        }
        Setting {
          label: strings.t("speed")
          Repeater {
            model: [480, 640, 800, 900]
            Choice {
              required property int modelData
              text: String(modelData)
              selected: Number(root.value("pace")) === modelData
              onClicked: root.save("pace", modelData)
            }
          }
          Choice {
            text: strings.t("speed.test")
            selected: !!root.service && root.service.filming && root.service.filmName === "test"
            onClicked: if (root.service) root.service.animate("test")
          }
        }
        Hint { width: parent.width; text: strings.t("speed.hint") }
        Setting {
          label: strings.t("films")
          Repeater {
            model: [1, 2, 5, 0]
            Choice {
              required property int modelData
              text: modelData ? strings.t("minutes").arg(modelData) : strings.t("never")
              selected: Number(root.value("filmMinutes")) === modelData
              onClicked: root.save("filmMinutes", modelData)
            }
          }
        }
        Hint { width: parent.width; text: strings.t("films.hint") }
        // A small menu: open it, try one, and close it to go back to what was there.
        Setting {
          id: trying
          property bool open: false
          readonly property bool playing: !!root.service && root.service.filming
          label: strings.t("films.try")
          Choice {
            visible: trying.playing
            text: "■ " + strings.t("film.stop")
            selected: true
            onClicked: root.service.halt()
          }
          Choice {
            text: strings.t(trying.open ? "films.close" : "films.open") + (trying.open ? " ▴" : " ▾")
            onClicked: {
              trying.open = !trying.open
              if (!trying.open && trying.playing) root.service.halt()
            }
          }
        }
        Rectangle {
          visible: trying.open
          width: parent.width
          height: filmChoices.height + 2 * Style.space(8)
          color: "transparent"
          border.width: 1
          border.color: root.faint
          Flow {
            id: filmChoices
            x: Style.space(8)
            y: Style.space(8)
            width: parent.width - 2 * Style.space(8)
            spacing: Style.space(6)
            Repeater {
              model: root.service ? root.service.films : []
              Choice {
                required property string modelData
                text: strings.t("film." + modelData)
                selected: trying.playing && root.service.filmName === modelData
                onClicked: root.service.animate(modelData)
              }
            }
          }
        }
        Row {
          spacing: Style.space(6)
          Choice {
            visible: !!(root.service && root.service.displays.length > 1)
            text: strings.t("swap")
            onClicked: { root.save("swap", root.value("swap") !== true); root.service.identify() }
          }
          Choice { text: strings.t("identify"); onClicked: if (root.service) root.service.identify() }
        }
      }
    }
  }
}
