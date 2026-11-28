import Link from "next/link";
import { studentsHref } from "./href";

interface StudentsPagerProps {
  q: string;
  page: number;
  pageSize: number;
  total: number;
}

/**
 * The range line, numbered page links and Previous/Next under the students
 * list. Renders nothing when everything fits on one page.
 */
export function StudentsPager({
  q,
  page,
  pageSize,
  total,
}: StudentsPagerProps) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) {
    return null;
  }

  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const linkClass = "rounded-md px-2.5 py-1 text-sm hover:bg-accent";
  const disabledClass = "px-2.5 py-1 text-sm text-muted-foreground/50";

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-sm text-muted-foreground">
        {first}–{last} of {total}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {page > 1 ? (
          <Link
            href={studentsHref({ q, page: page - 1 })}
            scroll={false}
            className={linkClass}
          >
            Previous
          </Link>
        ) : (
          <span aria-disabled="true" className={disabledClass}>
            Previous
          </span>
        )}
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
          <Link
            key={n}
            href={studentsHref({ q, page: n })}
            scroll={false}
            aria-label={`Page ${n}`}
            aria-current={n === page ? "page" : undefined}
            className={`${linkClass} ${n === page ? "bg-primary text-primary-foreground hover:bg-primary" : ""}`}
          >
            {n}
          </Link>
        ))}
        {page < totalPages ? (
          <Link
            href={studentsHref({ q, page: page + 1 })}
            scroll={false}
            className={linkClass}
          >
            Next
          </Link>
        ) : (
          <span aria-disabled="true" className={disabledClass}>
            Next
          </span>
        )}
      </div>
    </nav>
  );
}
