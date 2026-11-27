"use client";

import { QuestionEditModal } from "src/components/question-edit-modal.state";
import { Button } from "src/components/ui/button";
import { QuestionCreatePanel } from "../question-edit.state";
import { useQuestionsPage } from "./questions-page.state";

/**
 * Heading and "Add question" button of the Questions tab; the button opens
 * the New question dialog that this component hosts.
 * @param testId - The test new questions are added to.
 * @param courseId - The owning course.
 * @param questionCount - Shown in the heading.
 */
export function QuestionsToolbar({
  testId,
  courseId,
  questionCount,
}: {
  testId: string;
  courseId: string;
  questionCount: number;
}) {
  const { isCreateOpen, setCreateOpen, revealQuestion } = useQuestionsPage();

  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Questions ({questionCount})</h2>
      <Button type="button" onClick={() => setCreateOpen(true)}>
        Add question
      </Button>
      <QuestionEditModal
        title="New question"
        description="Write a question for your students to answer."
        open={isCreateOpen}
        onOpenChange={setCreateOpen}
        trigger={null}
        // Focus would jump back to the button and undo the scroll to the new card
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {({ onSaved, requestClose, dirtyCheckRef, savingRef }) => (
          <QuestionCreatePanel
            testId={testId}
            courseId={courseId}
            onSaved={(result) => {
              onSaved();
              if (result?.order !== undefined) revealQuestion(result.order);
            }}
            requestClose={requestClose}
            dirtyCheckRef={dirtyCheckRef}
            savingRef={savingRef}
          />
        )}
      </QuestionEditModal>
    </div>
  );
}
