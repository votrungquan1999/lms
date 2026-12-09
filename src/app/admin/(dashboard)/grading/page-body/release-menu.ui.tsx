"use client";

import { SignedOutMessage } from "src/components/signed-out-message";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "src/components/ui/dropdown-menu";

interface ReleaseMenuViewProps {
  stateText: string;
  tone: ReleaseChipTone;
  /** Empty when nothing is left to release: the chip stands alone. */
  entries: ReleaseMenuEntry[];
  /** What is already released, shown above the entries. */
  note: { title: string; description: string } | null;
  /** The failure text of the last release, if any. */
  error: string | null;
  /** The error is the signed-out reply, so it offers a Sign in link. */
  errorSignedOut?: boolean;
}

export enum ReleaseChipTone {
  Secondary = "secondary",
  Warning = "warning",
  Success = "success",
  Info = "info",
}

export interface ReleaseMenuEntry {
  label: string;
  /** What the entry does, under its label. */
  description: string;
  onSelect: () => void;
}

/** The badge look each chip tone takes. */
const BADGE_VARIANTS = {
  [ReleaseChipTone.Secondary]: "secondary",
  [ReleaseChipTone.Warning]: "warning",
  [ReleaseChipTone.Success]: "success",
  [ReleaseChipTone.Info]: "info",
} as const;

/** The test's release state as a chip; with release actions left, the chip sits in a "Release" menu button. */
export function ReleaseMenuView({
  stateText,
  tone,
  entries,
  note,
  error,
  errorSignedOut,
}: ReleaseMenuViewProps) {
  const chip = (
    <Badge variant={BADGE_VARIANTS[tone]} data-testid="release-state">
      {stateText}
    </Badge>
  );
  return (
    <div className="flex items-center gap-2">
      {entries.length === 0 ? (
        chip
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="outline">
              Release {chip} ▾
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {note && (
              <div className="px-2 py-1.5 text-sm">
                <div className="font-medium">{note.title}</div>
                <div className="text-xs text-muted-foreground">
                  {note.description}
                </div>
              </div>
            )}
            {entries.map((entry) => (
              <DropdownMenuItem
                key={entry.label}
                onSelect={entry.onSelect}
                className="flex-col items-start gap-0"
              >
                <span>{entry.label}</span>
                <span className="text-xs text-muted-foreground">
                  {entry.description}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {error &&
        (errorSignedOut ? (
          <SignedOutMessage
            inline
            className="text-xs"
            message={error}
            signInHref="/admin/login"
          />
        ) : (
          <p className="text-xs text-destructive">{error}</p>
        ))}
    </div>
  );
}
