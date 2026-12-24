# The licences of a program and of all that was built into it, word for word.
set -e
mkdir -p /made/share/licences
find vendor \( -iname 'licen[cs]e*' -o -iname 'copying*' -o -iname 'notice*' \) -type f ! -name '*.go' | sort | xargs tail -n +1 | gzip -9 > "/made/share/licences/$1.txt.gz"
