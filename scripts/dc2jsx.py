#!/usr/bin/env python3
"""Convert the Hakku v5 .dc.html design (Claude Design canvas) into a Next.js/React
client component: template -> JSX, logic class -> ES module, <helmet> CSS -> .css file.

Usage: python3 dc2jsx.py Main.dc.html OUT_DIR
"""
import html, json, re, sys, os

src = open(sys.argv[1], encoding="utf-8").read()
out_dir = sys.argv[2]
os.makedirs(out_dir, exist_ok=True)

tpl = src[src.index("<x-dc>") + 6: src.index("</x-dc>")]
i = src.index("data-dc-script")
logic = src[src.index(">", i) + 1: src.rindex("</script>")]

# ---- helmet: keep the CSS, drop font links (Inter is loaded by the root layout)
h0, h1 = tpl.index("<helmet>"), tpl.index("</helmet>") + len("</helmet>")
helmet = tpl[h0:h1]
tpl = tpl[:h0] + tpl[h1:]
css = "\n".join(re.findall(r"<style>(.*?)</style>", helmet, re.S))
css = css.replace("body{margin:0}", "body{margin:0}\n").replace("a{color:#2563EB}", ".hk-root a{color:#2563EB}")

VOID = {"input", "img", "br", "hr", "meta", "link", "source", "area", "col", "wbr"}
RENAME = {"class": "className", "for": "htmlFor", "inputmode": "inputMode", "autocomplete": "autoComplete",
          "crossorigin": "crossOrigin", "tabindex": "tabIndex", "readonly": "readOnly", "maxlength": "maxLength",
          "viewbox": "viewBox"}
HOLE = re.compile(r"\{\{\s*(.*?)\s*\}\}")
TAG = re.compile(r"<!--.*?-->|<(/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:\"[^\"]*\"|'[^']*'))?)*)\s*(/?)>", re.S)
ATTR = re.compile(r"([^\s=/>]+)(?:\s*=\s*(?:\"([^\"]*)\"|'([^']*)'))?")

scope = []  # loop variable names, innermost last


def expr(path):
    p = path.strip()
    if p in ("true", "false", "null"):
        return p
    if re.fullmatch(r"-?\d+(\.\d+)?", p):
        return p
    if re.fullmatch(r"'[^']*'|\"[^\"]*\"", p):
        return json.dumps(p[1:-1])
    parts = p.split(".")
    if not all(re.fullmatch(r"[A-Za-z_$][\w$]*", s) for s in parts):
        raise ValueError("unsupported hole: " + p)
    head = parts[0]
    if head == "$index":
        base = "$index"
    elif head in scope:
        base = "L_" + head
    else:
        base = "v." + head if head != "$index" else head
        return "v" + "".join("?." + s for s in parts)
    return base + "".join("?." + s for s in parts[1:])


