import type { Metadata, Viewport } from "next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import "./meals.css";
import "./polls.css";
import FamilyShell from "@/components/family-shell";

export const metadata: Metadata = {
  title: "چی داریم؟",
  description: "برنامه‌ریزی غذای خانواده",
  icons: { icon: "/logo.jpg" },
};
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <FamilyShell>{children}</FamilyShell>
      </body>
    </html>
  );
}
