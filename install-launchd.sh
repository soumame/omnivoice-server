#!/usr/bin/env bash
set -euo pipefail

LABEL="com.soumame.omnivoice-server"
SERVICE_NAME="omnivoice-server"

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
TEMPLATE_PLIST="${SCRIPT_DIR}/examples/launchd/${LABEL}.plist"
DEST_PLIST="${HOME}/Library/LaunchAgents/${LABEL}.plist"
LOG_DIR="${HOME}/Library/Logs/${SERVICE_NAME}"
DOMAIN="gui/$(id -u)"
TARGET="${DOMAIN}/${LABEL}"
UV_BIN="${UV_BIN:-$(command -v uv || true)}"

usage() {
  cat <<EOF
Usage: ./install-launchd.sh [install|restart|status|logs|uninstall]

Commands:
  install    Install and start the launchd service. This is the default.
  restart    Re-render the plist and restart the service.
  status     Show launchd status.
  logs       Follow stderr logs.
  uninstall  Stop the service and remove the installed plist.

Environment overrides:
  UV_BIN=/path/to/uv
EOF
}

require_macos() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "This installer is for macOS launchd only." >&2
    exit 1
  fi
}

require_uv() {
  if [[ -z "${UV_BIN}" || ! -x "${UV_BIN}" ]]; then
    echo "uv was not found. Install uv or run with UV_BIN=/path/to/uv." >&2
    exit 1
  fi
}

render_plist() {
  mkdir -p "${HOME}/Library/LaunchAgents" "${LOG_DIR}" "${SCRIPT_DIR}/data"

  sed \
    -e "s#/Users/so/projects/omnivoice-server#${SCRIPT_DIR}#g" \
    -e "s#/opt/homebrew/bin/uv#${UV_BIN}#g" \
    -e "s#/Users/so/Library/Logs/${SERVICE_NAME}#${LOG_DIR}#g" \
    "${TEMPLATE_PLIST}" > "${DEST_PLIST}"

  plutil -lint "${DEST_PLIST}" >/dev/null
}

is_bootstrapped() {
  launchctl print "${TARGET}" >/dev/null 2>&1
}

stop_service() {
  if is_bootstrapped; then
    launchctl bootout "${DOMAIN}" "${DEST_PLIST}" >/dev/null 2>&1 || true
  fi
}

install_service() {
  require_macos
  require_uv

  if [[ ! -f "${TEMPLATE_PLIST}" ]]; then
    echo "Missing plist template: ${TEMPLATE_PLIST}" >&2
    exit 1
  fi

  render_plist
  stop_service
  launchctl bootstrap "${DOMAIN}" "${DEST_PLIST}"
  launchctl enable "${TARGET}"
  launchctl kickstart -k "${TARGET}"

  echo "Installed ${LABEL}"
  echo "API:  http://127.0.0.1:8000"
  echo "Docs: http://127.0.0.1:8000/reference"
  echo "Logs: ${LOG_DIR}/stderr.log"
}

status_service() {
  launchctl print "${TARGET}"
}

logs_service() {
  mkdir -p "${LOG_DIR}"
  touch "${LOG_DIR}/stderr.log"
  tail -f "${LOG_DIR}/stderr.log"
}

uninstall_service() {
  require_macos
  stop_service
  rm -f "${DEST_PLIST}"
  echo "Uninstalled ${LABEL}"
}

command="${1:-install}"
case "${command}" in
  install|restart)
    install_service
    ;;
  status)
    status_service
    ;;
  logs)
    logs_service
    ;;
  uninstall)
    uninstall_service
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac

