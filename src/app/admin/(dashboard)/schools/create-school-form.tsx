"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "src/components/ui/card";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type CreateSchoolState, createSchoolAction } from "./actions";

const createSchool = catchFailedRequest(
  createSchoolAction,
  "The school may not have been created.",
);

/**
 * The owner's form to create a school: a name and a short unique slug.
 * The slug is typed by the owner, never derived from the name.
 */
export function CreateSchoolForm() {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<
    CreateSchoolState | null,
    FormData
  >(async (prevState, formData) => {
    const result = await createSchool(prevState, formData);
    // The opened school is the confirmation that it exists.
    if (result.success && result.schoolId) {
      router.push(`/admin/schools/${result.schoolId}`);
    }
    return result;
  }, null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg font-semibold">Create school</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          action={formAction}
          onSubmit={submitWithoutReset(formAction)}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required placeholder="School name" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="slug">Slug</Label>
            <Input id="slug" name="slug" required placeholder="acme-school" />
          </div>
          {state &&
            !state.success &&
            (state.signedOut ? (
              <SignedOutMessage
                inline
                message={state.message}
                signInHref="/admin/login"
              />
            ) : (
              <p role="alert" className="text-sm text-destructive">
                {state.message}
              </p>
            ))}
          <Button type="submit" disabled={isPending} className="self-start">
            {isPending ? "Creating..." : "Create school"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
