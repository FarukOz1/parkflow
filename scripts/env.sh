# Shared by the .command scripts: makes Homebrew, Node 22 and uv visible even
# when Finder starts the script with a minimal PATH.
for b in /opt/homebrew/bin /usr/local/bin; do [ -x "$b/brew" ] && eval "$("$b/brew" shellenv)" && break; done
for n in /opt/homebrew/opt/node@22/bin /usr/local/opt/node@22/bin; do [ -d "$n" ] && export PATH="$n:$PATH"; done
export PATH="$HOME/.local/bin:$PATH"

# Stops with a clear message if ParkFlow-Kurulum.command has not been run yet.
parkflow_check_setup() {
  local root="$1" missing=""
  command -v node >/dev/null || missing="$missing Node.js"
  [ -d "$root/backend/node_modules" ] || missing="$missing backend-paketleri"
  [ -x "$root/vision/.venv/bin/python" ] || missing="$missing vision-ortamı"
  if [ -n "$missing" ]; then
    echo "Eksik:$missing"
    echo "Önce ParkFlow-Kurulum.command dosyasına çift tıklayın."
    exit 1
  fi
}
