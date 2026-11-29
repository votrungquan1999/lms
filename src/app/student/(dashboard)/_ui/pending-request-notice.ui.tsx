import { Clock } from "lucide-react";
import { Card, CardContent } from "src/components/ui/card";

/**
 * One join request still waiting on a teacher. Shown whether or not the
 * student has courses, and whichever school the course belongs to.
 */
export function PendingRequestNotice({ courseTitle }: { courseTitle: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <output className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-info/10 text-info">
            <Clock className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium wrap-anywhere">
              Join request pending · {courseTitle}
            </p>
            <p className="text-sm text-muted-foreground">
              Waiting for your teacher to approve
            </p>
          </div>
        </output>
      </CardContent>
    </Card>
  );
}
