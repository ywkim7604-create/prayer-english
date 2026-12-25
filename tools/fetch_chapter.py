#!/usr/bin/env python3
"""성경 한 장을 원문 사이트에서 받아 절별 JSON 으로 저장한다 (각주·관주 제거).
   한글: 대한성서공회 개역개정 / 영어: BibleGateway ESV
사용법: python3 -I tools/fetch_chapter.py eph 1      → content/bible/eph-01.src.json
이 파일은 '원문'이고, 발음·단어 뜻은 content/bible/eph-01.json 에 따로 쓴다.
"""
import html, json, re, sys, urllib.request
from html.parser import HTMLParser
from pathlib import Path

BOOKS = {  # 코드: (대한성서공회 코드, BibleGateway 이름, BibleGateway 클래스 접두어)
    "eph": ("eph", "Ephesians", "Eph"),
    "jhn": ("jhn", "John", "John"),
}
UA = {"User-Agent": "Mozilla/5.0"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def korean(book, ch):
    s = get(f"https://www.bskorea.or.kr/bible/korbibReadpage.php?version=GAE&book={book}&chap={ch}")
    s = s[s.find('class="chapNum"'):]
    s = re.sub(r"<div id='D_[^']*'.*?</div>", "", s, flags=re.S)          # 각주 본문
    s = re.sub(r"<a class=comment.*?</a>", "", s, flags=re.S)              # 각주 번호
    verses, heads, head = {}, {}, None
    for m in re.finditer(r'<font class="smallTitle">(.*?)</font>|<span class="number">(\d+)&nbsp;(?:&nbsp;)*</span>(.*?)</span>', s, re.S):
        if m.group(1) is not None:
            head = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip()
            head = re.sub(r"\s*\([^)]*\d+:\d+[^)]*\)\s*$", "", head)  # 끝의 관련 구절 표시 (마 3:1-12; …) 제거
            continue
        n = int(m.group(2))
        t = html.unescape(re.sub(r"<[^>]+>", "", m.group(3)))
        verses[n] = re.sub(r"\s+", " ", t).strip()
        if head:
            heads[n] = head
            head = None
    return verses, heads


class ESV(HTMLParser):
    """본문 span(class="text Eph-1-3") 안의 글자만 모은다. 관주·각주·절번호는 건너뛴다."""
    def __init__(self, prefix):
        super().__init__(convert_charrefs=True)
        self.prefix, self.verses, self.heads = prefix, {}, {}
        self.kinds = []        # 열린 span/sup 의 종류
        self.in_h3 = False
        self.cur = None

    def handle_starttag(self, tag, a):
        if tag not in ("span", "sup"):
            if tag == "h3":
                self.in_h3 = True
            return
        cls = dict(a).get("class") or ""
        if re.search(r"crossreference|footnote|versenum|chapternum", cls):
            kind = "skip"
        elif tag == "span" and cls.startswith("text "):
            m = re.search(rf"{self.prefix}-\d+-(\d+)", cls)
            kind = "text" if m else "other"
            if m:
                self.cur = int(m.group(1))
                store = self.heads if self.in_h3 else self.verses
                store[self.cur] = store.get(self.cur, "") + " "
        elif "small-caps" in cls:
            kind = "caps"
        else:
            kind = "other"
        self.kinds.append(kind)

    def handle_endtag(self, tag):
        if tag == "h3":
            self.in_h3 = False
        if tag in ("span", "sup") and self.kinds:
            if self.kinds.pop() == "text":
                self.cur = None

    def handle_data(self, d):
        if self.cur is None or "skip" in self.kinds:
            return
        if "caps" in self.kinds:
            d = d.upper()
        store = self.heads if self.in_h3 else self.verses
        store[self.cur] = store.get(self.cur, "") + d


def english(book, ch):
    s = get(f"https://www.biblegateway.com/passage/?search={book}+{ch}&version=ESV")
    s = s[s.find('class="passage-text"'):]
    s = s[: s.find('class="footnotes"')] if 'class="footnotes"' in s else s
    p = ESV(BOOKS_PREFIX)
    p.feed(s)
    clean = lambda t: re.sub(r"\s+", " ", t).replace(" ,", ",").strip()
    verses = {k: clean(v) for k, v in p.verses.items()}
    heads = {k: clean(v) for k, v in p.heads.items()}
    # [The earliest manuscripts …] 같은 안내와 [[ ]] 는 본문에서 빼고 소제목 옆에 둔다 (음성으로 읽지 않게)
    for k, t in verses.items():
        m = re.match(r"\s*\[(The earliest manuscripts[^\]]*)\]\s*", t)
        if m:
            t = t[m.end():]
            heads[k] = (heads.get(k, "") + " (" + m.group(1) + ")").strip()
        verses[k] = t.replace("[[", "").replace("]]", "").strip()
    return verses, heads


if __name__ == "__main__":
    code, ch = sys.argv[1], int(sys.argv[2])
    kb, eb, BOOKS_PREFIX = BOOKS[code]
    ko, ko_h = korean(kb, ch)
    en, en_h = english(eb, ch)
    assert set(en) <= set(ko), f"영어에만 있는 절: {sorted(set(en) - set(ko))}"
    for n in sorted(set(ko) - set(en)):   # 예: 요 5:4 — ESV 는 본문에서 빼고 각주로만 둠
        en[n] = "(This verse is not in the main text of the ESV.)"
        print(f"  {n}절: ESV 본문에 없음 → 안내 문구로 채움")
    out = []
    for n in sorted(ko):
        v = {"no": n, "ko": ko[n], "en": en[n]}
        if n in ko_h or n in en_h:
            v["head"] = {"ko": ko_h.get(n, ""), "en": en_h.get(n, "")}
        out.append(v)
    path = Path(__file__).resolve().parent.parent / "content" / "bible" / f"{code}-{ch:02d}.src.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"{path.name}: {len(out)}절")
