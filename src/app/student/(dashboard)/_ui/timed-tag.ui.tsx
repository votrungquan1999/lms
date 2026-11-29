import { Badge } from "src/components/ui/badge";

/**
 * The tag a timed test carries beside its title.
 * @param minutes - The test's time limit in minutes.
 */
export function TimedTag({ minutes }: { minutes: number }) {
  return <Badge variant="outline">Timed {minutes} min</Badge>;
}
