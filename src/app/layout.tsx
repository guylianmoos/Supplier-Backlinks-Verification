import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Nav from "./nav";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Supplier Delivery Verification",
  description: "Backlink import, deduplication & verification",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-gray-50 text-gray-900">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Nav />
        <main
          id="main"
          className="flex-1 max-w-7xl mx-auto w-full px-6 py-8"
        >
          {children}
        </main>
      </body>
    </html>
  );
}
