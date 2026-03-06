#!/usr/bin/env python3
"""Generate Cadence Brand Guide PDF using reportlab."""

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.colors import HexColor, Color, white, black
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether
)
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.graphics import renderPDF
from reportlab.platypus.flowables import Flowable
import os

# ── Brand tokens ──────────────────────────────────────────
AMBER   = HexColor("#E8A93E")
ROSE    = HexColor("#D85C74")
ORCHID  = HexColor("#C47AAC")
INDIGO  = HexColor("#6656B2")
BG_BASE = HexColor("#07070d")
BG_SURF = HexColor("#0a0a14")
BORDER  = HexColor("#1c1c28")
TEXT1   = HexColor("#ebebeb")
TEXT2   = HexColor("#999999")
TEXT3   = HexColor("#666666")
RB_CLR  = HexColor("#ff9f0a")
SR_CLR  = HexColor("#0a84ff")
GREEN   = HexColor("#28c840")
RED     = HexColor("#ef4444")

W, H = letter  # 612 x 792

# ── Color swatch flowable ─────────────────────────────────
class ColorSwatch(Flowable):
    def __init__(self, color, size=18):
        Flowable.__init__(self)
        self.color = color
        self.width = size
        self.height = size

    def draw(self):
        self.canv.setFillColor(self.color)
        self.canv.roundRect(0, 0, self.width, self.height, 3, fill=1, stroke=0)


class WaveformLogo(Flowable):
    """Draw the 4-bar waveform logo."""
    def __init__(self, scale=3.0):
        Flowable.__init__(self)
        self.scale = scale
        self.width = 24 * scale
        self.height = 24 * scale

    def draw(self):
        s = self.scale
        bars = [
            (2, 5.6, 3.5, 12.8, AMBER),
            (7.5, 8.3, 3.5, 7.5, ROSE),
            (13, 3.5, 3.5, 17, ORCHID),
            (18.5, 6.7, 3.5, 10.7, INDIGO),
        ]
        for x, y, w, h, color in bars:
            self.canv.setFillColor(color)
            # flip y since PDF origin is bottom-left
            self.canv.roundRect(x * s, (24 - y - h) * s, w * s, h * s, 1.7 * s, fill=1, stroke=0)


