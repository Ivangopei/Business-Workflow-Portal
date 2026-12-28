import json
import re
from datetime import date, datetime, timedelta
from html import unescape
from html.parser import HTMLParser
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

# where the news comes from. every address here is fixed,
# and nothing about a client is ever sent to any of them.
#
# group: official (government), legal (immigration lawyers), farm (farm press and universities)
# minutes: how long to wait before asking again. the official sites are asked most often, and
#          smaller sites, big pages and sites that keep their answer for a while less often.
# site:  links that lead anywhere else are dropped
# feeds: rss feeds to read. a feed can be about one program,
#        and "keep" has the words an article needs. without it, everything is kept.

# work visas and hiring from abroad
WORK = re.compile(
    r"\bH-?2[AB]?\b|\bEB-?3\b|\bPERM\b|\bAEWR|\bI-(129|140|9)\b|(?i:labor certification|prevailing wage|"
    r"adverse effect wage|foreign (labor|worker)|farm ?workers?\b|farm labor|agricultural (labor|worker)|"
    r"ag labor|guest ?worker|seasonal (worker|labor)|temporary worker|migrant worker|work visa|visa bulletin|"
    r"premium processing|e-verify)"
)
# farm sites also write about crops and prices, so only their labor and immigration news is kept
FARM = re.compile(WORK.pattern + r"|\bICE\b|(?i:immigra|farm wage|minimum wage)")

SOURCES = {
    "federal-register": {
        "name": "Federal Register", "group": "official", "minutes": 15,
        "home": "https://www.federalregister.gov/", "site": "federalregister.gov",
    },
    "uscis": {
        "name": "USCIS", "group": "official", "minutes": 5,
        "home": "https://www.uscis.gov/newsroom/all-news", "site": "uscis.gov",
        "feeds": {
            "https://www.uscis.gov/news/rss-feed/22984": {},  # alerts: fees, forms, visa caps
            "https://www.uscis.gov/news/rss-feed/23269": {"keep": WORK},  # news releases, mostly about crime
        },
    },
    "dol-foreign-labor": {
        "name": "DOL Foreign Labor Certification", "group": "official", "minutes": 10,
        "home": "https://www.dol.gov/agencies/eta/foreign-labor/news", "site": "dol.gov",
    },
    "dol": {
        "name": "DOL news releases", "group": "official", "minutes": 5,
        "home": "https://www.dol.gov/newsroom/releases", "site": "dol.gov",
        "feeds": {"https://www.dol.gov/rss/releases.xml": {"keep": WORK}},
    },
    "jd-supra": {
        "name": "JD Supra (law firms)", "group": "legal", "minutes": 5,
        "home": "https://www.jdsupra.com/topics/h-2a/", "site": "jdsupra.com",
        # each feed is about one program
        "feeds": {
            "https://www.jdsupra.com/topics/h-2a_rss/": {"program": "h2a"},
            "https://www.jdsupra.com/topics/h-2b_rss/": {"program": "h2b"},
            "https://www.jdsupra.com/topics/perm_rss/": {"program": "eb3"},
        },
    },
    "greenberg-traurig": {
        "name": "Greenberg Traurig", "group": "legal", "minutes": 10,
        "home": "https://www.gtlaw-insidebusinessimmigration.com/", "site": "gtlaw-insidebusinessimmigration.com",
        "feeds": {"https://www.gtlaw-insidebusinessimmigration.com/feed/": {"keep": WORK}},
    },
    "murthy": {
        "name": "Murthy Law Firm", "group": "legal", "minutes": 10,
        "home": "https://www.murthy.com/", "site": "murthy.com",
        "feeds": {"https://www.murthy.com/feed/": {"keep": WORK}},
    },
    "ag-law-center": {
        "name": "National Agricultural Law Center", "group": "farm", "minutes": 15,
        "home": "https://nationalaglawcenter.org/category/immigration/", "site": "nationalaglawcenter.org",
        "feeds": {
            "https://nationalaglawcenter.org/category/immigration/feed/": {"keep": FARM},
            "https://nationalaglawcenter.org/feed/": {"keep": FARM},
        },
    },
    "cornell": {
        "name": "Cornell Ag Workforce", "group": "farm", "minutes": 15,
        "home": "https://agworkforce.cals.cornell.edu/", "site": "agworkforce.cals.cornell.edu",
        "feeds": {"https://agworkforce.cals.cornell.edu/feed/": {"keep": FARM}},
    },
    "farm-policy-news": {
        "name": "Farm Policy News", "group": "farm", "minutes": 15,
        "home": "https://farmpolicynews.illinois.edu/category/areas/immigration/", "site": "farmpolicynews.illinois.edu",
        "feeds": {"https://farmpolicynews.illinois.edu/category/areas/immigration/feed/": {}},
    },
    "western-growers": {
        "name": "Western Growers", "group": "farm", "minutes": 15,
        "home": "https://www.wga.com/news/", "site": "wga.com",
        "feeds": {"https://www.wga.com/feed/": {"keep": FARM}},
    },
}

