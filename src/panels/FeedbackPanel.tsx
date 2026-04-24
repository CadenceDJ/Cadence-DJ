import { useState, useEffect, useRef } from "react";
import { API_BASE } from "../config.ts";
import { getAccessToken } from "../auth/authClient.ts";
import { useAuth } from "../auth/useAuth.ts";
import { getSystemInfo } from "../lib/systemInfo.ts";
import "./FeedbackPanel.css";

/** Resize image to max 1920px and compress to JPEG ~0.8 quality.
 *  Returns a data URL suitable for JSON transport (typically 100-400KB). */
function compressImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 1920;
      let { width, height } = img;
      if (width > MAX || height > MAX) {
        const scale = MAX / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => resolve(dataUrl); // fallback: send original
    img.src = dataUrl;
  });
}

const CATEGORIES = [
  { id: "bug", label: "Bug", icon: "⊘" },
  { id: "feature", label: "Feature", icon: "◈" },
  { id: "design", label: "Design", icon: "◎" },
  { id: "other", label: "Other", icon: "◇" },
] as const;

type Category = typeof CATEGORIES[number]["id"];

interface FieldDef {
  key: string;
  label: string;
  placeholder: string;
  multiline?: boolean;
  rows?: number;
  optional?: boolean;
}

const FIELD_DEFS: Record<Category, FieldDef[]> = {
  bug: [
    { key: "tryingTo", label: "What were you trying to do?", placeholder: "e.g. Sync my library to Serato", multiline: true, rows: 2 },
    { key: "happened", label: "What happened instead?", placeholder: "e.g. The app froze for 30 seconds and then closed", multiline: true, rows: 3 },
    { key: "repro", label: "Any steps to reproduce?", placeholder: "e.g. 1) Open Sync  2) Pick Both Ways  3) Hit Sync", multiline: true, rows: 3, optional: true },
  ],
  feature: [
    { key: "problem", label: "What problem would this solve?", placeholder: "e.g. I can't quickly see which tracks I played at my last gig", multiline: true, rows: 2 },
    { key: "description", label: "Describe the feature", placeholder: "e.g. A 'Last played' column in the library with a date filter", multiline: true, rows: 4 },
  ],
  design: [
    { key: "screen", label: "Which screen?", placeholder: "e.g. Sync preview · Health Overview · Library deck" },
    { key: "feels", label: "What feels off?", placeholder: "e.g. The SOURCE column shows the same label on both tabs", multiline: true, rows: 4 },
  ],
  other: [
    { key: "thoughts", label: "What's on your mind?", placeholder: "Thoughts, questions, ideas — whatever.", multiline: true, rows: 6 },
  ],
};

