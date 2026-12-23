# 潮汐データ JSON変換ツール（converter）使用方法

気象庁の潮位表テキストデータ（固定幅フォーマット `.txt`）を、潮汐データアプリ（`../index.html`）で読み込む **JSON ファイル（`.json`）** と **`manifest.json`** へ一括変換するツールです。

---

## 2028年・2029年など新しい年のデータを追加する手順

1. `originaldata` フォルダの中に、4桁の西暦フォルダを作成します。  
   例：`originaldata\2028\`
2. 気象庁からダウンロードした各地点のテキストデータを、既存と同じファイル名規則で格納します。  
   例：`00_minamata.txt`、`01_akune.txt`、`02_kagoshima.txt` ... `10_amami.txt`
3. このフォルダ内の **`convert_to_json.bat`** をダブルクリックして実行します。
4. 変換が完了すると、以下の2か所に JSON ファイルと `manifest.json` が自動生成されます。
   - `converter\convertedjson\<年>\*.json`（変換結果の控え）
   - `tidedata\data\<年>\*.json` と `tidedata\data\manifest.json`（Webアプリが直接読み込むデータ）

> `manifest.json` に収録年・日付範囲・地点一覧が自動で書き出されるため、**`index.html` や `main.js` を手動で編集する必要はありません。**

---

## コマンドラインでの応用実行（任意）

特定の年だけ変換したい場合などは、PowerShell / コマンドプロンプトからオプション付きで実行できます。

```powershell
# 2028年のみ変換（manifest.json は既存の年も合わせて自動再集計されます）
py convert_to_json.py --year 2028

# convertedjson のみに書き出し（..\data へは反映しない）
py convert_to_json.py --no-sync-app
```

---

## 新しい観測地点を追加する場合

- 既存11地点以外を増やしたい場合は、テキストファイルを `11_地点キー.txt` のような名前で入れ、必要に応じて `convert_to_json.py` 上部の `STATIONS` 辞書に日本語表示名を追記して `convert_to_json.bat` を再実行してください。

## 注意事項

- 実行には Python 3（Windows の `py` または `python`）が必要です。追加ライブラリのインストールは不要です。
- Webサーバーへポータルを公開する際は、`tidedata\data\`（JSONファイル群と `manifest.json`）のみアップロードすれば動作します。`converter` フォルダ自体は公開サーバーへアップロード不要です。
