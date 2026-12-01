#!/usr/bin/env python3
"""Inline everything into one HTML file for publishing as a claude.ai Artifact.

  python3 tools/build_artifact.py            -> dist/office-artifact.html

Differences from the GitHub Pages build: no service worker / manifest,
SheetJS loaded from cdnjs (allowed host), all local CSS/JS inlined.
"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')

def inline_css(m):
    return '<style>\n' + (root / m.group(1)).read_text(encoding='utf-8') + '\n</style>'
def inline_js(m):
    src = m.group(1)
    if src.startswith('vendor/xlsx'):
        return '<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>'
    code = (root / src).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_css, html)
html = re.sub(r'<script src="([^"]+)"(?: defer)?></script>', inline_js, html)
html = re.sub(r'<link rel="(manifest|apple-touch-icon)"[^>]*>\n?', '', html)
html = re.sub(r'<meta name="apple-mobile-web-app-[^>]*>\n?', '', html)
html = re.sub(r"<script>if \('serviceWorker'.*?</script>\n?", '', html)
out = root / 'dist' / 'office-artifact.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(out, len(html), 'bytes')
