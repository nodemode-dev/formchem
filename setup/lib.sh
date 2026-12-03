#!/usr/bin/env bash
FORMCHEM_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export FORMCHEM_ROOT
fc_say() { printf '[formchem] %s\n' "$*"; }
fc_die() { printf '[formchem] error: %s\n' "$*" >&2; exit 1; }
fc_os() {
  case "$(uname -s 2>/dev/null)" in
    Darwin) echo macos ;;
    Linux) echo linux ;;
    MINGW*|MSYS*|CYGWIN*) echo windows ;;
    *) echo unknown ;;
  esac
}
fc_python() {
  local c
  for c in python3.14 python3.13 python3.12 python3 python; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)' 2>/dev/null; then
      echo "$c"
      return 0
    fi
  done
  return 1
}
fc_venv() {
  local act="$FORMCHEM_ROOT/backend/venv/bin/activate"
  [ -f "$act" ] || act="$FORMCHEM_ROOT/backend/venv/Scripts/activate"
  [ -f "$act" ] || fc_die "backend venv missing, run ./formchem install"
  # shellcheck disable=SC1090
  source "$act"
}
fc_target_triple() {
  if [ -n "${FORMCHEM_TARGET:-}" ]; then echo "$FORMCHEM_TARGET"; return 0; fi
  command -v rustc >/dev/null 2>&1 || return 1
  rustc -vV | awk '/^host:/ {print $2}'
}
fc_exe() { [ "$(fc_os)" = windows ] && echo ".exe" || echo ""; }
fc_sign_engine() {
  local ent="$FORMCHEM_ROOT/src-tauri/entitlements.plist" f info signed=0 kept=0
  local files=()
  while IFS= read -r f; do
    if file -b "$f" | grep -E 'Mach-O.*(executable|shared library|bundle)' >/dev/null; then files+=("$f"); fi
  done < <(find "$1" -type f | awk -F/ '{print NF "\t" $0}' | sort -rn | cut -f2-)
  for f in ${files[@]+"${files[@]}"}; do
    info="$(codesign -d --verbose=4 "$f" 2>&1 || true)"
    if printf '%s\n' "$info" | grep '^Timestamp=' >/dev/null \
      && printf '%s\n' "$info" | grep -E '^CodeDirectory .*flags=[^ ]*runtime' >/dev/null \
      && ! printf '%s\n' "$info" | grep '^Signature=adhoc' >/dev/null \
      && codesign -d --entitlements - "$f" 2>/dev/null | grep 'com.apple.security.cs.disable-library-validation' >/dev/null; then
      kept=$((kept + 1))
      continue
    fi
    codesign --force --timestamp --options runtime --entitlements "$ent" --sign "$APPLE_SIGNING_IDENTITY" "$f"
    signed=$((signed + 1))
  done
  for f in ${files[@]+"${files[@]}"}; do codesign --verify --strict "$f" || fc_die "engine file failed its signature check: $f"; done
  fc_say "engine signed: ${#files[@]} Mach-O files, $signed signed here, $kept already signed by PyInstaller"
}
fc_flatten_engine() {
  local dir="$1" fw="$1/_internal/Python.framework" lib="$1/_internal/Python" link f
  if [ -d "$fw" ]; then
    [ -f "$fw/Python" ] || fc_die "Python.framework has no Python library: $fw"
    rm -f "$lib"
    cp "$fw/Python" "$lib"
    rm -rf "$fw"
    codesign --force --sign - "$lib"
  fi
  while IFS= read -r link; do
    cp -RL "$link" "$link.flat" && rm -f "$link" && mv "$link.flat" "$link"
  done < <(find "$dir" -type l)
  [ -z "$(find "$dir" -type l | head -1)" ] || fc_die "engine still holds symbolic links after flattening: $dir"
  f="$(find "$dir" -name '*.framework' | head -1)"
  [ -z "$f" ] || fc_die "engine holds a .framework that cannot ship as Tauri resources: $f"
  while IFS= read -r f; do
    [ "$f" = "$lib" ] && continue
    if file -b "$f" | grep 'Mach-O' >/dev/null && otool -L "$f" | grep 'Python.framework' >/dev/null; then fc_die "$f links Python.framework, which the engine no longer ships"; fi
  done < <(find "$dir" -type f)
}
fc_engine_folder() {
  local out="$FORMCHEM_ROOT/src-tauri/engine"
  rm -rf "$out"
  cp -R "$1" "$out"
  fc_flatten_engine "$out"
  [ -z "${APPLE_SIGNING_IDENTITY:-}" ] || fc_sign_engine "$out"
  "$out/formchem-engine" --selfcheck >/dev/null || { "$out/formchem-engine" --selfcheck || true; fc_die "the frozen engine failed its self-check; see the line above"; }
  fc_say "engine folder ready: $out ($(du -sh "$out" | awk '{print $1}'))"
}
