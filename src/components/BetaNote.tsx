/** BetaNote — small inline banner for beta limitation messaging. */
export default function BetaNote({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      padding: "6px 14px", margin: "0 0 2px", fontSize: 13, lineHeight: 1.4,
      color: "var(--text-3)", background: "rgba(255,255,255,0.02)",
      borderBottom: "1px solid rgba(255,255,255,0.04)",
    }}>
      {children}
    </div>
  );
}
