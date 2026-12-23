"""Local, opt-in Docs links. Only the four typed Drive calls can leave this process."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
from urllib.parse import urlsplit

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))

from desk_lock import project_lock
from doc_ranges import read_doc, make_update
from docs_plugin import DriveSession

ID = re.compile(r"[A-Za-z0-9_-]{15,160}")
MIME = "application/vnd.google-apps.document"
PREF_ERROR = "本机的文档关联设置异常，请核对设置。"
STALE = "云端内容或关联已变化。请先复制保留修改，再刷新核对。"
VERIFY = "未能确认 Drive 的保存结果。请核对云端内容，避免重复提交。"


def check(ok, text):
    if not ok:
        raise ValueError(text)


def cli():
    for base in (Path("/Applications"), Path.home() / "Applications"):
        for rel in ("ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
                    "Codex.app/Contents/Resources/codex"):
            path = base / rel
            if path.is_file() and os.access(path, os.X_OK):
                return str(path)
    for path in ("/opt/homebrew/bin/codex", "/usr/local/bin/codex"):
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return ""


def document_id(value):
    error = "请使用 Google 文档的正式链接或文档 ID。"
    check(isinstance(value, str) and len(value) < 8192, error)
    value = value.strip()
    if ID.fullmatch(value):
        return value
    try:
        url = urlsplit(value)
    except ValueError:
        raise ValueError(error) from None
    m = re.fullmatch(r"/document/(?:u/[0-9]+/)?d/([A-Za-z0-9_-]+)(?:/.*)?", url.path)
    check(url.scheme == "https" and url.netloc == "docs.google.com" and m and ID.fullmatch(m[1]), error)
    return m[1]


def association(root, req):
    proj, who, tab = (req.get(k) for k in ("project", "id", "tab"))
    check(isinstance(proj, str) and 0 < len(proj) <= 250 and proj not in (".", "..")
          and "/" not in proj and "\x00" not in proj and isinstance(who, str) and len(who) <= 200
          and isinstance(tab, str) and ((not who and tab == "project") or
          (who and re.fullmatch(r"(?:mine|ai|unknown)\.(?:interview|private|research|channel)", tab))),
          "请从选题资料库打开文档。")
    return hashlib.sha256(json.dumps([str(root), proj, who, tab]).encode()).hexdigest()


def prefs(path):
    try:
        meta = path.lstat()
    except FileNotFoundError:
        return dict(enabled=False, links={})
    check(stat.S_ISREG(meta.st_mode) and meta.st_uid == os.getuid()
          and not meta.st_mode & 0o077 and meta.st_size <= 2_000_000, PREF_ERROR)
    try:
        value = json.loads(path.read_text(encoding="utf8"))
        check(type(value["enabled"]) is bool and isinstance(value["links"], dict)
              and all(re.fullmatch("[a-f0-9]{64}", key) and ID.fullmatch(doc)
                      for key, doc in value["links"].items()), PREF_ERROR)
        return value
    except (ValueError, KeyError, TypeError, RecursionError):
        raise ValueError(PREF_ERROR) from None


def store(path, value):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as output:
        try:
            json.dump(value, output)
            output.flush()
            os.fsync(output.fileno())
            os.replace(output.name, path)
        finally:
            Path(output.name).unlink(missing_ok=True)


def normalize(raw, notes):
    # Connector flattens native DocumentTab. Drive anchors are opaque. Only map an
    # exact quoted string that's unique across all pages. Never guess between matches.
    tabs = []
    for t in raw.get("tabs") or []:
        tabs.append(dict(tabProperties=dict(tabId=t.get("tabId"), title=t.get("title")),
                         documentTab=dict(body=t.get("body"), commentAnchors={})))
    doc = dict(documentId=raw.get("documentId"), title=raw.get("title"), revisionId=raw.get("revisionId"),
               suggestionsViewMode=raw.get("suggestionsViewMode"), tabs=tabs, comments=[])
    parsed = read_doc(doc)
    unmatched = []
    for note in notes:
        body = note.get("content")
        if note.get("deleted") or not body or not note.get("id"):
            continue
        quote = (note.get("quotedFileContent") or {}).get("value") or ""
        author = (note.get("author") or {}).get("displayName") or ""
        found = []
        if note.get("anchor") and quote:
            for i, tab in enumerate(parsed["tabs"]):
                s = tab["text"]
                a = s.find(quote)
                if a >= 0:
                    found.append((i, a))
                    if s.find(quote, a+1) >= 0:
                        found.append((i, a+1))
                        break
        if len(found) != 1 or not parsed["tabs"][found[0][0]]["editable"]:
            unmatched.append(dict(id=note["id"], start=None, end=None, body=body, author=author,
                                  resolved=bool(note.get("resolved"))))
            continue
        i, a = found[0]
        tab = parsed["tabs"][i]
        start = 1 + len(tab["text"][:a].encode("utf-16-le"))//2
        end = start + len(quote.encode("utf-16-le"))//2
        key = note["id"]
        tabs[i]["documentTab"]["commentAnchors"][key] = dict(
            ranges=[dict(tabId=tab["id"], startIndex=start, endIndex=end)])
        doc["comments"].append(dict(commentId=key, anchorId=key,
            headPost=dict(content=body, author=dict(displayName=author)),
            status="RESOLVED" if note.get("resolved") else "OPEN"))
    result = read_doc(doc)
    result["tabs"][0]["comments"].extend(unmatched)
    return doc, result


def fetch(session, target):
    raw = session.call("get_document", dict(document_id=target))
    check(raw.get("documentId") == target, STALE)
    args = dict(document_id=target, page_size=100)
    notes = []
    for _ in range(20):
        page = session.call("get_document_comments", args.copy())
        check(page.get("documentId") == target and isinstance(page.get("comments"), list), STALE)
        notes.extend(page["comments"])
        token = page.get("nextPageToken")
        if not token:
            break
        args["page_token"] = token
    else:
        raise ValueError("批注过多，请先在 Google 文档中核对。")
    return (*normalize(raw, notes), notes)


def save(session, snapshot, req):
    doc, before, notes = snapshot
    target = before["docId"]
    check(req.get("docId") == target, STALE)
    new, tid, comment = req.get("newText"), req.get("tabId"), req.get("comment")
    batch = make_update(doc, tid, req.get("revision"), req.get("oldText"), new, comment)
    if not batch["requests"]:
        return before
    check(len(batch["requests"]) < 1000, "修改过多，请分几次保存。")
    response = session.call("batch_update_document", dict(document_id=target,
        requests=batch["requests"], write_control=batch["writeControl"]))
    check(response.get("documentId") == target, VERIFY)
    _, updated, now = fetch(session, target)
    tab = next((t for t in updated["tabs"] if t["id"] == tid), None)
    check(tab and tab["text"] == new, VERIFY)
    if comment:
        quote = new.encode("utf-16-le")[comment["start"]*2:comment["end"]*2].decode("utf-16-le")
        known = {n["id"] for n in notes}
        replies = response.get("replies") or []
        inserted = (replies[-1].get("insertComment") or {}) if replies else {}
        annotation = (inserted.get("commentThread") or {}).get("commentId")
        matches = [n for n in now if n.get("id") not in known and n.get("anchor")
                   and (not annotation or annotation == n.get("id"))
                   and (n.get("author") or {}).get("me") is not False
                   and n.get("content") == comment["body"]
                   and (n.get("quotedFileContent") or {}).get("value") == quote]
        check(len(matches) == 1 and any(
            c["id"] == matches[0]["id"] and c["start"] == comment["start"] and c["end"] == comment["end"]
            for c in tab["comments"]), "正文已同步，尚未确认批注落在原句。请先核对 Drive。")
    return updated


def execute(root, req, directory):
    check(req.get("op") == "googleDocs", "无法识别请求。")
    key = association(root, req)
    action = req.get("action")
    check(action in ("status", "connect", "disconnect", "unbind", "bind", "read", "save", "create"),
          "无法识别文档操作。")
    binary = cli()
    directory.mkdir(0o700, parents=True, exist_ok=True)
    meta = directory.lstat()
    check(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid() and not meta.st_mode & 0o077, PREF_ERROR)
    path = directory / "links.json"
    with project_lock(directory, write=action != "status"):
        config = prefs(path)
        links = config["links"]
        target = links.get(key)
        if action in ("status", "connect", "disconnect", "unbind"):
            if action == "unbind":
                links.pop(key, None)
            elif action == "disconnect":
                config["enabled"] = False
            elif action == "connect":
                check(binary, "请先安装并登录 Codex，连接 Google Drive。")
                with DriveSession(binary) as session:
                    session.check()
                config["enabled"] = True
            if action != "status":
                store(path, config)
            return dict(ok=True, connected=config["enabled"] and bool(binary),
                        configured=bool(binary), docId=links.get(key, ""))
        check(binary and config["enabled"], "请先连接 Google Drive。")
        creating = action == "create"
        if action in ("bind", "create"):
            check(not target, "已有文档关联，请先重新打开核对。")
            if creating:
                title, text = req.get("title"), req.get("text")
                check(isinstance(title, str) and 0 < len(title.strip()) <= 180 and isinstance(text, str)
                      and len(text) < 500000 and (req["id"] or not text), "请核对新文档的标题和正文。")
            else:
                target = document_id(req.get("url"))
        else:
            check(target and (action != "save" or target == req.get("docId")), STALE)
        with DriveSession(binary) as session:
            if creating:
                result = session.call("create_file", dict(title=title.strip(), mime_type=MIME))
                check(result.get("mimeType") == MIME, VERIFY)
                target = document_id(result.get("fileId"))
                links[key] = target
                store(path, config)
            try:
                snapshot = fetch(session, target)
                view = snapshot[1]
                if action == "bind":
                    links[key] = target
                    store(path, config)
                elif action == "save":
                    view = save(session, snapshot, req)
                elif creating and text:
                    view = save(session, snapshot, dict(docId=target, tabId=view["tabs"][0]["id"],
                        revision=view["revision"], oldText="", newText=text))
                return dict(ok=True, doc=view)
            except Exception:
                if creating:
                    raise ValueError("文档已创建并关联，内容未确认。请关闭后重开核对，先不要重复新建。") from None
                raise


if __name__ == "__main__":
    try:
        directory = Path.home() / "Library/Application Support/InterviewDeskPlus/Docs"
        result = execute(Path(sys.argv[1]), json.load(sys.stdin), directory)
    except ValueError as err:
        result = dict(ok=False, error=str(err)[:240])
    except Exception:
        result = dict(ok=False, error="无法确认与 Google 文档的连接。请先核对 Drive，避免重复提交。")
    print(json.dumps(result, ensure_ascii=False))
