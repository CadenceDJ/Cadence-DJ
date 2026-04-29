#!/usr/bin/env python3
"""Generate Cadence Brand Guide PDF (v1.1, native-aware)."""

import os

from reportlab.graphics.shapes import Drawing, Rect
from reportlab.lib.colors import Color, HexColor
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.flowables import Flowable

# ── Brand tokens (canonical from visual-identity.md + constitution) ──
AMBER = HexColor("#E8A93E")  # Accent Amber / rekordbox / Logo bar 1
ROSE = HexColor("#D85C74")  # Accent Rose / focus / Logo bar 2
ORCHID = HexColor("#C47AAC")  # Logo bar 3 (supplementary)
INDIGO = HexColor("#6656B2")  # Accent Indigo / gradient end / Logo bar 4
BG_BASE = HexColor("#07070d")
BG_SURF = HexColor("#0a0a14")
BORDER = HexColor("#1c1c28")
TEXT1 = HexColor("#ebebeb")
TEXT2 = HexColor("#999999")
TEXT3 = HexColor("#666666")

# v1.1: source colors are unified to the brand palette.
SRC_RB = HexColor("#E8A93E")  # rekordbox (Accent Amber)
SRC_SR = HexColor("#00D4FF")  # Serato (Accent Cyan — new in v1.1)
SRC_BOTH = HexColor("#28C840")  # Both (Accent Green, reused from status)
SRC_NEUTRAL = HexColor("#666666")  # iTunes / demo / synthetic

# Status retains v1.0 values.
STATUS_OK = HexColor("#28C840")
STATUS_ERR = HexColor("#ef4444")

W, H = letter  # 612 x 792


# ── Color swatch flowable ────────────────────────────────────────────
class ColorSwatch(Flowable):
    def __init__(self, color: Color, size: int = 18) -> None:
        Flowable.__init__(self)
        self.color = color
        self.width = size
        self.height = size

    def draw(self) -> None:
        self.canv.setFillColor(self.color)
        self.canv.roundRect(0, 0, self.width, self.height, 3, fill=1, stroke=0)


class WaveformLogo(Flowable):
    """The 4-bar waveform logo. Heights 75/44/100/63 of tallest, 1.69:1 width-to-gap."""

    def __init__(self, scale: float = 3.0) -> None:
        Flowable.__init__(self)
        self.scale = scale
        self.width = 24 * scale
        self.height = 24 * scale

    def draw(self) -> None:
        s = self.scale
        bars = [
            (2, 5.6, 3.5, 12.8, AMBER),
            (7.5, 8.3, 3.5, 7.5, ROSE),
            (13, 3.5, 3.5, 17, ORCHID),
            (18.5, 6.7, 3.5, 10.7, INDIGO),
        ]
        for x, y, w, h, color in bars:
            self.canv.setFillColor(color)
            # PDF origin is bottom-left → flip y
            self.canv.roundRect(
                x * s, (24 - y - h) * s, w * s, h * s, 1.7 * s, fill=1, stroke=0
            )


class ScoreRingPreview(Flowable):
    """A simplified score-ring preview for the signature-elements page.

    The real surface is a 240px conic gradient with halo bloom + radial
    backdrop. PDF can't render conic gradients, so this approximates with
    a stepped arc — the document remains the spec, this is the picture.
    """

    def __init__(self, diameter: int = 220) -> None:
        Flowable.__init__(self)
        self.width = diameter
        self.height = diameter
        self.diameter = diameter

    def draw(self) -> None:
        d = self.diameter
        cx, cy = d / 2, d / 2
        # Outer halo bloom (very soft pink)
        self.canv.setFillColor(Color(216 / 255, 92 / 255, 116 / 255, alpha=0.10))
        self.canv.circle(cx, cy, d / 2, fill=1, stroke=0)
        # Conic-gradient seam approximated as 60 wedges
        steps = 60
        for i in range(steps):
            frac = i / steps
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
            self.canv.setFillColor(Color(r, g, b))
            start = i * (360 / steps) - 90
            end = (i + 1) * (360 / steps) - 90
            p = self.canv.beginPath()
            p.moveTo(cx, cy)
            p.arc(
                cx - d / 2 + 6,
                cy - d / 2 + 6,
                cx + d / 2 - 6,
                cy + d / 2 - 6,
                start,
                end - start,
            )
            p.lineTo(cx, cy)
            p.close()
            self.canv.drawPath(p, fill=1, stroke=0)
        # Inner radial backdrop (dark)
        self.canv.setFillColor(BG_BASE)
        self.canv.circle(cx, cy, d / 2 - 26, fill=1, stroke=0)
        # Display number (76px scale token)
        self.canv.setFillColor(TEXT1)
        self.canv.setFont("Helvetica-Bold", 56)
        self.canv.drawCentredString(cx, cy - 18, "92")


