import { beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import {
  ensureRoleForUser,
  getUserRole,
  invalidateRole,
  listAllRoles,
  noRolesAssignedYet,
  setRole,
  hasRole,
} from "@/lib/server/roles";

const alice = { uid: "u1", email: "alice@example.com", displayName: "Alice" };
const bob = { uid: "u2", email: "bob@example.com", displayName: "Bob" };

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  invalidateRole(alice.uid);
  invalidateRole(bob.uid);
});

describe("ensureRoleForUser", () => {
  it("makes the first user super-admin and keeps it on later requests", async () => {
    expect(await noRolesAssignedYet()).toBe(true);
    const first = await ensureRoleForUser(alice);
    expect(first.role).toBe("super-admin");
    // Regression: the second call used to demote the user to viewer.
    const again = await ensureRoleForUser(alice);
    expect(again.role).toBe("super-admin");
    expect((await getUserRole(alice.uid))?.role).toBe("super-admin");
  });

  it("gives later users the viewer role", async () => {
    await ensureRoleForUser(alice);
    const second = await ensureRoleForUser(bob);
    expect(second.role).toBe("viewer");
    expect(await noRolesAssignedYet()).toBe(false);
  });
});

describe("setRole", () => {
  it("persists a promotion across cache and reload", async () => {
    await ensureRoleForUser(alice);
    await ensureRoleForUser(bob);
    await setRole(bob.uid, "it-admin", alice.uid, bob.email);
    expect((await getUserRole(bob.uid))?.role).toBe("it-admin");
    // ensureRoleForUser must not overwrite an existing assignment.
    expect((await ensureRoleForUser(bob)).role).toBe("it-admin");
    const all = await listAllRoles();
    expect(all.map((r) => r.uid).sort()).toEqual(["u1", "u2"]);
    expect(all.find((r) => r.uid === "u2")?.assignedByUid).toBe("u1");
  });
});

describe("hasRole", () => {
  it("respects the role ladder", () => {
    expect(hasRole("super-admin", "viewer")).toBe(true);
    expect(hasRole("it-admin", "security-analyst")).toBe(false);
    expect(hasRole("security-analyst", "it-admin")).toBe(true);
    expect(hasRole("viewer", "viewer")).toBe(true);
  });
});
