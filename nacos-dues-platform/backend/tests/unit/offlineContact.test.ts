import { describe, expect, it } from "vitest";
import { resolveOfflineContact } from "../../src/utils/offlineContact";

const student = {
  departmentId: "dep-cs",
  facultyId: "fac-foc",
  department: { name: "Computer Science" },
  faculty: { name: "Faculty of Computing" },
  level: "300",
};

describe("resolveOfflineContact", () => {
  it("routes a department-scoped dues to the departmental officer", () => {
    const contact = resolveOfflineContact(
      {
        assignments: [
          {
            scopeType: "DEPARTMENT",
            facultyId: null,
            departmentId: "dep-cs",
            department: { name: "Computer Science" },
          },
        ],
      },
      student
    );

    expect(contact.bodyType).toBe("DEPARTMENT");
    expect(contact.bodyName).toBe("Computer Science");
    expect(contact.role).toBe("Departmental Treasurer / Financial Secretary");
    expect(contact.instruction).toContain("Computer Science");
  });

  it("routes a faculty-scoped dues to the faculty officer", () => {
    const contact = resolveOfflineContact(
      {
        assignments: [
          {
            scopeType: "FACULTY",
            facultyId: "fac-foc",
            departmentId: null,
            faculty: { name: "Faculty of Computing" },
          },
        ],
      },
      student
    );

    expect(contact.bodyType).toBe("FACULTY");
    expect(contact.bodyName).toBe("Faculty of Computing");
    expect(contact.role).toBe("Faculty Treasurer / Financial Secretary");
  });

  it("falls back to the student's faculty for ALL and LEVEL dues", () => {
    const allContact = resolveOfflineContact({ assignments: [] }, student);
    const levelContact = resolveOfflineContact(
      { assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "300" }] },
      student
    );

    expect(allContact.bodyType).toBe("FACULTY");
    expect(allContact.bodyName).toBe("Faculty of Computing");
    expect(levelContact.bodyType).toBe("FACULTY");
    expect(levelContact.bodyName).toBe("Faculty of Computing");
  });

  it("uses a per-dues contact and normalises the WhatsApp number", () => {
    const contact = resolveOfflineContact(
      {
        contactRole: "Financial Secretary",
        contactName: "Ada Treasurer",
        contactWhatsapp: "+234 801 234 5678",
        assignments: [],
      },
      student
    );

    expect(contact.role).toBe("Financial Secretary");
    expect(contact.name).toBe("Ada Treasurer");
    expect(contact.whatsapp).toBe("2348012345678");
  });

  it("ignores an invalid WhatsApp number", () => {
    const contact = resolveOfflineContact(
      { contactWhatsapp: "not-a-number", assignments: [] },
      student
    );

    expect(contact.whatsapp).toBeNull();
  });
});
