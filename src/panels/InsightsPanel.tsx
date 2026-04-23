/**
 * InsightsPanel — DJ Analytics Dashboard.
 * Library stats, genre trends, BPM distribution, quality breakdown.
 */
import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { camelotColor } from "../camelot";
import "./InsightsPanel.css";
import BetaNote from "../components/BetaNote";

interface Analytics {
  trackCount: number;
  avgBpm: number;
  genres: { name: string; count: number }[];
  bpmHistogram: { bpm: number; count: number }[];
  keyDistribution: { key: number; count: number }[];
  decades: { decade: string; count: number }[];
  sources: { rekordbox: number; serato: number };
  quality: { lossless: number; high: number; low: number };
  completeness: { bpm: number; key: number; genre: number };
}

const KEY_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];

export default function InsightsPanel() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    invoke<Analytics>("compute_dj_analytics")
      .then(setData)
      .catch(e => {
        if (import.meta.env.DEV) console.error("[insights] analytics failed:", e);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="ip-root"><div className="ip-loading">Computing analytics...</div></div>;
  if (!data || data.trackCount === 0) return (
    <div className="ip-root">
      <div className="ip-empty">
        <div className="ip-empty-icon" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3v18h18" />
            <path d="M7 14l4-4 3 3 5-5" />
          </svg>
        </div>
        <div className="ip-empty-title">No library data yet</div>
        <div className="ip-empty-desc">Import your rekordbox or Serato library to see analytics.</div>
      </div>
    </div>
  );

  const maxGenre = Math.max(...data.genres.map(g => g.count), 1);
  const maxBpm = Math.max(...data.bpmHistogram.map(b => b.count), 1);
  const maxKey = Math.max(...data.keyDistribution.map(k => k.count), 1);
  const totalQuality = data.quality.lossless + data.quality.high + data.quality.low || 1;

  return (
    <div className="ip-root">
      <BetaNote>Library analytics based on your current scan. More detailed visualizations coming soon.</BetaNote>
      <div className="ip-header">
        <h1 className="ip-title">Library Insights</h1>
        <div className="ip-hero-stats">
          <div className="ip-hero-stat">
            <div className="ip-hero-num">{data.trackCount.toLocaleString()}</div>
            <div className="ip-hero-label">Tracks</div>
          </div>
          <div className="ip-hero-stat">
            <div className="ip-hero-num">{data.avgBpm}</div>
            <div className="ip-hero-label">Avg BPM</div>
          </div>
          <div className="ip-hero-stat">
            <div className="ip-hero-num">{data.genres[0]?.name || "—"}</div>
            <div className="ip-hero-label">Top Genre</div>
          </div>
          <div className="ip-hero-stat">
            <div className="ip-hero-num">{data.sources.rekordbox + data.sources.serato}</div>
            <div className="ip-hero-label">Library Tracks</div>
          </div>
        </div>
      </div>

      <div className="ip-grid">
        {/* Genre Distribution */}
        <div className="ip-card ip-card-wide">
          <div className="ip-card-title">Genre Distribution</div>
          <div className="ip-genre-bars">
            {data.genres.slice(0, 10).map(g => (
              <div key={g.name} className="ip-genre-row">
                <span className="ip-genre-name">{g.name}</span>
                <div className="ip-genre-bar-track">
                  <div className="ip-genre-bar-fill" style={{ width: `${(g.count / maxGenre) * 100}%` }} />
                </div>
                <span className="ip-genre-count">{g.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* BPM Histogram */}
        <div className="ip-card">
          <div className="ip-card-title">BPM Distribution</div>
          <div className="ip-bpm-chart">
            {data.bpmHistogram.filter(b => b.bpm >= 80 && b.bpm <= 180).map(b => (
              <div key={b.bpm} className="ip-bpm-bar-wrap" title={`${b.bpm} BPM: ${b.count} tracks`}>
                <div className="ip-bpm-bar" style={{ height: `${(b.count / maxBpm) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="ip-bpm-labels">
            <span>80</span><span>100</span><span>120</span><span>140</span><span>160</span><span>180</span>
          </div>
        </div>

        {/* Key Distribution */}
        <div className="ip-card">
          <div className="ip-card-title">Key Distribution</div>
          <div className="ip-key-wheel">
            {data.keyDistribution.map((k, i) => (
              <div key={i} className="ip-key-segment" title={`${KEY_NAMES[i]}: ${k.count} tracks`}
                style={{
                  background: camelotColor(`${i + 1}A`),
                  opacity: 0.3 + (k.count / maxKey) * 0.7,
                  flex: 1,
                  height: `${20 + (k.count / maxKey) * 40}px`,
                  borderRadius: 4,
                }}
              />
            ))}
          </div>
          <div className="ip-key-labels">
            {KEY_NAMES.map(k => <span key={k} style={{ color: camelotColor(`${k}A`), flex: 1, textAlign: "center", fontSize: 9 }}>{k}</span>)}
          </div>
        </div>

        {/* Quality Breakdown */}
        <div className="ip-card">
          <div className="ip-card-title">Audio Quality</div>
          <div className="ip-quality-bars">
            <div className="ip-quality-row">
              <span className="ip-quality-label">Lossless</span>
              <div className="ip-quality-bar-track">
                <div className="ip-quality-bar ip-quality-lossless" style={{ width: `${(data.quality.lossless / totalQuality) * 100}%` }} />
              </div>
              <span className="ip-quality-count">{data.quality.lossless}</span>
            </div>
            <div className="ip-quality-row">
              <span className="ip-quality-label">High (256+)</span>
              <div className="ip-quality-bar-track">
                <div className="ip-quality-bar ip-quality-high" style={{ width: `${(data.quality.high / totalQuality) * 100}%` }} />
              </div>
              <span className="ip-quality-count">{data.quality.high}</span>
            </div>
            <div className="ip-quality-row">
              <span className="ip-quality-label">Low (&lt;256)</span>
              <div className="ip-quality-bar-track">
                <div className="ip-quality-bar ip-quality-low" style={{ width: `${(data.quality.low / totalQuality) * 100}%` }} />
              </div>
              <span className="ip-quality-count">{data.quality.low}</span>
            </div>
          </div>
        </div>

        {/* Metadata Completeness */}
        <div className="ip-card">
          <div className="ip-card-title">Metadata Completeness</div>
          <div className="ip-completeness">
            {[
              { label: "BPM", pct: data.completeness.bpm },
              { label: "Key", pct: data.completeness.key },
              { label: "Genre", pct: data.completeness.genre },
            ].map(c => (
              <div key={c.label} className="ip-comp-row">
                <span className="ip-comp-label">{c.label}</span>
                <div className="ip-comp-bar-track">
                  <div className={`ip-comp-bar ${c.pct >= 90 ? "ip-comp-great" : c.pct >= 60 ? "ip-comp-ok" : "ip-comp-low"}`}
                    style={{ width: `${c.pct}%` }} />
                </div>
                <span className="ip-comp-pct">{c.pct}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Source Split */}
        <div className="ip-card">
          <div className="ip-card-title">Library Sources</div>
          <div className="ip-sources">
            <div className="ip-source-row">
              <span className="chip-source" data-source="rekordbox">RB</span>
              <span className="ip-source-name">rekordbox</span>
              <span className="ip-source-count">{data.sources.rekordbox.toLocaleString()}</span>
            </div>
            <div className="ip-source-row">
              <span className="chip-source" data-source="serato">SR</span>
              <span className="ip-source-name">Serato</span>
              <span className="ip-source-count">{data.sources.serato.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Decade Distribution */}
        {data.decades.length > 0 && (
          <div className="ip-card">
            <div className="ip-card-title">Decades</div>
            <div className="ip-decade-bars">
              {data.decades.map(d => {
                const maxDecade = Math.max(...data.decades.map(x => x.count), 1);
                return (
                  <div key={d.decade} className="ip-decade-row">
                    <span className="ip-decade-label">{d.decade}</span>
                    <div className="ip-decade-bar-track">
                      <div className="ip-decade-bar-fill" style={{ width: `${(d.count / maxDecade) * 100}%` }} />
                    </div>
                    <span className="ip-decade-count">{d.count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