# ── Page chrome ──────────────────────────────────────────────────────
def dark_bg(canvas, doc) -> None:
    canvas.saveState()
    canvas.setFillColor(BG_BASE)
    canvas.rect(0, 0, W, H, fill=1, stroke=0)
    canvas.setFillColor(TEXT3)
    canvas.setFont("Helvetica", 8)
    canvas.drawCentredString(W / 2, 24, "Cadence Brand Guide v1.1")
    canvas.restoreState()


# ── Styles ───────────────────────────────────────────────────────────
styles = getSampleStyleSheet()

s_title = ParagraphStyle(
    "BrandTitle",
    parent=styles["Title"],
    fontSize=42,
    leading=48,
    textColor=TEXT1,
    alignment=TA_CENTER,
    spaceAfter=8,
    fontName="Helvetica-Bold",
)
s_subtitle = ParagraphStyle(
    "BrandSubtitle",
    parent=styles["Normal"],
    fontSize=16,
    leading=22,
    textColor=TEXT2,
    alignment=TA_CENTER,
    spaceAfter=4,
)
s_subhead = ParagraphStyle(
    "BrandSubhead",
    parent=styles["Normal"],
    fontSize=11,
    leading=16,
    textColor=TEXT3,
    alignment=TA_CENTER,
    spaceAfter=4,
    fontName="Helvetica-Oblique",
)
s_version = ParagraphStyle(
    "Version",
    parent=styles["Normal"],
    fontSize=11,
    textColor=TEXT3,
    alignment=TA_CENTER,
    spaceBefore=40,
)
s_h1 = ParagraphStyle(
    "H1",
    parent=styles["Heading1"],
    fontSize=28,
    leading=34,
    textColor=TEXT1,
    fontName="Helvetica-Bold",
    spaceBefore=0,
    spaceAfter=16,
)
s_h2 = ParagraphStyle(
    "H2",
    parent=styles["Heading2"],
    fontSize=18,
    leading=24,
    textColor=AMBER,
    fontName="Helvetica-Bold",
    spaceBefore=20,
    spaceAfter=10,
)
s_body = ParagraphStyle(
    "Body",
    parent=styles["Normal"],
    fontSize=11,
    leading=17,
    textColor=TEXT2,
    fontName="Helvetica",
    spaceAfter=8,
)
s_body_bright = ParagraphStyle("BodyBright", parent=s_body, textColor=TEXT1)
s_bullet = ParagraphStyle(
    "Bullet",
    parent=s_body,
    leftIndent=16,
    bulletIndent=4,
    bulletFontSize=11,
    bulletColor=ROSE,
)
s_caption = ParagraphStyle(
    "Caption", parent=s_body, fontSize=9, leading=13, textColor=TEXT3
)
s_code = ParagraphStyle(
    "Code",
    parent=s_body,
    fontSize=10,
    leading=15,
    textColor=AMBER,
    fontName="Courier",
    leftIndent=12,
    backColor=HexColor("#0f0f18"),
    borderPadding=8,
    spaceAfter=12,
)
s_callout = ParagraphStyle(
    "Callout",
    parent=s_body,
    fontSize=10,
    leading=15,
    textColor=ROSE,
    leftIndent=10,
    borderPadding=8,
    spaceBefore=4,
    spaceAfter=12,
    backColor=HexColor("#15101a"),
)


# ── Helpers ──────────────────────────────────────────────────────────
def dark_table_style(has_header: bool = True) -> TableStyle:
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


def swatch_cell(color: Color) -> Drawing:
    d = Drawing(18, 18)
    d.add(Rect(0, 0, 18, 18, fillColor=color, strokeColor=None))
    return d


# ── Build document ───────────────────────────────────────────────────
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

