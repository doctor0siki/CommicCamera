#!/bin/bash
# ダブルクリックで Comic Camera を起動する（Mac）
# 既定の BGM を使うときは、下の行のパスを書き換えて先頭の # を外す
# export COMIC_CAMERA_BGM="$HOME/Music/bgm.m4a"
cd "$(dirname "$0")" && exec python3 launch.py "$@"
