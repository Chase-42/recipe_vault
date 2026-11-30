"""
Scraping diagnostic script.
Tests the Flask scraper pipeline directly (no server needed) against a curated
list of plant-based and top general recipe sites.

Usage:
    cd api && venv/bin/python3 diagnose_scraping.py

Output: a markdown table + per-site detail on failures.
"""

import sys
import time
import traceback

sys.path.insert(0, ".")

from recipe_scrapers import scrape_html
from _scraper import fetch_html, get_recipe_details, AccessBlockedError

SITES = [
    # --- Plant-based focused ---
    ("Minimalist Baker",        "https://minimalistbaker.com/1-pot-everyday-lentil-soup/"),
    ("Oh She Glows",            "https://ohsheglows.com/glowing-spiced-lentil-soup/"),
    ("Cookie and Kate",         "https://cookieandkate.com/vegetable-soup-recipe/"),
    ("Pinch of Yum",            "https://pinchofyum.com/the-best-detox-crockpot-lentil-soup"),
    ("Love and Lemons",         "https://www.loveandlemons.com/lentil-soup/"),
    ("Vegan Richa",             "https://www.veganricha.com/vegan-butter-chicken/"),
    ("It Doesnt Taste Like Chicken", "https://itdoesnttastelikechicken.com/vegan-mac-and-cheese/"),
    ("Nora Cooks",              "https://www.noracooks.com/vegan-mac-and-cheese/"),
    ("Chocolate Covered Katie", "https://chocolatecoveredkatie.com/the-best-healthy-chocolate-chip-cookies/"),
    ("Pick Up Limes",           "https://www.pickuplimes.com/recipe/creamy-hummus-pasta-bake-313"),
    ("The Plant Based School",  "https://theplantbasedschool.com/lentil-soup/"),
    ("Bad Manners",             "https://www.badmanners.com/recipes/winter-rigatoni"),
    # --- Top general sites ---
    ("AllRecipes",              "https://www.allrecipes.com/recipe/213742/cheesy-chicken-and-rice-casserole/"),
    ("Simply Recipes",          "https://www.simplyrecipes.com/recipes/homemade_chicken_soup/"),
    ("Serious Eats",            "https://www.seriouseats.com/the-best-slow-cooked-bolognese-sauce-recipe"),
    ("Budget Bytes",            "https://www.budgetbytes.com/lemon-herb-roasted-chicken-and-vegetables/"),
    ("Skinnytaste",             "https://www.skinnytaste.com/sesame-chicken/"),
    ("Half Baked Harvest",      "https://www.halfbakedharvest.com/one-pot-30-minute-spicy-arrabbiata-pasta/"),
    ("Ambitious Kitchen",       "https://www.ambitiouskitchen.com/my-favorite-healthy-banana-bread-recipe/"),
    ("Tasty",                   "https://tasty.co/recipe/easy-ramen"),
    ("Bon Appetit",             "https://www.bonappetit.com/recipe/caramelized-shallot-pasta"),
    ("Epicurious",              "https://www.epicurious.com/recipes/food/views/best-ever-beef-stew"),
    ("Pioneer Woman",           "https://www.thepioneerwoman.com/food-cooking/recipes/a11758/perfect-pot-roast/"),
    ("Food Network",            "https://www.foodnetwork.com/recipes/food-network-kitchen/perfect-roast-chicken-recipe-1973002"),
]


def scrape_one(label, url):
    start = time.time()
    result = {
        "label": label,
        "url": url,
        "status": None,       # ok | partial | blocked | error
        "http_code": None,
        "name": None,
        "has_ingredients": False,
        "ingredient_count": 0,
        "has_instructions": False,
        "has_image": False,
        "elapsed": 0,
        "error": None,
    }

    try:
        html = fetch_html(url)
        result["http_code"] = 200

        try:
            scraper = scrape_html(html=html, org_url=url)
            recipe = get_recipe_details(scraper)
        except Exception as e:
            if "not supported" in str(e) or "isn't currently supported" in str(e):
                scraper = scrape_html(html=html, org_url=url, supported_only=False)
                recipe = get_recipe_details(scraper)
            else:
                raise

        result["name"] = recipe.get("name")
        ingredients = recipe.get("ingredients") or []
        instructions = recipe.get("instructions") or ""
        result["has_ingredients"] = bool(ingredients)
        result["ingredient_count"] = len(ingredients) if isinstance(ingredients, list) else (1 if ingredients else 0)
        result["has_instructions"] = bool(instructions)
        result["has_image"] = bool(recipe.get("imageUrl"))

        missing = []
        if not result["name"]:         missing.append("name")
        if not result["has_ingredients"]: missing.append("ingredients")
        if not result["has_instructions"]: missing.append("instructions")

        result["status"] = "ok" if not missing else f"partial (missing: {', '.join(missing)})"

    except AccessBlockedError as e:
        result["status"] = "blocked"
        result["http_code"] = e.status_code
        result["error"] = str(e)

    except Exception as e:
        result["status"] = "error"
        result["error"] = f"{type(e).__name__}: {e}"

    result["elapsed"] = round(time.time() - start, 1)
    return result


def icon(result):
    s = result["status"]
    if s == "ok":
        return "OK"
    if s and s.startswith("partial"):
        return "PARTIAL"
    if s == "blocked":
        return "BLOCKED"
    return "ERROR"


def main():
    print(f"\nTesting {len(SITES)} sites...\n")
    results = []

    for label, url in SITES:
        print(f"  {label}...", end="", flush=True)
        r = scrape_one(label, url)
        results.append(r)
        print(f" {icon(r)} ({r['elapsed']}s)")

    print("\n\n## Results\n")
    print(f"{'Site':<30} {'Result':<30} {'Name':<6} {'Ing':>4} {'Steps':<6} {'Img':<4} {'s':>4}")
    print("-" * 90)

    for r in results:
        name_flag = "Y" if r["name"] else "N"
        steps_flag = "Y" if r["has_instructions"] else "N"
        img_flag = "Y" if r["has_image"] else "N"
        ing_count = str(r["ingredient_count"]) if r["has_ingredients"] else "0"
        status = r["status"] or ""
        if len(status) > 28:
            status = status[:25] + "..."
        print(f"{r['label']:<30} {status:<30} {name_flag:<6} {ing_count:>4} {steps_flag:<6} {img_flag:<4} {r['elapsed']:>4}")

    print()

    failures = [r for r in results if r["status"] != "ok"]
    if failures:
        print(f"\n## Failures / partial ({len(failures)} of {len(results)})\n")
        for r in failures:
            print(f"### {r['label']}")
            print(f"  URL:    {r['url']}")
            print(f"  Status: {r['status']}")
            if r["http_code"]:
                print(f"  HTTP:   {r['http_code']}")
            if r["error"]:
                print(f"  Error:  {r['error']}")
            print()
    else:
        print("All sites scraped successfully.")

    ok = sum(1 for r in results if r["status"] == "ok")
    partial = sum(1 for r in results if r["status"] and r["status"].startswith("partial"))
    blocked = sum(1 for r in results if r["status"] == "blocked")
    errors = sum(1 for r in results if r["status"] == "error")
    print(f"Summary: {ok} ok / {partial} partial / {blocked} blocked / {errors} errors  (total {len(results)})")


if __name__ == "__main__":
    main()
