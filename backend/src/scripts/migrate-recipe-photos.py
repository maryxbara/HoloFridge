#!/usr/bin/env python3
"""
Recipe Photo Migration Script
=============================
Replaces old Pexels stock photos with new custom photos for 5,023 recipes.
Matches recipe titles to photo filenames using robust normalization + fuzzy scoring.

Usage:
    python3 migrate-recipe-photos.py --dry-run     # Preview only, no changes
    python3 migrate-recipe-photos.py --apply        # Copy photos + generate SQL
"""

import json
import os
import re
import shutil
import sys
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

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
EXACT_MATCH_SCORE = 100
HIGH_CONFIDENCE_MIN = 85
MEDIUM_CONFIDENCE_MIN = 70

# ---------------------------------------------------------------------------
# Normalization
# ---------------------------------------------------------------------------

def strip_ext(filename: str) -> str:
    for ext in [".jpeg", ".jpg", ".png", ".webp"]:
        if filename.lower().endswith(ext):
            return filename[: -len(ext)]
    return filename


def norm_heavy(text: str) -> str:
    """Full normalization: lowercase, ascii, strip quotes/punct, collapse ws."""
    s = text.strip()
    s = s.strip('"').strip("'").strip('\u201c').strip('\u201d').strip('"')
    s = re.sub(r'\s*[-\u2013\u2014]\s*$', '', s)
    s = re.sub(r',?\s*without text\s*$', '', s, flags=re.IGNORECASE)
    s = re.sub(r'\s*\b(copy|final|edit)\b\s*\d*\s*$', '', s, flags=re.IGNORECASE)
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode('ascii')
    s = s.lower()
    s = s.replace('&', ' and ')
    s = re.sub(r'["\'\u201c\u201d\u2018\u2019`]', '', s)
    s = re.sub(r'[^\w\s]', ' ', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s


def norm_strip_parens(text: str) -> str:
    """Remove parenthetical content BEFORE normalizing (catches diet tags)."""
    s = re.sub(r'\([^)]*\)', ' ', text)
    s = re.sub(r'\s+', ' ', s).strip()
    return norm_heavy(s)


def norm_light(text: str) -> str:
    s = strip_ext(text.strip())
    s = s.strip().strip('"').strip("'").strip('\u201c').strip('\u201d').strip('"')
    s = s.strip().rstrip('-').rstrip('.').strip()
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode('ascii')
    s = s.lower().strip()
    s = re.sub(r'\s+', ' ', s)
    return s


def tokenize(text: str) -> list:
    return norm_heavy(text).split()


# ---------------------------------------------------------------------------
# Scoring (fast)
# ---------------------------------------------------------------------------

def score_pair(t_heavy: str, p_heavy: str,
               t_tokens: frozenset, p_tokens: frozenset) -> float:
    if t_heavy == p_heavy:
        return EXACT_MATCH_SCORE

    if not t_tokens or not p_tokens:
        return 0

    intersection = t_tokens & p_tokens
    union = t_tokens | p_tokens
    jaccard = len(intersection) / len(union)

    # Fast exit for very low overlap
    if jaccard < 0.25:
        return jaccard * 25

    seq_ratio = SequenceMatcher(None, t_heavy, p_heavy).ratio()

    len_ratio = (min(len(t_heavy), len(p_heavy)) /
                 max(len(t_heavy), len(p_heavy))) if max(len(t_heavy), len(p_heavy)) > 0 else 0

    score = seq_ratio * 50 + jaccard * 30 + len_ratio * 20

    # Containment boost
    if t_heavy in p_heavy or p_heavy in t_heavy:
        score = min(score + 5, 97)
    if len_ratio < 0.5:
        score *= 0.7

    return round(score, 2)


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_new_photos():
    photos_by_light = defaultdict(list)   # norm_light → [filenames]
    photos_by_heavy = defaultdict(list)   # norm_heavy → [filenames]
    photos_by_noparens = defaultdict(list) # norm_strip_parens → [filenames]
    token_index = defaultdict(set)         # token → set of heavy keys

    if not NEW_PHOTOS_DIR.exists():
        print(f"ERROR: {NEW_PHOTOS_DIR} not found"); sys.exit(1)

    for f in sorted(os.listdir(NEW_PHOTOS_DIR)):
        ext = Path(f).suffix.lower()
        if ext not in IMAGE_EXTENSIONS:
            continue
        bare = strip_ext(f)
        lk = norm_light(f)
        hk = norm_heavy(bare)
        nk = norm_strip_parens(bare)

        photos_by_light[lk].append(f)
        photos_by_heavy[hk].append(f)
        photos_by_noparens[nk].append(f)
        for tok in hk.split():
            token_index[tok].add(hk)

    return photos_by_light, photos_by_heavy, photos_by_noparens, token_index


def load_recipes():
    if not ASSIGNMENTS_FILE.exists():
        print(f"ERROR: {ASSIGNMENTS_FILE} not found"); sys.exit(1)
    with open(ASSIGNMENTS_FILE) as fp:
        return json.load(fp)


def pick_cleanest(filenames):
    if len(filenames) == 1:
        return filenames[0]
    def penalty(f):
        n = strip_ext(f)
        p = 0
        if n.rstrip() != n: p += 5
        if n.endswith('-'): p += 10
        if n.endswith('.'): p += 5
        if re.search(r'\s+\d+\s*$', n): p += 3
        if 'without text' in n.lower(): p += 20
        return p
    return min(filenames, key=penalty)


# ---------------------------------------------------------------------------
# Matching pipeline
# ---------------------------------------------------------------------------

def match_all(recipes, photos_by_light, photos_by_heavy, photos_by_noparens, token_index):
    # Precompute heavy index data for fuzzy stage
    heavy_cleanest = {}
    heavy_token_sets = {}
    for hk, fns in photos_by_heavy.items():
        heavy_cleanest[hk] = pick_cleanest(fns)
        heavy_token_sets[hk] = frozenset(hk.split())

    results = []
    for i, recipe in enumerate(recipes):
        title = recipe["recipe_title"]
        rid = recipe["recipe_id"]
        base = {"recipe_id": rid, "recipe_title": title,
                "old_image_url": recipe.get("image_url", "")}

        # --- Stage 1: exact light match ---
        lk = norm_light(title)
        if lk in photos_by_light:
            fn = pick_cleanest(photos_by_light[lk])
            results.append({**base, "filename": fn, "score": 100,
                            "confidence": "high", "method": "exact_light"})
            continue

        # --- Stage 2: exact heavy match ---
        hk = norm_heavy(title)
        if hk in photos_by_heavy:
            fn = pick_cleanest(photos_by_heavy[hk])
            results.append({**base, "filename": fn, "score": 98,
                            "confidence": "high", "method": "exact_heavy"})
            continue

        # --- Stage 3: exact match with parens stripped from BOTH ---
        nk = norm_strip_parens(title)
        if nk and nk in photos_by_noparens:
            fn = pick_cleanest(photos_by_noparens[nk])
            results.append({**base, "filename": fn, "score": 95,
                            "confidence": "high", "method": "exact_no_parens"})
            continue

        # --- Stage 4: prefix match (photo is title without diet suffix) ---
        found_prefix = False
        for phk in photos_by_heavy:
            if phk and hk.startswith(phk) and len(phk) / len(hk) > 0.65:
                fn = pick_cleanest(photos_by_heavy[phk])
                ratio = len(phk) / len(hk)
                results.append({**base, "filename": fn, "score": round(90 + ratio * 5, 2),
                                "confidence": "high", "method": "prefix"})
                found_prefix = True
                break
            if phk and phk.startswith(hk) and len(hk) / len(phk) > 0.65:
                fn = pick_cleanest(photos_by_heavy[phk])
                ratio = len(hk) / len(phk)
                results.append({**base, "filename": fn, "score": round(90 + ratio * 5, 2),
                                "confidence": "high", "method": "prefix_rev"})
                found_prefix = True
                break
        if found_prefix:
            continue

        # --- Stage 5: fuzzy (only candidates sharing >= 2 tokens) ---
        title_tokens = frozenset(hk.split())
        candidate_keys = set()
        for tok in title_tokens:
            if tok in token_index:
                candidate_keys.update(token_index[tok])

        filtered = [ck for ck in candidate_keys
                     if len(title_tokens & heavy_token_sets[ck]) >= 2]

        if not filtered:
            results.append({**base, "filename": None, "score": 0,
                            "confidence": "none", "method": "no_match"})
            continue

        best_score = 0
        best_key = None
        second_best = 0

        for ck in filtered:
            s = score_pair(hk, ck, title_tokens, heavy_token_sets[ck])
            if s > best_score:
                second_best = best_score
                best_score = s
                best_key = ck
            elif s > second_best:
                second_best = s

        if best_key is None or best_score < 20:
            results.append({**base, "filename": None, "score": best_score,
                            "confidence": "none", "method": "no_match"})
            continue

        fn = heavy_cleanest[best_key]
        if best_score >= HIGH_CONFIDENCE_MIN and (best_score - second_best) >= 3:
            conf = "high"
        elif best_score >= HIGH_CONFIDENCE_MIN:
            conf = "ambiguous"
        elif best_score >= MEDIUM_CONFIDENCE_MIN:
            conf = "medium"
        else:
            conf = "low"

        results.append({**base, "filename": fn, "score": best_score,
                        "confidence": conf, "method": "fuzzy"})

        if (i + 1) % 1000 == 0:
            print(f"  Processed {i + 1}/{len(recipes)}...")

    return results


# ---------------------------------------------------------------------------
# Collision detection: one photo → multiple recipes
# ---------------------------------------------------------------------------

def detect_collisions(results):
    """
    One photo → multiple recipes.
    If all recipes sharing a photo have the same core title (after removing
    parenthetical diet tags), it's a safe duplicate — keep all as high.
    Only demote when genuinely different recipes compete for one photo.
    """
    photo_to_indices = defaultdict(list)
    for i, m in enumerate(results):
        if m["confidence"] == "high" and m["filename"]:
            photo_to_indices[m["filename"]].append(i)

    collision_photos = {}
    truly_ambiguous_rids = set()
    safe_shared = 0
    demoted = 0

    for photo, indices in photo_to_indices.items():
        if len(indices) <= 1:
            continue
        rids = [results[i]["recipe_id"] for i in indices]
        cores = set(norm_strip_parens(results[i]["recipe_title"]) for i in indices)
        collision_photos[photo] = rids

        if len(cores) > 1:
            truly_ambiguous_rids.update(rids)
        else:
            safe_shared += len(indices)

    for m in results:
        if m["recipe_id"] in truly_ambiguous_rids and m["confidence"] == "high":
            m["confidence"] = "ambiguous"
            m["method"] += "_collision"
            demoted += 1

    return collision_photos, demoted, safe_shared


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def run_migration(dry_run=True):
    print("=" * 70)
    print(f"RECIPE PHOTO MIGRATION {'(DRY RUN)' if dry_run else '(APPLY)'}")
    print(f"Timestamp: {datetime.now().isoformat()}")
    print("=" * 70)

    recipes = load_recipes()
    photos_by_light, photos_by_heavy, photos_by_noparens, token_index = load_new_photos()
    total_photos = sum(len(v) for v in photos_by_light.values())
    print(f"\nRecipes:                    {len(recipes)}")
    print(f"New photos:                 {total_photos}")
    print(f"Unique (light norm):        {len(photos_by_light)}")
    print(f"Unique (heavy norm):        {len(photos_by_heavy)}")
    print(f"Unique (no-parens norm):    {len(photos_by_noparens)}")

    print("\nMatching...")
    results = match_all(recipes, photos_by_light, photos_by_heavy, photos_by_noparens, token_index)

    collisions, demoted, safe_shared = detect_collisions(results)

    exact = [m for m in results if m["confidence"] == "high" and "exact" in m["method"]]
    prefix_m = [m for m in results if m["confidence"] == "high" and "prefix" in m["method"]]
    fuzzy_high = [m for m in results if m["confidence"] == "high" and "fuzzy" in m["method"]]
    ambiguous = [m for m in results if m["confidence"] == "ambiguous"]
    medium = [m for m in results if m["confidence"] == "medium"]
    low = [m for m in results if m["confidence"] == "low"]
    no_match = [m for m in results if m["confidence"] == "none"]
    approved = [m for m in results if m["confidence"] == "high"]

    used = {m["filename"] for m in approved if m["filename"]}
    all_fns = []
    for fns in photos_by_light.values():
        all_fns.extend(fns)
    unused = [f for f in all_fns if f not in used]

    print("\n" + "=" * 70)
    print("RESULTS")
    print("=" * 70)
    print(f"  Exact matches (light):      {len([m for m in exact if m['method']=='exact_light'])}")
    print(f"  Exact matches (heavy):      {len([m for m in exact if m['method']=='exact_heavy'])}")
    print(f"  Exact matches (no-parens):  {len([m for m in exact if m['method']=='exact_no_parens'])}")
    print(f"  Prefix matches:             {len(prefix_m)}")
    print(f"  Fuzzy high-confidence:      {len(fuzzy_high)}")
    print(f"  TOTAL APPROVED:             {len(approved)}")
    print(f"  Safe shared (same recipe):  {safe_shared}")
    print(f"  Ambiguous (review):         {len(ambiguous)} (truly diff: {demoted})")
    print(f"  Medium (review):            {len(medium)}")
    print(f"  Low (skipped):              {len(low)}")
    print(f"  No match:                   {len(no_match)}")
    print(f"  Unused photos:              {len(unused)}")
    print(f"  Photo collision groups:     {len(collisions)}")

    report = {
        "timestamp": datetime.now().isoformat(),
        "mode": "dry_run" if dry_run else "apply",
        "total_recipes": len(recipes),
        "total_new_images": total_photos,
        "summary": {
            "exact_light": len([m for m in exact if m['method']=='exact_light']),
            "exact_heavy": len([m for m in exact if m['method']=='exact_heavy']),
            "exact_no_parens": len([m for m in exact if m['method']=='exact_no_parens']),
            "prefix_matches": len(prefix_m),
            "fuzzy_high_confidence": len(fuzzy_high),
            "total_approved": len(approved),
            "ambiguous": len(ambiguous),
            "medium_confidence": len(medium),
            "low_confidence": len(low),
            "unmatched_recipes": len(no_match),
            "unused_photos": len(unused),
            "photo_collision_groups": len(collisions),
            "safe_shared_photo_recipes": safe_shared,
            "truly_ambiguous_demoted": demoted,
        },
        "approved_matches": [
            {"recipe_id": m["recipe_id"], "recipe_title": m["recipe_title"],
             "filename": m["filename"], "score": m["score"], "method": m["method"]}
            for m in approved
        ],
        "ambiguous_needs_review": [
            {"recipe_id": m["recipe_id"], "recipe_title": m["recipe_title"],
             "filename": m["filename"], "score": m["score"], "method": m["method"]}
            for m in ambiguous
        ],
        "medium_confidence_review": [
            {"recipe_id": m["recipe_id"], "recipe_title": m["recipe_title"],
             "filename": m["filename"], "score": m["score"]}
            for m in medium
        ],
        "unmatched_recipes": [
            {"recipe_id": m["recipe_id"], "recipe_title": m["recipe_title"]}
            for m in no_match
        ],
        "unused_photos": unused[:500],
        "photo_collisions": {k: v for k, v in list(collisions.items())[:50]},
    }

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    tag = "dryrun" if dry_run else "final"
    rpath = REPORTS_DIR / f"photo_migration_{tag}.json"
    with open(rpath, "w") as fp:
        json.dump(report, fp, indent=2, ensure_ascii=False)
    print(f"\n  Report: {rpath}")

    if dry_run:
        print("\n--- Sample exact_light (5) ---")
        for m in [x for x in exact if x['method']=='exact_light'][:5]:
            print(f"  [{m['score']}] {m['recipe_title']}")
            print(f"       → {m['filename']}")
        print("\n--- Sample exact_no_parens (5) ---")
        for m in [x for x in exact if x['method']=='exact_no_parens'][:5]:
            print(f"  [{m['score']}] {m['recipe_title']}")
            print(f"       → {m['filename']}")
        print("\n--- Sample prefix (5) ---")
        for m in prefix_m[:5]:
            print(f"  [{m['score']}] {m['recipe_title']}")
            print(f"       → {m['filename']}")
        print("\n--- Sample fuzzy high (5) ---")
        for m in fuzzy_high[:5]:
            print(f"  [{m['score']}] {m['recipe_title']}")
            print(f"       → {m['filename']}")
        if ambiguous:
            print(f"\n--- Sample ambiguous (5) ---")
            for m in ambiguous[:5]:
                print(f"  [{m['score']}] {m['recipe_title']}")
                print(f"       → {m['filename']} ({m['method']})")
        if medium:
            print(f"\n--- Sample medium (5) ---")
            for m in medium[:5]:
                print(f"  [{m['score']}] {m['recipe_title']}")
                print(f"       → {m['filename']}")
        if no_match:
            print(f"\n--- Sample unmatched (10) ---")
            for m in no_match[:10]:
                print(f"  {m['recipe_title']}")
        print(f"\nDry run done. Run --apply to execute.")
        return report

    # ---- APPLY ----
    print("\nAPPLYING...")

    backup_path = REPORTS_DIR / "backup_assignments.json"
    shutil.copy2(ASSIGNMENTS_FILE, backup_path)
    print(f"  Backed up: {backup_path}")

    OUTPUT_PHOTOS_DIR.mkdir(parents=True, exist_ok=True)

    copied, errors = 0, []
    for m in approved:
        src = NEW_PHOTOS_DIR / m["filename"]
        dst = OUTPUT_PHOTOS_DIR / m["filename"]
        try:
            if src.exists():
                shutil.copy2(src, dst)
                copied += 1
            else:
                errors.append(m["filename"])
        except Exception as e:
            errors.append(f"{m['filename']}: {e}")

    print(f"  Copied {copied}/{len(approved)} photos")
    if errors:
        print(f"  Errors: {len(errors)}")

    # SQL migration
    sql_path = REPORTS_DIR / "update_image_urls.sql"
    with open(sql_path, "w") as fp:
        fp.write(f"-- Recipe Photo Migration: update image_url to local paths\n")
        fp.write(f"-- Generated: {datetime.now().isoformat()}\n")
        fp.write(f"-- Total: {len(approved)} recipes\n\nBEGIN;\n\n")
        for m in approved:
            enc = m["filename"].replace("'", "''")
            fp.write(f"UPDATE recipes_core SET image_url = '/api/recipe-photos/{enc}' WHERE id = '{m['recipe_id']}';\n")
        fp.write("\nCOMMIT;\n")
    print(f"  SQL: {sql_path}")

    # Title→photo mapping for localRecipePhotosService
    mapping_path = OUTPUT_PHOTOS_DIR / "_title_photo_map.json"
    title_map = {m["recipe_title"]: m["filename"] for m in approved}
    with open(mapping_path, "w") as fp:
        json.dump(title_map, fp, indent=2, ensure_ascii=False)
    print(f"  Mapping: {mapping_path}")

    # Validate all copied files exist
    missing = [m["filename"] for m in approved if not (OUTPUT_PHOTOS_DIR / m["filename"]).exists()]
    print(f"  Validated: {len(approved) - len(missing)}/{len(approved)} files OK" +
          (f" ({len(missing)} missing!)" if missing else ""))

    report["copy_results"] = {"copied": copied, "errors": errors, "missing": missing}
    with open(rpath, "w") as fp:
        json.dump(report, fp, indent=2, ensure_ascii=False)

    print(f"\nDone! Review: {rpath}")
    return report


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in ("--dry-run", "--apply"):
        print("Usage:")
        print("  python3 migrate-recipe-photos.py --dry-run")
        print("  python3 migrate-recipe-photos.py --apply")
        sys.exit(1)
    run_migration(dry_run=(sys.argv[1] == "--dry-run"))
