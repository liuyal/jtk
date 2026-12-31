import json
import pathlib

categories_types = {
    "taxes": [
        "federal income tax",
        "provincial income tax",
        "cpp contributions",
        "ei premiums",
        "property tax"
    ],
    "housing": [
        "rent",
        "mortgage",
        "home insurance",
        "maintenance & repairs",
        "strata fees",
        "furniture & appliances"
    ],
    "utilities": [
        "electricity",
        "natural gas",
        "water",
        "internet",
        "mobile phone",
        "essential subscriptions",
        "non-essential subscriptions"
    ],
    "food": [
        "groceries",
        "restaurants",
        "takeout / delivery",
        "coffee & snacks"
    ],
    "transportation": [
        "car payments",
        "gas / fuel",
        "car insurance",
        "vehicle maintenance",
        "parking",
        "public transit",
        "taxi / uber"
    ],
    "healthcare": [
        "health insurance",
        "dental",
        "vision",
        "medication",
        "medical expenses"
    ],
    "insurance": [
        "life insurance",
        "disability insurance",
        "other insurance"
    ],
    "shopping": [
        "clothing",
        "electronics",
        "household items",
        "personal care",
        "gifts"
    ],
    "entertainment": [
        "streaming services",
        "gaming",
        "movies / events",
        "hobbies",
        "sports & fitness"
    ],
    "travel": [
        "flights",
        "hotels",
        "vacation activities",
        "travel insurance"
    ],
    "financial": [
        "bank fees",
        "loan interest",
        "credit card interest",
        "professional fees"
    ],
    "savings & investments": [
        "emergency fund",
        "tfsa",
        "rrsp",
        "fhsa",
        "non-registered investments",
        "other savings"
    ],
    "other": [
        "donations",
        "education",
        "pets",
        "family support",
        "miscellaneous"
    ]
}

output_folder = pathlib.Path(__file__).parent / "output" / "transactions"

categories = []
with open(output_folder / "ledger.json", "r", encoding="utf-8") as f:
    data = json.load(f)["transactions"]
    for item in data:
        categories.append(item.get("category", "").lower())
    categories = list(set(categories))

for i in range(len(categories)):
    item = categories[i].lower().strip()
    if item.startswith("online banking transfer"):
        categories[i] = "online banking transfer"
    elif item.startswith("mobile cheque deposit"):
        categories[i] = "mobile cheque deposit"
    elif item.startswith("online transfer to deposit account"):
        categories[i] = "online transfer to deposit account"

categories = list(set(categories))
categories.sort()

sorted_categories = {}
for item in categories:
    sorted_categories[item] = {"category": "", "subcategory": ""}

print("Total categories:", len(categories))

with open(output_folder / "categories_template.json", "w", encoding="utf-8") as f:
    json.dump(sorted_categories, f, indent=4)
