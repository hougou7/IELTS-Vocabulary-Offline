"""Check the packaged offline vocabulary and all referenced media."""
import json
import zipfile
from pathlib import Path

apk = Path(__file__).resolve().parents[1] / "dist/IELTS-Practice.apk"
with zipfile.ZipFile(apk) as archive:
    assert archive.testzip() is None
    html = archive.read("assets/index.html").decode()
    book, _ = json.JSONDecoder().raw_decode(html.split("window.BOOK_DATA = ")[1])
    entries = book["entries"]
    assert len(book["chapters"]) == 22
    assert len({e["id"] for e in entries}) == len(entries) == 3670
    paths = {"groups.js", "spelling.js", "topics.js", "daily.js", "train.js", "train.css", "app-enhancements.js", "fsrs.js"}
    paths.update("pages/page-%03d.jpg" % n for n in range(1, 338))
    for e in entries:
        assert e["audioWord"] and e["definition"]
        paths.update(e[k] for k in ("cardImage", "audioWord", "audioExample") if e.get(k))
    for path in paths:
        assert archive.getinfo("assets/" + path).file_size > 0, path
    print(len(paths), "files verified")