# ── Page background ───────────────────────────────────────
def dark_bg(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(BG_BASE)
    canvas.rect(0, 0, W, H, fill=1, stroke=0)
    # subtle footer
    canvas.setFillColor(TEXT3)
    canvas.setFont("Helvetica", 8)
    canvas.drawCentredString(W / 2, 24, "Cadence Brand Guide v1.0")
    canvas.restoreState()


# ── Styles ────────────────────────────────────────────────
styles = getSampleStyleSheet()

s_title = ParagraphStyle(
    "BrandTitle", parent=styles["Title"],
    fontSize=42, leading=48, textColor=TEXT1,
    alignment=TA_CENTER, spaceAfter=8,
    fontName="Helvetica-Bold",
)
s_subtitle = ParagraphStyle(
    "BrandSubtitle", parent=styles["Normal"],
    fontSize=16, leading=22, textColor=TEXT2,
    alignment=TA_CENTER, spaceAfter=4,
)
s_version = ParagraphStyle(
    "Version", parent=styles["Normal"],
    fontSize=11, textColor=TEXT3,
    alignment=TA_CENTER, spaceBefore=40,
)
s_h1 = ParagraphStyle(
    "H1", parent=styles["Heading1"],
    fontSize=28, leading=34, textColor=TEXT1,
    fontName="Helvetica-Bold", spaceBefore=0, spaceAfter=16,
)
s_h2 = ParagraphStyle(
    "H2", parent=styles["Heading2"],
    fontSize=18, leading=24, textColor=AMBER,
    fontName="Helvetica-Bold", spaceBefore=20, spaceAfter=10,
)
s_body = ParagraphStyle(
    "Body", parent=styles["Normal"],
    fontSize=11, leading=17, textColor=TEXT2,
    fontName="Helvetica", spaceAfter=8,
)
s_body_bright = ParagraphStyle(
    "BodyBright", parent=s_body,
    textColor=TEXT1,
)
s_bullet = ParagraphStyle(
    "Bullet", parent=s_body,
    leftIndent=16, bulletIndent=4,
    bulletFontSize=11, bulletColor=ROSE,
)
s_caption = ParagraphStyle(
    "Caption", parent=s_body,
    fontSize=9, leading=13, textColor=TEXT3,
)
s_code = ParagraphStyle(
    "Code", parent=s_body,
    fontSize=10, leading=15, textColor=AMBER,
    fontName="Courier", leftIndent=12,
    backColor=HexColor("#0f0f18"),
    borderPadding=8, spaceAfter=12,
)

# ── Table style for dark tables ───────────────────────────
def dark_table_style(has_header=True):
    cmds = [
        ("BACKGROUND", (0, 0), (-1, -1), BG_SURF),
        ("TEXTCOLOR", (0, 0), (-1, -1), TEXT2),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("LEADING", (0, 0), (-1, -1), 15),
        ("ALIGN", (0, 0), (-1, -1), "LEFT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
    ]
    if has_header:
        cmds += [
            ("BACKGROUND", (0, 0), (-1, 0), HexColor("#111118")),
            ("TEXTCOLOR", (0, 0), (-1, 0), TEXT1),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ]
    return TableStyle(cmds)


def swatch_cell(color):
    """Tiny inline swatch for tables."""
    d = Drawing(18, 18)
    d.add(Rect(0, 0, 18, 18, fillColor=color, strokeColor=None))
    return d


# ── Build document ────────────────────────────────────────
output_path = os.path.join(os.path.dirname(__file__), "Cadence-Brand-Guide.pdf")

doc = SimpleDocTemplate(
    output_path,
    pagesize=letter,
    topMargin=0.75 * inch,
    bottomMargin=0.6 * inch,
    leftMargin=0.85 * inch,
    rightMargin=0.85 * inch,
)

story = []

# ════════════════════════════════════════════════════════════
# PAGE 1 — Cover
# ════════════════════════════════════════════════════════════
story.append(Spacer(1, 2.2 * inch))
story.append(WaveformLogo(scale=5.0))
story.append(Spacer(1, 24))
story.append(Paragraph("Cadence", s_title))
story.append(Paragraph("Your DJ library, perfected.", s_subtitle))
story.append(Paragraph("Brand Guidelines v1.0 — March 2026", s_version))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 2 — Brand Overview
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Brand Overview", s_h1))
story.append(Paragraph(
    "<b>Cadence</b> is a native macOS DJ library manager built safety-first. "
    "The brand identity reflects precision, warmth, and a dark premium aesthetic "
    "inspired by professional DJ software.", s_body
))
story.append(Spacer(1, 8))
story.append(Paragraph("Tagline", s_h2))
story.append(Paragraph("Your DJ library, perfected.", s_body_bright))
story.append(Spacer(1, 8))
story.append(Paragraph("Tone of Voice", s_h2))
for t in [
    "Confident but not arrogant",
    "Technical but approachable",
    "Safety-conscious and trustworthy",
    "Clean, direct, no fluff",
]:
    story.append(Paragraph(t, s_bullet, bulletText="–"))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 3 — Logo
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Logo", s_h1))
story.append(Paragraph(
    "The Cadence logo is a <b>waveform mark</b> — four rounded vertical bars "
    "of varying heights, each in a distinct brand color.", s_body
))
story.append(Spacer(1, 16))
story.append(WaveformLogo(scale=4.0))
story.append(Spacer(1, 20))

story.append(Paragraph("Bar Colors (left to right)", s_h2))
bar_data = [
    ["Bar", "", "Hex", "Name"],
    ["1", swatch_cell(AMBER), "#E8A93E", "Amber"],
    ["2", swatch_cell(ROSE), "#D85C74", "Rose"],
    ["3", swatch_cell(ORCHID), "#C47AAC", "Orchid"],
    ["4", swatch_cell(INDIGO), "#6656B2", "Indigo"],
]
t = Table(bar_data, colWidths=[40, 30, 90, 120])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 16))

