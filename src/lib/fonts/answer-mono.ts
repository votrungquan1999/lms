import { JetBrains_Mono } from "next/font/google";

// Used for written answers and choice options; the app's own mono font has no Vietnamese letters.
export const answerMono = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  // Keeps the text readable in a plain monospace face if the download fails.
  fallback: ["monospace"],
});
