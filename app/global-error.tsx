"use client";

/** Last resort when the root layout itself fails. It can't rely on app styles. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#eef1ee",
          color: "#18201d",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <title>Something went wrong – LendLoop</title>
        <main style={{ maxWidth: 480, padding: 24 }}>
          <h1 style={{ fontSize: 32, margin: 0 }}>LendLoop didn&apos;t load</h1>
          <p style={{ color: "#56635e", fontSize: 18 }}>Check your connection, then try again.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              minHeight: 44,
              padding: "0 18px",
              border: 0,
              borderRadius: 8,
              background: "#3b4c46",
              color: "#fff",
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