PROGRAMS = {
    "h2a": re.compile(r"\bH-?2A?\b|\bAEWR|(?i:adverse effect wage|farm ?worker|farm labor|agricultural (labor|worker)|ag labor)"),
    "h2b": re.compile(r"\bH-?2B?\b"),
    "eb3": re.compile(r"\bEB-?3\b|\bPERM\b|(?i:permanent labor certification|visa bulletin)"),
}

# an article can be about several of these
TOPICS = {
    "wages": re.compile(r"\bAEWR|(?i:\bwages?\b|adverse effect|back ?pay|overtime)"),
    "caps": re.compile(r"(?i:\bcaps?\b|numerical limit|supplemental|returning worker|visa bulletin|priority date|final action date)"),
    "filing": re.compile(r"\bFLAG\b|\bI-(129|140)\b|(?i:\bforms?\b|\bfiling|\bfees?\b|processing|petition|certification|recruitment)"),
    "enforcement": re.compile(r"\bICE\b|\bI-9\b|(?i:penalt|\baudit|violat|investigat|enforcement|\braids?\b|fraud|debar|complian|e-verify)"),
    "housing": re.compile(r"(?i:\bhousing\b|transportation)"),
    "law": re.compile(r"\bSCOTUS\b|(?i:\brules?\b|\bcourts?\b|lawsuit|\bsues?\b|\bjudges?\b|\bruling|\bbills?\b|congress|\breform)"),
}

KEEP_DAYS = 365
MAX_BYTES = 5 * 1024 * 1024
READER = "Mozilla/5.0 (compatible; NewsReader/1.0)"
EXCERPT = 400  # other sites' articles are only quoted, then linked


def download(url: str) -> bytes:
    # most sites want a reader to say what it is. dol.gov only answers without that.
    headers = {} if urlsplit(url).hostname == "www.dol.gov" else {"User-Agent": READER}
    with urlopen(Request(url, headers=headers), timeout=15) as response:
        content = response.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise ValueError("the answer is too big")
    return content


class TextReader(HTMLParser):
    """Collects the text of a page as a list of paragraphs."""

    BLOCKS = {"p", "div", "li", "ul", "br", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "tr", "td"}
    SKIP = {"script", "style", "nav", "footer"}

    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self.skipping = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skipping += 1
        if tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skipping:
            self.skipping -= 1
        if tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skipping:
            # line breaks in the html source aren't paragraphs
            self.parts.append(re.sub(r"\s+", " ", data))


def paragraphs(html: str) -> list[str]:
    reader = TextReader()
    reader.feed(html)
    reader.close()
    lines = (" ".join(line.split()) for line in "".join(reader.parts).split("\n"))
    return [line for line in lines if line]


def plain_text(html: str) -> str:
    return " ".join(paragraphs(html))


def shorten(text: str, length: int = EXCERPT) -> str:
    if len(text) <= length:
        return text
    return text[:length].rsplit(" ", 1)[0].rstrip(" ,.;:") + "..."


def safe_link(url: str, site: str) -> str | None:
    """The link as https, or None if it leads to another site."""
    parts = urlsplit(url.strip())
    host = parts.hostname or ""
    if parts.scheme not in ("http", "https") or not (host == site or host.endswith("." + site)):
        return None
    return parts._replace(scheme="https", netloc=host).geturl()


def make_article(url, title, summary, published_on, *, labels="", programs=(), kind=None, publisher=None) -> dict:
    """labels are the site's own tags. they only help to work out the programs and topics."""
    text = f"{title} {summary} {labels}"
    return {
        "url": url,
        "title": title,
        "summary": summary or None,
        "type": kind,
        "publisher": publisher,
        "published_on": published_on.isoformat(),
        "programs": [name for name, words in PROGRAMS.items() if name in programs or words.search(text)],
        "topics": [name for name, words in TOPICS.items() if words.search(text)],
    }


def is_recent(day: date) -> bool:
    # a date far ahead is a typo. the labor department has one from "2103".
    today = date.today()
    return today - timedelta(days=KEEP_DAYS) <= day <= today + timedelta(days=1)


