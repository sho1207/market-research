# ヤフオク販売代行 在庫管理アプリ

スマホで写真を撮って投稿するだけで在庫管理ができるPWA（Progressive Web App）です。

## 機能

- **在庫登録**: 写真撮影 + フォーム入力で素早く登録
- **在庫検索**: 商品名・種類・配置場所でリアルタイム検索
- **売却管理**: ワンタップで売却済みに変更
- **スプレッドシート連携**: Google Sheets に自動保存
- **写真保存**: Google Drive に自動アップロード
- **PWA対応**: ホーム画面に追加してネイティブアプリのように使用可能

## セットアップ

### 1. Google スプレッドシートの準備

1. [Google スプレッドシート](https://sheets.google.com) で新しいシートを作成
2. URLの `https://docs.google.com/spreadsheets/d/{ID}/edit` の `{ID}` 部分をコピー

### 2. Google Drive フォルダの準備

1. [Google Drive](https://drive.google.com) で新しいフォルダを作成（例: `在庫写真`）
2. フォルダを開いてURLの末尾のIDをコピー（`https://drive.google.com/drive/folders/{ID}`）

### 3. Google Apps Script の設定

1. スプレッドシートを開く → **拡張機能** → **Apps Script**
2. `gas/Code.gs` の内容をエディタに貼り付け
3. 冒頭の `CONFIG` を編集:
   ```js
   const CONFIG = {
     SPREADSHEET_ID: 'あなたのスプレッドシートID',
     DRIVE_FOLDER_ID: 'あなたのフォルダID',
     SHEET_NAME: '在庫管理',
   };
   ```
4. **`setup()` 関数を選択して実行**（初回のみ・シートとヘッダーを初期化）
5. **デプロイ** → **新しいデプロイ** → **種類: ウェブアプリ**
6. 設定:
   - 説明: `在庫管理API`
   - 次のユーザーとして実行: **自分**
   - アクセスできるユーザー: **全員**
7. **デプロイ** → 表示されたURLをコピー

### 4. アプリにURLを設定

1. ブラウザで `index.html` を開く
2. **設定**タブ → GAS デプロイURLを入力 → **保存**

### 5. スマホのホーム画面に追加

- **iPhone**: Safari でアクセス → 共有ボタン → **ホーム画面に追加**
- **Android**: Chrome でアクセス → メニュー → **ホーム画面に追加**

## 使い方

### 在庫登録
1. **登録**タブをタップ
2. カメラで写真を撮影（またはライブラリから選択）
3. 商品名・種類・配置場所を入力
4. **在庫に登録する**をタップ

### 売れた商品の検索
1. **検索**タブをタップ
2. 商品名・種類・場所のキーワードを入力
3. 商品カードをタップして詳細を確認
4. **売却済みにする**をタップ

## ファイル構成

```
├── index.html          # メインHTML (PWA)
├── manifest.json       # PWAマニフェスト
├── sw.js               # サービスワーカー (オフライン対応)
├── css/
│   └── style.css       # スタイル
├── js/
│   └── app.js          # フロントエンドロジック
└── gas/
    └── Code.gs         # Google Apps Script (バックエンド)
```

## 技術仕様

- **フロントエンド**: Vanilla JS + CSS (ビルドツール不要)
- **バックエンド**: Google Apps Script
- **データベース**: Google Sheets
- **画像ストレージ**: Google Drive
- **PWA**: Service Worker + Web App Manifest
