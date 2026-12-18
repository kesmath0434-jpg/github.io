@echo off
chcp 65001 > nul
echo ============================================================
echo  Tide Data Converter
echo  JMA text format -^> JavaScript files
echo ============================================================
echo.
echo Converting...
echo.

py convert.py --input-dir ..\data --output-dir ..\app\data

echo.
echo ============================================================
echo  Finished.
echo  Check ..\app\data folder for output files.
echo ============================================================
echo.
pause
