# コンテンツブロッカー

広告を快適にご覧いただくため、本文を薄くする Chrome 拡張です。広告の位置、大きさ、動き、閉じる操作はサイト側のまま残し、拡張は広告以外のコンテンツ要素に幕を張ります。

初期状態は OFF です。ツールバーのポップアップで「コンテンツをブロック」を ON にすると、現在のページと以後の対象ページに適用します。

## 初回セットアップ

Node.js 20 以降が必要です。

```bash
npm install
npm run filters
npm run build
```

`npm run filters` は AdGuard Japanese filter を取得して変換します。取得元、取得日時、SHA-256、採用件数、除外理由は `data/filter-meta.json` に残します。

ローカルファイルから変換する場合:

```bash
npm run filters -- --file ./path/to/filter.txt
```

取得に失敗したときは、有効な既存データを上書きしません。初回取得ができず、自作データだけでデモする場合だけ次を使います。これは通常版ではありません。

```bash
npm run build -- --demo-only
```

## リストの再生成

```bash
npm run filters
npm run build
```

HTTP エラー、HTML 応答、採用件数 0 のときは既存の変換結果を維持します。

## Chrome への読み込み

1. Chrome で `chrome://extensions` を開く
2. デベロッパーモードを ON にする
3. 「パッケージ化されていない拡張機能を読み込む」を選ぶ
4. このリポジトリの `dist` フォルダを指定する

`dist/manifest.json` がある状態で読み込めます。

## デモ操作

```bash
npm run demo
```

ブラウザで http://127.0.0.1:41731/ を開きます。デモは架空の広告枠だけを使い、実在の広告配信先には接続しません。

確認の目安:

- 初期状態は OFF で、本文はそのまま見える
- ON にすると記事内広告と右側広告だけが鮮明で、見出し、本文、写真が薄くなる
- コンテンツの濃さ 10% では白い背景の黒い四角が概ね RGB(230,230,230) になり、0% では白くなる。広告内の黒は黒のまま
- 広告のないページでは幕を出さない
- スクロールしても、コンテンツの幕は要素と一緒に動き、広告は鮮明なまま残る
- 閉じるボタンの見え方と押しやすさは OFF 時と同じ
- 操作するときは OFF にする。薄い部分もクリックできる

同じページで OFF と ON を切り替え、スクロール位置をそろえて比較してください。

## 権限の理由

- `storage`: ON/OFF とコンテンツの濃さだけを保存します
- `http://*/*` と `https://*/*` へのコンテンツスクリプト: ページ上の広告候補を調べ、幕を重ねるために使います

`tabs`、`webRequest`、履歴、通信遮断の権限は使いません。訪問 URL、本文、広告 URL、閲覧履歴は保存も送信もしません。実行時の外部通信はありません。フィルタ取得は開発者が `npm run filters` を実行したときだけです。

## 制約

- 対象は Chrome デスクトップ版のトップ文書です。Chrome 内部ページ、PDF ビューア、注入が制限されるページでは使えません
- iframe は外枠だけを扱います。閉じた Shadow DOM、動画内広告、画像の中に描かれた広告の切り分けは対象外です
- AdGuard 構文の完全互換は目指していません。標準 CSS で選べる通常の要素非表示ルールだけを候補にします
- Yahoo! JAPAN の広告は、クリック計測 URL と yads 系 iframe の外枠を補助候補にします。iframe 内部の切り分けはしません
- 広告を含む親要素はまとめて覆わず、広告を含まない子要素だけに幕を張ります
- 広告と操作部を区別できず、幕が操作を妨げるおそれがあるときは幕を外します
- 矩形と重なる判定のため、広告以外が部分的に鮮明になることがあります

## 解除方法

ポップアップで「コンテンツをブロック」を OFF にすると、幕をすぐに外し、ページの監視を止めます。拡張自体を外す場合は `chrome://extensions` から削除してください。

## テスト

```bash
npm test
npm run verify
```

`npm test` はネットワークを使いません。`npm run verify` はビルド済みの `dist` とローカルデモを Chromium で確認します。

## 出典

- AdGuard Japanese filter: https://github.com/AdguardTeam/AdguardFilters
- フィルタ構文: https://adguard.com/kb/general/ad-filtering/create-own-filters/
- ライセンス: GPL-3.0。詳細は `LICENSE` と `NOTICE` を参照してください
- Chrome Content scripts: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts

変換後のフィルタデータは AdGuard のフィルタに由来するため、GPL-3.0 の条件が適用されます。
