"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { Button } from "./ui";

export function HeroActions() {
  const { isLoaded, isSignedIn } = useAuth();
  if (isLoaded && isSignedIn) {
    return (
      <Link
        href="/browse"
        className="inline-flex rounded-lg bg-ink px-5 py-3 font-semibold text-white hover:bg-ink-soft"
      >
        Open your board
      </Link>
    );
  }
  return (
    <SignInButton mode="modal">
      <Button className="px-5! py-3! text-base!">Sign in to lend or borrow</Button>
    </SignInButton>
  );
}
