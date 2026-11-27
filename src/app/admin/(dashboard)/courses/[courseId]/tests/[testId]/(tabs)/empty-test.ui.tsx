"use client";

import { FileJson, Library, PencilLine, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { Card, CardContent } from "src/components/ui/card";
import { buildFromBankHref, buildImportAiHref } from "../href";
import { useQuestionsPage } from "./questions-page.state";

const OPTION_CARD_CLASS =
  "flex w-full items-start gap-3 rounded-lg border bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";

/** Icon, title and description of one way-to-add card. */
function OptionBody({
  icon: Icon,
  title,
  description,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}): ReactNode {
  return (
    <>
      <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="font-medium">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
    </>
  );
}

/**
 * What a test with no questions shows: the four ways to add questions, each
 * one the same entry point as the Add question menu.
 * @param testId - The test questions are added to.
 * @param courseId - The owning course.
 */
export function EmptyTest({
  testId,
  courseId,
}: {
  testId: string;
  courseId: string;
}) {
  const { setCreateOpen, setJsonOpen } = useQuestionsPage();

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">No questions yet</h2>
          <p className="text-sm text-muted-foreground">
            Add questions in any of these ways. You can mix them in one test.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            className={OPTION_CARD_CLASS}
            onClick={() => setCreateOpen(true)}
          >
            <OptionBody
              icon={PencilLine}
              title="Write a question"
              description="Written answer, single choice, multiple choice or photo answer."
            />
          </button>
          <Link
            href={buildImportAiHref(courseId, testId)}
            className={OPTION_CARD_CLASS}
          >
            <OptionBody
              icon={Sparkles}
              title="Import with AI"
              description="Upload a Word (.docx) or PDF file. AI writes the questions and you check each one before adding."
            />
          </Link>
          <Link
            href={buildFromBankHref(courseId, testId)}
            className={OPTION_CARD_CLASS}
          >
            <OptionBody
              icon={Library}
              title="From question bank"
              description="Draw a set number of questions from one or more pools. They are copied into this test."
            />
          </Link>
          <button
            type="button"
            className={OPTION_CARD_CLASS}
            onClick={() => setJsonOpen(true)}
          >
            <OptionBody
              icon={FileJson}
              title="Import from a JSON file"
              description="Upload a .json list of questions, each with a title and content."
            />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
