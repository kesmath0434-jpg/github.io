@echo off
chcp 65001 > nul
cd /d "%~dp0"

echo ============================================================
echo  潮汐データ テキスト -^> JSON 一括変換ツール
echo  入力 : originaldata\^<年^>\*.txt
echo  出力 : convertedjson\ および ..\data\ (manifest.json 自動更新)
echo ============================================================
echo.

python --version >nul 2>&1
if %ERRORLEVEL%==0 (
    python convert_to_json.py
) else (
    py -3 convert_to_json.py
)

echo.
if %ERRORLEVEL%==0 (
    echo ============================================================
    echo  変換が正常に完了しました。
    echo  tidedata\data\ への反映と manifest.json の更新も完了しています。
    echo ============================================================
) else (
    echo ============================================================
    echo  [エラー] 変換中に問題が発生しました。上のメッセージを確認してください。
    echo ============================================================
)
echo.
pause
