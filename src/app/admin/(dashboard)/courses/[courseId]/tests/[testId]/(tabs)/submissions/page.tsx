import { loadOwnedTestPage } from "../../owned-test-page";

export const metadata = {
  title: "Test Submissions — LMS Admin",
  description: "See who handed in the test",
};

/** The Submissions tab of a test. */
export default async function TestSubmissionsPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  await loadOwnedTestPage(params);

  return (
    <p className="text-sm text-muted-foreground">
      Who handed in this test will be listed here.
    </p>
  );
}
