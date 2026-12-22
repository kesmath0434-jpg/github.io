#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
気象庁潮汐データ（固定幅テキスト）→ JSONファイル 変換スクリプト

【フォルダ構成（デフォルト）】
  入力 : ./originaldata/<YYYY>/*.txt        （例: originaldata/2026/00_minamata.txt）
  出力1: ./convertedjson/<YYYY>/*.json      （変換結果の控え + manifest.json）
  出力2: ../data/<YYYY>/*.json              （Webアプリ読込用 + manifest.json）

【使い方】
  # 全年・全地点を一括変換して convertedjson と ../data の両方へ出力
  py convert_to_json.py

  # 特定の年のみ変換（例: 2028年のみ追加変換し、manifest.json は全年を再集計）
  py convert_to_json.py --year 2028

  # convertedjson のみに書き出し（../data へはコピーしない）
  py convert_to_json.py --no-sync-app
"""

import argparse
import datetime
import json
import re
import sys
from pathlib import Path

# ─────────────────────────────────────────────────────────────────────────────
# 地点定義（ファイル名 stem -> key / 日本語表示名）
# 新しい地点を追加する場合はここに追記してください（未登録でもファイル名から自動認識します）
# ─────────────────────────────────────────────────────────────────────────────
STATIONS = {
    "00_minamata":     {"key": "minamata",     "name": "水俣"},
    "01_akune":        {"key": "akune",        "name": "阿久根"},
    "02_kagoshima":    {"key": "kagoshima",    "name": "鹿児島"},
    "03_makurazaki":   {"key": "makurazaki",   "name": "枕崎"},
    "04_shibushi":     {"key": "shibushi",     "name": "志布志"},
    "05_oodomari":     {"key": "oodomari",     "name": "大泊"},
    "06_nishinoomote": {"key": "nishinoomote", "name": "西之表"},
    "07_tanegashima":  {"key": "tanegashima",  "name": "種子島"},
    "08_nakanoshima":  {"key": "nakanoshima",  "name": "中之島"},
    "09_naze":         {"key": "naze",         "name": "名瀬"},
    "10_amami":        {"key": "amami",        "name": "奄美"},
}


def resolve_station_meta(stem: str) -> dict:
    """ファイル名（拡張子なし）から地点メタ情報を返す。"""
    m = re.match(r"^(\d+)_(.+)$", stem)
    file_id = m.group(1) if m else ""
    fallback_key = m.group(2) if m else stem

    if stem in STATIONS:
        info = STATIONS[stem]
        return {
            "stem": stem,
            "fileId": file_id,
            "key": info["key"],
            "name": info["name"],
        }
    return {
        "stem": stem,
        "fileId": file_id,
        "key": fallback_key,
        "name": fallback_key,
    }


def parse_hourly(chunk: str):
    """3文字の毎時潮位チャンクを整数化。空白や欠損(999)は None。"""
    s = chunk.strip()
    if not s:
        return None
    try:
        val = int(s)
        return None if val == 999 else val
    except ValueError:
        return None


def parse_tide_set(block: str):
    """7文字（時2+分2+潮位3）の満潮/干潮セットをパース。99/99/999 は None。"""
    if len(block) < 7:
        return None

    hour_s = block[0:2]
    min_s = block[2:4]
    level_s = block[4:7]

    if hour_s.strip() == "99" or min_s.strip() == "99" or level_s.strip() == "999":
        return None

    try:
        hour = int(hour_s)
        minute = int(min_s)
        level = int(level_s)
    except ValueError:
        return None

    if hour == 99 or minute == 99 or level == 999:
        return None

    return {"hour": hour, "min": minute, "level": level}


def parse_jma_file(txt_path: Path, folder_year: str) -> list:
    """気象庁の固定幅潮位表テキストファイルをパースし、日別レコード配列を返す。"""
    records = []
    # UTF-8 / CP932 どちらでも読めるようフォールバック
    raw_text = None
    for enc in ("utf-8-sig", "cp932", "latin-1"):
        try:
            raw_text = txt_path.read_text(encoding=enc)
            break
        except UnicodeDecodeError:
            continue

    if raw_text is None:
        raise RuntimeError(f"文字コードを判別できませんでした: {txt_path}")

    for line_no, raw_line in enumerate(raw_text.splitlines(), start=1):
        if not raw_line.strip():
            continue
        # 136文字未満の行は右側を空白補完して安全にスライス
        line = raw_line.ljust(136)

        # 毎時潮位 (0時〜23時: 3文字×24 = 0..72)
        hourly = [parse_hourly(line[i * 3 : (i + 1) * 3]) for i in range(24)]

        # 年月日 (72..78)
        yy_s = line[72:74].strip()
        mm_s = line[74:76].strip()
        dd_s = line[76:78].strip()
        try:
            yy = int(yy_s)
            mm = int(mm_s)
            dd = int(dd_s)
        except ValueError:
            print(f"  [警告] {txt_path.name}:{line_no} 日付の解析をスキップしました", file=sys.stderr)
            continue

        # フォルダ名が4桁西暦ならそれを優先（世紀の曖昧さ防止）
        if re.fullmatch(r"\d{4}", folder_year) and int(folder_year) % 100 == yy:
            full_year = int(folder_year)
        else:
            full_year = 2000 + yy

        date_str = f"{full_year:04d}-{mm:02d}-{dd:02d}"

        # 満潮×4 (80..108) / 干潮×4 (108..136)
        high_tides = [parse_tide_set(line[80 + i * 7 : 80 + (i + 1) * 7]) for i in range(4)]
        low_tides = [parse_tide_set(line[108 + i * 7 : 108 + (i + 1) * 7]) for i in range(4)]

        records.append({
            "date": date_str,
            "hourly": hourly,
            "high_tides": high_tides,
            "low_tides": low_tides,
        })

    records.sort(key=lambda r: r["date"])
    return records


def write_json(path: Path, payload: dict, pretty: bool = False):
    path.parent.mkdir(parents=True, exist_ok=True)
    if pretty:
        text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    else:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")


def build_manifest(base_dir: Path) -> dict:
    """出力ディレクトリ内の全 <YYYY>/*.json を走査して manifest.json を生成する。"""
    years = []
    files_map = {}
    station_registry = {}
    min_date = None
    max_date = None

    year_dirs = sorted(
        [d for d in base_dir.iterdir() if d.is_dir() and re.fullmatch(r"\d{4}", d.name)],
        key=lambda d: d.name,
    )

    for ydir in year_dirs:
        year = ydir.name
        json_files = sorted(ydir.glob("*.json"), key=lambda p: p.name)
        if not json_files:
            continue

        year_entries = {}
        for jf in json_files:
            meta = resolve_station_meta(jf.stem)
            data = json.loads(jf.read_text(encoding="utf-8"))
            recs = data.get("records", []) if isinstance(data, dict) else data
            if recs:
                first_d = recs[0]["date"]
                last_d = recs[-1]["date"]
                if min_date is None or first_d < min_date:
                    min_date = first_d
                if max_date is None or last_d > max_date:
                    max_date = last_d

            key = data.get("stationKey", meta["key"]) if isinstance(data, dict) else meta["key"]
            name = data.get("stationName", meta["name"]) if isinstance(data, dict) else meta["name"]
            file_id = data.get("fileId", meta["fileId"]) if isinstance(data, dict) else meta["fileId"]

            rel_path = f"{year}/{jf.name}"
            year_entries[key] = rel_path

            if key not in station_registry:
                station_registry[key] = {
                    "key": key,
                    "name": name,
                    "fileId": file_id,
                    "stem": jf.stem,
                    "years": [],
                }
            if year not in station_registry[key]["years"]:
                station_registry[key]["years"].append(year)

        if year_entries:
            years.append(year)
            files_map[year] = year_entries

    stations_list = sorted(
        station_registry.values(),
        key=lambda s: (s["fileId"] == "", s["fileId"], s["key"]),
    )

    tz_jst = datetime.timezone(datetime.timedelta(hours=9))
    return {
        "generatedAt": datetime.datetime.now(tz_jst).isoformat(timespec="seconds"),
        "minDate": min_date or "",
        "maxDate": max_date or "",
        "years": years,
        "stations": stations_list,
        "files": files_map,
    }


def main():
    script_dir = Path(__file__).resolve().parent

    parser = argparse.ArgumentParser(
        description="気象庁の潮位表テキストデータを潮汐データアプリ用 JSON へ変換します。"
    )
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=script_dir / "originaldata",
        help="変換元の年別フォルダがあるディレクトリ（既定: ./originaldata）",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=script_dir / "convertedjson",
        help="JSON 出力先ディレクトリ（既定: ./convertedjson）",
    )
    parser.add_argument(
        "--app-data-dir",
        type=Path,
        default=script_dir.parent / "data",
        help="Webアプリ読込用の同期先ディレクトリ（既定: ../data）",
    )
    parser.add_argument(
        "--no-sync-app",
        action="store_true",
        help="../data への自動反映を行わず、--output-dir のみに出力します",
    )
    parser.add_argument(
        "--year",
        type=str,
        default=None,
        help="特定の年（4桁）のみ変換する場合に指定（例: --year 2028）",
    )
    args = parser.parse_args()

    input_dir: Path = args.input_dir
    output_dir: Path = args.output_dir
    app_data_dir: Path = args.app_data_dir

    if not input_dir.exists():
        print(f"[エラー] 入力フォルダが見つかりません: {input_dir}", file=sys.stderr)
        sys.exit(1)

    year_dirs = sorted(
        [d for d in input_dir.iterdir() if d.is_dir() and re.fullmatch(r"\d{4}", d.name)],
        key=lambda d: d.name,
    )
    if args.year:
        year_dirs = [d for d in year_dirs if d.name == args.year]

    if not year_dirs:
        print(f"[エラー] 変換対象の年フォルダ（4桁数字）が見つかりません: {input_dir}", file=sys.stderr)
        sys.exit(1)

    target_dirs = [output_dir]
    if not args.no_sync_app and app_data_dir.resolve() != output_dir.resolve():
        target_dirs.append(app_data_dir)

    converted_count = 0
    for ydir in year_dirs:
        year = ydir.name
        txt_files = sorted(ydir.glob("*.txt"), key=lambda p: p.name)
        print(f"[{year}年] {len(txt_files)} 件のテキストファイルを変換中...")

        for txt_path in txt_files:
            meta = resolve_station_meta(txt_path.stem)
            records = parse_jma_file(txt_path, year)
            payload = {
                "year": year,
                "stationKey": meta["key"],
                "stationName": meta["name"],
                "fileId": meta["fileId"],
                "records": records,
            }

            for tdir in target_dirs:
                out_path = tdir / year / f"{txt_path.stem}.json"
                write_json(out_path, payload, pretty=False)

            print(f"  OK: {year}/{txt_path.stem}.json ({meta['name']} / {len(records)}日分)")
            converted_count += 1

    # manifest.json を各出力ディレクトリに生成
    for tdir in target_dirs:
        manifest = build_manifest(tdir)
        manifest_path = tdir / "manifest.json"
        write_json(manifest_path, manifest, pretty=True)
        print(
            f"[manifest更新] {manifest_path} "
            f"(年: {', '.join(manifest['years'])} / 期間: {manifest['minDate']} 〜 {manifest['maxDate']} / {len(manifest['stations'])}地点)"
        )

    print(f"\n変換完了: 合計 {converted_count} ファイルを JSON へ変換しました。")


if __name__ == "__main__":
    main()
