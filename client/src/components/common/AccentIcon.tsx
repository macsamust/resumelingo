// Tinted icon circle used beside page and section headings and on the dashboard tiles.
// Decorative only (aria-hidden): the adjacent text always carries the meaning.
const PATHS = {
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  activity: "M3 12h4l3 8 4-16 3 8h4",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z",
  letter: "M3 6h18v12H3z M3 7l9 6 9-6",
  list: "M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01",
  heart: "M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z",
  chat: "M4 5h16v11H9l-5 4z",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21c0-4 3.5-6 8-6s8 2 8 6",
  lock: "M6 11h12v10H6z M8.5 11V7a3.5 3.5 0 0 1 7 0v4",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  card: "M3 6h18v12H3z M3 10h18",
  bell: "M6 16V10a6 6 0 0 1 12 0v6l2 2H4z M10 21h4",
};

export type AccentTone = "indigo" | "teal" | "green" | "amber" | "red";

export function AccentIcon({ name, tone = "indigo" }: { name: keyof typeof PATHS; tone?: AccentTone }) {
  return (
    <span className={`accent-icon accent-${tone}`} aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={PATHS[name]} />
      </svg>
    </span>
  );
}