story.append(Paragraph(
    "<b>Bar proportions:</b> Heights are 75%, 44%, 100%, 63% of tallest bar. "
    "Width-to-gap ratio 1.69:1.", s_body
))
story.append(Paragraph(
    "<b>Wordmark:</b> \"Cadence\" in Plus Jakarta Sans Bold (700) with the brand gradient applied.", s_body
))
story.append(Spacer(1, 8))
story.append(Paragraph("Logo Variants", s_h2))
for v in [
    "<b>Icon only</b> — Waveform bars on dark background (app icon, favicon)",
    "<b>Wordmark</b> — Gradient text only (nav, emails, small UI)",
    "<b>Icon + Wordmark</b> — Side by side (marketing, print)",
]:
    story.append(Paragraph(v, s_bullet, bulletText="–"))

story.append(Spacer(1, 12))
story.append(Paragraph("Logo Don'ts", s_h2))
for d in [
    "Do not rotate or skew the logo",
    "Do not change individual bar colors",
    "Do not use on light backgrounds without a dark container",
    "Do not add drop shadows or effects",
]:
    story.append(Paragraph(d, s_bullet, bulletText="✕"))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 4 — Color Palette
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Color Palette", s_h1))

story.append(Paragraph("Primary Brand Colors", s_h2))
color_data = [
    ["", "Name", "Hex", "Usage"],
    [swatch_cell(AMBER), "Accent Amber", "#E8A93E", "Primary accent, CTAs, highlights"],
    [swatch_cell(ROSE), "Accent Rose", "#D85C74", "Focus rings, selection, secondary accent"],
    [swatch_cell(INDIGO), "Accent Indigo", "#6656B2", "Tertiary accent, gradient end"],
    [swatch_cell(ORCHID), "Accent Orchid", "#C47AAC", "Logo bar 3, supplementary"],
]
t = Table(color_data, colWidths=[30, 110, 80, 220])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Brand Gradient", s_h2))
story.append(Paragraph(
    "135 degrees: <font color='#E8A93E'>#E8A93E</font> → "
    "<font color='#D85C74'>#D85C74</font> → "
    "<font color='#6656B2'>#6656B2</font>", s_body_bright
))
story.append(Paragraph(
    "Used for: logo wordmark, primary CTA buttons, border highlights, decorative elements.", s_body
))
# Draw a gradient swatch (approximated with stripes)
grad = Drawing(440, 28)
steps = 60
for i in range(steps):
    frac = i / (steps - 1)
    if frac < 0.5:
        f2 = frac * 2
        r = AMBER.red * (1 - f2) + ROSE.red * f2
        g = AMBER.green * (1 - f2) + ROSE.green * f2
        b = AMBER.blue * (1 - f2) + ROSE.blue * f2
    else:
        f2 = (frac - 0.5) * 2
        r = ROSE.red * (1 - f2) + INDIGO.red * f2
        g = ROSE.green * (1 - f2) + INDIGO.green * f2
        b = ROSE.blue * (1 - f2) + INDIGO.blue * f2
    grad.add(Rect(i * (440 / steps), 0, (440 / steps) + 1, 28,
                  fillColor=Color(r, g, b), strokeColor=None))
# round corners with mask
# gradient bar rendered above
story.append(grad)
story.append(Spacer(1, 16))

story.append(Paragraph("Background Colors", s_h2))
bg_data = [
    ["", "Name", "Value", "Usage"],
    [swatch_cell(BG_BASE), "Base", "#07070d", "Page background"],
    [swatch_cell(BG_SURF), "Surface", "rgba(10,10,20,0.95)", "Cards, panels"],
    [swatch_cell(HexColor("#0b0b0e")), "Glass", "rgba(255,255,255,0.03)", "Glass overlays"],
    [swatch_cell(HexColor("#111116")), "Glass Hover", "rgba(255,255,255,0.06)", "Interactive hover"],
]
t = Table(bg_data, colWidths=[30, 90, 150, 170])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Text Colors", s_h2))
txt_data = [
    ["Name", "Value", "Usage"],
    ["Text 1", "rgba(255,255,255,0.92)", "Headings, primary text"],
    ["Text 2", "rgba(255,255,255,0.60)", "Body text, descriptions"],
    ["Text 3", "rgba(255,255,255,0.40)", "Captions, muted labels"],
    ["Text 4", "rgba(255,255,255,0.25)", "Disabled, placeholder"],
]
t = Table(txt_data, colWidths=[80, 170, 190])
t.setStyle(dark_table_style())
story.append(t)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 5 — More Colors
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Color Palette (cont.)", s_h1))

