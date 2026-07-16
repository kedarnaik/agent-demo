import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aviana Travel",
  description: "Plan trips with an AI travel assistant — flights, hotels, weather, and policy answers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
