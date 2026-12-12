import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AuthProvider } from "@/context/AuthContext";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B0C10",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: "OMNIFORGE — IoT, Web Development, Video Editing & Spatial Design Studio",
  description:
    "Dynamic multi-service creative and engineering startup platform powered by Firebase, Cloudinary, and Gmail SMTP.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jakarta.variable} ${mono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 antialiased overflow-x-clip selection:bg-violet-600/40 selection:text-white"
      >
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