story.append(Paragraph("Border Colors", s_h2))
bdr_data = [
    ["Name", "Value"],
    ["Border Glass", "rgba(255,255,255,0.07)"],
    ["Border Strong", "rgba(255,255,255,0.12)"],
]
t = Table(bdr_data, colWidths=[140, 300])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Platform Accent Colors", s_h2))
plat_data = [
    ["", "Name", "Hex", "Usage"],
    [swatch_cell(RB_CLR), "Rekordbox", "#ff9f0a", "Rekordbox-related UI elements"],
    [swatch_cell(SR_CLR), "Serato", "#0a84ff", "Serato-related UI elements"],
]
t = Table(plat_data, colWidths=[30, 110, 80, 220])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Status Colors", s_h2))
stat_data = [
    ["", "Name", "Hex"],
    [swatch_cell(GREEN), "Success", "#28c840"],
    [swatch_cell(RED), "Error", "#ef4444"],
]
t = Table(stat_data, colWidths=[30, 110, 120])
t.setStyle(dark_table_style())
story.append(t)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 6 — Typography
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Typography", s_h1))

story.append(Paragraph("Primary Font: Plus Jakarta Sans", s_h2))
story.append(Paragraph(
    "Available on Google Fonts. A geometric sans-serif with a modern, "
    "friendly character that balances professionalism with warmth.", s_body
))
story.append(Spacer(1, 8))

type_data = [
    ["Style", "Weight", "Usage"],
    ["ExtraBold", "800", "Hero headlines"],
    ["Bold", "700", "Section headings, logo wordmark"],
    ["SemiBold", "600", "Subheadings, buttons"],
    ["Medium", "500", "Body emphasis"],
    ["Regular", "400", "Body text, descriptions"],
]
t = Table(type_data, colWidths=[120, 80, 240])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 8))
story.append(Paragraph(
    "<b>Fallback stack:</b> ui-sans-serif, system-ui, -apple-system, sans-serif", s_caption
))
story.append(Spacer(1, 12))

story.append(Paragraph("Monospace Font", s_h2))
story.append(Paragraph(
    "<b>SF Mono</b> with fallback: ui-monospace, monospace. "
    "Used for code snippets, technical labels, and key indicators.", s_body
))
story.append(Spacer(1, 12))

story.append(Paragraph("Type Scale", s_h2))
scale_data = [
    ["Element", "Size", "Weight", "Tracking"],
    ["Hero H1", "48–56px", "800", "-0.03em"],
    ["Section H2", "36–40px", "700", "-0.02em"],
    ["Card H3", "20–24px", "700", "default"],
    ["Body", "14–16px", "400", "default"],
    ["Caption", "12–13px", "400", "default"],
    ["Button", "14px", "600", "-0.01em"],
]
t = Table(scale_data, colWidths=[100, 80, 70, 80])
t.setStyle(dark_table_style())
story.append(t)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 7 — UI Components
# ════════════════════════════════════════════════════════════
story.append(Paragraph("UI Components", s_h1))

story.append(Paragraph("Glass Panel", s_h2))
story.append(Paragraph(
    "The signature \"liquid glass\" card style used throughout:", s_body
))
story.append(Paragraph(
    "background: rgba(10, 10, 20, 0.95)<br/>"
    "border: 1px solid rgba(255, 255, 255, 0.12)<br/>"
    "border-radius: 16px<br/>"
    "backdrop-filter: blur(40px)", s_code
))

