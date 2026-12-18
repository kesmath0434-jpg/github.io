#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
気象庁潮汐データ（固定幅テキスト）→ JavaScriptファイル 変換スクリプト

【カラム定義（1-indexed）】
  1- 72 : 毎時潮位  0時〜23時 (各3桁×24、単位cm)
 73- 74 : 年 (2桁、例: 26 → 2026)
 75- 76 : 月 (2桁)
 77- 78 : 日 (2桁)
 79- 80 : 地点記号 (参考)
 81-108 : 満潮×4 (時2桁+分2桁+潮位3桁 × 4セット、99/999=欠損)
109-136 : 干潮×4 (同上)

【使い方】
  # 全データ一括変換
  python convert.py

  # 年指定
  python convert.py --year 2026

  # 地点指定（ファイル名の一部）
  python convert.py --station kagoshima

  # 入出力ディレクトリ指定
  python convert.py --input-dir ../data --output-dir ../converted
"""

import os
import sys
import json
import argparse
from pathlib import Path

# ─────────────────────────────────────────────────────────────────────────────
# 地点定義
# ─────────────────────────────────────────────────────────────────────────────
STATIONS = {
    "00_minamata"    : {"key": "minamata",     "name": "水俣"},
    "01_akune"       : {"key": "akune",        "name": "阿久根"},
    "02_kagoshima"   : {"key": "kagoshima",    "name": "鹿児島"},
    "03_makurazaki"  : {"key": "makurazaki",   "name": "枕崎"},
    "04_shibushi"    : {"key": "shibushi",     "name": "志布志"},
    "05_oodomari"    : {"key": "oodomari",     "name": "大泊"},
    "06_nishinoomote": {"key": "nishinoomote", "name": "西之表"},
    "07_tanegashima" : {"key": "tanegashima",  "name": "種子島"},
    "08_nakanoshima" : {"key": "nakanoshima",  "name": "中之島"},
    "09_naze"        : {"key": "naze",         "name": "名瀬"},
    "10_amami"       : {"key": "amami",        "name": "奄美"},
}


# ─────────────────────────────────────────────────────────────────────────────
# パース関数
# ─────────────────────────────────────────────────────────────────────────────
def parse_hourly(chunk: str):
    """
    3文字の毎時潮位チャンクをパース。
    空白のみ・変換不可の場合は None を返す。
    """
    s = chunk.strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        return None


def parse_tide_set(block: str):
    """
    7文字（時2+分2+潮位3）の満潮/干潮セットをパース。
    99(時)/99(分)/999(潮位) は欠損として None を返す。
    """
    if len(block) < 7:
        return None

    hour_s  = block[0:2]
    min_s   = block[2:4]
    level_s = block[4:7]

    # 欠損判定
    if hour_s.strip() == "99" or min_s.strip() == "99" or level_s.strip() == "999":
        return None

    # 両端のどちらかが空白の場合でも int 変換可能
    try:
        hour  = int(hour_s)
        minute = int(min_s)
        level = int(level_s)
    except ValueError:
        return None

    # 念のため範囲チェック
    if hour == 99 or minute == 99 or level == 999:
        return None

    return {"hour": hour, "min": minute, "level": level}


def parse_line(line: str):
    """
    1行分のデータを辞書にパースして返す。
    解析不能な場合は None を返す。
    """
    # 最低限 年月日まで読める長さが必要 (78文字)
    if len(line) < 78:
        return None

    # ── 毎時潮位 (Python index 0〜71) ──────────────────────────────────────
    hourly = []
    for h in range(24):
        start = h * 3
        val = parse_hourly(line[start: start + 3])
        hourly.append(val)

    # ── 年月日 (index 72〜77) ───────────────────────────────────────────────
    year_s  = line[72:74].strip()
    month_s = line[74:76].strip()
    day_s   = line[76:78].strip()

    try:
        year  = 2000 + int(year_s)
        month = int(month_s)
        day   = int(day_s)
    except ValueError:
        return None

    date_str = f"{year:04d}-{month:02d}-{day:02d}"

    # ── 満潮 (index 80〜107、4セット×7文字) ──────────────────────────────────
    high_tides = []
    for i in range(4):
        start = 80 + i * 7
        if len(line) >= start + 7:
            high_tides.append(parse_tide_set(line[start: start + 7]))
        else:
            high_tides.append(None)

    # ── 干潮 (index 108〜135、4セット×7文字) ─────────────────────────────────
    low_tides = []
    for i in range(4):
        start = 108 + i * 7
        if len(line) >= start + 7:
            low_tides.append(parse_tide_set(line[start: start + 7]))
        else:
            low_tides.append(None)

    return {
        "date"       : date_str,
        "hourly"     : hourly,
        "high_tides" : high_tides,
        "low_tides"  : low_tides,
    }


# ─────────────────────────────────────────────────────────────────────────────
# ファイル変換
# ─────────────────────────────────────────────────────────────────────────────
def convert_file(input_path: Path, output_path: Path, station_key: str, year_str: str) -> int:
    """
    テキストファイル1件を変換してJavaScriptファイルに出力する。
    変換したレコード数を返す。
    """
    records = []

    with open(input_path, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.rstrip("\r\n")
            if not line.strip():
                continue
            record = parse_line(line)
            if record:
                records.append(record)

    # JSON → JS ファイル出力
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # compact な JSON で出力（null は JSON の null として扱われる）
    json_str = json.dumps(records, ensure_ascii=False, separators=(",", ":"))

    js_content = (
        f"// 気象庁潮汐データ - {year_str}年 {station_key}\n"
        f"// 自動生成ファイル（convert.py により生成）\n"
        f"if(!window.TIDE_DATA)window.TIDE_DATA={{}};\n"
        f"if(!window.TIDE_DATA['{year_str}'])window.TIDE_DATA['{year_str}']={{}};\n"
        f"window.TIDE_DATA['{year_str}']['{station_key}']={json_str};\n"
    )

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(js_content)

    print(f"  OK: {input_path.name}  ->  {output_path}  ({len(records)} days)")
    return len(records)


# ─────────────────────────────────────────────────────────────────────────────
# メイン
# ─────────────────────────────────────────────────────────────────────────────
def main():
    parser = argparse.ArgumentParser(
        description="気象庁潮汐データ（固定幅テキスト）→ JavaScriptファイル 変換スクリプト"
    )
    parser.add_argument(
        "--input-dir", default=r"..\data",
        help="入力ディレクトリ（デフォルト: ..\\data）"
    )
    parser.add_argument(
        "--output-dir", default=r"..\app\data",
        help="出力ディレクトリ（デフォルト: ..\\app\\data）"
    )
    parser.add_argument("--year",    help="変換する年（例: 2026）。省略時は全年。")
    parser.add_argument("--station", help="変換する地点キーワード（例: kagoshima）。省略時は全地点。")
    args = parser.parse_args()

    input_dir  = Path(args.input_dir)
    output_dir = Path(args.output_dir)

    if not input_dir.exists():
        print(f"エラー: 入力ディレクトリが見つかりません: {input_dir.resolve()}")
        sys.exit(1)

    # 対象年の一覧
    if args.year:
        years = [args.year]
    else:
        years = sorted(d.name for d in input_dir.iterdir() if d.is_dir())

    if not years:
        print(f"エラー: {input_dir} にサブディレクトリ（年フォルダ）がありません。")
        sys.exit(1)

    total_records = 0
    total_files   = 0

    for year_str in years:
        year_dir = input_dir / year_str
        if not year_dir.is_dir():
            print(f"警告: {year_dir} はディレクトリではありません。スキップします。")
            continue

        print(f"\n【{year_str}年】")

        for prefix, info in STATIONS.items():
            station_file = year_dir / f"{prefix}.txt"

            # --station フィルタ
            if args.station and args.station.lower() not in prefix.lower() and \
               args.station.lower() not in info["key"].lower():
                continue

            if not station_file.exists():
                print(f"  - {station_file.name}  ← ファイルが見つかりません。スキップ。")
                continue

            output_file = output_dir / year_str / f"{prefix}.js"
            count = convert_file(station_file, output_file, info["key"], year_str)
            total_records += count
            total_files   += 1

    print(f"\n{'='*60}")
    print(f"Done: {total_files} files, {total_records} days total.")
    print(f"Output: {output_dir.resolve()}")


if __name__ == "__main__":
    main()
