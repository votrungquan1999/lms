"use client";

import Link from "next/link";
import { useActionState, useReducer } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { cn } from "src/lib/utils";
import {
  type ComposeFromPoolsState,
  composeFromPoolsAction,
} from "./compose-from-pools-actions";
import { buildTestQuestionsHref } from "./href";

const composeFromPools = catchFailedRequest(
  composeFromPoolsAction,
  "The questions may not have been added.",
  "look at the test's questions before trying again",
);

const QUESTION_BANK_HREF = "/admin/pools";

/** A pool the teacher can draw questions from, with its current size. */
export interface ComposablePool {
  id: string;
  name: string;
  description: string;
  questionCount: number;
}

interface PoolSelection {
  selected: boolean;
  count: number;
}

type SelectionState = Record<string, PoolSelection>;

type SelectionAction =
  | { type: "toggle"; poolId: string; max: number }
  | { type: "setCount"; poolId: string; count: number; max: number }
  | { type: "reset"; pools: ComposablePool[] };

/** Reducer for the per-pool selection + draw-count state. */
function selectionReducer(
  state: SelectionState,
  action: SelectionAction,
): SelectionState {
  if (action.type === "reset") {
    return buildInitialState(action.pools);
  }

  const current = state[action.poolId] ?? { selected: false, count: 1 };

  if (action.type === "toggle") {
    return {
      ...state,
      [action.poolId]: { ...current, selected: !current.selected },
    };
  }

  const clamped = Math.max(1, Math.min(action.count, action.max));
  return {
    ...state,
    [action.poolId]: { ...current, count: clamped },
  };
}

function buildInitialState(pools: ComposablePool[]): SelectionState {
  const state: SelectionState = {};
  for (const pool of pools) {
    state[pool.id] = {
      selected: false,
      count: Math.min(1, pool.questionCount) || 1,
    };
  }
  return state;
}

/**
 * "1 question" / "n questions".
 * @param count - How many questions.
 * @returns The count with its noun.
 */
function questionsText(count: number): string {
  return `${count} ${count === 1 ? "question" : "questions"}`;
}

/**
 * Says which question numbers a draw of `count` lands on.
 * @param testTitle - The test the questions join.
 * @param highest - Highest live question number on the test.
 * @param count - How many questions will be added.
 * @returns The note under the summary.
 */
function landingNote(
  testTitle: string,
  highest: number,
  count: number,
): string {
  const first = highest + 1;
  const numbers =
    count === 1 ? `Question ${first}` : `Questions ${first}–${highest + count}`;
  return highest === 0
    ? `They join ${testTitle} after its current questions (it has none yet, so they become ${numbers}).`
    : `They join ${testTitle} after Question ${highest}, so they become ${numbers}.`;
}

/**
 * Client component: the From question bank form. A teacher ticks pools, says
 * how many questions to take from each, reads the summary and adds them.
 * @param testId - The test the questions are added to.
 * @param courseId - The test's course.
 * @param pools - The school's pools with their current sizes.
 * @param testTitle - Named in the summary note.
 * @param highestExistingQuestionNumber - Highest live question number; new questions follow it.
 */
