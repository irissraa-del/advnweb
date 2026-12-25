#!/bin/zsh
set -euo pipefail

source_dir="${0:A:h}"
project_dir="${source_dir:h:h}"
destination="${1:-$project_dir}/ADVN Studio Builder.app"
mkdir -p "$destination/Contents/MacOS" "$destination/Contents/Resources"
cp "$source_dir/Info.plist" "$destination/Contents/Info.plist"
printf '%s\n' "$project_dir" > "$destination/Contents/Resources/project.txt"
cache_dir="$project_dir/.advn-builder/swift-cache"
mkdir -p "$cache_dir"
/usr/bin/xcrun swiftc -module-cache-path "$cache_dir" -O "$source_dir/Launcher.swift" -o "$destination/Contents/MacOS/ADVNLauncher"
/usr/bin/xattr -cr "$destination"
/usr/bin/codesign --force --sign - "$destination"
printf '%s\n' "$destination"
