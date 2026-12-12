/**
 * The pages' icons, for the phone's bottom bar and its picker in Settings. The owner chose them (1 Dec
 * 2026): Tabler outline icons (MIT), and Phosphor's light "hands praying" (MIT) for Services.
 */

type IconProps = { size?: number; className?: string };

/** Tabler's outline style: 24px grid, 2px round strokes. */
function Tabler({ d, size = 24, className }: IconProps & { d: string[] }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {d.map((p) => (
        <path key={p} d={p} />
      ))}
    </svg>
  );
}

const CALENDAR = ["M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12z", "M16 3v4", "M8 3v4", "M4 11h16"];

const PATHS: Record<string, string[]> = {
  Home: ["M5 12l-2 0l9 -9l9 9l-2 0", "M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7", "M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"],
  // The Sessions page (/roster): a calendar.
  Sessions: [...CALENDAR, "M8 14v4", "M12 14v4", "M16 14v4"],
  Absences: [
    "M9 5h9a2 2 0 0 1 2 2v9m-.184 3.839a2 2 0 0 1 -1.816 1.161h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 1.158 -1.815",
    "M16 3v4",
    "M8 3v1",
    "M4 11h7m4 0h5",
    "M3 3l18 18",
  ],
  Calendar: CALENDAR,
  Team: [
    "M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    "M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
    "M16 3.13a4 4 0 0 1 0 7.75",
    "M21 21v-2a4 4 0 0 0 -3 -3.85",
  ],
  // The Setlists page (/sessions): a music list.
  Setlists: ["M14 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0", "M17 17v-13h4", "M13 5h-10", "M3 9l10 0", "M9 13h-6"],
  Tracking: [
    "M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
    "M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
    "M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
    "M4 20h14",
  ],
  Songs: [
    "M14 3v4a1 1 0 0 0 1 1h4",
    "M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z",
    "M11 16m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    "M12 16l0 -5l2 1",
  ],
  Projection: ["M3 4l18 0", "M4 4v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-10", "M12 16l0 4", "M9 20l6 0", "M8 12l3 -3l2 2l3 -3"],
};

/** Phosphor's "hands praying" (light weight), a filled outline on a 256px grid. */
function PrayingHands({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden className={className}>
      <path d="M233.9,181.42l-36.59-36.6L160.71,24A19.75,19.75,0,0,0,128,15.62,19.75,19.75,0,0,0,95.29,24L58.69,144.82,22.1,181.42a14,14,0,0,0,0,19.79L54.79,233.9a14,14,0,0,0,19.79,0l48.29-48.28a38,38,0,0,0,5.13-6.38,38,38,0,0,0,5.13,6.38l48.29,48.28a14,14,0,0,0,19.79,0l32.69-32.69a14,14,0,0,0,0-19.79Zm-167.8,44a2,2,0,0,1-2.83,0L30.58,192.73a2,2,0,0,1,0-2.83l14.11-14.1L80.2,211.31Zm48.28-48.29-25.69,25.7L53.17,167.31l15.07-15.07a6,6,0,0,0,1.5-2.5l37-122.22A7.78,7.78,0,0,1,122,29.78v129A25.83,25.83,0,0,1,114.38,177.13ZM134,158.75v-129a7.78,7.78,0,0,1,15.22-2.26l37,122.22a6,6,0,0,0,1.5,2.5l15.93,15.94-36.28,34.74-25.79-25.79A25.83,25.83,0,0,1,134,158.75Zm91.42,34-32.69,32.69a2,2,0,0,1-2.83,0l-14-14,36.29-34.74,13.24,13.23A2,2,0,0,1,225.42,192.73Z" />
    </svg>
  );
}

/** A page's icon, by its nav label (Root's and observers' Setlists is called Services, and gets the hands). */
export function NavIcon({ label, size, className }: IconProps & { label: string }) {
  if (label === "Services") return <PrayingHands size={size} className={className} />;
  const d = PATHS[label];
  return d ? <Tabler d={d} size={size} className={className} /> : null;
}

export function PlusIcon({ size = 24, className }: IconProps) {
  return <Tabler d={["M12 5l0 14", "M5 12l14 0"]} size={size} className={className} />;
}
