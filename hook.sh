#!/bin/bash
# Tells the VFD plugin that one of Omarchy's hooks ran. Installed as ~/.config/omarchy/hooks/<name>.d/vfd
omarchy-shell -q corrreia.vfd hook "$(basename "$(dirname "$0")" .d)" "${1:-}" >/dev/null 2>&1 || true
