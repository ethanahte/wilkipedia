"""Vocabulary maps (Ethan, 2026-12-02): a class's vocabulary list as a tree, with each term's definition.

data/vocab/<course slug>.json holds one map:
  outline  the tree as text, two spaces per level. "[words] " = the linking words from the parent,
           "# " = a group label (not a vocabulary term).
  xlinks   [from, linking words, to]: connections across branches, drawn as dashed lines.
  defs     [id, label, unit, kind, html]: each term's definition, written by a student in their own
           Obsidian notes (one note per topic, one "## heading" per term). Links inside a definition
           point at other terms by "note#heading".
  by, made, schoolYear: who made it and when (every contribution shows a date and school year).

Refresh the definitions after editing the notes:
  python3 tools/vocab_map.py ap-psychology "<path to the notes folder>"
then run tools/build.py. Sentences that link to notes outside the folder (other classes) are left out.
Standard library only.
"""
import glob, html, json, os, re, sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "vocab"
LINK = re.compile(r"\[\[([^\]|]*)(?:\|([^\]]*))?\]\]")


def fmt(s):
    s = html.escape(s, False)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    return re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<i>\1</i>", s)


def defs_from_notes(folder):
    notes = sorted(glob.glob(os.path.join(folder, "**", "*.md"), recursive=True))
    names = {os.path.splitext(os.path.basename(p))[0] for p in notes}
    out = []

    def inline(text, note):
        # drop whole sentences that point outside this folder (a student's notes for other classes)
        sentences = re.split(r"(?<=[.!?])\s+", text)
        text = " ".join(s for s in sentences if not any(m.group(1).partition("#")[0] not in names | {""}
                                                       for m in LINK.finditer(s)))
        res, last = [], 0
        for m in LINK.finditer(text):
            res.append(fmt(text[last:m.start()]))
            n, _, h = m.group(1).partition("#")
            n = n or note
            nid = f"{n}#{h}" if h else n
            res.append(f'<a data-id="{html.escape(nid, True)}">{fmt(m.group(2) or h or n)}</a>')
            last = m.end()
        res.append(fmt(text[last:]))
        return "".join(res).strip()

    def block(lines, note):
        parts, ul, code = [], [], False
        for ln in lines:
            if ln.startswith("```"):
                code = not code
                continue
            if code or ln.startswith("|") or not ln.strip() or ln.startswith("#") or "›" in ln[:40]:
                if ul:
                    parts.append("<ul>" + "".join(ul) + "</ul>"); ul = []
                continue
            txt = inline(ln[2:] if ln.startswith("- ") else ln, note)
            if not txt:
                continue
            if ln.startswith("- "):
                ul.append(f"<li>{txt}</li>")
            else:
                if ul:
                    parts.append("<ul>" + "".join(ul) + "</ul>"); ul = []
                parts.append(f"<p>{txt}</p>")
        if ul:
            parts.append("<ul>" + "".join(ul) + "</ul>")
        return "".join(parts)

    for p in notes:
        note = os.path.splitext(os.path.basename(p))[0]
        m = re.match(r"^(\d+)\.\d+ (.+)$", note)
        if not m:
            continue                                  # the folder's home note
        unit, title = int(m.group(1)), m.group(2)
        secs = [("", [])]
        for ln in Path(p).read_text(encoding="utf-8").split("\n"):
            h = re.match(r"^## (.+?)\s*$", ln)
            if h:
                secs.append((h.group(1), []))
            else:
                secs[-1][1].append(ln)
        out.append([note, title, unit, "topic", block(secs[0][1], note)])
        for h, body in secs[1:]:
            out.append([f"{note}#{h}", h, unit, "term", block(body, note)])
    return out


def main():
    slug, folder = sys.argv[1], sys.argv[2]
    path = DATA / f"{slug}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["defs"] = defs_from_notes(folder)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{slug}: {sum(1 for d in data['defs'] if d[3] == 'term')} definitions")


if __name__ == "__main__":
    main()
