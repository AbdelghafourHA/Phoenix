import { useMemo } from "react";
import { makeQr } from "@/lib/qr";

// Draws a QR code as an SVG picture (black on white, with the empty border
// that scanners need). Returns nothing if the text is too long for lib/qr.ts:
// the page always shows the written key too.
export default function QrCode({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const rows = useMemo(() => makeQr(value), [value]);
  if (!rows) return null;

  const border = 4;
  const size = rows.length + border * 2;

  // One rectangle per run of dark modules in a row: a much smaller picture
  const parts: string[] = [];
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      let end = c;
      while (end < row.length && row[end]) end++;
      parts.push(`M${c + border} ${r + border}h${end - c}v1h${c - end}z`);
      c = end;
    }
  });

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={parts.join("")} fill="#000000" />
    </svg>
  );
}
