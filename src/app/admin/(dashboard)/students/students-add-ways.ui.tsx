import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "src/components/ui/card";

const WAYS = [
  {
    label: "Add student",
    description:
      "New account: full name, username and a password (8+ characters).",
  },
  {
    label: "Add existing student",
    description:
      "Someone who already has an account, here or at another school, by username.",
  },
  {
    label: "Import from file",
    description:
      "A .csv or .xlsx roster: check the preview, optionally enroll into courses.",
  },
];

/** Static explainer of the three ways a teacher can add students. */
export function StudentsAddWays() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ways to add students</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-3">
        {WAYS.map((way) => (
          <div key={way.label} className="min-w-0">
            <p className="text-sm font-semibold">{way.label}</p>
            <p className="text-sm text-muted-foreground">{way.description}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
