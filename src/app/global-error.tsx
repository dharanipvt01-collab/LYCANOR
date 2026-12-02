"use client";

export default function GlobalError({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ backgroundColor: "#FAF8F5", color: "#161614", fontFamily: "system-ui, sans-serif", padding: "48px 16px" }}>
        <main style={{ maxWidth: "560px", margin: "0 auto", backgroundColor: "#FFFFFF", border: "1px solid #E2DDD5", borderRadius: "8px", padding: "24px" }}>
          <p style={{ fontSize: "0.875rem", color: "#52504B", margin: 0 }}>Error 500</p>
          <h1 style={{ fontSize: "1.5rem", marginTop: "8px", marginBottom: "12px" }}>
            Unexpected application error
          </h1>
          <p style={{ color: "#52504B", marginBottom: "24px" }}>
            We could not complete your request right now. Please try again.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              backgroundColor: "#0F5E4E",
              color: "#FFFFFF",
              border: "none",
              borderRadius: "6px",
              padding: "10px 16px",
              fontSize: "0.9375rem",
              cursor: "pointer"
            }}
          >
            Reload page
          </button>
        </main>
      </body>
    </html>
  );
}
