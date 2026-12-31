import type { ReactNode } from "react";
import { LogoTile } from "src/components/sign-in-card";
import { cn } from "src/lib/utils";

/**
 * A page that only says something: not found, or crashed.
 * @param code - The large number above the title, e.g. "404".
 * @param title - What happened, in a few words.
 * @param text - What the person can do about it.
 * @param fullPage - True where no top bar or sidebar is around it, so it fills the screen and shows the logo.
 * @param children - The buttons.
 */
export function MessagePage({
  code,
  title,
  text,
  fullPage = false,
  children,
}: {
  code?: string;
  title: string;
  text: string;
  fullPage?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center p-8",
        fullPage ? "min-h-screen" : "min-h-[60vh]",
      )}
    >
      <div className="space-y-4 text-center">
        {fullPage && <LogoTile className="mx-auto size-11 rounded-xl" />}
        {code && (
          <p className="text-6xl font-bold text-muted-foreground">{code}</p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="max-w-md text-muted-foreground">{text}</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          {children}
        </div>
      </div>
    </div>
  );
}
