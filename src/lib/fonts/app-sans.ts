import { Inter } from "next/font/google";

/** The app's text font; the root layout and the page that replaces it on a crash both set it. */
export const appSans = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-sans",
});
