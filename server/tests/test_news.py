import json
from datetime import date, timedelta

import pytest

from app import news_sources
from app.db import get_connection
from app.routes import news

TODAY = date.today()


def feed(*items):
    rows = "".join(
        f"<item><title>{title}</title><link>{link}</link><description>{text}</description>"
        f"<pubDate>{day.strftime('%a, %d %b %Y')} 10:00:00 GMT</pubDate></item>"
        for title, link, text, day in items
    )
    return f"<rss><channel>{rows}</channel></rss>".encode()


def test_feed_keeps_only_useful_recent_articles():
    articles = news_sources.read_feed(feed(
        ("New H-2A wage rule", "http://www.example.com/a", "&lt;p&gt;Pay&amp;nbsp;goes up.&lt;/p&gt;", TODAY),
        ("New potato prices", "https://example.com/b", "", TODAY),  # not about work visas
        ("H-2A elsewhere", "https://badexample.com/c", "", TODAY),  # leads to another site
        ("H-2A script", "javascript:alert(1)", "", TODAY),
        ("Old H-2A rule", "https://example.com/d", "", TODAY - timedelta(days=500)),
    ), "example.com", keep=news_sources.WORK)

    assert [article["url"] for article in articles] == ["https://www.example.com/a"]
    assert articles[0]["summary"] == "Pay goes up."
    assert articles[0]["programs"] == ["h2a"]
    assert articles[0]["topics"] == ["wages", "law"]


def test_feed_dates_and_unsafe_feeds():
    assert news_sources.feed_date("Mon, 26 Oct 26 12:00:00 +0000") == date(2026, 10, 26)
    assert news_sources.feed_date("Tue, 15 Dec 2026 21:08:36 GMT") == date(2026, 12, 15)
    with pytest.raises(ValueError):
        news_sources.read_feed(b'<!DOCTYPE x [<!ENTITY a "b">]><rss/>', "example.com")


@pytest.mark.parametrize("text, programs", [
    ("H-2A and H-2B caps", ["h2a", "h2b"]),
    ("Modernizing H-2 rules", ["h2a", "h2b"]),
    ("PERM delays", ["eb3"]),
    ("Permission granted", []),
])
def test_programs(text, programs):
    article = news_sources.make_article("https://example.com", text, "", TODAY)
    assert article["programs"] == programs


def test_labor_announcements():
    day = f"{TODAY:%B} {TODAY.day}, {TODAY.year}"
    html = f"""<h2>Calendar Year {TODAY.year}</h2><h3>More in this section</h3>
      <h3>{day}. New H-2A wage rates</h3><p>They start <b>today</b>.</p><p>{day}: webinar</p>
      <h3>{day}. Second one</h3><p>More text</p>
      <h2>Calendar Year 2013</h2><h3>April 4, 2103. Typo</h3><h3>January 2, 2013. Old one</h3>"""
    articles = news_sources.read_foreign_labor(html)
    assert [(article["title"], article["summary"]) for article in articles] == [
        ("New H-2A wage rates", f"They start today. {day}: webinar"), ("Second one", "More text")]
    assert len({article["url"] for article in articles}) == 2
    with pytest.raises(ValueError):
        news_sources.read_foreign_labor("<p>Down for maintenance</p>")


def test_federal_register(monkeypatch):
    def answer(url):
        document = {"html_url": "https://www.federalregister.gov/d/1", "title": "Fees", "abstract": None,
                    "type": "Rule", "publication_date": TODAY.isoformat(), "agencies": [{"name": "Labor Department"}]}
        return json.dumps({"results": [document] if "H-2" in url else []}).encode()

    monkeypatch.setattr(news_sources, "download", answer)
    [article] = news_sources.fetch_source("federal-register")  # found twice, shown once
    assert article["programs"] == ["h2a", "h2b"]
    assert article["publisher"] == "Labor Department"


@pytest.fixture
def one_article(user, monkeypatch):
    """Only USCIS answers. Every other site is down."""
    def answer(key):
        if key != "uscis":
            raise OSError
        return [news_sources.make_article("https://www.uscis.gov/a", "H-2B cap reached", "", TODAY)]

    monkeypatch.setattr(news, "fetch_source", answer)
    refresh = user.post("/api/news/refresh").json()
    article = user.get("/api/news").json()["articles"][0]
    assert refresh == {"checked": len(news.SOURCES), "newest_id": article["id"]}
    return article


def test_refresh(user, one_article, monkeypatch):
    asked = []
    monkeypatch.setattr(news, "fetch_source", lambda key: asked.append(key) or [])

    def refresh_after(minutes, url="/api/news/refresh"):
        asked.clear()
        with get_connection() as conn:
            conn.execute("UPDATE news_checks SET checked_at = now() - make_interval(mins => %s)", (minutes,))
        user.post(url)
        return set(asked)

    # only uscis worked the first time. the others get a longer break.
    sources = {source["key"]: source for source in user.get("/api/news").json()["sources"]}
    assert sources["uscis"]["worked"] and not sources["dol"]["worked"]
    assert refresh_after(0) == set()
    assert refresh_after(6) == {"uscis"}
    assert refresh_after(16) == set(sources)

    # now all of them work, so each one goes at its own pace
    assert refresh_after(6) == {"uscis", "dol", "jd-supra"}
    assert refresh_after(1, "/api/news/refresh?now=true") == set()
    assert refresh_after(3, "/api/news/refresh?now=true") == set(sources)

    # every site is down. the article stays.
    def down(key):
        raise OSError

    monkeypatch.setattr(news, "fetch_source", down)
    refresh_after(16)
    after = user.get("/api/news").json()
    assert after["articles"] == [one_article]
    assert not any(source["worked"] for source in after["sources"])


def test_marks(user, one_article):
    url = f"/api/news/{one_article['id']}/marks"
    assert user.put(url, json={"is_read": False, "is_saved": True, "is_hidden": False}).status_code == 204
    assert user.post("/api/news/read", json={"article_ids": [one_article["id"], 999]}).status_code == 204
    after = user.get("/api/news").json()["articles"][0]
    assert (after["is_read"], after["is_saved"], after["is_hidden"]) == (True, True, False)
    assert user.put("/api/news/999/marks", json={"is_read": True, "is_saved": False, "is_hidden": False}).status_code == 404

    # a saved article outlives the yearly clean-up, the others don't
    with get_connection() as conn:
        conn.execute("UPDATE news_articles SET published_on = published_on - 500")
        conn.execute("SELECT news_save('uscis', NULL)")
    assert len(user.get("/api/news").json()["articles"]) == 1
    user.put(url, json={"is_read": True, "is_saved": False, "is_hidden": False})
    with get_connection() as conn:
        conn.execute("SELECT news_save('uscis', NULL)")
    assert user.get("/api/news").json()["articles"] == []


def test_news_needs_sign_in(visitor):
    assert visitor.get("/api/news").status_code == 401
    assert visitor.post("/api/news/refresh").status_code == 401
