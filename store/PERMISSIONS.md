# 権限の必要性

コンテンツブロッカー 1.0.1 が要求する権限は次の 3 つだけです。`host_permissions`、`optional_host_permissions`、`tabs`、`webRequest`、`cookies`、`history` は使いません。

## activeTab

利用者がツールバーのアイコンをクリックし、ポップアップで機能を ON にしたときに、現在のタブへ一時的にアクセスするために使います。すべての Web ページへ常時アクセスする必要はありません。アイコンをクリックしただけでは、ページの表示を変更しません。

## scripting

利用者が現在のページで機能を ON にしたとき、`chrome.scripting.executeScript()` でそのタブのメインフレームにだけ表示処理用スクリプトを注入するために使います。静的な `content_scripts` による全ページ自動注入は行いません。

## storage

「コンテンツの濃さ」だけを `chrome.storage.local` に保存し、次回も同じ濃さを使えるようにします。ON/OFF の状態、閲覧した URL、ページ内容、広告 URL は保存しません。

## 使わない権限

- 常時のホスト権限: 現在のページを利用者が明示的に有効化したときだけ処理すれば足りるため
- `tabs`: 現在のタブ以外を調べないため。`activeTab` で現在のタブを扱います
- `webRequest`: 通信の監視や遮断を行わないため
- `history` / `cookies`: 閲覧履歴や Cookie を扱わないため
