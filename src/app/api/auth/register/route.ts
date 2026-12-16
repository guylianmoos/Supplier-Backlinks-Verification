import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { hashPassword, createToken, getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(await cookies());

    const userCount = await prisma.user.count();
    const isFirstUser = userCount === 0;

    if (!isFirstUser && (!session || session.role !== "admin")) {
      return NextResponse.json(
        { error: "Only admins can register new users" },
        { status: 403 }
      );
    }

    const { email, password, name, role } = await req.json();
    if (!email || !password || !name) {
      return NextResponse.json(
        { error: "Name, email and password are required" },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "Email already registered" },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: isFirstUser ? "admin" : role || "viewer",
      },
      select: { id: true, email: true, name: true, role: true },
    });

    if (isFirstUser) {
      const token = await createToken(user.id);
      const response = NextResponse.json({ user });
      response.cookies.set("auth_token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return response;
    }

    return NextResponse.json({ user }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
