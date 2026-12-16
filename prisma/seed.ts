import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.user.findUnique({
    where: { email: "admin@backlink-monitor.local" },
  });

  if (existing) {
    console.log("Seed user already exists, skipping.");
    return;
  }

  const passwordHash = await bcrypt.hash("admin1234", 10);
  const user = await prisma.user.create({
    data: {
      email: "admin@backlink-monitor.local",
      name: "Admin",
      passwordHash,
      role: "admin",
    },
  });

  console.log(`Created admin user: ${user.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
