#!/usr/bin/env bash
# What proves the rules of the code: LemmaScript with Dafny, and F*. For Linux on x86.
# And the Node that tla-ts was made ready for: with another it starts four seconds later, each time.
#
#     tests/model/tools.sh ~/provers
#     export PATH=~/provers/bin:$PATH
set -euo pipefail

to=$(realpath -m "${1:?where to put them}")
mkdir -p "$to/bin" "$to/lemmascript"
get() { curl -fsSL --retry 3 -o "$1" "$2" && echo "$3  $1" | sha256sum --check --quiet; }

get "$to/dafny.zip" https://github.com/dafny-lang/dafny/releases/download/v4.11.0/dafny-4.11.0-x64-ubuntu-22.04.zip a46a9ff7cdd720f7955854c78e95df13f4cfe6b80691b05f8654fe19e8267179
unzip -qo "$to/dafny.zip" -d "$to"
get "$to/fstar.tar.gz" https://github.com/FStarLang/FStar/releases/download/v2025.12.15/fstar-v2025.12.15-Linux-x86_64.tar.gz d175809ba0fbdacad871fa7ba049d966d1c12aee0c52b7c0c35d30a5a649ffd8
tar xzf "$to/fstar.tar.gz" -C "$to"
get "$to/node.tar.gz" https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.gz 1866b4e5a0116e006cdffd40c32980429760613406df18fa5e8900efd0a662cd
tar xzf "$to/node.tar.gz" -C "$to" --one-top-level=node --strip-components=1 --wildcards '*/bin/node'
echo '{ "private": true }' > "$to/lemmascript/package.json"
(cd "$to/lemmascript" && bun add --exact lemmascript@0.6.24)

for tool in node/bin/node dafny/dafny fstar/bin/fstar.exe lemmascript/node_modules/.bin/lsc; do ln -sf "$to/$tool" "$to/bin/"; done
rm "$to/dafny.zip" "$to/fstar.tar.gz" "$to/node.tar.gz"
