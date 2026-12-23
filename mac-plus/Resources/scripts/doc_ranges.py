"""Google Docs REST -> plain editor views and guarded batch updates, Python 3.9+.

Fetch documents with includeTabsContent=true, suggestionsViewMode=SUGGESTIONS_INLINE,
and commentsViewMode=COMMENTS_VIEW_MODE_INCLUDED. Browser offsets are UTF-16 and
exclude the opening section break and the final mandatory paragraph newline.
No network, storage, or authorization here. Check commentUpdateState and reread
after a write: a comment can fail independently of the accompanying edits.
"""
from bisect import bisect_left
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import re
import unicodedata


_UNSAFE = re.compile(r"[\x00-\x08\x0b-\x1f\ud800-\uf8ff\ufffc]")
_STRUCTURE = "此标签页含表格、列表、对象或其他复杂结构。为保留原排版，仅可预览。"
_INDEX = "文档索引不连续或正文不完整，请重新读取后再试。"
_SUGGEST = "文档中有待处理的建议或正在预览建议，请先在 Google 文档中核对。"
_STALE = "云端版本或正文已变化，请保留本地修改，重新读取后再合并。"


def _str(value):
    return value if isinstance(value, str) else ""


def _units(text):
    return len(text.encode("utf-16-le")) // 2


def _offsets(text):
    result = [0]
    for char in text:
        result.append(result[-1] + (2 if ord(char) > 65535 else 1))
    return result


def _span(offsets, start, end):
    if type(start) is not int or type(end) is not int or not 0 <= start < end <= offsets[-1]:
        return None
    a, b = bisect_left(offsets, start), bisect_left(offsets, end)
    return (a, b) if offsets[a] == start and offsets[b] == end else None


def _pending(obj):
    return any(key.startswith("suggested") and val for key, val in obj.items())


def _paragraphs(tab):
    body = tab.get("body")
    content = body.get("content") if isinstance(body, dict) else None
    if not isinstance(content, list) or not content:
        return "", _INDEX
    parts, cursor, reason = [], 1, ""
    for index, el in enumerate(content):
        if not isinstance(el, dict):
            return "", _INDEX
        if index == 0 and "sectionBreak" in el:
            if (not isinstance(el["sectionBreak"], dict) or el.get("startIndex", 0) != 0
                    or el.get("endIndex") != 1 or "paragraph" in el):
                reason = _INDEX
            continue
        paragraph = el.get("paragraph")
        if not isinstance(paragraph, dict):
            parts.append("〔表格〕\n" if "table" in el else "〔非文本内容〕\n")
            reason = reason or _STRUCTURE
            continue
        if el.get("startIndex") != cursor:
            reason = reason or _INDEX
        if ("bullet" in paragraph or paragraph.get("positionedObjectIds")
                or any(key in el for key in ("sectionBreak", "table", "tableOfContents"))):
            reason = reason or _STRUCTURE
        if _pending(paragraph) or _pending(el):
            reason = reason or _SUGGEST
        runs = paragraph.get("elements")
        if not isinstance(runs, list) or not runs:
            reason = reason or _INDEX
            continue
        for run in runs:
            text_run = run.get("textRun") if isinstance(run, dict) else None
            if not isinstance(text_run, dict):
                parts.append("〔对象〕")
                reason = reason or _STRUCTURE
                continue
            text = _str(text_run.get("content"))
            if _pending(text_run) or _pending(run):
                reason = reason or _SUGGEST
            if _UNSAFE.search(text):
                reason = reason or _STRUCTURE
                text = _UNSAFE.sub("�", text)
            if run.get("startIndex") != cursor or not text:
                reason = reason or _INDEX
            parts.append(text)
            cursor += _units(text)
            if run.get("endIndex") != cursor:
                reason = reason or _INDEX
        if el.get("endIndex") != cursor or not parts[-1].endswith("\n"):
            reason = reason or _INDEX
    if not parts:
        return "", _INDEX
    return "".join(parts).removesuffix("\n"), reason


def _threads(document):
    by_anchor = defaultdict(list)
    for thread in document.get("comments", []):
        if not isinstance(thread, dict) or not _str(thread.get("commentId")):
            continue
        post = thread.get("headPost")
        if not isinstance(post, dict) or post.get("deleted") or not _str(post.get("content")):
            continue
        author = post.get("author")
        name = _str(author.get("displayName")) if isinstance(author, dict) else ""
        anchor_id = _str(thread.get("anchorId"))
        if anchor_id:
            by_anchor[anchor_id].append(dict(id=thread["commentId"], body=post["content"],
                                             author=name, resolved=thread.get("status") == "RESOLVED"))
    return by_anchor


def _comments(tab, tab_id, text, threads):
    anchors = tab.get("commentAnchors", {})
    if not anchors or not threads:
        return []
    offsets, result = _offsets(text), []
    for aid, anchor in anchors.items():
        if aid not in threads or not isinstance(anchor, dict) or anchor.get("anchorId", aid) != aid:
            continue
        for area in anchor.get("ranges", []):
            if not isinstance(area, dict) or area.get("segmentId") or area.get("tabId", tab_id) != tab_id:
                continue
            a, b = area.get("startIndex"), area.get("endIndex")
            if type(a) is int and type(b) is int and _span(offsets, a-1, b-1):
                result.extend(dict(post, start=a-1, end=b-1) for post in threads[aid])
    return sorted(result, key=lambda c: (c["start"], c["end"]))


