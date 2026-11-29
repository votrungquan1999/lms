import { Link2 } from "lucide-react";

const STEPS = [
  {
    title: "Get the join link",
    text: "Ask your teacher for the course link.",
  },
  {
    title: "Open it and ask to join",
    text: "Your request goes to your teacher.",
  },
  {
    title: "Wait for approval",
    text: "The course shows here once your teacher approves.",
  },
];

/** Home for a student with no course in the active school: how to get into one. */
export function HomeEmpty() {
  return (
    <section className="flex flex-col items-center gap-6 rounded-lg border border-dashed bg-card/50 px-4 py-8 md:px-6 md:py-14 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Link2 className="size-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">You're not in any course yet</h2>
        <p className="text-sm text-muted-foreground">
          Your teacher gives you a join link for each course. Open it and send a
          request to join.
        </p>
      </div>
      <ol className="grid w-full max-w-2xl gap-3 text-left sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-3 rounded-lg border bg-card p-4"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
              {index + 1}
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">{step.title}</p>
              <p className="text-sm text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
