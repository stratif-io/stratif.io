#!/bin/sh
# Installs stratif.io, or updates it, then starts it:
#
#   curl -fsSL https://stratif.io/install.sh | sh
#
# Options go right before sh. Updates remember them:
#
#   curl -fsSL https://stratif.io/install.sh | STRATIFIO_PORT=8080 sh
#
#   STRATIFIO_PORT      port to listen on                  6870
#   STRATIFIO_HOST      address to listen on               127.0.0.1
#   STRATIFIO_DATA_DIR  connections, key, sample data      ~/.stratifio/data
#   STRATIFIO_DIR       where to install (not remembered)  ~/.stratifio
#   STRATIFIO_VERSION   version to install                 the latest
#
# It needs git and curl. uv brings Python and the packages.
set -eu

say() { printf '  %s\n' "$*"; }
die() {
  printf '\n  Error: %s\n' "$*" >&2
  exit 1
}

# save NAME VALUE: set one line of .env, leave the others alone.
save() {
  { grep -v "^$1=" .env || true; echo "$1=$2"; } > .env.new
  mv .env.new .env
}

# A function, called on the last line: a download cut halfway runs nothing.
main() {
  repo=${STRATIFIO_REPO_URL:-https://github.com/stratif-io/stratif.io}
  dir=${STRATIFIO_DIR:-$HOME/.stratifio}
  version=${STRATIFIO_VERSION:-}

  if [ -z "${STRATIFIO_REPO_DIR:-}" ]; then
    for tool in git curl; do
      command -v "$tool" > /dev/null || die "$tool is missing. Install it, then try again."
    done
    if [ -z "$version" ]; then
      latest=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$repo/releases/latest") ||
        die "Could not reach $repo"
      version=${latest##*/}
    fi

    say "Downloading stratif.io $version"
    git -c init.defaultBranch=main init --quiet "$dir"
    git -C "$dir" fetch --quiet --depth 1 "$repo" "refs/tags/$version"
    git -C "$dir" -c advice.detachedHead=false checkout --quiet FETCH_HEAD

    # Every version knows how to install itself: hand over to its own script.
    STRATIFIO_REPO_DIR=$dir STRATIFIO_VERSION=$version exec sh "$dir/install.sh"
  fi

  cd "$dir"
  curl -fsSL "$repo/releases/download/$version/frontend.tar.gz" -o frontend.tar.gz ||
    die "Release $version has no frontend.tar.gz"
  rm -rf dist
  tar -xzf frontend.tar.gz
  rm frontend.tar.gz

  PATH=$PATH:$HOME/.local/bin:$HOME/.cargo/bin:$dir/.uv
  if ! command -v uv > /dev/null; then
    say "Downloading uv, which manages Python and its packages"
    curl -fsSL https://astral.sh/uv/install.sh |
      UV_UNMANAGED_INSTALL="$dir/.uv" UV_PRINT_QUIET=1 sh || true
    command -v uv > /dev/null || die "Could not install uv. See https://docs.astral.sh/uv"
  fi
  say "Installing Python packages (about a minute the first time)"
  uv sync --quiet --frozen --no-dev

  # Settings live in .env. Only what this run asks for changes.
  umask 077
  touch .env
  # Until v0.41 the port was written in start.sh.
  old_port=$(sed -n 's/^exec .*uvicorn.* --port \([0-9]*\).*/\1/p' start.sh 2> /dev/null || true)
  port=${STRATIFIO_PORT:-$old_port}
  grep -q '^STRATIFIO_PORT=' .env || port=${port:-6870}
  [ -z "$port" ] || save STRATIFIO_PORT "$port"
  grep -q '^STRATIFIO_LOG_LEVEL=' .env || save STRATIFIO_LOG_LEVEL error
  [ -z "${STRATIFIO_HOST:-}" ] || save STRATIFIO_HOST "$STRATIFIO_HOST"
  if [ -n "${STRATIFIO_DATA_DIR:-}" ]; then
    if [ -d data/dbs ] && [ ! -d "$STRATIFIO_DATA_DIR/dbs" ]; then
      say "Copying $dir/data to $STRATIFIO_DATA_DIR"
      mkdir -p "$STRATIFIO_DATA_DIR"
      cp -R data/. "$STRATIFIO_DATA_DIR"
    fi
    save STRATIFIO_DATA_DIR "$STRATIFIO_DATA_DIR"
  fi

  cat > start.sh << START
#!/bin/sh
# Starts stratif.io. Settings are in $dir/.env
cd "$dir" || exit 1
export STRATIFIO_VERSION="$version"
exec .venv/bin/python -m services.analytics
START
  chmod +x start.sh

  cat << DONE

  stratif.io $version is installed.

    Stop       Ctrl+C
    Start      $dir/start.sh
    Update     curl -fsSL https://stratif.io/install.sh | sh
    Settings   $dir/.env

  Starting (up to 20 seconds the first time)...
DONE
  exec ./start.sh
}

main
