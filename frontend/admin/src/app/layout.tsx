import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import AppFrame from "@/components/AppFrame";
import { cookies } from "next/headers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {\n  width: "device-width",\n  initialScale: 1,\n};\n\nexport const metadata: Metadata = {
  title: {
    default: "ClickClickBuy Admin",
    template: "%s | ClickClickBuy Admin",
  },
  description:
    "ClickClickBuy Administration Portal — Manage products, orders, customers, payments, inventory, and store operations.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value === "true";

  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AppFrame defaultOpen={defaultOpen}>{children}</AppFrame>
        </ThemeProvider>
      </body>
    </html>
  );
}
