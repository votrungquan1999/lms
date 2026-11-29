import { Check, ChevronDown, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { initialsOf } from "src/components/initials";
import { LogoTile } from "src/components/sign-in-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "src/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "src/components/ui/sheet";
import type { UserSchool } from "src/lib/school-service";
import { studentDashboardHref, studentProfileHref } from "./href";

/** Round initials badge for the signed-in student; decorative, the name is always shown or labelled beside it. */
function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
    >
      {initialsOf(name.replace(/^@/, ""))}
    </span>
  );
}

/**
 * The student top bar: logo, My courses, and the account menu, which is a
 * dropdown from the name button at 768px and up and a bottom sheet below.
 * @param name - The name the student is shown by.
 * @param username - Shown as "@username" in the menu and sheet headers.
 * @param school - The active school, or null when it is not on the student's list.
 * @param schools - Every school of the student; 2+ shows "Switch school".
 * @param myCoursesCurrent - Marks "My courses" as the current page.
 * @param phoneMenuOpen - Whether the phone sheet is open.
 * @param onPhoneMenuOpenChange - Opens or closes the phone sheet.
 * @param onSwitchSchool - Called with the picked school's id.
 * @param onSignOut - Signs the student out.
 */
export function StudentTopBarUi({
  name,
  username,
  school,
  schools,
  myCoursesCurrent,
  phoneMenuOpen,
  onPhoneMenuOpenChange,
  onSwitchSchool,
  onSignOut,
}: {
  name: string;
  username: string;
  school: UserSchool | null;
  schools: UserSchool[];
  myCoursesCurrent: boolean;
  phoneMenuOpen: boolean;
  onPhoneMenuOpenChange: (open: boolean) => void;
  onSwitchSchool: (schoolId: string) => void;
  onSignOut: () => void;
}) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-7 border-b bg-background px-4 md:h-16 md:px-6">
      <Link
        href={studentDashboardHref()}
        className="flex min-h-11 items-center gap-3"
      >
        <LogoTile className="size-8 rounded-lg" />
        <span className="font-bold">STEM Venture</span>
      </Link>
      <nav aria-label="Main" className="hidden h-full items-stretch md:flex">
        <Link
          href={studentDashboardHref()}
          aria-current={myCoursesCurrent ? "page" : undefined}
          className="flex items-center border-b-2 border-transparent text-sm font-medium aria-[current=page]:border-primary aria-[current=page]:font-semibold"
        >
          My courses
        </Link>
      </nav>
      <DropdownMenu>
        <DropdownMenuTrigger className="ml-auto hidden min-w-0 md:flex items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Avatar name={name} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">{name}</span>
            {school && (
              <span className="truncate text-xs text-muted-foreground">
                {school.name}
              </span>
            )}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[268px]">
          <div className="px-2 py-2">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">
              @{username}
            </p>
          </div>
          {schools.length > 1 && school && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs uppercase tracking-wide">
                  Switch school
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={school.id}
                  onValueChange={onSwitchSchool}
                >
                  {schools.map((item) => (
                    <DropdownMenuRadioItem
                      key={item.id}
                      value={item.id}
                      className="min-h-11 text-[15px]"
                    >
                      {item.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="min-h-11 text-[15px]">
            <Link href={studentProfileHref()}>
              <UserRound />
              Your name
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 text-[15px]"
            onSelect={onSignOut}
          >
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={phoneMenuOpen} onOpenChange={onPhoneMenuOpenChange}>
        <button
          type="button"
          aria-label={`Menu, signed in as ${name}`}
          aria-expanded={phoneMenuOpen}
          onClick={() => onPhoneMenuOpenChange(true)}
          className="ml-auto flex h-11 items-center gap-1 rounded-full pr-2 md:hidden"
        >
          <Avatar name={name} />
          <ChevronDown aria-hidden="true" className="size-4" />
        </button>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30"
          />
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">
            Signed in as {name}
          </SheetDescription>
          <div className="flex items-center gap-3 px-4 py-3">
            <Avatar name={name} />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-semibold">{name}</span>
              <span className="truncate text-sm text-muted-foreground">
                @{username}
                {school && ` · ${school.name}`}
              </span>
            </div>
          </div>
          <Link
            href={studentDashboardHref()}
            aria-current={myCoursesCurrent ? "page" : undefined}
            onClick={() => onPhoneMenuOpenChange(false)}
            className="flex min-h-12 items-center px-4 text-base aria-[current=page]:font-bold"
          >
            My courses
          </Link>
          {schools.length > 1 && school && (
            <div className="border-t py-2">
              <p className="px-4 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Switch school
              </p>
              {schools.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-school-id={item.id}
                  aria-current={item.id === school.id}
                  onClick={() => onSwitchSchool(item.id)}
                  className="flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left text-base"
                >
                  <span className="truncate">{item.name}</span>
                  {item.id === school.id && (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
          <Link
            href={studentProfileHref()}
            onClick={() => onPhoneMenuOpenChange(false)}
            className="flex min-h-12 items-center gap-2 border-t px-4 text-base"
          >
            <UserRound className="size-4" />
            Your name
          </Link>
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-12 items-center gap-2 px-4 text-left text-base"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </SheetContent>
      </Sheet>
    </header>
  );
}