# ════════════════════════════════════════════════════════════════════
# PAGE 1 — Cover
# ════════════════════════════════════════════════════════════════════
story.append(Spacer(1, 2.0 * inch))
story.append(WaveformLogo(scale=5.0))
story.append(Spacer(1, 24))
story.append(Paragraph("Cadence", s_title))
story.append(Paragraph("Your DJ library, perfected.", s_subtitle))
story.append(Spacer(1, 6))
story.append(
    Paragraph(
        "Brand DNA + native macOS app + web/email surfaces.",
        s_subhead,
    )
)
story.append(Paragraph("Brand Guidelines v1.1 — April 2026", s_version))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 2 — Brand Overview
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Brand Overview", s_h1))
story.append(
    Paragraph(
        "<b>Cadence</b> is a native macOS DJ library manager built safety-first. "
        "The brand identity reflects precision, warmth, and a dark premium aesthetic "
        "tuned for professional DJs — calm enough to trust, beautiful enough to desire.",
        s_body,
    )
)
story.append(Spacer(1, 8))
story.append(Paragraph("Tagline", s_h2))
story.append(Paragraph("Your DJ library, perfected.", s_body_bright))
story.append(
    Paragraph(
        "Used in marketing surfaces and the Setup Assistant first frame (T10) "
        "only. The daily home view uses state-of-library reporting voice "
        "(<i>Pristine.</i> / <i>Solid.</i> / <i>Has work.</i> / "
        "<i>Needs attention.</i> / <i>Significant issues.</i>) — italic, "
        "brand-gradient text-clip, period-stamped — never the marketing tagline.",
        s_caption,
    )
)
story.append(Spacer(1, 12))
story.append(Paragraph("Brand Pillars", s_h2))
for t in [
    "Precise — every value comes from a token, never a guess",
    "Calm — restraint over decoration; motion answers state, never decorates",
    "Native — Apple's chassis where Apple is better than ours",
    "Trustworthy — receipts, snapshots, undo before destructive action",
]:
    story.append(Paragraph(t, s_bullet, bulletText="–"))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 3 — Editorial Voice (NEW in v1.1)
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Editorial Voice", s_h1))
story.append(
    Paragraph(
        "Cadence speaks like a confident colleague — <b>specific</b>, "
        "<b>calm</b>, never apologetic. Sentence fragments are okay "
        "(<i>Backup current.</i>, <i>12 to review.</i>). Period-stamped "
        "declarations are okay when they're true (<i>Solid.</i>). "
        "Em-dashes for inline asides; never colons for &ldquo;labels:&rdquo; "
        "— labels are type-styled, not punctuation-styled.",
        s_body,
    )
)
story.append(Spacer(1, 8))
story.append(Paragraph("Surface-by-surface voice", s_h2))
voice_data = [
    ["Surface", "Voice"],
    [
        "Marketing site, social",
        "Marketing tagline at full editorial scale.",
    ],
    [
        "Setup Assistant (T10), first frame",
        "Marketing tagline + count-up demonstrating competence.",
    ],
    [
        "Library Command Center (daily home)",
        "State-of-library reporting. Headline = action-needed copy. "
        "Status = pill-sized state-headline.",
    ],
    [
        "Action Preview",
        "Issue → Recommendation → Diff → Undo guarantee. "
        "Never &ldquo;are you sure?&rdquo;",
    ],
    [
        "Errors",
        "Designed DisplayError copy with title / message / recovery. "
        "Never raw technical strings.",
    ],
]
t = Table(voice_data, colWidths=[160, 280])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))
story.append(Paragraph("State-headline vocabulary", s_h2))
story.append(
    Paragraph(
        "Adaptive to Library Health score. Italic, brand-gradient text-clip, "
        "period-stamped, sized as a status pill (not hero).",
        s_body,
    )
)
state_data = [
    ["Score", "Headline"],
    ["90+", "Pristine."],
    ["75–89", "Solid."],
    ["60–74", "Has work."],
    ["40–59", "Needs attention."],
    ["<40", "Significant issues."],
]
t = Table(state_data, colWidths=[100, 340])
t.setStyle(dark_table_style())
story.append(t)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 4 — Logo
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Logo", s_h1))
story.append(
    Paragraph(
        "The Cadence logo is a <b>waveform mark</b> — four rounded vertical bars "
        "of varying heights, each in a distinct brand color.",
        s_body,
    )
)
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

story.append(
    Paragraph(
        "<b>Bar proportions:</b> Heights are 75%, 44%, 100%, 63% of tallest bar. "
        "Width-to-gap ratio 1.69:1.",
        s_body,
    )
)
story.append(
    Paragraph(
        "<b>Wordmark:</b> &ldquo;Cadence&rdquo; in <b>Geist Sans Bold (700)</b> "
        "with the brand gradient applied via text-clip.",
        s_body,
    )
)
story.append(Spacer(1, 8))
# Bind variants + don'ts together so neither widows onto a new page.
variants_and_donts: list = [Paragraph("Logo Variants", s_h2)]
for v in [
    "<b>Icon only</b> — Waveform bars on dark background (app icon, favicon)",
    "<b>Wordmark</b> — Gradient text only (nav, emails, small UI)",
    "<b>Lockup</b> — Icon + wordmark side by side (marketing, print)",
]:
    variants_and_donts.append(Paragraph(v, s_bullet, bulletText="–"))
