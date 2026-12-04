import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SeatScan | Coffee shop seat analysis",
  description: "Analisis video lokal untuk mendeteksi kursi dan orang pada area coffee shop.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
