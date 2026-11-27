"use client";

import { QuestionEditModal } from "src/components/question-edit-modal.state";
import { QuestionCreatePanel } from "../question-edit.state";
import { AddQuestionMenu } from "./add-question-menu";
import { ImportJsonDialog } from "./import-json-dialog";
import { useQuestionsPage } from "./questions-page.state";

/**
 * Heading and "Add question" menu of the Questions tab; this component hosts
 * the New question and JSON import dialogs the menu opens.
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
  const {
    isCreateOpen,
    setCreateOpen,
    isJsonOpen,
    setJsonOpen,
    importResult,
    setImportResult,
    revealQuestion,
  } = useQuestionsPage();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Questions ({questionCount})</h2>
        <AddQuestionMenu testId={testId} courseId={courseId} />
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
                // The line's count no longer matches the list
                setImportResult(null);
                if (result?.order !== undefined) revealQuestion(result.order);
              }}
              requestClose={requestClose}
              dirtyCheckRef={dirtyCheckRef}
              savingRef={savingRef}
            />
          )}
        </QuestionEditModal>
        <ImportJsonDialog
          testId={testId}
          courseId={courseId}
          open={isJsonOpen}
          onOpenChange={setJsonOpen}
          onImported={setImportResult}
        />
      </div>
      {importResult && (
        <output className="block rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
          {importResult}
        </output>
      )}
    </div>
  );
}
