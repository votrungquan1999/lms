import type { ReactNode } from "react";

/** How the page title shows; a hidden title stays in the page for screen readers. */
export enum PageTitleVisibility {
  Visible = "visible",
  HiddenFromMd = "hidden-from-md",
  Hidden = "hidden",
}

const TITLE_CLASS: Record<PageTitleVisibility, string> = {
  [PageTitleVisibility.Visible]: "",
  [PageTitleVisibility.HiddenFromMd]: "md:sr-only",
  [PageTitleVisibility.Hidden]: "sr-only",
};

/**
 * Consistent page header for student pages: optional breadcrumb, a title, an
 * optional description, and an optional trailing slot (e.g. summary metrics).
 * @param breadcrumb - Optional breadcrumb element rendered above the title.
 * @param title - The page title.
 * @param description - Optional supporting description below the title.
 * @param titleVisibility - Whether the title shows, hides from 768px up, or always hides visually.
 * @param children - Optional content rendered below the description.
 */
export function PageHeader({
  breadcrumb,
  title,
  description,
  titleVisibility = PageTitleVisibility.Visible,
  children,
}: {
  breadcrumb?: ReactNode;
  title: string;
  description?: string | null;
  titleVisibility?: PageTitleVisibility;
  children?: ReactNode;
}) {
  return (
    <header className="w-full space-y-3">
      {breadcrumb}
      <div className="space-y-1">
        <h1
          className={`text-3xl font-bold tracking-tight ${TITLE_CLASS[titleVisibility]}`}
        >
          {title}
        </h1>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </header>
  );
}
