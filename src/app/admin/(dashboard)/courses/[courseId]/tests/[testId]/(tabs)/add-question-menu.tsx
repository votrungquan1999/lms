"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef } from "react";
import { Button } from "src/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "src/components/ui/dropdown-menu";
import { buildFromBankHref, buildImportAiHref } from "../href";
import { useQuestionsPage } from "./questions-page.state";

/** A menu item's title with its one-line hint under it. */
function MenuItemText({
  title,
  hint,
}: {
  title: string;
  hint: string;
}): ReactNode {
  return (
    <span className="flex flex-col">
      <span className="font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </span>
  );
}

/**
 * The Questions tab's one "Add question" menu: write a question, import with
 * AI, add from the question bank, or import a JSON file.
 * @param testId - The test questions are added to.
 * @param courseId - The owning course.
 */
export function AddQuestionMenu({
  testId,
  courseId,
}: {
  testId: string;
  courseId: string;
}) {
  const { setCreateOpen, setJsonOpen } = useQuestionsPage();
  // Radix would hand focus back to the trigger and undo the dialog's own focus
  const opensDialogRef = useRef(false);

  function openDialog(open: () => void): void {
    opensDialogRef.current = true;
    open();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button">
          Add question
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-72 max-w-[calc(100vw-2rem)]"
        align="end"
        onCloseAutoFocus={(event) => {
          if (!opensDialogRef.current) return;
          opensDialogRef.current = false;
          event.preventDefault();
        }}
      >
        <DropdownMenuItem
          onSelect={() => openDialog(() => setCreateOpen(true))}
        >
          <MenuItemText
            title="Write one"
            hint="Type the question and its answer"
          />
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={buildImportAiHref(courseId, testId)}>
            <MenuItemText
              title="Import with AI"
              hint="Turn a worksheet into questions"
            />
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={buildFromBankHref(courseId, testId)}>
            <MenuItemText
              title="From question bank"
              hint="Pick questions from your pools"
            />
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openDialog(() => setJsonOpen(true))}>
          <MenuItemText
            title="Import a questions file"
            hint="Questions saved from another test"
          />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