def feed_date(text: str) -> date:
    # "Tue, 15 Dec 2026 21:08:36 GMT". the labor department writes the year as 26.
    match = re.search(r"(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4}|\d{2})\b", text)
    if not match:
        raise ValueError(f"unknown date: {text[:40]}")
    day, month, year = match.groups()
    return datetime.strptime(f"{day} {month} {year[-2:]}", "%d %b %y").date()


def read_feed(content: bytes, site: str, keep: re.Pattern | None = None, program: str | None = None) -> list[dict]:
    # a normal feed never defines its own entities. they can be used to fill up the memory.
    if b"<!ENTITY" in content:
        raise ValueError("the feed isn't safe to read")

    articles = []
    for item in ElementTree.fromstring(content).iter("item"):
        url = safe_link(item.findtext("link") or "", site)
        title = plain_text(unescape(item.findtext("title") or ""))
        if not url or not title:
            continue
        try:
            day = min(feed_date(item.findtext("pubDate") or ""), date.today())
        except ValueError:
            continue  # one odd item shouldn't lose the others
        if not is_recent(day):
            continue

        summary = plain_text(item.findtext("description") or "")
        # some feeds hold the whole article, which would mention almost everything
        summary = shorten(re.sub(r"\s*The post .{0,300} appeared first on .*$", "", summary))
        labels = " ".join(category.text or "" for category in item.iter("category"))
        if keep and not keep.search(f"{title} {summary} {labels}"):
            continue

        articles.append(make_article(
            url, title, summary, day, labels=labels, programs=[program] if program else [],
        ))
    return articles


def read_federal_register(program: str) -> list[dict]:
    words = {"h2a": '"H-2A"', "h2b": '"H-2B"', "eb3": '"EB-3"'}[program]
    query = urlencode({
        "per_page": 50,
        "order": "newest",
        "conditions[term]": words,
        "conditions[agencies][]": ["labor-department", "homeland-security-department"],
        "conditions[publication_date][gte]": (date.today() - timedelta(days=KEEP_DAYS)).isoformat(),
    }, doseq=True)
    found = json.loads(download(f"https://www.federalregister.gov/api/v1/documents.json?{query}"))

    articles = []
    for document in found.get("results", []):
        url = safe_link(document["html_url"], "federalregister.gov")
        if url:
            articles.append(make_article(
                url, document["title"], shorten(document.get("abstract") or "", 2000),
                date.fromisoformat(document["publication_date"]), programs=[program], kind=document["type"],
                publisher=document["agencies"][-1].get("name") if document["agencies"] else None,
            ))
    return articles


def read_foreign_labor(html: str) -> list[dict]:
    # this page has no feed. each heading is like "September 17, 2026. Title", with the text below it.
    home = SOURCES["dol-foreign-labor"]["home"]
    articles = []
    for heading, body in re.findall(r"<h3[^>]*>(.*?)</h3>(.*?)(?=<h[23][\s>]|$)", html, re.DOTALL):
        match = re.match(r"([A-Z][a-z]+ \d{1,2}, \d{4})[\s.:\u2013\u2014-]+(.+)", plain_text(heading))
        if not match:
            continue
        try:
            day = datetime.strptime(match[1], "%B %d, %Y").date()
        except ValueError:
            continue
        if is_recent(day):
            title, text = match[2], plain_text(body)
            # they share one page, so the title is added to tell the links apart
            name = re.sub(r"[^a-z0-9]+", "-", title.lower())[:60].strip("-")
            articles.append(make_article(f"{home}#{day.isoformat()}-{name}", shorten(title, 250), shorten(text, 2000), day))
    if not articles:
        raise ValueError("no announcements found, the page may have changed")
    return articles


def fetch_source(key: str) -> list[dict]:
    """Everything a source has right now. Raises OSError or ValueError if it can't be read."""
    source = SOURCES[key]
    if key == "federal-register":
        found = [article for program in PROGRAMS for article in read_federal_register(program)]
    elif key == "dol-foreign-labor":
        found = read_foreign_labor(download(source["home"]).decode("utf-8", "replace"))
    else:
        found = [
            article for url, options in source["feeds"].items()
            for article in read_feed(download(url), source["site"], **options)
        ]

    # the same article can be in several feeds, so keep one with all of its programs
    articles: dict[str, dict] = {}
    for article in found:
        same = articles.setdefault(article["url"], article)
        same["programs"] = [name for name in PROGRAMS if name in same["programs"] or name in article["programs"]]
    return list(articles.values())
