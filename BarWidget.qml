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
    iconComponent: Component {
      Item {
        id: matrix
        width: button.iconSize
        height: button.iconSize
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
            color: button.active ? button.activeColor : button.foreground
          }
        }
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
    contentWidth: popup.fittedContentWidth(Style.space(440))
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

      Repeater {
        model: ["top", "bottom"]

        Column {
          id: display
          required property string modelData
          required property int index
          width: column.width
          spacing: Style.space(6)

          // The display itself, live. Its own colors, since that is what the glass looks like.
          Rectangle {
            width: parent.width
            height: glass.implicitHeight + Style.space(18)
            radius: Style.cornerRadius
            color: "#07100e"
            border.width: 1
            border.color: Qt.rgba(Commons.Color.popups.text.r, Commons.Color.popups.text.g, Commons.Color.popups.text.b, 0.2)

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
                      readonly property var art: Art.GLYPHS[character] || null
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

          Flow {
            width: parent.width
            spacing: Style.space(4)
            Repeater {
              model: ["auto", "clock", "bigclock", "media", "spectrum", "system", "graph", "agents", "command", "off"]
              Button {
                required property string modelData
                // A command only shows up once there is one to run.
                visible: modelData !== "command" || String(root.value("command")) !== ""
                text: strings.t("mode." + modelData)
                fontSize: Style.font.caption
                bordered: true
                selected: root.value(display.modelData) === modelData
                onClicked: root.save(display.modelData, modelData)
              }
            }
          }
        }
      }

      Row {
        spacing: Style.space(4)
        Label { text: strings.t("brightness"); rightPadding: Style.space(8); anchors.verticalCenter: parent.verticalCenter }
        Repeater {
          model: 4
          Button {
            required property int index
            text: String(index + 1)
            fontSize: Style.font.caption
            bordered: true
            selected: Number(root.value("brightness")) === index + 1
            onClicked: root.save("brightness", index + 1)
          }
        }
      }

      Row {
        spacing: Style.space(4)
        Label { text: strings.t("musicBar"); rightPadding: Style.space(8); anchors.verticalCenter: parent.verticalCenter }
        Repeater {
          model: ["wave", "line", "bar", "none"]
          Button {
            required property string modelData
            text: strings.t("musicBar." + modelData)
            fontSize: Style.font.caption
            bordered: true
            selected: root.value("musicBar") === modelData
            onClicked: root.save("musicBar", modelData)
          }
        }
      }

      Flow {
        width: parent.width
        spacing: Style.space(4)
        Button {
          text: strings.t("notifications")
          fontSize: Style.font.caption
          bordered: true
          selected: root.value("notifications") === true
          onClicked: root.save("notifications", !selected)
        }
        Button {
          text: strings.t("agentAlerts")
          fontSize: Style.font.caption
          bordered: true
          selected: root.value("agentAlerts") === true
          onClicked: root.save("agentAlerts", !selected)
        }
        Button {
          visible: root.value("agentAlerts") === true
          text: strings.t("agentQuestion")
          fontSize: Style.font.caption
          bordered: true
          selected: root.value("agentQuestion") === true
          onClicked: root.save("agentQuestion", !selected)
        }
        Button {
          text: strings.t("agentFinished")
          fontSize: Style.font.caption
          bordered: true
          selected: root.value("agentFinished") === true
          onClicked: root.save("agentFinished", !selected)
        }
        Button {
          visible: root.service && root.service.displays.length > 1
          text: strings.t("swap")
          fontSize: Style.font.caption
          bordered: true
          onClicked: { root.save("swap", root.value("swap") !== true); root.service.identify() }
        }
        Button {
          text: strings.t("identify")
          fontSize: Style.font.caption
          bordered: true
          onClicked: if (root.service) root.service.identify()
        }
      }

      Label {
        width: parent.width
        text: root.statusText
        opacity: 0.7
        font.pixelSize: Style.font.caption
      }
    }
  }
}
