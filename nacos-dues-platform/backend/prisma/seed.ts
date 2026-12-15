import { Prisma, PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/password";
import { ROLES, ROLE_PERMISSIONS, PERMISSIONS } from "../src/constants/permissions";
import { DEFAULT_ENABLED_CHANNELS } from "../src/constants/paystackChannels";

const prisma = new PrismaClient();

async function seedRolesAndPermissions() {
  console.log("Seeding permissions...");
  for (const code of Object.values(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { code }, create: { code }, update: {} });
  }

  console.log("Seeding roles...");
  for (const roleName of Object.values(ROLES)) {
    const role = await prisma.role.upsert({ where: { name: roleName }, create: { name: roleName }, update: {} });
    const permissionCodes = ROLE_PERMISSIONS[roleName];
    for (const code of permissionCodes) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { code } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }
}

async function seedSuperAdmin() {
  const email = process.env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@nacos.local";
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "ChangeMe!12345";

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Super admin ${email} already exists, skipping.`);
    return existing;
  }

  console.log(`Seeding super admin: ${email}`);
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({ data: { email, passwordHash, status: "ACTIVE" } });
  const role = await prisma.role.findUniqueOrThrow({ where: { name: ROLES.SUPER_ADMIN } });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });

  console.log(`\n⚠️  SUPER ADMIN CREATED — CHANGE THIS PASSWORD IMMEDIATELY AFTER FIRST LOGIN:`);
  console.log(`   email:    ${email}`);
  console.log(`   password: ${password}\n`);

  return user;
}

async function seedAcademicStructure() {
  console.log("Seeding faculty/department/session...");
  // This chapter sits under the Faculty of Computing. Rename a legacy
  // "Faculty of Science"/SCI row in place so existing students keep their
  // foreign-key relationship instead of being orphaned by a new row.
  const existingComputing = await prisma.faculty.findUnique({ where: { code: "FOC" } });
  const legacyScience =
    (await prisma.faculty.findUnique({ where: { code: "SCI" } })) ??
    (await prisma.faculty.findUnique({ where: { name: "Faculty of Science" } }));

  const faculty = existingComputing
    ? await prisma.faculty.update({ where: { id: existingComputing.id }, data: { name: "Faculty of Computing" } })
    : legacyScience
      ? await prisma.faculty.update({
          where: { id: legacyScience.id },
          data: { name: "Faculty of Computing", code: "FOC" },
        })
      : await prisma.faculty.create({ data: { name: "Faculty of Computing", code: "FOC" } });
  const department = await prisma.department.upsert({
    where: { facultyId_code: { facultyId: faculty.id, code: "CSC" } },
    create: { facultyId: faculty.id, name: "Computer Science", code: "CSC" },
    update: {},
  });

  const session = await prisma.academicSession.upsert({
    where: { name: "2026/2027" },
    create: {
      name: "2026/2027",
      isCurrent: true,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
    },
    // Deliberately update: {} — same as every other upsert in this file.
    // Forcing isCurrent: true here on every re-run would silently revert an
    // admin's later choice to make a different session current back to
    // this seeded one, which is exactly the kind of "seed script clobbers
    // real data" surprise a re-runnable script must never cause.
    update: {},
  });

  return { faculty, department, session };
}

async function seedDues(sessionId: string, superAdminUserId: string) {
  const existing = await prisma.dues.findFirst({ where: { sessionId, title: "NACOS Dues" } });
  if (existing) {
    console.log("Dues already seeded for this session, skipping.");
    return;
  }
  console.log("Seeding default dues (₦5,000 for 2026/2027)...");
  await prisma.dues.create({
    data: {
      sessionId,
      title: "NACOS Dues",
      description: "Standard NACOS departmental dues for the session.",
      amountKobo: 500_000n, // ₦5,000.00
      createdBy: superAdminUserId,
    },
  });
}

async function seedPaymentMethods() {
  console.log("Seeding payment method configs...");
  const labels: Record<string, string> = {
    card: "Debit/Credit Card",
    bank_transfer: "Bank Transfer",
    ussd: "USSD",
    bank: "Pay with Bank",
    qr: "QR Code",
    mobile_money: "Mobile Money",
    apple_pay: "Apple Pay",
    eft: "EFT",
  };
  const enabled = new Set(DEFAULT_ENABLED_CHANNELS);
  let sortOrder = 0;
  for (const code of Object.keys(labels)) {
    await prisma.paymentMethodConfig.upsert({
      where: { code },
      create: { code, displayName: labels[code], isEnabled: enabled.has(code), sortOrder: sortOrder++ },
      update: {},
    });
  }
}

async function seedSystemSettings() {
  console.log("Seeding system settings...");
  const settings: Record<string, unknown> = {
    org_name: "NACOS",
    receipt_prefix: "NACOS",
    default_currency: "NGN",
    support_email: "dues@nacos.local",
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as unknown as Prisma.InputJsonValue }, update: {} });
  }
}

async function main() {
  await seedRolesAndPermissions();
  const superAdmin = await seedSuperAdmin();
  const { session } = await seedAcademicStructure();
  await seedDues(session.id, superAdmin.id);
  await seedPaymentMethods();
  await seedSystemSettings();
  console.log("\n✅ Seed complete.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
