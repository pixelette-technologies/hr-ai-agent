import { Newsreader, Outfit } from "next/font/google";

export const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
  variable: "--font-newsreader",
  fallback: ["Newsreader Fallback"],
  adjustFontFallback: false,
});

export const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-outfit",
  fallback: ["Outfit Fallback"],
  adjustFontFallback: false,
});
