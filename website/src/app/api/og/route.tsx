import { ImageResponse } from "@vercel/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const title = searchParams.get("title") || "Cadence";
  const subtitle =
    searchParams.get("subtitle") || "Your Music Library, Perfected.";
  const type = searchParams.get("type") || "page";

  const fontSize = title.length > 60 ? 32 : title.length > 40 ? 36 : 48;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          padding: "80px",
          backgroundColor: "#07070d",
          backgroundImage:
            "radial-gradient(circle at 80% 20%, rgba(200, 100, 150, 0.08) 0%, transparent 50%), radial-gradient(circle at 20% 80%, rgba(102, 86, 178, 0.06) 0%, transparent 50%)",
        }}
      >
        {/* Brand gradient accent line at top */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "4px",
            display: "flex",
            background:
              "linear-gradient(90deg, #E8A93E, #D85C74, #C47AAC, #6656B2)",
          }}
        />

        {/* Cadence logomark + wordmark */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            marginBottom: "40px",
          }}
        >
          {/* Logomark — four gradient bars */}
          <svg
            width="32"
            height="30"
            viewBox="0 0 403 378"
            fill="none"
          >
            <rect x="8" y="52" width="75" height="274" rx="37.5" fill="#E8A93E" />
            <rect x="112" y="110" width="75" height="158" rx="37.5" fill="#D85C74" />
            <rect x="216" y="8" width="75" height="362" rx="37.5" fill="#C47AAC" />
            <rect x="320" y="76" width="75" height="226" rx="37.5" fill="#6656B2" />
          </svg>
          <div
            style={{
              fontSize: "28px",
              fontWeight: 700,
              color: "#D85C74",
              letterSpacing: "-0.02em",
              display: "flex",
            }}
          >
            Cadence
          </div>
        </div>

        {/* Type badge for guides */}
        {type === "guide" && (
          <div
            style={{
              display: "flex",
              fontSize: "13px",
              fontWeight: 600,
              color: "#C47AAC",
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              marginBottom: "16px",
            }}
          >
            Guide
          </div>
        )}

        {/* Title */}
        <div
          style={{
            fontSize: `${fontSize}px`,
            fontWeight: 700,
            color: "#ffffff",
            lineHeight: 1.2,
            maxWidth: "900px",
            letterSpacing: "-0.02em",
            display: "flex",
          }}
        >
          {title}
        </div>

        {/* Subtitle */}
        {subtitle && (
          <div
            style={{
              fontSize: "22px",
              color: "#999999",
              marginTop: "20px",
              maxWidth: "800px",
              lineHeight: 1.5,
              display: "flex",
            }}
          >
            {subtitle}
          </div>
        )}

        {/* Bottom domain */}
        <div
          style={{
            position: "absolute",
            bottom: "40px",
            left: "80px",
            fontSize: "16px",
            color: "#555555",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          cadencedj.com
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    },
  );
}
