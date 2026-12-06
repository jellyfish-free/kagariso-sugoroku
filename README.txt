どうしてこうなった！ v0.4.0
=============================

概要
----
神狩荘向けのオンラインすごろく試作版です。
GitHub Pages にフロント一式を配置し、Cloudflare Worker + D1 を API として使う構成です。

今回の変更点
------------
- オンライン参加待ちルームを追加
- 合言葉 + 参加者名で入室 / 再入室
- 自分のターンのときだけサイコロを振れるように変更
- ホスト操作を追加
  - ゲーム開始
  - ターン飛ばし
  - 強制退出
  - ホスト権限譲渡
  - ルーム終了
- 背景画像を薄く透過した盤面背景として適用
- フッター表記を v0.4.0 に更新

主なファイル
------------
- index.html / style.css / app.js
  フロントエンド
- icons.js
  駒アイコン設定
- engine.js / topics.js / data/*.js
  盤面生成・お題・ゲーム進行ロジック
- images/board-bg.png
  盤面背景画像（透過表示で使用）
- cloudflare/worker.js
  API 本体
- cloudflare/schema.sql
  D1 のテーブル作成SQL
- cloudflare/wrangler.toml.example
  Wrangler設定例

導入手順
--------
1. GitHub Pages 側
   - この ZIP の内容を Web 側に配置する
   - 既存の images/icons/ もそのまま上書きする

2. Cloudflare D1
   - 新しい D1 データベースを作成
   - cloudflare/schema.sql を実行する

3. Cloudflare Worker
   - worker.js をデプロイする
   - D1 を binding 名 DB で接続する
   - wrangler.toml.example を参考に設定する

4. フロントと Worker の接続
   - index.html 先頭の
       window.SUGOROKU_API_BASE = '';
     に Worker のURLを入れる
   - 例: https://kagariso-sugoroku-api.example.workers.dev

補足仕様
--------
- 同じ合言葉・同じ参加者名で入り直すと、別ブラウザからでも引き継ぎ可能
- ゲーム開始後の新規参加は不可
- アップロード駒は WebP の data URL としてルーム状態に保存
- ルームに誰もいなくなったら削除

注意
----
- Worker 未設定のままではオンライン動作しません
- アップロード画像は 2MB 以下推奨
- ホストが自分で退出した場合、残り参加者の先頭へホスト権限が移ります

バージョン
----------
v0.4.0