variants_and_donts.append(Spacer(1, 12))
variants_and_donts.append(Paragraph("Logo Don'ts", s_h2))
for d in [
    "Do not rotate or skew the logo",
    "Do not change individual bar colors",
    "Do not use on light backgrounds without a dark container",
    "Do not add drop shadows or effects",
]:
    variants_and_donts.append(Paragraph(d, s_bullet, bulletText="✕"))
story.append(KeepTogether(variants_and_donts))
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 5 — Color Palette
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Color Palette", s_h1))

story.append(Paragraph("Primary Brand Colors", s_h2))
color_data = [
    ["", "Name", "Hex", "Usage"],
    [swatch_cell(AMBER), "Accent Amber", "#E8A93E", "Primary accent, CTAs, highlights"],
    [
        swatch_cell(ROSE),
        "Accent Rose",
        "#D85C74",
        "Focus rings, selection, secondary accent",
    ],
    [
        swatch_cell(INDIGO),
        "Accent Indigo",
        "#6656B2",
        "Tertiary accent, gradient end",
    ],
    [swatch_cell(ORCHID), "Accent Orchid", "#C47AAC", "Logo bar 3, supplementary"],
]
t = Table(color_data, colWidths=[30, 110, 80, 220])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

# Gradient strip — built once, then bundled with its heading + captions
# in a KeepTogether so the block never breaks across a page (avoids
# orphaned-word breaks observed with v1.0's flat append pattern).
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
    grad.add(
        Rect(
            i * (440 / steps),
            0,
            (440 / steps) + 1,
            28,
            fillColor=Color(r, g, b),
            strokeColor=None,
        )
    )

story.append(
    KeepTogether(
        [
            Paragraph("Brand Gradient", s_h2),
            Paragraph(
                "135 degrees: <font color='#E8A93E'>#E8A93E</font> 0% → "
                "<font color='#D85C74'>#D85C74</font> 48% → "
                "<font color='#6656B2'>#6656B2</font> 100%",
                s_body_bright,
            ),
            Paragraph(
                "Used on: logo wordmark, primary CTA, score-ring conic seam, hero "
                "italic accent, gradient hairline above sheets, deck waveform fill. "
                "<b>Never on body text. Never as a section background fill</b> "
                "(radials are fine; gradient fills are not).",
                s_body,
            ),
            grad,
            Spacer(1, 16),
        ]
    )
)

bg_data = [
    ["", "Name", "Value", "Usage"],
    [swatch_cell(BG_BASE), "Base", "#07070d", "Page / window background"],
    [swatch_cell(BG_SURF), "Surface", "rgba(10,10,20,0.95)", "Cards, panels"],
    [
        swatch_cell(HexColor("#0b0b0e")),
        "Glass",
        "rgba(255,255,255,0.03)",
        "Web/email overlays only",
    ],
    [
        swatch_cell(HexColor("#111116")),
        "Glass Hover",
        "rgba(255,255,255,0.06)",
        "Web/email hover only",
    ],
]
bg_table = Table(bg_data, colWidths=[30, 90, 150, 170])
bg_table.setStyle(dark_table_style())
# Bind the heading + table + caption together so the caption never
# widows onto the next page mid-word ("...saturated / gradient.").
story.append(
    KeepTogether(
        [
            Paragraph("Background Colors", s_h2),
            bg_table,
            Paragraph(
                "Glass / Glass Hover apply to <b>web and email surfaces only</b>. "
                "The native macOS app uses real materials (NSVisualEffectView "
                "vibrancy where it serves; flat tints where it does not) — never a "
                "backdrop-filter blur on a saturated gradient.",
                s_caption,
            ),
        ]
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 6 — Color Palette (cont.) — Sources, Status, Borders, Text
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Color Palette (cont.)", s_h1))

story.append(Paragraph("Source Identity Colors", s_h2))
src_data = [
    ["", "Source", "Token", "Hex"],
    [swatch_cell(SRC_RB), "rekordbox", "--accent-orange", "#E8A93E"],
    [swatch_cell(SRC_SR), "Serato", "--accent-cyan", "#00D4FF"],
    [swatch_cell(SRC_BOTH), "Both sources", "--accent-green", "#28C840"],
    [swatch_cell(SRC_NEUTRAL), "iTunes / Music.app", "(secondary gray)", "—"],
    [swatch_cell(SRC_NEUTRAL), "Demo / synthetic", "(secondary gray)", "—"],
]
t = Table(src_data, colWidths=[30, 140, 140, 130])
t.setStyle(dark_table_style())
story.append(t)
story.append(
    Paragraph(
        "<b>Source colors are used only for source identity. Never decorative.</b> "
        "Amber anywhere else reads as &ldquo;rekordbox-related&rdquo; and confuses "
        "the model. Use brand pink, purple, or neutral grays for non-source "
        "semantic uses.",
        s_callout,
    )
)
story.append(Spacer(1, 6))

story.append(Paragraph("Status Colors", s_h2))
stat_data = [
    ["", "Name", "Hex", "Usage"],
    [
        swatch_cell(STATUS_OK),
        "Success",
        "#28C840",
        "Confirms a positive outcome",
    ],
    [
        swatch_cell(STATUS_ERR),
        "Error",
        "#ef4444",
        "Reserved for irreversible-without-undo states only",
    ],
]
t = Table(stat_data, colWidths=[30, 110, 100, 200])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Text Opacity Ladder", s_h2))
txt_data = [
    ["Tier", "Value", "Usage"],
    ["Text 1", "rgba(255,255,255,0.92)", "Headings, primary text"],
    ["Text 2", "rgba(255,255,255,0.60)", "Body, descriptions"],
    ["Text 3", "rgba(255,255,255,0.40)", "Captions, muted labels"],
    ["Text 4", "rgba(255,255,255,0.25)", "Disabled, placeholder"],
]
t = Table(txt_data, colWidths=[80, 170, 190])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 10))

