.pragma library
// What the plugin writes, and the built-in character that stands for it on the glass. bridge.py and the panel both read this.
// Characters of our own are not used any more: the displays keep each one in memory that wears out (see DISPLAY.md).
// Plain JSON after the equals sign.
var PLAIN = {
  "▂": "▁", "▃": "▄", "▅": "▄", "▆": "█", "▏": "─", "▎": "▌", "▍": "▌", "▊": "█", "▔": "▀", "━": "═", "●": "■",
  "♪": "»", "⏸": "║", "\ue020": "■", "\ue021": "Ω", "◉": "■", "✉": "»", "✓": "√", "⚠": "!", "◔": "Θ", "▣": "■", "◖": "»", "⌂": "■",
  "☀": "O", "☁": "∩", "☂": "░", "❄": "*", "⚡": "ƒ", "☾": "(", "↓": "v", "↑": "^",
  "♥": "+", "\ue022": "#", "\ue023": "X", "\ue024": "O", "\ue000": "∙",
  "\ue001": "▄", "\ue002": "▀", "\ue003": "█", "\ue004": "▄", "\ue005": "■", "\ue006": "█", "\ue007": "■", "\ue008": "▄", "\ue009": "█",
  "\ue00a": "▀", "\ue00b": "▄", "\ue00c": "▄", "\ue00d": "■", "\ue00e": "■", "\ue00f": "▀", "\ue010": "▄", "\ue011": "▀", "\ue012": "█",
  "\ue013": "■", "\ue014": "▄", "\ue015": "▄", "\ue016": "▀", "\ue017": "▄", "\ue018": "█"
}
