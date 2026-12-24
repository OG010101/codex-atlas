#!/bin/zsh
cd -- "${0:A:h}" || exit 1
umask 077
unset PYTHONPATH PYTHONHOME
exec python3 -B server.py
