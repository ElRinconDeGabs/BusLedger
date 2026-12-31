import type { Metadata } from "next";
import { DM_Mono, Inter } from "next/font/google";
import "./globals.css";

const body = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = DM_Mono({ variable: "--font-dm-mono", subsets: ["latin"], weight: ["400"] });

export const viewport = { interactiveWidget: "resizes-content",
  themeColor: "#FFFFFF" };

export const metadata: Metadata = {
  title: "BusLedger",
  description: "Control de gastos e ingresos para flotas de busitos. Analítica y reportes en tiempo real.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${body.variable} ${mono.variable}`}>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
