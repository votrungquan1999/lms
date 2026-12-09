import { pluralize } from "src/lib/pluralize";
import {
  getPageGuard,
  getPoolQuestionService,
  getQuestionPoolService,
} from "src/lib/services-singleton";
import { CreatePoolDialog } from "./create-pool-form";
import { PoolsTable } from "./pools-table.ui";

export const metadata = {
  title: "Question Bank — STEM Venture",
  description: "Manage question pools",
};

export default async function PoolsPage() {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const poolService = await getQuestionPoolService(session.school.id);
  const poolQuestionService = await getPoolQuestionService(session.school.id);
  const pools = await poolService.listPools();
  const counts = await poolQuestionService.countByPoolIds(
    pools.map((pool) => pool.id),
  );

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Question bank</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {pools.length} {pluralize(pools.length, "pool")} · reusable
            questions you can draw into any test
          </p>
        </div>
        <CreatePoolDialog schoolId={session.school.id} />
      </header>

      {pools.length > 0 ? (
        <>
          <PoolsTable
            title={`Pools (${pools.length})`}
            rows={pools.map((pool) => ({
              id: pool.id,
              name: pool.name,
              description: pool.description,
              questionCount: counts.get(pool.id) ?? 0,
            }))}
          />
          <p className="text-sm text-muted-foreground">
            To use a pool, open a test and choose Add question ▾ → From question
            bank.
          </p>
        </>
      ) : (
        <p className="text-center text-muted-foreground">
          No pools yet. Click &quot;New pool&quot; to create one.
        </p>
      )}
    </div>
  );
}
