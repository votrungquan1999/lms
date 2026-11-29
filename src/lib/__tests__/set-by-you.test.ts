import { StudentService } from "src/lib/student-service";
import { withTestDb } from "src/tests/create-test-db";
import { describe, expect, it } from "vitest";
import { setByYouName } from "../set-by-you";

const dbIt = withTestDb(it);

const school = "school-a";

function student(
  overrides: Partial<Parameters<typeof setByYouName>[0]> = {},
): Parameters<typeof setByYouName>[0] {
  return {
    createdBy: "admin",
    displayName: "Olive",
    storedName: "Nguyen Thi Olive",
    schoolIds: [school],
    ...overrides,
  };
}

describe("Feature: the muted 'Set by you' name", () => {
  it("gives the typed name for a teacher-made student in the creating school whose nickname differs", () => {
    expect(setByYouName(student(), school)).toBe("Nguyen Thi Olive");
  });

  it("gives nothing when the viewing school did not create the student", () => {
    const added = student({ schoolIds: [school, "school-b"] });
    expect(setByYouName(added, "school-b")).toBeNull();
    expect(setByYouName(added, school)).toBe("Nguyen Thi Olive");
  });

  it("gives nothing for a student who joined by link, or was made by a seed", () => {
    for (const createdBy of ["self-signup", "google-signup", "seed"]) {
      expect(setByYouName(student({ createdBy }), school)).toBeNull();
    }
  });

  it("gives nothing without a nickname, or when the nickname equals the typed name apart from spaces", () => {
    expect(setByYouName(student({ displayName: null }), school)).toBeNull();
    expect(setByYouName(student({ displayName: "  " }), school)).toBeNull();
    expect(
      setByYouName(student({ displayName: " Nguyen Thi Olive " }), school),
    ).toBeNull();
  });

  it("compares case-sensitively, so a nickname differing only in case still shows the line", () => {
    const lower = student({ displayName: "nguyen thi olive" });
    expect(setByYouName(lower, school)).toBe("Nguyen Thi Olive");
  });
});

describe("Feature: 'Set by you' after a second school adds the student", () => {
  dbIt(
    "shows the typed name to the creating school only, once another school has added the student for real",
    async ({ db }) => {
      // Given a student a teacher in school A created with a typed name, who then picked a nickname
      const schoolA = new StudentService(db, "school-a");
      const created = await schoolA.createStudentDocument({
        authUserId: "auth-olive",
        username: "olive",
        name: "Nguyen Thi Olive",
        createdBy: "admin",
      });
      await schoolA.setDisplayName(created.id, "Olive", created.id);
      // And school B adds the same student through its own service
      const schoolB = new StudentService(db, "school-b");
      expect(await schoolB.addToSchool(created.id)).toBe(true);

      // When each school reads the student with its own id
      const [seenByA] = await schoolA.findByIds([created.id]);
      const [seenByB] = await schoolB.findByIds([created.id]);

      // Then only the creating school gets the typed name
      expect(setByYouName(seenByA, "school-a")).toBe("Nguyen Thi Olive");
      expect(setByYouName(seenByB, "school-b")).toBeNull();
    },
  );
});
