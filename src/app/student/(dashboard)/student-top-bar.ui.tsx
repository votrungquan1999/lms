import { ChevronDown, LogOut, UserRound } from "lucide-react";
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
import type { UserSchool } from "src/lib/school-service";
import { MY_COURSES_HREF, YOUR_NAME_HREF } from "./student-menu-actions";

export function StudentTopBarUi({
  name,
  username,
  school,
  schools,
  myCoursesCurrent,
  onSwitchSchool,
  onSignOut,
}: {
  name: string;
  username: string;
  school: UserSchool | null;
  schools: UserSchool[];
  myCoursesCurrent: boolean;
  onSwitchSchool: (schoolId: string) => void;
  onSignOut: () => void;
}) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-7 border-b bg-background px-4 md:h-16 md:px-6">
      <Link href={MY_COURSES_HREF} className="flex min-h-11 items-center gap-3">
        <LogoTile className="size-8 rounded-lg" />
        <span className="font-bold">STEM Venture</span>
      </Link>
      <nav aria-label="Main" className="flex h-full items-stretch">
        <Link
          href={MY_COURSES_HREF}
          aria-current={myCoursesCurrent ? "page" : undefined}
          className="flex items-center border-b-2 border-transparent text-sm font-medium aria-[current=page]:border-primary aria-[current=page]:font-semibold"
        >
          My courses
        </Link>
      </nav>
      <DropdownMenu>
        <DropdownMenuTrigger className="ml-auto flex min-w-0 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
          >
            {initialsOf(name)}
          </span>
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
            <Link href={YOUR_NAME_HREF}>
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
    </header>
  );
}