def read_doc(document):
    """Return ordered parent and child tabs without inferring anchors from quotes."""
    if not isinstance(document, dict) or not _str(document.get("documentId")):
        raise ValueError("无法确认 Google 文档编号。")
    revision = _str(document.get("revisionId"))
    reason = "" if revision.strip() else "缺少可编辑的文档版本，请确认编辑权限。"
    if document.get("suggestionsViewMode", "SUGGESTIONS_INLINE") != "SUGGESTIONS_INLINE":
        reason = _SUGGEST
    try:
        # A thread without a per-tab marker cannot be safely assigned to one tab.
        if any(t.get("status") not in ("ACCEPTED", "REJECTED") for t in document.get("suggestions", [])):
            reason = _SUGGEST
        threads = _threads(document)
        queue = list(reversed(document["tabs"]))
        if not queue:
            raise ValueError("未读取到文档标签页，请重新加载。")
        tabs, seen = [], set()
        while queue:
            raw = queue.pop()
            props = raw["tabProperties"]
            tid = _str(props.get("tabId"))
            if not tid.strip() or tid in seen:
                raise ValueError("文档标签页编号缺失或重复，无法确认编辑位置。")
            seen.add(tid)
            tab = raw.get("documentTab", {})
            text, issue = _paragraphs(tab)
            comments = [] if issue else _comments(tab, tid, text, threads)
            issue = issue or (_SUGGEST if _pending(tab) else reason)
            tabs.append(dict(id=tid, title=_str(props.get("title")), text=text,
                             editable=not issue, reason=issue, comments=comments))
            queue.extend(reversed(raw.get("childTabs", [])))
    except (AttributeError, KeyError, TypeError, IndexError) as error:
        raise ValueError("文档或标签页信息不完整，请重新加载。") from error
    return dict(docId=document["documentId"], title=_str(document.get("title")),
                revision=revision, tabs=tabs)


def _diff(old, new):
    """Trim common ends first, then retain unchanged islands between local edits."""
    if old == new:
        return []
    a, b, d = 0, len(old), len(new)
    while a < min(b, d) and old[a] == new[a]:
        a += 1
    while min(b, d) > a and old[b-1] == new[d-1]:
        b -= 1
        d -= 1
    x, y = old[a:b], new[a:d]
    if not x or not y:
        return [(a, b, y)]
    # Highly repetitive long texts can make SequenceMatcher quadratic. Avoid
    # treating the whole region as a replacement when a safe diff is too costly.
    if len(x) * len(y) > 8000000:
        left, right = Counter(x), Counter(y)
        if sum(n * right[c] for c, n in left.items()) > 8000000:
            raise ValueError("两处修改间有大量重复文字，请分几次保存以保留原格式。")
    return [(a+i, a+j, y[k:l]) for tag, i, j, k, l in
            SequenceMatcher(None, x, y, autojunk=False).get_opcodes() if tag != "equal"]


def _boundary(text, pos):
    if pos == 0 or pos == len(text):
        return True
    c = text[pos]
    return (text[pos-1] != "\u200d" and c != "\u200d" and not unicodedata.category(c).startswith("M")
            and not "\U0001f3fb" <= c <= "\U0001f3ff")


def make_update(document, tab_id, revision, old_text, new_text, comment=None):
    """Build one revision-fenced batch. An empty requests array means no write."""
    doc = read_doc(document)
    tab = next((item for item in doc["tabs"] if item["id"] == tab_id), None)
    if not tab:
        raise ValueError("找不到指定标签页，请重新选择。")
    if not tab["editable"]:
        raise ValueError(tab["reason"])
    if revision != doc["revision"] or old_text != tab["text"]:
        raise ValueError(_STALE)
    if not isinstance(new_text, str) or _UNSAFE.search(new_text):
        raise ValueError("正文含无法原样写入的字符，请检查换行或特殊字符。")

    def area(start, end):
        return dict(tabId=tab_id, startIndex=start+1, endIndex=end+1)

    requests = []
    changes = _diff(old_text, new_text)
    if changes:
        offsets = _offsets(old_text)
        for i, j, insert in reversed(changes):
            if i == 0 and j == len(old_text) and old_text:
                raise ValueError("此次操作会覆盖整页正文，请先保留原文并分段编辑。")
            if not (_boundary(old_text, i) and _boundary(old_text, j)):
                raise ValueError("修改位置跨过组合字符，请完整选中表情或文字再试。")
            start, end = offsets[i], offsets[j]
            if any(start <= c["start"] and c["end"] <= end for c in tab["comments"]):
                raise ValueError("此次修改会删除已有批注的整段原文，请在 Google 文档中核对。")
            # Insert beside the final replaced character before deleting it, so
            # Docs can inherit its style. Earlier offsets are still valid.
            if insert:
                requests.append(dict(insertText=dict(location=dict(tabId=tab_id, index=end+1), text=insert)))
            if start < end:
                requests.append(dict(deleteContentRange=dict(range=area(start, end))))
    if comment is not None:
        if not isinstance(comment, dict) or set(comment) != {"start", "end", "body"}:
            raise ValueError("批注需要选中的文字范围和批注内容。")
        start, end, body = comment["start"], comment["end"], comment["body"]
        if not _str(body).strip() or _UNSAFE.search(body) or len(body.encode("utf-8")) > 2048:
            raise ValueError("批注需填写有效内容，且不能超过 2048 个 UTF-8 字节。")
        span = _span(_offsets(new_text), start, end)
        if not span or not new_text[slice(*span)].strip() or not all(_boundary(new_text, p) for p in span):
            raise ValueError("请在新正文中选中完整、非空的文字，再添加批注。")
        requests.append(dict(insertComment=dict(content=body, range=area(start, end))))
    return dict(requests=requests, writeControl=dict(requiredRevisionId=revision))
