import { redirect } from "next/navigation";

/** `/student` has no screen of its own; it opens the dashboard. */
export default function StudentIndexPage() {
  redirect("/student/dashboard");
}
