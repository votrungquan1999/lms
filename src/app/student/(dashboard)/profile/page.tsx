import { getPageGuard, getStudentService } from "src/lib/services-singleton";
import { PageHeader } from "../_ui/page-header.ui";
import { ProfileForm } from "./profile-form";
import { signInWayOf } from "./sign-in-way";

export const metadata = {
  title: "Your name — STEM Venture",
};

/** "Your name": the nickname teachers see, the read-only username and how the student signs in. */
export default async function StudentProfilePage() {
  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();
  const studentService = await getStudentService(session.schoolId);
  const [student] = await studentService.findByIds([session.studentId]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <PageHeader
        title="Your name"
        description="Pick the name your teachers see. A nickname is fine."
      />
      <ProfileForm
        // The field opens with the nickname or typed name, never the "@username" fallback
        initialName={student.displayName?.trim() || student.storedName.trim()}
        username={session.username}
        signInWay={signInWayOf(session.email, session.username)}
      />
    </div>
  );
}
