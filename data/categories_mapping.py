import csv
import json
import pathlib

output_folder = pathlib.Path(__file__).parent / "output" / "transactions"
with open(output_folder / "categories_mapping.json", "r", encoding="utf-8") as f:
    data = json.load(f)

cat_list = []
with open(output_folder / "categories_mapping.csv", "w", newline="", encoding="utf-8") as f:
    writer = csv.writer(f)
    writer.writerow(["description", "category", "subcategory"])
    for description, values in data.items():
        writer.writerow([
            description,
            values.get("category", ""),
            values.get("subcategory", "")
        ])
        cat_list.append((values.get("category", ""), values.get("subcategory", "")))

[print(m) for m in sorted(set(cat_list))]
