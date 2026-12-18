COMIC CAMERA

■ 起動のしかた（Mac）
  Start.command をダブルクリックすると、Chrome で開きます。Python 3 が必要です。
  開けない場合はターミナルで「bash 」と入力し、Start.command をドラッグして Enter。
  起動中はターミナルを閉じないでください。

■ 既定の BGM を自動で読み込む
  Start.command の COMIC_CAMERA_BGM の行に音声ファイルのパスを書き、先頭の # を外します。
  ターミナルからなら：python3 launch.py ~/Music/bgm.m4a

■ ランチャーを使わない場合
  ComicCamera.html を Chrome で直接開いても使えます（BGM は「BGMを開く」から選びます）。

■ 安全について
  サーバーは 127.0.0.1 だけで受け付け、ComicCamera.html と指定した BGM だけを配ります。
  画像・音源は外部へ送信しません。
