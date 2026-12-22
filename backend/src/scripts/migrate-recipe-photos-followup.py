#!/usr/bin/env python3
"""
Follow-up migration: approve 10 safe medium matches + re-match 32 remaining recipes
against newly added photos in "recipes new photos" folder.
"""

import json
import os
import re
import shutil
import unicodedata
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from datetime import datetime

SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

ASSIGNMENTS_FILE = BACKEND_DIR / "src" / "scripts" / "pexels-matcher" / "data" / "assignments.json"
NEW_PHOTOS_DIR = PROJECT_ROOT / "recipes new photos"
OUTPUT_PHOTOS_DIR = PROJECT_ROOT / "Recipes Photo"
REPORTS_DIR = BACKEND_DIR / "migration-reports"
FINAL_REPORT = REPORTS_DIR / "photo_migration_final.json"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

# --- 10 safe medium-confidence recipe IDs to force-approve ---
FORCE_APPROVE_IDS = {
    "2798d204-ef45-461a-9d4f-fda80bfd0ecc",  # Shrimp Fajita Cauli-Rice Bowl
    "2803c9f3-e5cd-459e-aed7-bcb4b56c514a",  # French Dijon Herb Baked Salmon
    "67b79b95-e3a9-4d47-a4ea-e76cd8f58697",  # Black Bean Sweet Potato Chili
    "ab4aade5-c03e-4d2e-9e01-bcf40f3f30c6",  # French Herb Cod + Ratatouille
    "be841cb6-6841-4b33-8b40-18a6a39690b8",  # French Salmon Asparagus En Papillote
    "c250345d-eef6-4bac-81eb-7e4cf3e65f5e",  # Mediterranean Cod Chickpea Stew
    "c6c71d30-8347-4a38-9d2c-1e1ecd40a544",  # French Tuna Niçoise-Style Bowl
    "d1103d5b-f883-4a0f-8def-5d4ec1818efd",  # German Chicken Sauerkraut + Potato Soup
    "e515086e-f4fc-402d-a116-5658bbaab749",  # French Provençal Tomato Veg Egg Skillet
    "fb21e2f0-11eb-4245-8245-9e1a84d00452",  # French Cod Provençal Sheet Pan
}

# --- 15 wrong medium + 17 low = 32 remaining recipe IDs ---
REMAINING_IDS = {
    # 15 wrong medium
    "1642c9d7-ba81-41b4-a09b-1ca7295bea84",
    "2fbe4c9a-659e-4357-8823-91e744c0c847",
    "319f167f-d9df-4425-9641-242375341151",
    "46f2e6a4-4beb-4512-b4aa-3c92e4cd0894",
    "50917d6a-2c7d-4c7a-b718-80df9528b6da",
    "52fa0f40-b118-4dc3-99f6-105a8d4241f0",
    "840ff4d4-f466-4363-825b-34bdbeb02faf",
    "94395e62-e9ff-4806-bd80-2141abcadb68",
    "9a9686bd-13c4-4022-81cd-2d1dda4a940f",
    "c7845852-0e06-4945-a79d-74b805acdfa2",
    "cb283b48-70af-4bf8-bb90-29207699ea0a",
    "cdd0218c-aaee-438c-ba9f-26356d3be2ca",
    "d4ca6cab-96e7-456f-9ff1-c2d55264a977",
    "fa318619-490b-4631-80ac-ff5a73fd8510",
    "ffba100f-af54-4293-8699-ab67a31729cd",
    # 17 low
    "14dad363-93e7-45ca-b341-e3fbb0c8886a",
    "2dac540a-4fab-4184-b148-2874f7495736",
    "469dc00c-a36c-49b3-b675-be586b4948d3",
    "70af792e-8db7-490d-a0c2-8998a075131f",
    "890f1d13-14ea-4b89-bb85-16004d9b613e",
    "978e95e5-ecef-4f3a-9863-63b52a374f36",
    "98728b8c-e83c-4926-b146-88158cf81bde",
    "9a8bd6c7-010f-4e48-9953-60f7010aebc0",
    "a3bbad32-85cf-4b15-a78b-03f985474838",
    "bbf3ff5a-3c06-4627-8d1f-aef75738dee1",
    "be3d2686-7a56-4a63-bf11-667eee11154f",
    "cbc40ece-e1aa-4021-8e44-dc9f90db629e",
    "d4d9348b-340a-40d2-a40b-574cb097c13d",
    "e0d0985d-b817-4132-91da-e95e360177d3",
    "e676a791-2fae-4826-b9cc-7820453580cc",
    "e8e367e9-b54c-41a2-9552-2982f499ff24",
    "f8472b68-489f-406d-8aa1-65de1f8c7db6",
}


