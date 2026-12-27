#!/bin/sh
# Gives the Firefox add-on the current theme. Firefox starts it for each question
# (native messaging), and it answers once: the theme's colors.toml as a JSON
# string, after its length in 4 bytes, lowest first. It reads nothing else.
head -c 5 > /dev/null # the question: a length and "0"
s=$(head -c 60000 -- "$HOME/.local/state/omarchy/current/theme/colors.toml" | jq -Rs .) && [ "$s" != '""' ] || exit 1
n=$(printf %s "$s" | wc -c)
[ "$n" -lt 65536 ] || exit 1
printf "\\$(printf %o $((n % 256)))\\$(printf %o $((n / 256)))\\0\\0"
printf %s "$s"
