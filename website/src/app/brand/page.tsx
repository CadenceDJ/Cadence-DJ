import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Brand — Cadence",
  description:
    "Cadence brand guidelines, logos, colors, and downloadable assets.",
  alternates: { canonical: `${siteConfig.url}/brand` },
};

/* ── Downloadable assets ─────────────────────────────── */
const DOWNLOADS = [
  { label: "Logomark (Color)", file: "/brand/cadence-logomark.svg", desc: "4-bar waveform mark, brand colors" },
  { label: "Logomark (White)", file: "/brand/cadence-logomark-white.svg", desc: "Monochrome white" },
  { label: "Logomark (Black)", file: "/brand/cadence-logomark-black.svg", desc: "Monochrome black" },
  { label: "Wordmark (Dark BG)", file: "/brand/cadence-wordmark-dark.png", desc: "Logo + gradient text, for dark backgrounds" },
  { label: "Wordmark (Light BG)", file: "/brand/cadence-wordmark-light.png", desc: "Logo + dark text, for light backgrounds" },
  { label: "Wordmark (White)", file: "/brand/cadence-wordmark-white.png", desc: "Logo + white text, for overlays" },
  { label: "Wordmark (Transparent)", file: "/brand/cadence-wordmark-transparent.png", desc: "Logo + gradient text, transparent background" },
  { label: "Wordmark (White SVG)", file: "/brand/cadence-wordmark-white.svg", desc: "SVG version, white text" },
  { label: "Icon (Rounded Dark)", file: "/brand/cadence-icon-rounded.svg", desc: "App icon, dark background" },
  { label: "Icon (Rounded White)", file: "/brand/cadence-icon-rounded-white.svg", desc: "App icon, white background" },
  { label: "Icon (Gradient)", file: "/brand/cadence-icon-gradient.svg", desc: "App icon, gradient background" },
  { label: "Favicon", file: "/brand/cadence-favicon.svg", desc: "32×32 browser favicon" },
  { label: "Brand Guide (PDF)", file: "/brand/Cadence-Brand-Guide.pdf", desc: "Full brand guidelines document" },
];

/* ── Waveform bars (matches cadence-logomark.svg exactly) */
function Bars({ w, tallest, gap }: { w: number; tallest: number; gap: number }) {
  // Ratios from SVG: Amber=274/362, Rose=158/362, Orchid=362/362, Indigo=226/362
  const bars = [
    { color: "#E8A93E", ratio: 0.757 },
    { color: "#D85C74", ratio: 0.436 },
    { color: "#C47AAC", ratio: 1.0 },
    { color: "#6656B2", ratio: 0.624 },
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", gap }}>
      {bars.map((b) => (
        <div
          key={b.color}
          style={{
            width: w,
            height: Math.round(tallest * b.ratio),
            borderRadius: 999,
            background: b.color,
          }}
        />
      ))}
    </div>
  );
}