def strip_ext(filename):
    for ext in [".jpeg", ".jpg", ".png", ".webp"]:
        if filename.lower().endswith(ext):
            return filename[:-len(ext)]
    return filename


def norm_heavy(text):
    s = text.strip().strip('"').strip("'").strip('\u201c').strip('\u201d').strip('"')
    s = re.sub(r'\s*[-\u2013\u2014]\s*$', '', s)
    s = re.sub(r',?\s*without text\s*$', '', s, flags=re.IGNORECASE)
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode('ascii')
    s = s.lower().replace('&', ' and ')
    s = re.sub(r'["\'\u201c\u201d\u2018\u2019`]', '', s)
    s = re.sub(r'[^\w\s]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def norm_no_parens(text):
    s = re.sub(r'\([^)]*\)', ' ', text)
    return norm_heavy(re.sub(r'\s+', ' ', s).strip())


def score_pair(t, p):
    if t == p:
        return 100
    tt = frozenset(t.split())
    pt = frozenset(p.split())
    if not tt or not pt:
        return 0
    jacc = len(tt & pt) / len(tt | pt)
    if jacc < 0.25:
        return jacc * 25
    sr = SequenceMatcher(None, t, p).ratio()
    lr = min(len(t), len(p)) / max(len(t), len(p)) if max(len(t), len(p)) > 0 else 0
    sc = sr * 50 + jacc * 30 + lr * 20
    if t in p or p in t:
        sc = min(sc + 5, 97)
    if lr < 0.5:
        sc *= 0.7
    return round(sc, 2)


def pick_cleanest(filenames):
    if len(filenames) == 1:
        return filenames[0]
    def pen(f):
        n = strip_ext(f); p = 0
        if n.rstrip() != n: p += 5
        if n.endswith('-'): p += 10
        if n.endswith('.'): p += 5
        if re.search(r'\s+\d+\s*$', n): p += 3
        if 'without text' in n.lower(): p += 20
        return p
    return min(filenames, key=pen)


def main():
    print("=" * 70)
    print("FOLLOW-UP MIGRATION")
    print(f"Timestamp: {datetime.now().isoformat()}")
    print("=" * 70)

    # Load previous report
    with open(FINAL_REPORT) as f:
        prev_report = json.load(f)

    # Load assignments for recipe titles
    with open(ASSIGNMENTS_FILE) as f:
        all_recipes = json.load(f)
    recipe_by_id = {r["recipe_id"]: r for r in all_recipes}

    # Load existing title map
    map_path = OUTPUT_PHOTOS_DIR / "_title_photo_map.json"
    with open(map_path) as f:
        title_map = json.load(f)

    # Load all photos from new photos dir (including newly added)
    photos_by_heavy = defaultdict(list)
    photos_by_noparens = defaultdict(list)
    token_idx = defaultdict(set)
    for fn in sorted(os.listdir(NEW_PHOTOS_DIR)):
        ext = Path(fn).suffix.lower()
        if ext not in IMAGE_EXTENSIONS:
            continue
        bare = strip_ext(fn)
        hk = norm_heavy(bare)
        nk = norm_no_parens(bare)
        photos_by_heavy[hk].append(fn)
        photos_by_noparens[nk].append(fn)
        for tok in hk.split():
            token_idx[tok].add(hk)

    heavy_clean = {hk: pick_cleanest(fns) for hk, fns in photos_by_heavy.items()}
    heavy_tokens = {hk: frozenset(hk.split()) for hk in photos_by_heavy}

    new_approved = []
    still_unmatched = []

    # ================================================================
    # STEP 1: Force-approve the 10 safe medium matches
    # ================================================================
    print("\n--- STEP 1: Force-approving 10 safe medium matches ---")
    medium_list = prev_report.get("medium_confidence_review", [])
    for m in medium_list:
        if m["recipe_id"] in FORCE_APPROVE_IDS:
            fn = m["filename"]
            title = m["recipe_title"]
            rid = m["recipe_id"]
            new_approved.append({
                "recipe_id": rid,
                "recipe_title": title,
                "filename": fn,
                "score": m["score"],
                "method": "manual_approve",
            })
            print(f"  Approved: {title}")
            print(f"       → {fn}")

    # ================================================================
    # STEP 2: Match 32 remaining recipes against all photos
    # ================================================================
    print(f"\n--- STEP 2: Matching {len(REMAINING_IDS)} remaining recipes ---")

    for rid in sorted(REMAINING_IDS):
        recipe = recipe_by_id.get(rid)
        if not recipe:
            print(f"  WARNING: recipe {rid} not found in assignments")
            continue
        title = recipe["recipe_title"]
        hk_title = norm_heavy(title)
        nk_title = norm_no_parens(title)
        title_tokens = frozenset(hk_title.split())

        # Stage 1: exact heavy
        if hk_title in photos_by_heavy:
            fn = pick_cleanest(photos_by_heavy[hk_title])
            new_approved.append({"recipe_id": rid, "recipe_title": title,
                                 "filename": fn, "score": 98, "method": "exact_heavy"})
            print(f"  [98] EXACT: {title}")
            print(f"       → {fn}")
            continue

        # Stage 2: exact no-parens
        if nk_title and nk_title in photos_by_noparens:
            fn = pick_cleanest(photos_by_noparens[nk_title])
            new_approved.append({"recipe_id": rid, "recipe_title": title,
                                 "filename": fn, "score": 95, "method": "exact_no_parens"})
            print(f"  [95] NO-PARENS: {title}")
            print(f"       → {fn}")
            continue

        # Stage 3: prefix
        found = False
        for phk in photos_by_heavy:
            if phk and hk_title.startswith(phk) and len(phk) / len(hk_title) > 0.65:
                fn = pick_cleanest(photos_by_heavy[phk])
                sc = round(90 + (len(phk) / len(hk_title)) * 5, 2)
                new_approved.append({"recipe_id": rid, "recipe_title": title,
                                     "filename": fn, "score": sc, "method": "prefix"})
                print(f"  [{sc}] PREFIX: {title}")
                print(f"       → {fn}")
                found = True
                break
            if phk and phk.startswith(hk_title) and len(hk_title) / len(phk) > 0.65:
                fn = pick_cleanest(photos_by_heavy[phk])
                sc = round(90 + (len(hk_title) / len(phk)) * 5, 2)
                new_approved.append({"recipe_id": rid, "recipe_title": title,
                                     "filename": fn, "score": sc, "method": "prefix_rev"})
                print(f"  [{sc}] PREFIX_REV: {title}")
                print(f"       → {fn}")
                found = True
                break
        if found:
            continue

        # Stage 4: fuzzy
        cands = set()
        for tok in title_tokens:
            if tok in token_idx:
                cands.update(token_idx[tok])
        filtered = [ck for ck in cands if len(title_tokens & heavy_tokens[ck]) >= 2]

        best_sc, best_key, second = 0, None, 0
        for ck in filtered:
            s = score_pair(hk_title, ck)
            if s > best_sc:
                second = best_sc; best_sc = s; best_key = ck
            elif s > second:
                second = s

        if best_key and best_sc >= 85 and (best_sc - second) >= 3:
            fn = heavy_clean[best_key]
            new_approved.append({"recipe_id": rid, "recipe_title": title,
                                 "filename": fn, "score": best_sc, "method": "fuzzy"})
            print(f"  [{best_sc}] FUZZY: {title}")
            print(f"       → {fn}")
        else:
            still_unmatched.append({"recipe_id": rid, "recipe_title": title,
                                    "best_score": best_sc,
                                    "best_file": heavy_clean.get(best_key, "none")})
            print(f"  [UNMATCHED] {title} (best: {best_sc:.1f})")

    # ================================================================
    # STEP 3: Apply — copy photos, update map, append SQL
    # ================================================================
    print(f"\n--- STEP 3: Applying {len(new_approved)} new matches ---")

    copied = 0
    errors = []
    for m in new_approved:
        src = NEW_PHOTOS_DIR / m["filename"]
        dst = OUTPUT_PHOTOS_DIR / m["filename"]
        try:
            if src.exists():
                shutil.copy2(src, dst)
                copied += 1
            else:
                errors.append(m["filename"])
                print(f"  ERROR: source not found: {m['filename']}")
        except Exception as e:
            errors.append(f"{m['filename']}: {e}")

    print(f"  Copied {copied}/{len(new_approved)} photos")

    # Update title map
    for m in new_approved:
        title_map[m["recipe_title"]] = m["filename"]
    with open(map_path, "w") as f:
        json.dump(title_map, f, indent=2, ensure_ascii=False)
    print(f"  Updated title map: {len(title_map)} entries")

    # Append to SQL
    sql_path = REPORTS_DIR / "update_image_urls.sql"
    with open(sql_path, "a") as f:
        f.write(f"\n-- Follow-up migration: {datetime.now().isoformat()}\n")
        f.write(f"-- Additional {len(new_approved)} recipes\n\nBEGIN;\n\n")
        for m in new_approved:
            enc = m["filename"].replace("'", "''")
            f.write(f"UPDATE recipes_core SET image_url = '/api/recipe-photos/{enc}' WHERE id = '{m['recipe_id']}';\n")
        f.write("\nCOMMIT;\n")
    print(f"  Appended {len(new_approved)} SQL updates")

    # Validate
    missing = [m["filename"] for m in new_approved if not (OUTPUT_PHOTOS_DIR / m["filename"]).exists()]
    if missing:
        print(f"  WARNING: {len(missing)} files missing after copy!")
    else:
        print(f"  Validated: all {len(new_approved)} new files present")

    # Save follow-up report
    followup_report = {
        "timestamp": datetime.now().isoformat(),
        "force_approved": len([m for m in new_approved if m["method"] == "manual_approve"]),
        "newly_matched": len([m for m in new_approved if m["method"] != "manual_approve"]),
        "total_new_approved": len(new_approved),
        "still_unmatched": len(still_unmatched),
        "new_matches": [
            {"recipe_id": m["recipe_id"], "recipe_title": m["recipe_title"],
             "filename": m["filename"], "score": m["score"], "method": m["method"]}
            for m in new_approved
        ],
        "still_unmatched_list": still_unmatched,
        "errors": errors,
    }
    rpath = REPORTS_DIR / "photo_migration_followup.json"
    with open(rpath, "w") as f:
        json.dump(followup_report, f, indent=2, ensure_ascii=False)

    # Final summary
    prev_approved = prev_report["summary"]["total_approved"]
    total_now = prev_approved + len(new_approved)
    print(f"\n{'=' * 70}")
    print("FOLLOW-UP SUMMARY")
    print(f"{'=' * 70}")
    print(f"  Previously approved:     {prev_approved}")
    print(f"  Force-approved (safe):   {len([m for m in new_approved if m['method'] == 'manual_approve'])}")
    print(f"  Newly matched:           {len([m for m in new_approved if m['method'] != 'manual_approve'])}")
    print(f"  TOTAL NOW APPROVED:      {total_now} / 5023")
    print(f"  Still unmatched:         {len(still_unmatched)}")
    if still_unmatched:
        print(f"\n  Unmatched recipes:")
        for u in still_unmatched:
            print(f"    - {u['recipe_title']} (best score: {u['best_score']:.1f})")
    print(f"\n  Report: {rpath}")


if __name__ == "__main__":
    main()
