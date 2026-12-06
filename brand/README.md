# Graft brand kit

Cards for the README and social posts, in the Labs style (near-black, one pastel tint per card, liquid "lava" only at the edges).

- `cards.html`: every card. Open it in a browser to see them all.
- `render.sh`: `sh brand/render.sh` writes `banner.png` (1280×640, top of the README and the GitHub social preview) and every card at 2x into `out/` (not committed).
- `NUMBERS.md`: every number on a card, with its source and a command to check it.
- `labs.css`, `lava.js`: the style's tokens and lava renderer, vendored. Change them at the source, not here.

| Card | Size | Tint | Lava |
|---|---|---|---|
| `banner` | 1280×640 | lavender | marble, pooled in the bottom-right corner |
| `stat-companies` | 900×260 | lavender | ribbon |
| `stat-tests` | 900×260 | salmon | glow |
| `stat-kits` | 900×260 | lime | peek |
| `portrait` | 1080×1350 | lavender | drops |
