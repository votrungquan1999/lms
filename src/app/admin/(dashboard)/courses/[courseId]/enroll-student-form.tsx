"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "src/components/ui/dialog";
import { catchFailedRequest } from "src/lib/failed-request";
import { type AddStudentsState, addStudentsToCourseAction } from "./actions";

const addStudentsToCourse = catchFailedRequest(
  addStudentsToCourseAction,
  "The students may not have been added.",
);

interface StudentItem {
  id: string;
  username: string;
  name: string;
}

/**
 * The submit button text: names how many students it adds, plain "Add students" while none is ticked.
 * @param count - How many students are ticked.
 */
function addButtonLabel(count: number): string {
  if (count === 0) return "Add students";
  return `Add ${count} student${count === 1 ? "" : "s"}`;
}

/**
 * Client component: add students to the course. Lists only school students
 * who are not in the course yet; removing stays on each row of the students
 * list.
 */
export function ManageEnrollmentsDialog({
  courseId,
  students,
  enrolledStudentIds,
}: {
  courseId: string;
  students: StudentItem[];
  enrolledStudentIds: string[];
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState<
    AddStudentsState | null,
    FormData
  >(addStudentsToCourse, null);

  const enrolled = new Set(enrolledStudentIds);
  const available = students.filter((student) => !enrolled.has(student.id));
  // Added students leave the list on refresh; their ticks go with them.
  const ticked = available.filter((student) => selected.has(student.id));

  function toggleStudent(studentId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setSelected(new Set());
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>Add students</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add students</DialogTitle>
          <DialogDescription>Tick the students to add.</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(() => {
              return formAction(new FormData(e.currentTarget));
            });
          }}
          className="space-y-4"
        >
          <input type="hidden" name="courseId" value={courseId} />
          {ticked.map((student) => (
            <input
              key={`selected-${student.id}`}
              type="hidden"
              name="studentIds"
              value={student.id}
            />
          ))}

          {available.length > 0 ? (
            <div className="space-y-3">
              {available.map((student) => (
                <label
                  key={student.id}
                  htmlFor={`enroll-${student.id}`}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-md border p-3 text-left transition-colors hover:bg-accent/50"
                >
                  <Checkbox
                    id={`enroll-${student.id}`}
                    checked={selected.has(student.id)}
                    onCheckedChange={() => toggleStudent(student.id)}
                  />
                  <div className="min-w-0">
                    <p className="wrap-anywhere text-sm font-medium">
                      {student.name}
                    </p>
                    <p className="wrap-anywhere text-xs text-muted-foreground">
                      @{student.username}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {students.length === 0 ? (
                <>
                  Your school has no students yet. Create them on the{" "}
                  <Link href="/admin/students" className="underline">
                    Students page
                  </Link>{" "}
                  first.
                </>
              ) : (
                "Everyone in your school is already in this course."
              )}
            </p>
          )}

          <Button
            type="submit"
            disabled={isPending || ticked.length === 0}
            className="w-full"
          >
            {isPending ? "Adding…" : addButtonLabel(ticked.length)}
          </Button>
        </form>

        {state?.success && (
          <output className="block rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            {state.message}
          </output>
        )}

        {state?.signedOut && (
          <SignedOutMessage message={state.message} signInHref="/admin/login" />
        )}

        {state && !state.success && !state.signedOut && (
          <div
            className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            role="alert"
          >
            {state.message}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
