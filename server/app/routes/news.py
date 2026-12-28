import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from urllib.parse import urlencode
from urllib.request import urlopen

from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/news", tags=["news"])
logger = logging.getLogger("atlas")

# the federal register publishes every official us rule and notice. it's free and needs no key.
# only these fixed words are ever sent to it, never anything about a client.
SITE = "https://www.federalregister.gov/"
PROGRAMS = {"h2a": '"H-2A"', "h2b": '"H-2B"', "eb3": '"EB-3"'}
AGENCIES = ["labor-department", "homeland-security-department"]
KEEP_SECONDS = 60 * 60

saved = {"time": 0.0, "articles": None}  # the last answer, so the site isn't asked on every visit


def fetch_program(words: str) -> list[dict]:
    query = urlencode({
        "per_page": 15,
        "order": "newest",
        "conditions[term]": words,
        "conditions[agencies][]": AGENCIES,
        "conditions[publication_date][gte]": (date.today() - timedelta(days=365)).isoformat(),
    }, doseq=True)
    with urlopen(f"{SITE}api/v1/documents.json?{query}", timeout=8) as response:
        return json.load(response).get("results", [])


def fetch_news() -> list[dict]:
    with ThreadPoolExecutor() as pool:
        results = list(pool.map(fetch_program, PROGRAMS.values()))

    # one document can mention several programs, so show it once with all of them
    articles: dict[str, dict] = {}
    for program, documents in zip(PROGRAMS, results):
        for document in documents:
            if not document["html_url"].startswith(SITE):
                continue
            article = articles.setdefault(document["document_number"], {
                "id": document["document_number"],
                "title": document["title"],
                "summary": document.get("abstract"),
                "type": document["type"],
                "source": document["agencies"][-1].get("name") or "Federal Register",
                "published_on": document["publication_date"],
                "url": document["html_url"],
                "programs": [],
            })
            article["programs"].append(program)

    return sorted(articles.values(), key=lambda article: article["published_on"], reverse=True)


@router.get("")
def list_news():
    if saved["articles"] is None or time.monotonic() - saved["time"] > KEEP_SECONDS:
        try:
            saved["articles"] = fetch_news()
            saved["time"] = time.monotonic()
        except (OSError, ValueError, KeyError, IndexError) as error:
            logger.error("could not load the news: %s", error)
            if saved["articles"] is None:
                raise HTTPException(status_code=502, detail="The Federal Register can't be reached right now.")
    return saved["articles"]
