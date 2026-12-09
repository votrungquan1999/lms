import { redirect } from "next/navigation";

/** `/admin` has no screen of its own; it opens To grade. */
export default function AdminIndexPage() {
  redirect("/admin/grading");
}
