import { Search } from "lucide-react";
import { Input } from "src/components/ui/input";

/**
 * A GET form whose only field is `q`, so submitting always lands on page 1.
 * @param q - The search currently in the address bar.
 */
export function StudentsSearch({ q }: { q: string }) {
  return (
    <form method="get" className="grid gap-1">
      <div className="relative block w-full md:w-80">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
        />
        {/* key makes the box follow the URL after Previous/Next re-renders the page */}
        <Input
          key={q}
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Search students"
          placeholder="Search by name or @username"
          className="h-8 pl-8"
        />
      </div>
      <p className="text-xs text-muted-foreground">A to Z by name</p>
    </form>
  );
}
