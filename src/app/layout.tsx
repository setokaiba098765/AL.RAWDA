import type { Metadata } from "next";
import "@fontsource/cairo/arabic-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "النظام المالي المتكامل",
  description: "نظام مالي لإدارة العقود والحركات المالية",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
