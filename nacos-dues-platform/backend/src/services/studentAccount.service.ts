import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { hashPassword } from "../utils/password";
import { ROLES } from "../constants/permissions";
import { AppError } from "../utils/AppError";
import { logAudit } from "./audit.service";

interface StudentIdentity {
  id: string;
  matricNumber: string;
}

/**
 * Imported student records have no email of their own. User.email is still
 * required and unique, so build an internal address from the matric number
 * plus a slice of the student id. The id suffix keeps two matric formats that
 * sanitise to the same string from colliding.
 */
export function studentEmailFor(student: StudentIdentity): string {
  const local = student.matricNumber.toLowerCase().replace(/[^a-z0-9]/g, "") || "student";
  return `${local}.${student.id.slice(0, 8)}@students.nacos.local`;
}

/**
 * Creates the User + STUDENT role and links it to the student record. The
 * updateMany claim makes concurrent provisioning safe: only the request that
 * actually sets userId from null wins.
 */
export async function createStudentUser(
  tx: Prisma.TransactionClient,
  student: StudentIdentity,
  passwordHash: string
) {
  const studentRole = await tx.role.findUniqueOrThrow({ where: { name: ROLES.STUDENT } });
  const user = await tx.user.create({
    data: { email: studentEmailFor(student), passwordHash, status: "ACTIVE" },
  });
  await tx.userRole.create({ data: { userId: user.id, roleId: studentRole.id } });

  const claimed = await tx.student.updateMany({
    where: { id: student.id, userId: null },
    data: { userId: user.id, claimedAt: new Date() },
  });
  if (claimed.count === 0) {
    throw AppError.conflict("This student account is already linked.", "STUDENT_ACCOUNT_ALREADY_LINKED");
  }

  return user;
}

/**
 * Lazily provisions a login for an imported student who has no User yet. This
 * is what lets the student sign in with only their matric number and the
 * default password. Replace the default with per-student generated passwords
 * when the notification flow can deliver them.
 */
export async function provisionStudentAccount(
  student: StudentIdentity,
  ctx: { ipAddress?: string; userAgent?: string }
) {
  const passwordHash = await hashPassword(env.DEFAULT_STUDENT_PASSWORD);

  return prisma.$transaction(async (tx) => {
    const user = await createStudentUser(tx, student, passwordHash);
    await logAudit(
      {
        actorUserId: user.id,
        actorRole: "STUDENT",
        action: "STUDENT_ACCOUNT_PROVISIONED",
        entityType: "Student",
        entityId: student.id,
        newValue: { matricNumber: student.matricNumber, accountEmail: user.email, passwordSource: "DEFAULT" },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
      tx
    );
    return user;
  });
}
