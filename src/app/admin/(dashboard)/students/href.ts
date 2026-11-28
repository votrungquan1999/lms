interface StudentsHrefInput {
  q?: string;
  page?: number;
}

/**
 * Builds a Students page URL, omitting a param when it is the default (no
 * search, page 1) so the address bar stays short and shareable.
 */
export function studentsHref(input: StudentsHrefInput = {}): string {
  const basePath = "/admin/students";
  const q = input.q ?? "";
  const page = input.page ?? 1;

  const params = new URLSearchParams();
  if (q !== "") {
    params.set("q", q);
  }
  if (page > 1) {
    params.set("page", String(page));
  }

  const qs = params.toString();
  return qs.length > 0 ? `${basePath}?${qs}` : basePath;
}