story.append(Paragraph("Gradient Border", s_h2))
story.append(Paragraph(
    "Decorative border on highlighted cards. Uses CSS mask technique with "
    "a 30% opacity version of the brand gradient for a subtle glow effect.", s_body
))

story.append(Paragraph("Buttons", s_h2))
btn_data = [
    ["Variant", "Style"],
    ["Primary", "Brand gradient bg, white text, pill (999px radius)"],
    ["Secondary", "Transparent + glass border, white text, pill"],
]
t = Table(btn_data, colWidths=[100, 340])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Focus & Selection", s_h2))
story.append(Paragraph(
    "<b>Focus ring:</b> 2px solid #D85C74, 2px offset<br/>"
    "<b>Selection:</b> rgba(216, 92, 116, 0.3) background, white text", s_body
))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 8 — Email & Social
# ════════════════════════════════════════════════════════════
story.append(Paragraph("Email Design", s_h1))
story.append(Paragraph(
    "Emails follow the same dark glass aesthetic as the website:", s_body
))
for item in [
    "<b>Background:</b> #07070d",
    "<b>Card:</b> #0a0a14 with 1px #1c1c28 border, 16px radius",
    "<b>Font:</b> Plus Jakarta Sans with system fallbacks",
    "<b>Logo:</b> Gradient text wordmark, centered at top",
    "<b>CTA button:</b> Brand gradient, white text, pill shape",
    "<b>Footer:</b> Muted divider + tagline in text-3 color",
]:
    story.append(Paragraph(item, s_bullet, bulletText="–"))

story.append(Spacer(1, 20))
story.append(Paragraph("Social Media", s_h1))
story.append(Paragraph("Profile Picture", s_h2))
story.append(Paragraph(
    "Waveform logo icon on dark circular background.", s_body
))
story.append(Paragraph("Post Style", s_h2))
for item in [
    "Dark backgrounds (#07070d or #0a0a14)",
    "Brand gradient accents",
    "Plus Jakarta Sans typography",
    "Minimal, clean layouts with ample whitespace",
]:
    story.append(Paragraph(item, s_bullet, bulletText="–"))

story.append(Spacer(1, 8))
story.append(Paragraph("Handles", s_h2))
story.append(Paragraph(
    "<b>Website:</b> cadencedj.com<br/>"
    "<b>Instagram:</b> @cadence.dj", s_body
))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════
# PAGE 9 — Quick Reference
# ════════════════════════════════════════════════════════════
story.append(Spacer(1, 0.5 * inch))
story.append(Paragraph("Quick Reference", s_h1))
story.append(Spacer(1, 16))

ref_data = [
    ["Property", "Value"],
    ["Brand Gradient", "135deg: #E8A93E → #D85C74 → #6656B2"],
    ["Primary Colors", "Amber #E8A93E · Rose #D85C74 · Indigo #6656B2"],
    ["Logo Bar 3", "Orchid #C47AAC"],
    ["Background (Base)", "#07070d"],
    ["Background (Surface)", "rgba(10, 10, 20, 0.95)  /  #0a0a14"],
    ["Font", "Plus Jakarta Sans (400–800)"],
    ["Monospace", "SF Mono"],
    ["Border Radius", "16px (cards) · 999px (buttons)"],
    ["Focus Ring", "2px solid #D85C74, 2px offset"],
    ["Rekordbox Accent", "#ff9f0a"],
    ["Serato Accent", "#0a84ff"],
    ["Tagline", "Your DJ library, perfected."],
    ["Website", "cadencedj.com"],
]
t = Table(ref_data, colWidths=[140, 300])
t.setStyle(dark_table_style())
story.append(t)

story.append(Spacer(1, 1.5 * inch))
story.append(Paragraph("© 2026 Cadence. All rights reserved.", ParagraphStyle(
    "Footer", parent=s_body, fontSize=10, textColor=TEXT3, alignment=TA_CENTER,
)))

# ── Render ────────────────────────────────────────────────
doc.build(story, onFirstPage=dark_bg, onLaterPages=dark_bg)
print(f"✓ Brand guide saved to {output_path}")
