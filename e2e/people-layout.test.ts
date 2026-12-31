import { expect, type Locator, type Page, test } from "@playwright/test";
import { SchoolService } from "../src/lib/school-service";
import {
  expectNotClipped,
  expectSingleLine,
  insertStudent,
  withDb,
} from "./seed";

// Must match e2e/auth.setup.ts's ADMIN_EMAIL — the row under test is the
// signed-in admin's own row, whose "Revoke admin" is disabled.
const ADMIN_EMAIL = "votrungquan99@gmail.com";

const userRow = (page: Page, email: string) =>
  page.locator('[data-testid^="user-role-row-"]').filter({ hasText: email });

/** Renames the signed-in admin and returns the previous name. */
async function renameAdmin(name: string): Promise<string> {
  return withDb(async (db) => {
    const users = db.collection<{ email: string; name: string }>("user");
    const admin = await users.findOne({ email: ADMIN_EMAIL });
    if (!admin) throw new Error(`No ${ADMIN_EMAIL} user — did auth.setup run?`);
    await users.updateOne({ email: ADMIN_EMAIL }, { $set: { name } });
    return admin.name;
  });
}

test.describe("People layout", () => {
  test("an unbroken student name and username never overflow their row", async ({
    page,
  }) => {
    // No hyphens: browsers treat "-" as a soft break point even without a
    // wrap utility, so a hyphenated string would not reproduce the overflow.
    const unbrokenName =
      "[layout] averylongunbrokenstudentnamethatshouldwrapinsteadofoverflowing1234567890";
    const unbrokenUsername = "layoutaverylongunbrokenusername1234567890";
    await withDb((db) =>
      insertStudent(db, { name: unbrokenName, username: unbrokenUsername }),
    );

    await page.goto("/admin/students");
    const row = page
      .locator('[data-testid^="student-row-"]')
      .filter({ hasText: unbrokenName });
    await expect(row.getByText(unbrokenName, { exact: true })).toBeVisible();
    await expect(
      row.getByText(`@${unbrokenUsername}`, { exact: true }),
    ).toBeVisible();
    await expectNotClipped(row);
  });

  test("a long nickname with a long typed name and its 'Set by you' line never overflow the row", async ({
    page,
  }) => {
    // No hyphens: browsers treat "-" as a soft break point even without a
    // wrap utility, so a hyphenated string would not reproduce the overflow.
    const nickname = "[nick] averylongunbrokennicknamethatshouldwrap1234567890";
    const typedName =
      "[typed] averylongunbrokentypednamethatshouldwrapinsteadofoverflowing1234567890";
    await withDb((db) =>
      insertStudent(db, {
        createdBy: "admin",
        displayName: nickname,
        name: typedName,
      }),
    );

    await page.goto("/admin/students");
    const row = page
      .locator('[data-testid^="student-row-"]')
      .filter({ hasText: nickname });
    await expect(row.getByTestId("student-name")).toHaveText(nickname);
    await expect(row.getByTestId("student-set-by")).toHaveText(
      `Set by you: ${typedName}`,
    );
    await expectNotClipped(row);
  });

  test("the admin's own row is locked with a note under it, and a long name never overflows the row", async ({
    page,
  }) => {
    // No hyphens: browsers treat "-" as a soft break point even without a
    // wrap utility, so a hyphenated string would not reproduce the overflow.
    const unbrokenName =
      "[layout] averylongunbrokenadminnamethatshouldwrapinsteadofoverflowing1234567890";
    // Every spec in the run shares this admin, so its real name goes back.
    const originalName = await renameAdmin(unbrokenName);
    try {
      await page.goto("/admin/user-roles");
      const ownRow = userRow(page, ADMIN_EMAIL);
      await expect(
        ownRow.getByText(unbrokenName, { exact: true }),
      ).toBeVisible();
      await expectNotClipped(ownRow);

      // Locked rather than refused on click: the button is disabled and the
      // reason sits in a full-width line under the row, lined up with the name.
      await expect(
        ownRow.getByRole("button", { name: "Revoke admin (all schools)" }),
      ).toBeDisabled();
      const note = ownRow.getByText(
        "You cannot remove your own administrator access.",
      );
      await expect(note).toBeVisible();

      const nameBox = await ownRow
        .getByText(unbrokenName, { exact: true })
        .boundingBox();
      if (!nameBox) throw new Error("Admin name not found");
      const noteBox = await note.boundingBox();
      if (!noteBox) throw new Error("Note not found");
      expect(noteBox.x).toBeCloseTo(nameBox.x, 0);
    } finally {
      await renameAdmin(originalName);
    }
  });

  test("role badges line up across rows even though each row's button label differs", async ({
    page,
  }) => {
    // No role key reads as Student, so this row offers the narrower "Make admin".
    const studentEmail = `layout-${crypto.randomUUID().slice(0, 8)}@lms.internal`;
    await withDb((db) =>
      db
        .collection("user")
        .insertOne({ email: studentEmail, name: "[layout] Role Student" }),
    );
    // A student's account shows a sentence in the action slot instead of a button.
    const profileEmail = `layout-${crypto.randomUUID().slice(0, 8)}@lms.internal`;
    await withDb(async (db) => {
      const inserted = await db
        .collection("user")
        .insertOne({ email: profileEmail, name: "[layout] Profile Student" });
      await insertStudent(db, {
        authUserId: inserted.insertedId.toHexString(),
      });
    });

    await page.goto("/admin/user-roles");
    const adminRow = userRow(page, ADMIN_EMAIL);
    const studentRow = userRow(page, studentEmail);
    const profileRow = userRow(page, profileEmail);
    await expect(
      adminRow.getByRole("button", { name: "Revoke admin (all schools)" }),
    ).toBeVisible();
    await expect(
      studentRow.getByRole("button", { name: "Make admin" }),
    ).toBeVisible();

    await expect(
      profileRow.getByText("Student account · can't be an admin"),
    ).toBeVisible();

    // Badges are right-aligned, and "Admin"/"Student" differ in width, so compare right edges.
    const rightEdge = async (row: Locator) => {
      // The own row also carries a "You" chip, so pick the role badge by its text.
      const box = await row
        .locator('[data-slot="badge"]', {
          hasText: /^(Admin|Student)( · .+)?$/,
        })
        .boundingBox();
      if (!box) throw new Error("Role badge not found");
      return box.x + box.width;
    };
    expect(await rightEdge(studentRow)).toBeCloseTo(
      await rightEdge(adminRow),
      0,
    );
    expect(await rightEdge(profileRow)).toBeCloseTo(
      await rightEdge(adminRow),
      0,
    );
  });

  test("an admin of several schools with long names keeps a readable name and a whole Revoke button", async ({
    page,
  }) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const name = `Minh Tuấn ${tag}`;
    await withDb(async (db) => {
      const { insertedId } = await db.collection("user").insertOne({
        email: `layout-${tag}@lms.internal`,
        name,
        role: "admin",
      });
      const schools = new SchoolService(db);
      for (const city of ["Hải Dương", "Đà Nẵng", "Thành phố Hồ Chí Minh"]) {
        const school = await schools.ensureSchoolBySlug({
          slug: `layout-${tag}-${city.length}`,
          name: `Trường THPT Chuyên Lê Hồng Phong – ${city}`,
          createdBy: "seed",
        });
        await schools.addMembership(
          school.id,
          insertedId.toHexString(),
          "seed",
        );
      }
    });

    await page.goto("/admin/user-roles");
    const row = userRow(page, name);
    await expectSingleLine(row.getByText(name, { exact: true }));
    const rowBox = await row.boundingBox();
    const buttonBox = await row
      .getByRole("button", { name: /^Revoke admin/ })
      .boundingBox();
    if (!rowBox || !buttonBox) throw new Error("Row or button not found");
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(
      rowBox.x + rowBox.width,
    );
  });
});
