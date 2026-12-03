import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trolley Cooling Monitor | SKS FASTENERS LTD.",
  description: "Shot blasting trolley cooling management system",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
