import { useState, useEffect, useRef } from "react";
import { API_BASE } from "../config.ts";
import { getAccessToken } from "../auth/authClient.ts";
import { useAuth } from "../auth/useAuth.ts";
import { getSystemInfo } from "../lib/systemInfo.ts";
import "./FeedbackPanel.css";

const CATEGORIES = [
  { id: "bug", label: "Bug Report", icon: "🐛", desc: "Something isn't working right" },
  { id: "feature", label: "Feature Request", icon: "💡", desc: "Something you'd love to see" },
  { id: "design", label: "Design Feedback", icon: "🎨", desc: "UI or visual improvements" },
  { id: "other", label: "Other", icon: "💬", desc: "General thoughts or questions" },
] as const;

type Category = typeof CATEGORIES[number]["id"];

interface FeedbackPanelProps {
  initialCategory?: Category;
}

export default function FeedbackPanel({ initialCategory }: FeedbackPanelProps = {}) {
  const { auth } = useAuth();
  const [category, setCategory] = useState<Category | null>(initialCategory ?? null);
  const [message, setMessage] = useState("");
  const [screenshots, setScreenshots] = useState<{ name: string; dataUrl: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCategory) setCategory(initialCategory);
  }, [initialCategory]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const userEmail = auth.status === "signedIn" ? auth.profile?.displayName : undefined;

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      if (!file.type.startsWith("image/")) return;
      if (file.size > 5 * 1024 * 1024) return; // 5MB limit
      const reader = new FileReader();
      reader.onload = () => {
        setScreenshots(prev => {
          if (prev.length >= 3) return prev; // max 3
          return [...prev, { name: file.name, dataUrl: reader.result as string }];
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
    try {
      const res = await fetch(`${API_BASE}/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          category,
          message: message.trim(),
          ...sysInfo,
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
    if (!category || !message.trim()) return;
    setSending(true);
    setResult(null);

    try {
      const outcome = await doSendFeedback();
      if (outcome.type === "ok") {
        setResult(outcome);
        setCategory(null);
        setMessage("");
        setScreenshots([]);
      } else if (outcome.text === "Please sign in to send feedback.") {
        setResult(outcome);
      } else {
        // Retry once on non-auth errors
        try {
          const retry = await doSendFeedback();
          if (retry.type === "ok") {
            setResult(retry);
            setCategory(null);
            setMessage("");
            setScreenshots([]);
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
          setCategory(null);
          setMessage("");
          setScreenshots([]);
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
  const canSubmit = !!category && !!message.trim() && !sending && message.length <= 2000 && isSignedIn;

  return (
    <div className="fb-root">
      <div className="fb-header">
        <div className="fb-header-left">
          <h1 className="fb-title">Feedback</h1>
          <p className="fb-subtitle">
            Report bugs, request features, or tell us what could look better.
          </p>
        </div>
        <div className="fb-beta-badge">Beta v{__APP_VERSION__}</div>
      </div>

      {result && (
        <div className={`fb-result ${result.type === "ok" ? "fb-result--ok" : "fb-result--err"}`}>
          {result.type === "ok" ? "✓ " : ""}{result.text}
        </div>
      )}

      <div className="fb-main">
        <div className="fb-left">
          <div className="fb-section-title">Type</div>
          <div className="fb-categories">
            {CATEGORIES.map(cat => (
              <button
                key={cat.id}
                className={`fb-cat ${category === cat.id ? "fb-cat--active" : ""}`}
                onClick={() => setCategory(cat.id)}
              >
                <span className="fb-cat-icon">{cat.icon}</span>
                <div className="fb-cat-text">
                  <span className="fb-cat-label">{cat.label}</span>
                  <span className="fb-cat-desc">{cat.desc}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="fb-right">
          <div className="fb-section-title">Details</div>
          <textarea
            className="fb-textarea"
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder={
              category === "bug"
                ? "What happened? What did you expect? Steps to reproduce..."
                : category === "feature"
                ? "Describe the feature and how it would help your workflow..."
                : category === "design"
                ? "What could look or feel better? Be specific about where..."
                : "What's on your mind?"
            }
          />

          {/* Screenshot upload area */}
          <div className="fb-screenshots">
            <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleFileSelect} style={{ display: "none" }} />
            {screenshots.map((s, i) => (
              <div key={i} className="fb-screenshot-thumb">
                <img src={s.dataUrl} alt={s.name} />
                <button className="fb-screenshot-remove" onClick={() => removeScreenshot(i)} title="Remove">×</button>
              </div>
            ))}
            {screenshots.length < 3 && (
              <button className="fb-screenshot-add" onClick={() => fileRef.current?.click()}>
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

          <div className="fb-right-bottom">
            <div className="fb-char-count">{message.length} / 2000</div>
            <div className="fb-actions">
              {userEmail && (
                <span className="fb-signed-as">
                  Sending as {userEmail}
                </span>
              )}
              {!isSignedIn && (
                <span className="fb-signed-as" style={{ color: "rgba(232,169,62,0.7)" }}>
                  Sign in to send feedback
                </span>
              )}
              <button
                className="fb-submit"
                disabled={!canSubmit}
                onClick={handleSubmit}
              >
                {sending ? "Sending..." : "Send Feedback"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="fb-reward">
        <div className="fb-reward-icon">✦</div>
        <div>
          <div className="fb-reward-title">Earn free usage time</div>
          <div className="fb-reward-desc">Every piece of feedback you send earns extra time on your plan.</div>
        </div>
      </div>
    </div>
  );
}
