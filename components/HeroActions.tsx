"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { ArrowRight } from "lucide-react";
import { Button, ButtonLink } from "./ui/Button";

export function HeroActions({ size = "md" }: { size?: "md" | "lg" }) {
  const { isLoaded, isSignedIn } = useAuth();
  const large = size === "lg" ? "min-h-12 px-6 text-base" : "";
  if (isLoaded && isSignedIn) {
    return (
      <ButtonLink href="/browse" className={large}>
        Open the board
        <ArrowRight aria-hidden className="size-4" />
      </ButtonLink>
    );
  }
  return (
    <SignInButton mode="modal">
      <Button className={large}>Sign in to lend or borrow</Button>
    </SignInButton>
  );
}
