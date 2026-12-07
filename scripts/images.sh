#!/bin/sh
set -eu
mkdir -p public/media
while read -r key code; do
  curl -fLsS --retry 2 --max-time 30 -o "public/media/$key.png" "https://raw.githubusercontent.com/twitter/twemoji/v14.0.2/assets/72x72/$code.png" &
done <<'LIST'
hospital 1f3e5
school 1f3eb
shop 1f3ec
library 1f4da
umbrella 2614
sun 2600
snow 2744
cloud 2601
snowman 26c4
coat 1f9e5
shoe 1f45f
sock 1f9e6
hat 1f9e2
bus 1f68c
car 1f697
bike 1f6b2
train 1f686
book 1f4d5
ball 26bd
pencil 270f
kite 1fa81
scarf 1f9e3
shirt 1f455
LIST
wait
file public/media/*.png