story.append(Paragraph("Borders & Focus", s_h2))
bdr_data = [
    ["Name", "Value"],
    ["Border Glass", "rgba(255,255,255,0.07)"],
    ["Border Strong", "rgba(255,255,255,0.12)"],
    ["Focus Ring", "2px solid #D85C74, 2px offset"],
    ["Selection (web)", "rgba(216, 92, 116, 0.34) / foreground #fff"],
]
t = Table(bdr_data, colWidths=[140, 300])
t.setStyle(dark_table_style())
story.append(t)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 7 — Typography
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Typography", s_h1))

story.append(Paragraph("Display: Geist Sans", s_h2))
story.append(
    Paragraph(
        "Free from Vercel. Neo-grotesque, neutral proportions in the SF Pro "
        "Display family but distinct enough not to feel like a system-font copy. "
        "Used for headlines, eyebrows, modes, buttons, the brand wordmark, and "
        "score numbers.",
        s_body,
    )
)
story.append(Spacer(1, 8))
geist_data = [
    ["Style", "Weight", "Usage"],
    ["ExtraBold", "800", "Hero headlines"],
    ["Bold", "700", "Section headings, logo wordmark"],
    ["SemiBold", "600", "Subheadings, italic gradient accent, buttons"],
    ["Medium", "500", "Display hero (64px / lh 1.12 / tracking -0.025em)"],
    ["Regular", "400", "Body emphasis"],
]
t = Table(geist_data, colWidths=[120, 80, 240])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 12))

story.append(Paragraph("Mono: Geist Mono", s_h2))
story.append(
    Paragraph(
        "Used for <b>tabular numerics</b> — BPM, key, plays counts, hero stats, "
        "time displays, file paths. Always paired with <code>tabular-nums</code> "
        "so columns align cleanly. <b>SF Mono is not the Cadence monospace</b> "
        "(v1.0 drift corrected).",
        s_body,
    )
)
story.append(Spacer(1, 12))

story.append(Paragraph("Body: SF Pro system stack", s_h2))
story.append(
    Paragraph(
        "<code>-apple-system, BlinkMacSystemFont, &quot;SF Pro Text&quot;</code>. "
        "Native macOS legibility for paragraph copy. Body never gets the brand "
        "gradient.",
        s_body,
    )
)
story.append(Spacer(1, 12))

story.append(Paragraph("Number Scale", s_h2))
story.append(
    Paragraph(
        "<b>12 / 13 / 14 / 16 / 18 / 20 / 24 / 32 / 40 / 64 / 76 px.</b> "
        "76px is the score-ring display number. <b>12px is the floor</b> — never "
        "sub-12 outside explicitly classified compact pro affordances.",
        s_body,
    )
)
story.append(Spacer(1, 12))

