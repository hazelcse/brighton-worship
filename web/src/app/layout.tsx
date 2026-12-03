import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Geist, Spline_Sans_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { PREFS_SCRIPT } from "@/lib/prefs";
import "./globals.css";

/** The app's default fonts: Geist, and Cormorant Garamond for font-display (see FONTS.md). */
const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"], // italic: the login title's cycling "Worship" / "Media"
});

/** Settings › Font Size and Type's other choice, for everything (data-font="mono", globals.css).
    Not preloaded, so only people who picked it download it. */
const mono = Spline_Sans_Mono({
  variable: "--font-spline",
  subsets: ["latin"],
  style: ["normal", "italic"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Brighton Worship",
  description: "Rostering and songsheets for the Brighton worship team",
  // iPhone "Add to Home Screen": opens full-screen with this icon and name.
  appleWebApp: { capable: true, title: "Worship", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#14110f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: PREFS_SCRIPT sets data-theme / data-text-size / data-font before React loads.
    <html lang="en" className={`${mono.variable} ${geist.variable} ${cormorant.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
