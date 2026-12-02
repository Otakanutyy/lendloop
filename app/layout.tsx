import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";

import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/Toast";
import { ConvexClientProvider } from "./ConvexClientProvider";

export const metadata: Metadata = {
  title: {
    template: "%s – LendLoop",
    default: "LendLoop: borrow what you need, lend what you don't",
  },
  description: "A neighborhood board for lending and borrowing tools.",
};

export const viewport: Viewport = {
  themeColor: "#3b4c46",
  colorScheme: "light",
};

const clerkAppearance = {
  variables: {
    colorPrimary: "#3b4c46",
    colorForeground: "#18201d",
    colorMutedForeground: "#56635e",
    colorDanger: "#b3261e",
    fontFamily: '"Archivo Variable", ui-sans-serif, system-ui, sans-serif',
    borderRadius: "0.5rem",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <ClerkProvider appearance={clerkAppearance}>
          <ConvexClientProvider>
            <ToastProvider>{children}</ToastProvider>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