export default function BrandPage() {
  return (
    <>
      <style>{`
        .brand-guide {
          max-width: 1080px;
          margin: 0 auto;
          padding: 0 24px;
        }
        .brand-section {
          padding: 80px 0;
          border-bottom: 1px solid #1e1e2a;
        }
        .brand-section:last-child { border-bottom: none; }
        .brand-label {
          font-size: 10px; font-weight: 700; text-transform: uppercase;
          letter-spacing: 2px; color: #D85C74; margin-bottom: 12px;
        }
        .brand-h2 {
          font-size: 28px; font-weight: 800; letter-spacing: -0.5px;
          margin-bottom: 8px; color: rgba(255,255,255,0.92);
        }
        .brand-sub {
          color: rgba(255,255,255,0.5); font-size: 16px; font-weight: 500;
          line-height: 1.55; max-width: 560px; margin-bottom: 32px;
        }
        .brand-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
        .brand-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; }
        .brand-grid-4 { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 16px; }
        .brand-card {
          background: #111118;
          border: 1px solid #1e1e2a;
          border-radius: 12px; padding: 24px;
        }
        .brand-logo-box {
          display: flex; align-items: center; justify-content: center;
          border-radius: 16px; padding: 40px;
          border: 1px solid #1e1e2a;
        }
        .brand-logo-box.dark { background: #07070d; }
        .brand-logo-box.light { background: #ffffff; }
        .brand-mono {
          font-family: 'SF Mono', ui-monospace, monospace;
          font-size: 11px; color: rgba(255,255,255,0.35);
        }
        .brand-swatch {
          border-radius: 10px; height: 72px; margin-bottom: 10px;
          border: 1px solid #1e1e2a;
        }
        .brand-rule-list { list-style: none; padding: 0; }
        .brand-rule-list li {
          padding: 4px 0; font-size: 13px;
          color: rgba(255,255,255,0.55);
        }
        .brand-do li::before { content: "✓ "; color: #28c840; }
        .brand-dont li::before { content: "✗ "; color: #ef4444; }
        .brand-gradient-text {
          background: linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .brand-spec-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .brand-spec-label {
          font-size: 10px; color: rgba(255,255,255,0.3);
          text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;
        }
        .brand-spec-value {
          font-size: 12px; color: rgba(255,255,255,0.6);
          font-family: 'SF Mono', monospace;
        }
        .brand-dl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .brand-dl-link {
          display: flex; align-items: center; gap: 14px;
          padding: 16px 20px; border-radius: 12px;
          border: 1px solid #1e1e2a;
          background: #111118;
          text-decoration: none; transition: all 0.15s;
        }
        .brand-dl-link:hover {
          border-color: #2a2a3a;
          background: #1a1a24;
        }
        .brand-dl-icon {
          width: 40px; height: 40px; border-radius: 10px;
          border: 1px solid #1e1e2a;
          background: #111118;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
        }
        @media (max-width: 768px) {
          .brand-grid-2, .brand-grid-3, .brand-grid-4, .brand-spec-grid, .brand-dl-grid {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 640px) {
          .brand-grid-4 { grid-template-columns: 1fr 1fr; }
        }
      `}</style>

      <div className="brand-guide">

        {/* ═══ COVER ══════════════════════════════════════ */}
        <div style={{ padding: "100px 0 80px", textAlign: "center", borderBottom: "1px solid #1e1e2a" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 24 }}>
            <Bars w={10} tallest={54} gap={5} />
          </div>
          <h1 className="brand-gradient-text" style={{ fontSize: 64, fontWeight: 800, letterSpacing: -2, marginBottom: 16 }}>
            Cadence
          </h1>
          <div style={{ fontSize: 13, letterSpacing: 4, textTransform: "uppercase" as const, color: "rgba(255,255,255,0.35)", fontWeight: 600, marginBottom: 48 }}>
            YOUR MUSIC. YOUR RULES.
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: "rgba(255,255,255,0.7)", marginBottom: 8 }}>
            Brand Guidelines
          </div>
          <div className="brand-mono" style={{ fontSize: 12 }}>Version 1.0 — March 2026</div>
        </div>

        {/* ═══ LOGO ═══════════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Logo</div>
          <h2 className="brand-h2">The Waveform Mark</h2>
          <p className="brand-sub">
            Four rounded bars, each carrying a brand color. The mark represents
            sound, rhythm, and the precision DJs demand.
          </p>

          <div className="brand-grid-2" style={{ marginBottom: 24 }}>
            <div className="brand-logo-box dark">
              <Bars w={14} tallest={68} gap={6} />
            </div>
            <div className="brand-logo-box light">
              <Bars w={14} tallest={68} gap={6} />
            </div>
          </div>

          <div className="brand-grid-2">
            <div className="brand-card">
              <h3 style={{ color: "#28c840", fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Do</h3>
              <ul className="brand-rule-list brand-do">
                <li>Use on dark or light backgrounds with contrast</li>
                <li>Maintain clear space equal to one bar width</li>
                <li>Use the provided SVG files</li>
              </ul>
            </div>
            <div className="brand-card">
              <h3 style={{ color: "#ef4444", fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Don&apos;t</h3>
              <ul className="brand-rule-list brand-dont">
                <li>Rotate, skew, or distort the mark</li>
                <li>Change bar colors or proportions</li>
                <li>Add shadows, outlines, or gradients</li>
                <li>Place on busy backgrounds</li>
              </ul>
            </div>
          </div>
        </div>

        {/* ═══ WORDMARK ══════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Wordmark</div>
          <h2 className="brand-h2">Logo + Type</h2>
          <p className="brand-sub">
            The full wordmark pairs the waveform mark with &quot;Cadence&quot; in Plus Jakarta Sans ExtraBold.
            The text uses the brand gradient. An animated version is available for digital contexts only.
          </p>

          <div className="brand-grid-2" style={{ marginBottom: 24 }}>
            <div className="brand-logo-box dark" style={{ flexDirection: "column", gap: 12 }}>
              <Bars w={8} tallest={40} gap={4} />
              <span className="brand-gradient-text" style={{ fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>Cadence</span>
              <span style={{ fontSize: 9, letterSpacing: 3, color: "rgba(255,255,255,0.3)", textTransform: "uppercase" as const, fontWeight: 600 }}>
                Your Music. Your Rules.
              </span>
            </div>
            <div className="brand-logo-box light" style={{ flexDirection: "column", gap: 12 }}>
              <Bars w={8} tallest={40} gap={4} />
              <span className="brand-gradient-text" style={{ fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>Cadence</span>
              <span style={{ fontSize: 9, letterSpacing: 3, color: "rgba(0,0,0,0.35)", textTransform: "uppercase" as const, fontWeight: 600 }}>
                Your Music. Your Rules.
              </span>
            </div>
          </div>

          <div className="brand-card">
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 6 }}>Minimum Size</h3>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>
              Wordmark: 120px / 30mm wide. Logomark alone: 16px / 5mm minimum.
            </p>
          </div>
        </div>

        {/* ═══ COLORS ════════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Color</div>
          <h2 className="brand-h2">Brand Palette</h2>
          <p className="brand-sub">
            Four colors form the brand gradient at 135 degrees. Each maps to one bar in the logo.
          </p>

          <div style={{ height: 48, borderRadius: 12, background: "linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2)", marginBottom: 28 }} />

          <div className="brand-grid-4" style={{ marginBottom: 40 }}>
            {[
              { name: "Amber", hex: "#E8A93E", rgb: "232, 169, 62" },
              { name: "Rose", hex: "#D85C74", rgb: "216, 92, 116" },
              { name: "Orchid", hex: "#C47AAC", rgb: "196, 122, 172" },
              { name: "Indigo", hex: "#6656B2", rgb: "102, 86, 178" },
            ].map((c) => (
              <div key={c.hex}>
                <div className="brand-swatch" style={{ background: c.hex }} />
                <div style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)" }}>{c.name}</div>
                <div className="brand-mono">{c.hex}</div>
                <div className="brand-mono">RGB {c.rgb}</div>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: 16, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 16 }}>UI Surfaces</h3>
          <div className="brand-grid-3" style={{ marginBottom: 20 }}>
            {[
              { name: "Base", value: "#07070d", bg: "#07070d" },
              { name: "Surface", value: "#0e0e16", bg: "#0e0e16" },
              { name: "Elevated", value: "#111118", bg: "#111118" },
            ].map((s) => (
              <div key={s.name}>
                <div style={{ borderRadius: 8, height: 48, marginBottom: 8, background: s.bg, border: "1px solid #1e1e2a" }} />
                <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.92)" }}>{s.name}</div>
                <div className="brand-mono">{s.value}</div>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 6 }}>Borders</h3>
          <p className="brand-mono" style={{ lineHeight: 1.8 }}>
            Default: #1e1e2a &nbsp;&nbsp; Hover: #2a2a3a
          </p>
        </div>

        {/* ═══ TYPOGRAPHY ════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Typography</div>
          <h2 className="brand-h2">Plus Jakarta Sans</h2>
          <p className="brand-sub">
            The primary typeface across all surfaces. Weights 400 to 800.
            Text hierarchy is driven by white-alpha opacity levels.
          </p>

          <div className="brand-card" style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: -1, marginBottom: 16, color: "rgba(255,255,255,0.92)" }}>
              ABCDEFGHIJKLMNOPQRSTUVWXYZ
            </div>
            <div style={{ fontSize: 24, fontWeight: 400, color: "rgba(255,255,255,0.5)", letterSpacing: -0.5 }}>
              abcdefghijklmnopqrstuvwxyz 0123456789
            </div>
          </div>

          <div className="brand-grid-2">
            <div className="brand-card">
              <h3 style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 12 }}>Weight Scale</h3>
              {[
                { label: "ExtraBold", w: 800 },
                { label: "Bold", w: 700 },
                { label: "SemiBold", w: 600 },
                { label: "Medium", w: 500 },
                { label: "Regular", w: 400 },
              ].map((wt) => (
                <div key={wt.w} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #1a1a24" }}>
                  <span style={{ fontWeight: wt.w, fontSize: 18, color: "rgba(255,255,255,0.92)" }}>{wt.label}</span>
                  <span className="brand-mono">{wt.w}</span>
                </div>
              ))}
            </div>
            <div className="brand-card">
              <h3 style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 12 }}>Text Hierarchy</h3>
              {[
                { label: "Primary", opacity: "92%", color: "rgba(255,255,255,0.92)" },
                { label: "Secondary", opacity: "60%", color: "rgba(255,255,255,0.60)" },
                { label: "Tertiary", opacity: "40%", color: "rgba(255,255,255,0.40)" },
                { label: "Muted", opacity: "25%", color: "rgba(255,255,255,0.25)" },
              ].map((t) => (
                <div key={t.label} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid #1a1a24" }}>
                  <span style={{ color: t.color, fontWeight: 600, fontSize: 14 }}>{t.label} — {t.opacity}</span>
                  <span className="brand-mono" style={{ color: t.color }}>{t.color}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ═══ GLASS + BUTTONS ═══════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">UI Components</div>
          <h2 className="brand-h2">Panels &amp; Buttons</h2>
          <p className="brand-sub">
            The signature Cadence element. Solid elevated surfaces with clean borders.
            Buttons use the full brand gradient as a pill shape.
          </p>

          <div className="brand-grid-2" style={{ marginBottom: 24 }}>
            <div style={{ borderRadius: 16, border: "1px solid #2a2a3a", background: "#111118", padding: 32, display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "rgba(255,255,255,0.92)" }}>Elevated Panel</div>
              <div className="brand-mono" style={{ lineHeight: 1.8 }}>
                background: #111118<br />
                border: 1px solid #1e1e2a<br />
                border-radius: 16px<br />
                backdrop-filter: none (solid surface)
              </div>
            </div>
            <div style={{ borderRadius: 16, border: "1px solid #2a2a3a", background: "#111118", padding: 32, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
              <div style={{ background: "linear-gradient(135deg,#E8A93E,#D85C74,#C47AAC,#6656B2)", border: "none", borderRadius: 999, padding: "14px 40px", color: "white", fontSize: 15, fontWeight: 700 }}>
                Primary Button
              </div>
              <div style={{ background: "transparent", border: "1px solid #2a2a3a", borderRadius: 999, padding: "12px 32px", color: "rgba(255,255,255,0.7)", fontSize: 14, fontWeight: 600 }}>
                Secondary Button
              </div>
            </div>
          </div>

          <h3 style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.92)", marginBottom: 12 }}>Specifications</h3>
          <div className="brand-spec-grid">
            {[
              { label: "Panel BG", value: "#111118 (--bg-elevated)" },
              { label: "Panel Border", value: "#1e1e2a (--border-default)" },
              { label: "Radius", value: "16px" },
              { label: "Hover BG", value: "#1a1a24 (--bg-hover)" },
              { label: "Button Radius", value: "999px (pill)" },
              { label: "Button BG", value: "linear-gradient(135deg, ...)" },
            ].map((s) => (
              <div key={s.label}>
                <div className="brand-spec-label">{s.label}</div>
                <div className="brand-spec-value">{s.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ═══ VOICE ═════════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Voice</div>
          <h2 className="brand-h2">Tone &amp; Language</h2>
          <p className="brand-sub">
            Cadence speaks to DJs who care about their craft. Confident but not arrogant,
            technical but approachable. Clean, direct, no fluff.
          </p>

          <div className="brand-grid-3" style={{ marginBottom: 48 }}>
            {[
              { word: "Confident", desc: "We know what we built and who it's for. No hedging." },
              { word: "Technical", desc: "DJs respect precision. Speak their language." },
              { word: "Direct", desc: "Say it once, say it clearly, move on. No fluff." },
            ].map((t) => (
              <div key={t.word} className="brand-card">
                <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8, color: "rgba(255,255,255,0.92)" }}>{t.word}</div>
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>{t.desc}</p>
              </div>
            ))}
          </div>

          <div style={{ borderTop: "1px solid #1e1e2a", paddingTop: 32 }}>
            <div className="brand-label">Contact</div>
            <h2 className="brand-h2" style={{ marginBottom: 16 }}>Get in Touch</h2>
            <div className="brand-grid-3">
              <div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>Brand inquiries</div>
                <a href={`mailto:${CONTACT_EMAIL}`} style={{ fontWeight: 600, color: "#D85C74", textDecoration: "none" }}>{CONTACT_EMAIL}</a>
              </div>
              <div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>Website</div>
                <a href={siteConfig.url} style={{ fontWeight: 600, color: "#C47AAC", textDecoration: "none" }}>cadencedj.com</a>
              </div>
              <div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>Instagram</div>
                <a href="https://www.instagram.com/cadencedjapp" target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "rgba(255,255,255,0.6)", textDecoration: "none" }}>@cadencedjapp</a>
              </div>
              <div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>TikTok</div>
                <a href="https://www.tiktok.com/@cadencedj" target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "rgba(255,255,255,0.6)", textDecoration: "none" }}>@cadencedj</a>
              </div>
              <div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>X / Twitter</div>
                <a href="https://x.com/cadencedjapp" target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "rgba(255,255,255,0.6)", textDecoration: "none" }}>@cadencedjapp</a>
              </div>
            </div>
          </div>
        </div>

        {/* ═══ DOWNLOADS ═════════════════════════════════ */}
        <div className="brand-section">
          <div className="brand-label">Assets</div>
          <h2 className="brand-h2">Downloads</h2>
          <p className="brand-sub">
            Logos and wordmarks in SVG and PNG. Right-click to save or use the download links.
          </p>

          <div className="brand-dl-grid">
            {DOWNLOADS.map((d) => (
              <a key={d.file} href={d.file} download className="brand-dl-link">
                <div className="brand-dl-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M8 2v9m0 0l-3-3m3 3l3-3M3 13h10" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.92)" }}>{d.label}</div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{d.desc}</div>
                </div>
              </a>
            ))}
          </div>
        </div>

      </div>
    </>
  );
}
