import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";

interface Props {
  name: string;
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Panel-level error boundary. Catches React render errors in a single panel
 * and shows a recoverable error state instead of white-screening the app.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error(`[ErrorBoundary:${this.props.name}]`, error, info.componentStack);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          height: "100%", gap: 12, padding: 40, textAlign: "center",
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-1)" }}>
            Something went wrong in {this.props.name}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-3)", maxWidth: 320, lineHeight: 1.5 }}>
            {this.state.error?.message || "An unexpected error occurred."}
          </div>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{
              padding: "6px 18px", fontSize: 11, fontWeight: 600,
              color: "var(--text-1)", background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6,
              cursor: "pointer",
            }}
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