export function ComposeFromPoolsForm({
  testId,
  courseId,
  pools,
  testTitle,
  highestExistingQuestionNumber,
}: {
  testId: string;
  courseId: string;
  pools: ComposablePool[];
  testTitle: string;
  highestExistingQuestionNumber: number;
}) {
  // Local-only complex state (per-pool selected + count). `createReducerContext`
  // is not available in this project and no cross-component sharing is needed
  // here, so the built-in `useReducer` is the right fit (hooks rule: prefer
  // useReducer over useState for complex local state).
  const [selections, dispatch] = useReducer(
    selectionReducer,
    pools,
    buildInitialState,
  );

  const [state, formAction, isPending] = useActionState<
    ComposeFromPoolsState | null,
    FormData
  >(async (_prevState, rawFormData) => {
    const chosen = pools
      .filter((pool) => selections[pool.id]?.selected)
      .map((pool) => ({ poolId: pool.id, count: selections[pool.id].count }));
    rawFormData.set("selections", JSON.stringify(chosen));
    const result = await composeFromPools(_prevState, rawFormData);
    if (result.success) {
      dispatch({ type: "reset", pools });
    }
    return result;
  }, null);

  const testHref = buildTestQuestionsHref(courseId, testId);
  const bankLink = (
    <Button asChild variant="outline" size="sm">
      <Link href={QUESTION_BANK_HREF}>Open question bank</Link>
    </Button>
  );

  if (pools.length === 0) {
    return (
      <section className="space-y-3">
        <p className="text-sm text-muted-foreground">
          No question pools exist yet.
        </p>
        <div>{bankLink}</div>
      </section>
    );
  }

  // Every pool exists but none has a question to draw
  const allPoolsEmpty = pools.every((pool) => pool.questionCount === 0);
  const chosenPools = pools.filter((pool) => selections[pool.id]?.selected);
  const total = chosenPools.reduce(
    (sum, pool) => sum + selections[pool.id].count,
    0,
  );

  return (
    <form
      action={formAction}
      onSubmit={submitWithoutReset(formAction)}
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
    >
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />

      <section className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">
          Tick the pools to draw from and say how many questions to take from
          each. The questions are picked at random and copied into this test, so
          every student gets the same ones. Later edits in the bank don't change
          this test.
        </p>

        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Pools ({pools.length})</h2>
          {bankLink}
        </div>

        <ul className="@container divide-y rounded-md border">
          <li className="grid grid-cols-[1.5rem_minmax(0,1fr)_5rem] gap-3 px-3 py-2 text-xs font-medium uppercase text-muted-foreground @lg:grid-cols-[1.5rem_minmax(0,1fr)_8rem_5rem]">
            <span />
            <span>Pool</span>
            <span className="hidden @lg:block">Available</span>
            <span>Take</span>
          </li>
          {pools.map((pool) => {
            const selection = selections[pool.id];
            const isEmpty = pool.questionCount === 0;
            return (
              <li key={pool.id}>
                <label
                  className={cn(
                    // A narrow list puts the pool's size under its name, so the name keeps the width.
                    "grid cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_5rem] items-center gap-x-3 gap-y-1 px-3 py-3 @lg:grid-cols-[1.5rem_minmax(0,1fr)_8rem_5rem] @lg:gap-y-3",
                    isEmpty && "opacity-55",
                  )}
                  data-testid="compose-pool-row"
                >
                  <input
                    type="checkbox"
                    checked={selection?.selected ?? false}
                    // A pool ticked before it emptied stays clickable so the
                    // teacher can consciously untick it; only an unticked
                    // empty pool stays disabled.
                    disabled={isEmpty && !selection?.selected}
                    onChange={() =>
                      dispatch({
                        type: "toggle",
                        poolId: pool.id,
                        max: pool.questionCount,
                      })
                    }
                    aria-label={`Use pool ${pool.name}`}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere">
                      {pool.name}
                    </span>
                    {pool.description && (
                      <span className="block text-sm text-muted-foreground wrap-anywhere">
                        {pool.description}
                      </span>
                    )}
                  </span>
                  <span className="col-start-2 row-start-2 text-sm @max-lg:text-muted-foreground @lg:col-auto @lg:row-auto">
                    {isEmpty
                      ? "No questions"
                      : questionsText(pool.questionCount)}
                  </span>
                  <Input
                    type="number"
                    min={1}
                    max={pool.questionCount}
                    value={selection?.count ?? 1}
                    disabled={!selection?.selected}
                    onChange={(e) =>
                      dispatch({
                        type: "setCount",
                        poolId: pool.id,
                        count: Number.parseInt(e.target.value, 10) || 1,
                        max: pool.questionCount,
                      })
                    }
                    className="col-start-3 row-start-1 w-18 @lg:col-auto @lg:row-auto"
                    aria-label={`How many from ${pool.name}`}
                  />
                </label>
              </li>
            );
          })}
        </ul>

        <p className="text-sm text-muted-foreground">
          {allPoolsEmpty
            ? "No pool has questions yet. Add questions to a pool in the question bank first."
            : "A pool with no questions can't be ticked. Add questions to it in the question bank first."}
        </p>
      </section>

      <aside
        aria-label="What will be added"
        className="space-y-3 rounded-md border bg-muted/40 p-4 lg:sticky lg:top-4"
      >
        <p className="text-xs font-medium uppercase text-muted-foreground">
          Will be added
        </p>
        <p className="text-3xl font-semibold">{questionsText(total)}</p>
        {chosenPools.length > 0 && (
          <ul className="space-y-1 text-sm">
            {chosenPools.map((pool) => (
              <li key={pool.id} className="flex justify-between gap-3">
                <span className="min-w-0 wrap-anywhere">{pool.name}</span>
                <span className="shrink-0">
                  {selections[pool.id].count} of {pool.questionCount}
                </span>
              </li>
            ))}
          </ul>
        )}
        {total > 0 && (
          <p className="text-sm text-muted-foreground">
            {landingNote(testTitle, highestExistingQuestionNumber, total)}
          </p>
        )}
        <Button
          type="submit"
          disabled={isPending || total === 0}
          className="w-full"
        >
          {isPending ? "Adding…" : `Add ${questionsText(total)}`}
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link href={testHref}>Cancel</Link>
        </Button>
      </aside>

      {state?.success && (
        <output className="flex items-center justify-between gap-3 rounded-md bg-success/10 p-3 text-sm text-success lg:col-span-2">
          <span>{state.message}</span>
          <Link href={testHref} className="font-medium underline">
            See the test
          </Link>
        </output>
      )}

      {state?.signedOut && (
        <div className="lg:col-span-2">
          <SignedOutMessage message={state.message} signInHref="/admin/login" />
        </div>
      )}

      {state && !state.success && !state.signedOut && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive lg:col-span-2"
          role="alert"
        >
          {state.message}
        </div>
      )}
    </form>
  );
}
