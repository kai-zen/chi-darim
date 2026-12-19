import type { Metadata, Viewport } from "next";
import "./vazirmatn.css";
import "./globals.css";
import "./meals.css";
import "./polls.css";
import FamilyShell from "@/components/family-shell";
import { appDescription, appName, themeColor } from "./app-info";

export const metadata: Metadata = {
  title: appName,
  applicationName: appName,
  description: appDescription,
  appleWebApp: { capable: true, title: appName, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <FamilyShell>{children}</FamilyShell>
      </body>
    </html>
  );
}
