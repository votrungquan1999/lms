import Link from "next/link";

/**
 * Message shown when a save fails because the login ended. The link opens in
 * a new tab so whatever was typed in this tab is not lost.
 * @param message - The signed-out reply's message.
 * @param signInHref - The sign-in page for this person's role.
 * @param inline - One plain line (the link after the text) for forms whose errors are a single line, not a red box.
 * @param className - Text size and layout classes for the inline line.
 */
export function SignedOutMessage({
  message,
  signInHref,
  inline = false,
  className = "text-sm",
}: {
  message: string;
  signInHref: "/student/login" | "/admin/login";
  inline?: boolean;
  className?: string;
}) {
  const link = (
    <Link
      href={signInHref}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium underline"
    >
      Sign in
    </Link>
  );

  if (inline) {
    return (
      <p role="alert" className={`${className} text-destructive`}>
        {message} {link}
      </p>
    );
  }

  return (
    <div
      className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
      role="alert"
    >
      {message} {link}
    </div>
  );
}