story.append(
    KeepTogether(
        [
            Paragraph("Italic Gradient Accent", s_h2),
            Paragraph(
                "Weight 600, gradient via <code>-webkit-background-clip: text</code>. "
                "Reserve for <b>one word per hero treatment</b> — overuse kills the effect.",
                s_body,
            ),
        ]
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 8 — Motion (NEW in v1.1)
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Motion", s_h1))
story.append(
    Paragraph(
        "Motion answers state questions; it never decorates. Every animation "
        "has a reduce-motion path that degrades to <b>instant state change</b> "
        "— never to &ldquo;slower&rdquo; or &ldquo;subtle.&rdquo; Information "
        "must still land.",
        s_body,
    )
)

story.append(Paragraph("Curves", s_h2))
curve_data = [
    ["Name", "Bézier", "Usage"],
    ["Entry (expo-out)", "cubic-bezier(0.16, 1, 0.3, 1)", "Hover lifts, fade-ins, slide-up sheets"],
    ["Sheet morph (expo-in-out)", "cubic-bezier(0.87, 0, 0.13, 1)", "Page transitions, sheet morph"],
]
t = Table(curve_data, colWidths=[150, 170, 130])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 10))

story.append(Paragraph("Standard Durations", s_h2))
dur_data = [
    ["Duration", "Use"],
    ["180 ms", "Hover state changes"],
    ["240 ms", "Entry / fade-in / slide-up"],
    ["300 ms", "Sheet morph / page transition"],
    ["2.4 s", "glowPulse — gradient-dot heartbeat, brand pulse on first reveal"],
    ["~30 s / cycle", "Score-ring idle rotation (conic seam)"],
]
t = Table(dur_data, colWidths=[110, 330])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 10))

story.append(Paragraph("Named Keyframe Vocabulary", s_h2))
for v in [
    "<b>fadeSlideUp</b> — entry for cards, sheets, sub-views",
    "<b>fadeIn</b> — content reveals where slide is wrong",
    "<b>panelEnter</b> — inspector / sidebar content swaps",
    "<b>glowPulse</b> — 2.4s heartbeat on live-state indicators",
]:
    story.append(Paragraph(v, s_bullet, bulletText="–"))