function serializeFields(category: Category, fields: Record<string, string>): string {
  const defs = FIELD_DEFS[category];
  return defs
    .map(def => {
      const v = (fields[def.key] ?? "").trim();
      if (!v) return null;
      return `${def.label}\n${v}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

interface FeedbackPanelProps {
  initialCategory?: Category;
}

export default function FeedbackPanel({ initialCategory }: FeedbackPanelProps = {}) {
  const { auth } = useAuth();
  const [category, setCategory] = useState<Category | null>(initialCategory ?? null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [screenshots, setScreenshots] = useState<{ name: string; dataUrl: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCategory) setCategory(initialCategory);
  }, [initialCategory]);
  // Reset contextual fields when the category changes — each type has its own schema.
  useEffect(() => {
    setFields({});
  }, [category]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const userEmail = auth.status === "signedIn" ? auth.profile?.email : undefined;

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      if (!file.type.startsWith("image/")) return;
      if (file.size > 10 * 1024 * 1024) return; // 10MB raw limit (compressed later)
      const reader = new FileReader();
      reader.onload = async () => {
        const compressed = await compressImage(reader.result as string);
        setScreenshots(prev => {
          if (prev.length >= 3) return prev; // max 3
          return [...prev, { name: file.name, dataUrl: compressed }];
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = ""; // reset so same file can be re-selected
  }

  function removeScreenshot(idx: number) {
    setScreenshots(prev => prev.filter((_, i) => i !== idx));
  }

  async function doSendFeedback(): Promise<{ type: "ok" | "err"; text: string }> {
    const [token, sysInfo] = await Promise.all([
      getAccessToken(),
      getSystemInfo(),
    ]);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 30_000);
    const serialized = category ? serializeFields(category, fields) : "";
    try {
      const res = await fetch(`${API_BASE}/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          category,
          message: serialized,
          ...sysInfo,
          ...(screenshots.length > 0 ? { screenshots: screenshots.map(s => ({ name: s.name, dataUrl: s.dataUrl })) } : {}),
        }),
        signal: abort.signal,
      });
      clearTimeout(timer);

      if (res.ok) return { type: "ok", text: "Thanks! Your feedback has been sent." };
      if (res.status === 401) return { type: "err", text: "Please sign in to send feedback." };
      if (res.status === 429) return { type: "err", text: "Too many requests. Please wait a minute." };

      // Try to extract server error message
      let detail = "";
      try { const body = await res.json(); detail = body?.error ?? ""; } catch {}
      return { type: "err", text: detail || `Server error (${res.status}). Please try again.` };
    } catch (e: unknown) {
      clearTimeout(timer);
      if (e instanceof Error && e.name === "AbortError") {
        return { type: "err", text: "Request timed out. Please try again." };
      }
      throw e; // Re-throw for retry logic
    }
  }

  async function handleSubmit() {
    if (!category) return;
    const serialized = serializeFields(category, fields);
    if (!serialized.trim()) return;
    setSending(true);
    setResult(null);

    const resetForm = () => {
      setCategory(null);
      setFields({});
      setScreenshots([]);
    };

    try {
      const outcome = await doSendFeedback();
      if (outcome.type === "ok") {
        setResult(outcome);
        resetForm();
      } else if (outcome.text === "Please sign in to send feedback.") {
        setResult(outcome);
      } else {
        // Retry once on non-auth errors
        try {
          const retry = await doSendFeedback();
          if (retry.type === "ok") {
            setResult(retry);
            resetForm();
          } else {
            setResult(retry);
          }
        } catch {
          setResult(outcome);
        }
      }
    } catch (e: unknown) {
      // First attempt threw (network-level) — retry once
      try {
        const retry = await doSendFeedback();
        if (retry.type === "ok") {
          setResult(retry);
          resetForm();
        } else {
          setResult(retry);
        }
      } catch {
        const detail = e instanceof Error ? e.message : "";
        setResult({ type: "err", text: detail
          ? `Connection failed: ${detail}`
          : "Could not reach Cadence servers. Check your connection and try again." });
      }
    } finally {
      setSending(false);
    }
  }

  const isSignedIn = auth.status === "signedIn";
  const serialized = category ? serializeFields(category, fields) : "";
  const serializedLength = serialized.length;
  const requiredFilled = category
    ? FIELD_DEFS[category].every(def => def.optional || (fields[def.key] ?? "").trim().length > 0)
    : false;
  const canSubmit = !!category && requiredFilled && !sending && serializedLength <= 2000 && isSignedIn;

  return (
    <div className="fb-root">
      <div className="fb-header">
        <div className="fb-header-left">
          <h1 className="fb-title">Feedback</h1>
          <p className="fb-subtitle">
            Tell us what's breaking, missing, or off.
          </p>
        </div>
        <div className="fb-beta-badge">Beta v{__APP_VERSION__}</div>
      </div>

      {result && (
        <div className={`fb-result ${result.type === "ok" ? "fb-result--ok" : "fb-result--err"}`}>
          {result.type === "ok" ? "✓ " : ""}{result.text}
        </div>
      )}

      <div className="fb-form">
        <div className="fb-types-row" role="radiogroup" aria-label="Feedback type">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              type="button"
              role="radio"
              aria-checked={category === cat.id}
              className={`fb-type-chip${category === cat.id ? " fb-type-chip--active" : ""}`}
              onClick={() => setCategory(cat.id)}
            >
              <span className="fb-type-chip-icon" aria-hidden="true">{cat.icon}</span>
              <span className="fb-type-chip-label">{cat.label}</span>
            </button>
          ))}
        </div>

        {category && (
          <div className="fb-fields">
            {FIELD_DEFS[category].map(def => (
              <div key={def.key} className="fb-field">
                <label className="fb-field-label" htmlFor={`fb-${def.key}`}>
                  {def.label}
                  {def.optional && <span className="fb-field-label-optional"> · optional</span>}
                </label>
                {def.multiline ? (
                  <textarea
                    id={`fb-${def.key}`}
                    className="fb-field-textarea"
                    value={fields[def.key] ?? ""}
                    onChange={e => setFields(prev => ({ ...prev, [def.key]: e.target.value }))}
                    placeholder={def.placeholder}
                    rows={def.rows ?? 3}
                  />
                ) : (
                  <input
                    id={`fb-${def.key}`}
                    className="fb-field-input"
                    type="text"
                    value={fields[def.key] ?? ""}
                    onChange={e => setFields(prev => ({ ...prev, [def.key]: e.target.value }))}
                    placeholder={def.placeholder}
                  />
                )}
              </div>
            ))}

            <div className="fb-field">
              <div className="fb-field-label">
                Screenshots
                <span className="fb-field-label-optional"> · optional, max 3</span>
              </div>
              <div className="fb-screenshots">
                <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleFileSelect} style={{ display: "none" }} />
                {screenshots.map((s, i) => (
                  <div key={i} className="fb-screenshot-thumb">
                    <img src={s.dataUrl} alt={s.name} />
                    <button className="fb-screenshot-remove" onClick={() => removeScreenshot(i)} title="Remove">×</button>
                  </div>
                ))}
                {screenshots.length < 3 && (
                  <button type="button" className="fb-screenshot-add" onClick={() => fileRef.current?.click()}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                      <rect x="2" y="2" width="12" height="12" rx="2" />
                      <circle cx="5.5" cy="5.5" r="1" />
                      <path d="M14 10.5l-3-3-5 5" />
                      <path d="M8 7v0" />
                    </svg>
                    <span>{screenshots.length === 0 ? "Add screenshot" : "Add more"}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="fb-footer">
          <div className="fb-footer-left">
            {category && (
              <span className="fb-char-count">{serializedLength.toLocaleString()} / 2,000</span>
            )}
            {isSignedIn && userEmail && (
              <span className="fb-signed-as">Sending as {userEmail}</span>
            )}
            {!isSignedIn && (
              <span className="fb-signed-as fb-signed-as--warn">Sign in from the sidebar to send.</span>
            )}
          </div>
          <button
            className="fb-submit"
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            {sending ? "Sending…" : "Send Feedback"}
          </button>
        </div>

        <div className="fb-reward">
          <span className="fb-reward-icon" aria-hidden="true">✦</span>
          <span className="fb-reward-title">
            Cadence credits free usage time when your feedback becomes a fix or a feature.
          </span>
        </div>
      </div>
    </div>
  );
}
