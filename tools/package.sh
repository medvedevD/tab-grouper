#!/bin/sh
# Builds dist/tab-grouper-<version>.zip with only the files Chrome needs.
# Usage: sh tools/package.sh
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./manifest.json').version")
out="dist/tab-grouper-$version.zip"
mkdir -p dist
rm -f "$out"

zip -qr "$out" . \
  -x '.git/*' '.github/*' 'dist/*' 'docs/*' 'tests/*' 'tools/*' \
     'package.json' '.gitignore' 'README.md' '.DS_Store' '*/.DS_Store'

# Every local module imported by a script must be in the package.
missing=0
for f in $(grep -ho "from '\./[^']*'" *.js | sed "s/from '\.\/\(.*\)'/\1/" | sort -u); do
  unzip -l "$out" "$f" > /dev/null 2>&1 || { echo "missing from package: $f"; missing=1; }
done
[ "$missing" -eq 0 ]

echo "$out"
unzip -l "$out" | tail -n +4 | sed '$d' | sed '$d' | awk '{print "  " $4}'