def tmpl(value):
    """'a {{x}} b' -> JS template literal"""
    out, last = [], 0
    for m in HOLE.finditer(value):
        out.append(value[last:m.start()].replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${"))
        out.append("${" + expr(m.group(1)) + " ?? ''}")
        last = m.end()
    out.append(value[last:].replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${"))
    return "`" + "".join(out) + "`"


def camel(prop):
    if prop.startswith("--"):
        return prop
    if prop.startswith("-"):
        prop = prop[1:]
        parts = prop.split("-")
        return parts[0].capitalize() + "".join(x.capitalize() for x in parts[1:])
    parts = prop.split("-")
    return parts[0] + "".join(x.capitalize() for x in parts[1:])


def style_obj(css_text):
    decls = []
    for d in re.split(r";(?![^(]*\))", css_text):
        if ":" not in d:
            continue
        k, val = d.split(":", 1)
        k, val = k.strip(), val.strip()
        if not k:
            continue
        decls.append(json.dumps(camel(k)) + ": " + json.dumps(val))
    return "{{" + ", ".join(decls) + "}}"


def attr_jsx(name, raw, tag):
    if name.startswith("hint-"):
        return None
    lname = name.lower()
    if raw is None:
        return RENAME.get(lname, name)
    value = html.unescape(raw)
    if lname in RENAME:
        name = RENAME[lname]
    elif "-" in name and not (lname.startswith("aria-") or lname.startswith("data-")):
        name = camel(name)
    full = re.fullmatch(r"\{\{\s*(.*?)\s*\}\}", value)
    if name == "style":
        if full:
            return "style={css(" + expr(full.group(1)) + ")}"
        if HOLE.search(value):
            return "style={css(" + tmpl(value) + ")}"
        return "style=" + style_obj(value)
    if full:
        return name + "={" + expr(full.group(1)) + "}"
    if HOLE.search(value):
        return name + "={" + tmpl(value) + "}"
    return name + "=" + json.dumps(value) if ('"' in value or "\\" in value) else name + '="' + value + '"'


def text_jsx(t):
    t = html.unescape(t)
    if not t:
        return ""
    if t.strip() == "":
        return '{" "}' if "\n" not in t else "\n"
    t = re.sub(r"\s+", " ", t)
    out, last = [], 0
    for m in HOLE.finditer(t):
        if m.start() > last:
            out.append("{" + json.dumps(t[last:m.start()], ensure_ascii=False) + "}")
        out.append("{" + expr(m.group(1)) + "}")
        last = m.end()
    if last < len(t):
        out.append("{" + json.dumps(t[last:], ensure_ascii=False) + "}")
    return "".join(out)


res = []
stack = []
pos = 0
for m in TAG.finditer(tpl):
    res.append(text_jsx(tpl[pos:m.start()]))
    pos = m.end()
    tok = m.group(0)
    if tok.startswith("<!--"):
        continue
    closing, tag, attrs, selfclose = m.group(1), m.group(2), m.group(3) or "", m.group(4)
    if closing:
        open_tag = stack.pop()
        if open_tag != tag:
            raise SystemExit(f"mismatched </{tag}> (expected </{open_tag}>)")
        if tag == "sc-if":
            res.append("</>) : null}")
        elif tag == "sc-for":
            res.append("</React.Fragment>))}")
            scope.pop()
        else:
            res.append(f"</{tag}>")
        continue
    a = {}
    order = []
    for am in ATTR.finditer(attrs):
        n = am.group(1)
        v = am.group(2) if am.group(2) is not None else am.group(3)
        a[n] = v
        order.append(n)
    if tag == "sc-if":
        cond = re.fullmatch(r"\{\{\s*(.*?)\s*\}\}", html.unescape(a["value"])).group(1)
        res.append("{" + expr(cond) + " ? (<>")
        stack.append(tag)
        continue
    if tag == "sc-for":
        lst = re.fullmatch(r"\{\{\s*(.*?)\s*\}\}", html.unescape(a["list"])).group(1)
        lst_e = expr(lst)
        scope.append(a["as"])
        res.append("{(" + lst_e + " || []).map((L_" + a["as"] + ", $index) => (<React.Fragment key={$index}>")
        stack.append(tag)
        continue
    parts = [p for p in (attr_jsx(n, a[n], tag) for n in order) if p]
    open_s = "<" + tag + ("" if not parts else " " + " ".join(parts))
    if tag in VOID or selfclose:
        res.append(open_s + " />")
    else:
        res.append(open_s + ">")
        stack.append(tag)
res.append(text_jsx(tpl[pos:]))
if stack:
    raise SystemExit("unclosed: " + str(stack))

body = "".join(res).strip()

template = '''"use client";
// Generated from the Hakku v5 design (Main.dc.html) by scripts/dc2jsx.py.
// Edit the design source and re-run the script rather than editing this file by hand.
import React from "react";

const cssCache = new Map();
/** Turn an inline CSS string ("a: b; c: d") into a React style object. */
export function css(text) {
  if (text == null || text === "") return undefined;
  if (typeof text === "object") return text;
  const key = String(text);
  if (cssCache.has(key)) return cssCache.get(key);
  const out = {};
  for (const decl of key.split(/;(?![^(]*\\))/)) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop) continue;
    const name = prop.startsWith("--") ? prop : prop.replace(/^-/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase()).replace(/^(webkit|moz|ms)(?=[A-Z])/, (p) => (p === "ms" ? p : p[0].toUpperCase() + p.slice(1)));
    out[name] = val;
  }
  cssCache.set(key, out);
  return out;
}

/** Renders the Hakku screens from the values computed by HakkuLogic.renderVals(). */
export function renderHakku(v) {
  return (
    <div className="hk-root">
''' + body + '''
    </div>
  );
}
'''
open(os.path.join(out_dir, "HakkuTemplate.jsx"), "w", encoding="utf-8").write(template)

logic_mod = '''"use client";
// Hakku v5 app logic: data, law references, calculations and screen state.
// Ported from the Hakku v5 design (Main.dc.html) by scripts/dc2jsx.py.
/* eslint-disable */
import React from "react";

class DCLogic extends React.Component {}
''' + logic.strip() + '''

export { Component as HakkuLogic };
'''
open(os.path.join(out_dir, "hakkuLogic.js"), "w", encoding="utf-8").write(logic_mod)
open(os.path.join(out_dir, "hakku-v5.css"), "w", encoding="utf-8").write(css.strip() + "\n")
print("ok", len(template), len(logic_mod), len(css))
