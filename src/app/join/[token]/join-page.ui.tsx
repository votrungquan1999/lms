import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutButton } from "src/app/logout-button";
import { studentDashboardHref } from "src/app/student/(dashboard)/href";
import { SignInCard } from "src/components/sign-in-card";
import { Button } from "src/components/ui/button";

/**
 * Shown when the token resolves to a course with a live invite link.
 * @param title - The title of the course the token invites the visitor to join.
 * @param subtitle - Optional line under the title (the sign-up state's prompt).
 * @param children - The self-signup form, composed in by the server page —
 * this component stays a plain display shell (component-library.md).
 */
export function ValidInviteCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <SignInCard
      eyebrow="You're invited to join"
      title={title}
      subtitle={subtitle}
    >
      {children}
    </SignInCard>
  );
}

/**
 * Shown for a token that is invalid, revoked, or points at a deleted
 * course. Deliberately the same for all three (D43) — the join page must
 * never become a course-existence oracle.
 */
export function InvalidInviteCard() {
  return (
    <JoinStateCard>
      <h1 className="text-xl font-bold">Invitation no longer valid</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This join link is no longer valid. Ask whoever shared it with you for a
        new one.
      </p>
      <div className="mt-6 flex gap-3">
        <InviteRecoveryLinks />
      </div>
    </JoinStateCard>
  );
}

/** Plain left-aligned card for the join states that have no logo header. */
export function JoinStateCard({ children }: { children: ReactNode }) {
  return (
    <section className="w-full max-w-[440px] rounded-xl border bg-card p-8 text-card-foreground shadow-sm">
      {children}
    </section>
  );
}

/**
 * The ways forward from a dead invite — shared by the invalid-invite card and
 * both sign-up forms so every dead-invite screen offers the same links.
 */
export function InviteRecoveryLinks() {
  return (
    <>
      <Button asChild className="h-11">
        <Link href="/student/login">Student sign in</Link>
      </Button>
      <Button asChild variant="outline" className="h-11">
        <Link href="/">Home</Link>
      </Button>
    </>
  );
}

/** Header link for visitors who already have an account. */
export function HeaderSignInLink() {
  return (
    <Button asChild variant="outline" className="h-10">
      <Link href="/student/login">Sign in</Link>
    </Button>
  );
}

/** Header links for a signed-in student: back to their courses, or sign out. */
export function StudentHeaderLinks({ token }: { token: string }) {
  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="outline" className="h-10">
        <Link href={studentDashboardHref()}>My courses</Link>
      </Button>
      <LogoutButton label="Sign out" redirectTo={`/join/${token}`} />
    </div>
  );
}

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/** Avatar initials and the "Signed in as" line the signed-in student cards open with. */
export function SignedInAs({
  name,
  username,
}: {
  name: string;
  username: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary"
      >
        {initialsOf(name)}
      </span>
      <p className="text-sm text-muted-foreground">
        Signed in as <strong className="text-foreground">{name}</strong> · @
        {username}
      </p>
    </div>
  );
}

/**
 * Shown to a signed-in teacher who opened a student's join link.
 * @param email - The teacher's sign-in email.
 * @param token - The invite token, so Sign out returns to this same link.
 */
export function TeacherJoinCard({
  email,
  token,
}: {
  email: string;
  token: string;
}) {
  return (
    <JoinStateCard>
      <p className="text-sm">
        You&apos;re signed in as a teacher{" "}
        <span
          title={email}
          className="inline-block max-w-full truncate align-bottom"
        >
          ({email})
        </span>
        . Join links are for students.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild className="h-11">
          <Link href="/admin/grading">Go to grading</Link>
        </Button>
        <LogoutButton
          label="Sign out"
          redirectTo={`/join/${token}`}
          className="h-11"
        />
      </div>
    </JoinStateCard>
  );
}

/**
 * Shown to a signed-in student whose standing in the course is already
 * settled (in it, or waiting), so there is nothing to ask for.
 * @param message - Where they stand, in one sentence.
 * @param name - The signed-in student's name; display only.
 * @param username - The signed-in student's username; display only.
 */
export function StudentJoinStatusCard({
  message,
  name,
  username,
}: {
  message: string;
  name: string;
  username: string;
}) {
  return (
    <JoinStateCard>
      <SignedInAs name={name} username={username} />
      <p className="mt-4 text-sm">{message}</p>
      <Button asChild className="mt-4 h-11">
        <Link href={studentDashboardHref()}>Go to my courses</Link>
      </Button>
    </JoinStateCard>
  );
}
