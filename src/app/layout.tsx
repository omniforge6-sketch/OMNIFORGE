import type React from "react";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AuthProvider } from "@/context/AuthContext";
import { ImageLightboxProvider } from "@/context/ImageLightboxContext";
import { ToastProvider } from "@/context/ToastContext";
import { ThemeRuntimeSync } from "@/components/ThemeRuntimeSync";
import {
  DEFAULT_SITE_THEME,
  themeToCssVariables,
} from "@/lib/design-studio/theme-presets";
import { getSiteSettings } from "@/lib/firestore-data";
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
    "Smart IoT hardware, custom web applications, cinematic video editing, and bespoke interior design services tailored for modern businesses.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getSiteSettings().catch(() => null);
  const activeTheme = settings?.theme || DEFAULT_SITE_THEME;
  const themeVars = themeToCssVariables(activeTheme) as React.CSSProperties;

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      style={themeVars}
      className={`${inter.variable} ${jakarta.variable} ${mono.variable} dark`}
    >
      <body
        className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)] antialiased overflow-x-clip selection:bg-violet-600/40 selection:text-white"
      >
        <AuthProvider>
          <ToastProvider>
            <ImageLightboxProvider>
              {children}
              <ThemeRuntimeSync initialTheme={activeTheme} />
            </ImageLightboxProvider>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