story.append(Spacer(1, 8))
story.append(
    Paragraph(
        "<b>Reduce-motion contract:</b> every animation site checks the system "
        "preference and degrades to instant. Audited at every surface, not "
        "centralized — local responsibility.",
        s_callout,
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 9 — Signature Element: Score Ring (NEW in v1.1)
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Signature: Library Health Score Ring", s_h1))
story.append(
    Paragraph(
        "The most identifiable Cadence visual. Anchors the Library Command "
        "Center home view. The ring is a brand surface — its color is product, "
        "not chrome.",
        s_body,
    )
)
story.append(Spacer(1, 12))
story.append(ScoreRingPreview(diameter=200))
story.append(Spacer(1, 12))
story.append(
    Paragraph(
        "<i>(Approximation — PDF cannot render conic gradients. Real surface: "
        "240px conic with halo bloom + radial backdrop + gradient display number.)</i>",
        s_caption,
    )
)
story.append(Paragraph("Anatomy", s_h2))
for item in [
    "<b>240px conic gradient</b> — brand gradient as the ring's seam",
    "<b>Outer halo bloom</b> — soft pink, low alpha, suggests live state",
    "<b>Inner radial backdrop</b> — dark base, gives the ring depth",
    "<b>Display number</b> — 76px, white-to-translucent vertical gradient",
    "<b>Idle rotation</b> — conic seam slow-rotates ~30s/cycle (heartbeat)",
]:
    story.append(Paragraph(item, s_bullet, bulletText="–"))
story.append(Spacer(1, 8))
story.append(
    Paragraph(
        "Below the ring sits the <b>state headline</b> — italic, brand-gradient "
        "text-clip, period-stamped. <i>Pristine.</i> at 90+; <i>Solid.</i> at "
        "75–89; and so on.",
        s_body,
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 10 — Atmospheric Backdrop (NEW in v1.1)
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Atmospheric Backdrop", s_h1))
story.append(
    Paragraph(
        "Multi-layer radial gradients pulled from the brand palette, plus "
        "subtle SVG turbulence film grain — gives dark surfaces physical "
        "quality, not flat digital. <b>Marketing and hero surfaces only.</b> "
        "Native app chrome uses real macOS materials, not radials.",
        s_body,
    )
)
story.append(Spacer(1, 8))
story.append(Paragraph("Radial Layer Stack", s_h2))
back_data = [
    ["Layer", "Position", "Color", "Alpha"],
    ["Top-left", "TL", "Amber #E8A93E", "low"],
    ["Top-right", "TR", "Pink #D85C74", "low"],
    ["Bottom-center", "BC", "Purple #6656B2", "moderate"],
    ["Right-side", "RS", "Purple #6656B2", "low"],
]
t = Table(back_data, colWidths=[110, 80, 150, 100])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 8))
story.append(Paragraph("Film Grain", s_h2))
story.append(
    Paragraph(
        "SVG turbulence noise, ~5% opacity, <code>mix-blend-mode: overlay</code>. "
        "Subtle enough to read as texture, never as noise. Disable on print "
        "and on small surfaces (mobile email).",
        s_body,
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 11 — UI Components (split: Native vs. Web/Email)
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("UI Components", s_h1))

story.append(Paragraph("Glass Panel — web/email surfaces only", s_h2))
story.append(
    Paragraph(
        "On the marketing site and in transactional emails, panels follow the "
        "dark-glass recipe below. The native macOS app does <b>not</b> use this "
        "recipe — it uses real materials (see below).",
        s_body,
    )
)
story.append(
    Paragraph(
        "background: rgba(10, 10, 20, 0.95)<br/>"
        "border: 1px solid rgba(255, 255, 255, 0.12)<br/>"
        "border-radius: 16px<br/>"
        "<font color='#666666'>backdrop-filter: blur(40px) — web only; native uses NSVisualEffectView</font>",
        s_code,
    )
)
story.append(
    Paragraph(
        "<b>Native macOS app:</b> NSVisualEffectView vibrancy where it serves "
        "the content (sidebars, sheets, popovers); flat tints where vibrancy "
        "hurts legibility (track tables, deck strip, dense surfaces). "
        "<b>No fake glassmorphism</b> — backdrop-filter blur layered over a "
        "saturated gradient is the web pattern Cadence rejects.",
        s_callout,
    )
)

story.append(Paragraph("Buttons", s_h2))
story.append(Paragraph("Web / email surfaces", s_body_bright))
btn_web = [
    ["Variant", "Style"],
    [
        "Primary (web)",
        "Brand gradient bg, white text, pill (999px radius), "
        "hover = 1px translateY lift + intensified pink halo",
    ],
    [
        "Secondary (web)",
        "Transparent + glass border, white text, pill (999px radius)",
    ],
]
t = Table(btn_web, colWidths=[110, 330])
t.setStyle(dark_table_style())
story.append(t)
story.append(Spacer(1, 8))
story.append(Paragraph("Native macOS app", s_body_bright))
btn_native = [
    ["Variant", "Style"],
    [
        "Primary (native)",
        "Standard macOS rounded-rect, native button shape (.borderedProminent), "
        "no pill",
    ],
    [
        "Secondary (native)",
        "Standard macOS rounded-rect, native button shape (.bordered)",
    ],
    [
        "Iconography",
        "SF Symbols only — never lucide / feather / heroicons / emoji",
    ],
]
t = Table(btn_native, colWidths=[120, 320])
t.setStyle(dark_table_style())
story.append(t)
story.append(
    Paragraph(
        "<b>Anti-drift:</b> 999px pill radius is a SaaS / web convention and is "
        "<b>forbidden in the native app</b>. Mixed icon systems (lucide / feather "
        "/ heroicons / emoji) are <b>forbidden</b> in the native app.",
        s_callout,
    )
)

story.append(
    KeepTogether(
        [
            Paragraph("Focus & Selection", s_h2),
            Paragraph(
                "<b>Focus ring:</b> 2px solid #D85C74, 2px offset (web) / native focus "
                "ring honored (app)<br/>"
                "<b>Selection (web):</b> rgba(216, 92, 116, 0.34) background, white text",
                s_body,
            ),
        ]
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 12 — Email & Social
# ════════════════════════════════════════════════════════════════════
story.append(Paragraph("Email Design", s_h1))
story.append(
    Paragraph(
        "Emails follow the same dark-glass aesthetic as the marketing site. "
        "Email is a web surface — the recipe below is fully valid; it does "
        "<b>not</b> apply to the native app.",
        s_body,
    )
)
for item in [
    "<b>Background:</b> #07070d",
    "<b>Card:</b> #0a0a14 with 1px #1c1c28 border, 16px radius",
    "<b>Font:</b> Geist Sans with system fallbacks (web-safe stack)",
    "<b>Mono (BPM, time, paths):</b> Geist Mono with tabular-nums",
    "<b>Logo:</b> Gradient text wordmark, centered at top",
    "<b>CTA button:</b> Brand gradient, white text, pill (web convention)",
    "<b>Footer:</b> Muted divider + tagline in Text 3 color",
]:
    story.append(Paragraph(item, s_bullet, bulletText="–"))

story.append(Spacer(1, 20))
story.append(Paragraph("Social Media", s_h1))
story.append(Paragraph("Profile Picture", s_h2))
story.append(
    Paragraph("Waveform logo icon on dark circular background.", s_body)
)
story.append(Paragraph("Post Style", s_h2))
for item in [
    "Dark backgrounds (#07070d or #0a0a14)",
    "Brand gradient accents",
    "Geist Sans typography (display) + Geist Mono (numerics)",
    "Minimal, clean layouts with ample whitespace",
]:
    story.append(Paragraph(item, s_bullet, bulletText="–"))

story.append(Spacer(1, 8))
story.append(Paragraph("Handles", s_h2))
story.append(
    Paragraph(
        "<b>Website:</b> cadencedj.com<br/>"
        "<b>Instagram:</b> @CadenceDJApp<br/>"
        "<b>X / Twitter:</b> @CadenceDJApp<br/>"
        "<b>TikTok:</b> @CadenceDJ",
        s_body,
    )
)
story.append(PageBreak())

# ════════════════════════════════════════════════════════════════════
# PAGE 13 — Quick Reference
# ════════════════════════════════════════════════════════════════════
story.append(Spacer(1, 0.4 * inch))
story.append(Paragraph("Quick Reference", s_h1))
story.append(Spacer(1, 14))

ref_data = [
    ["Property", "Value"],
    ["Brand Gradient", "135deg: #E8A93E → #D85C74 → #6656B2"],
    ["Primary Colors", "Amber #E8A93E · Rose #D85C74 · Indigo #6656B2"],
    ["Logo Bar 3", "Orchid #C47AAC"],
    ["Background (Base)", "#07070d"],
    ["Background (Surface)", "rgba(10,10,20,0.95) / #0a0a14"],
    ["Display Font", "Geist Sans (400–800)"],
    ["Mono Font", "Geist Mono (tabular-nums for BPM, key, time, paths)"],
    ["Body Font", "SF Pro system stack"],
    ["Number Scale", "12 / 13 / 14 / 16 / 18 / 20 / 24 / 32 / 40 / 64 / 76 px"],
    ["Native Button Radius", "Standard macOS rounded-rect (no pill)"],
    ["Web/Email Button Radius", "999px pill (web convention)"],
    ["Iconography (native app)", "SF Symbols only"],
    ["Focus Ring", "2px solid #D85C74, 2px offset"],
    ["rekordbox", "#E8A93E (Accent Amber)"],
    ["Serato", "#00D4FF (Accent Cyan)"],
    ["Both sources", "#28C840 (Accent Green)"],
    ["iTunes / demo", "secondary gray (no source-decorative use)"],
    ["Status Success", "#28C840"],
    ["Status Error", "#ef4444 (irreversible-without-undo only)"],
    ["Motion — Entry curve", "cubic-bezier(0.16, 1, 0.3, 1) @ 240ms"],
    ["Motion — Sheet curve", "cubic-bezier(0.87, 0, 0.13, 1) @ 300ms"],
    ["Motion — Hover", "180ms"],
    ["Motion — glowPulse", "2.4s ease-out heartbeat"],
    ["Motion — Score-ring idle", "~30s / cycle"],
    ["Marketing Tagline", "Your DJ library, perfected. (marketing + Setup only)"],
    ["Daily Voice", "State-of-library reporting (Pristine. / Solid. / …)"],
    ["Website", "cadencedj.com"],
    ["Instagram / X", "@CadenceDJApp"],
    ["TikTok", "@CadenceDJ"],
]
t = Table(ref_data, colWidths=[170, 280])
t.setStyle(dark_table_style())
story.append(t)

story.append(Spacer(1, 0.4 * inch))
story.append(
    Paragraph(
        "© 2026 Cadence. All rights reserved.",
        ParagraphStyle(
            "Footer",
            parent=s_body,
            fontSize=10,
            textColor=TEXT3,
            alignment=TA_CENTER,
        ),
    )
)

# ── Render ───────────────────────────────────────────────────────────
doc.build(story, onFirstPage=dark_bg, onLaterPages=dark_bg)
print(f"✓ Brand guide saved to {output_path}")
