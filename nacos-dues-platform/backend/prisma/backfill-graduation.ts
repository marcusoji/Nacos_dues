import { prisma } from "../src/config/prisma";
import { resolveApplicableDues } from "../src/services/dues.service";
import { applyGraduationIfEligible } from "../src/services/graduation.service";

/**
 * One-off repair for data that existed before automatic graduation shipped:
 * any ACTIVE 400-level student with a SUCCESS payment for their applicable
 * current-session dues becomes a graduate. Safe to re-run.
 */
async function main() {
  const session = await prisma.academicSession.findFirst({ where: { isCurrent: true } });
  if (!session) throw new Error("No current academic session is configured.");

  const students = await prisma.student.findMany({
    where: { status: "ACTIVE", deletedAt: null, level: { contains: "400" } },
  });

  let graduated = 0;
  for (const student of students) {
    const dues = await resolveApplicableDues(student, session.id);
    if (!dues) continue;

    const paid = await prisma.transaction.findFirst({
      where: { studentId: student.id, duesId: dues.id, status: "SUCCESS" },
      select: { id: true },
    });
    if (!paid) continue;

    const changed = await prisma.$transaction((tx) => applyGraduationIfEligible(tx, student.id, session.id));
    if (changed) graduated++;
  }

  console.log(`Checked ${students.length} active 400-level students; graduated ${graduated}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
