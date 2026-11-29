import { Badge } from "src/components/ui/badge";
import { StudentWordTone } from "src/lib/student-status-words";

const toneVariant = {
  [StudentWordTone.Grey]: "secondary",
  [StudentWordTone.Blue]: "info",
  [StudentWordTone.Amber]: "warning",
  [StudentWordTone.Green]: "success",
} as const;

/**
 * A colored badge for a student status word.
 * @param label - The status word to show.
 * @param tone - The word's colour.
 */
export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: StudentWordTone;
}) {
  return <Badge variant={toneVariant[tone]}>{label}</Badge>;
}
