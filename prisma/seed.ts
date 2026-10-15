// Seeds/updates the starter templates. Safe to run repeatedly.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { TEMPLATES } from "../src/blocks/templates";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  for (const t of TEMPLATES) {
    const existing = await prisma.template.findFirst({ where: { name: t.name } });
    const data = { name: t.name, description: t.description, objective: t.objective, data: t.data, sortOrder: t.sortOrder };
    if (existing) await prisma.template.update({ where: { id: existing.id }, data });
    else await prisma.template.create({ data });
    console.log(`template: ${t.name}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
