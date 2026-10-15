// Usage: npm run create-superadmin -- <username> "<Full Name>"
// Creates (or resets) a Super Admin and prints a temporary password once.
import "dotenv/config";
import { randomInt } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function main() {
  const [username, name] = process.argv.slice(2);
  if (!username || !/^[a-z0-9._-]{3,32}$/.test(username)) {
    console.error('Usage: npm run create-superadmin -- <username> "<Full Name>"');
    process.exit(1);
  }
  let password = "";
  for (let i = 0; i < 14; i++) password += ALPHABET[randomInt(ALPHABET.length)];
  const passwordHash = await hashPassword(password);
  await prisma.user.upsert({
    where: { username },
    create: { username, name: name || username, passwordHash, platformRole: "SUPER_ADMIN", mustChangePassword: true },
    update: { passwordHash, platformRole: "SUPER_ADMIN", mustChangePassword: true, active: true },
  });
  await prisma.session.deleteMany({ where: { user: { username } } });
  console.log(`Super Admin: ${username}\nTemporary password: ${password}\n(must be changed at first login)`);
}

main().finally(() => prisma.$disconnect());
