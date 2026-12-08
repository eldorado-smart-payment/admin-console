import type { Metadata } from "next";
import "./globals.css";
import { LOGO_URL } from "@/components/ui/Logo";
import { AuthProvider } from "@/components/AuthContext";

export const metadata: Metadata = {
  title: "ES Payment Terminal -  Admin Console",
  description: "Admin Console for managing transactions, KYC, and compliance.",
  icons: {
    icon: LOGO_URL,
    shortcut: LOGO_URL,
    apple: LOGO_URL,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="light">
      <head>
        {/* Icons are always drawn at weight 400 (see components/ui/Icon.tsx), so only that weight is
            requested: ~465 KB instead of ~1.15 MB for the 100–700 range. `block` hides the ligature
            text ("chevron_right") until the font arrives instead of flashing it. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/google-font-display -- icon font: `swap` would flash the ligature names */}
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0..1,0&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
