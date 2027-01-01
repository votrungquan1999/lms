import { FormulaText } from "src/components/formula-text";
import { MarkdownContent } from "src/components/markdown-content";
import { QuestionMedia } from "src/components/question-media.ui";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "src/components/ui/card";
import type {
  QuestionMedia as QuestionMediaItem,
  QuestionType,
} from "src/lib/question-service";

/** One choice as a student sees it. */
export interface StudentOption {
  id: string;
  text: string;
  /** Never set: a keyed `McOption` must not type-check here. */
  isCorrect?: never;
}

/**
 * The narrow slice of a question a student's card needs — deliberately no
 * answer key or weight, so callers can't leak what the card never shows.
 */
export interface StudentCardQuestion {
  id: string;
  order: number;
  title: string;
  content: string;
  type: QuestionType;
  options: StudentOption[];
  media: QuestionMediaItem[];
}

/**
 * A question as a student sees it: numbered title, formatted content and
 * pictures, then whatever the caller slots in below (answer controls, etc.).
 * @param question - The card's numbered header, content and pictures.
 * @param anchorId - Element id other parts of the page can link to.
 * @param scrollMarginClass - Scroll margin that keeps a jumped-to card clear of whatever is pinned above it.
 * @param tabIndex - Makes the card programmatically focusable (e.g. -1) so a page can move focus to it.
 * @param headerActions - Optional controls shown beside the title (teacher pages).
 * @param children - Content shown under the pictures.
 */
export function StudentQuestionCard({
  question,
  anchorId,
  scrollMarginClass = "scroll-mt-[var(--question-jump-offset,10rem)]",
  tabIndex,
  headerActions,
  children,
}: {
  question: Pick<StudentCardQuestion, "order" | "title" | "content" | "media">;
  anchorId?: string;
  scrollMarginClass?: string;
  tabIndex?: number;
  headerActions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    // Scroll margin keeps a jumped-to card clear of the pinned bars.
    <Card id={anchorId} tabIndex={tabIndex} className={scrollMarginClass}>
      {/* Phone: the title keeps its basis, and actions that do not fit beside it wrap below. */}
      <CardHeader className="max-md:flex max-md:flex-wrap">
        <CardTitle className="min-w-0 flex-1 basis-44 text-lg wrap-anywhere">
          Question {question.order}: <FormulaText>{question.title}</FormulaText>
        </CardTitle>
        {headerActions && (
          <CardAction className="flex shrink-0 flex-wrap items-center justify-end gap-2 max-md:max-w-full max-md:justify-start">
            {headerActions}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <MarkdownContent content={question.content} />
        <QuestionMedia media={question.media} />
        {children}
      </CardContent>
    </Card>
  );
}
