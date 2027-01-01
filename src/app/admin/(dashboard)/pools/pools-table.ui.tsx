import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { Card, CardHeader, CardTitle } from "src/components/ui/card";
import { pluralize } from "src/lib/pluralize";

export interface PoolRow {
  id: string;
  name: string;
  description: string;
  questionCount: number;
}

const columns =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 md:grid-cols-[minmax(0,1fr)_9rem_5rem]";

/**
 * The pools as table-card rows: name and description, how many questions each holds, and an Open link.
 * @param title - The card title, naming how many pools are listed.
 */
export function PoolsTable({
  title,
  rows,
}: {
  title: string;
  rows: PoolRow[];
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <div
        aria-hidden="true"
        className={`${columns} hidden border-b bg-muted/40 py-2 text-xs font-medium text-muted-foreground md:grid`}
      >
        <span>Pool</span>
        <span>Questions</span>
        <span />
      </div>
      {rows.map((pool) => (
        <PoolRowView key={pool.id} pool={pool} />
      ))}
    </Card>
  );
}

/**
 * One pool row. The name link is stretched over the row, and Open is its own
 * link above it, so the two never nest.
 */
function PoolRowView({ pool }: { pool: PoolRow }) {
  const href = `/admin/pools/${pool.id}`;
  const count =
    pool.questionCount > 0 ? (
      `${pool.questionCount} ${pluralize(pool.questionCount, "question")}`
    ) : (
      <Badge variant="secondary">No questions yet</Badge>
    );
  return (
    <div
      data-testid="pool-row"
      className={`${columns} relative min-h-16 border-b py-3 last:border-b-0 hover:bg-accent/40`}
    >
      <div className="min-w-0">
        <Link
          href={href}
          className="font-semibold [overflow-wrap:anywhere] after:absolute after:inset-0"
        >
          {pool.name}
        </Link>
        {pool.description && (
          <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
            {pool.description}
          </p>
        )}
      </div>
      <span className="col-start-1 text-sm text-muted-foreground md:col-auto">
        {count}
      </span>
      <Button
        asChild
        variant="outline"
        size="sm"
        className="relative z-10 col-start-2 row-span-2 row-start-1 justify-self-end md:col-auto md:row-auto"
      >
        <Link href={href} aria-label={`Open ${pool.name}`}>
          Open
        </Link>
      </Button>
    </div>
  );
}
