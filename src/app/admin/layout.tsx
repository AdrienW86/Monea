import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "Espace privé",
  robots: { index: false, follow: false },
  // Application installable (écran d'accueil) : uniquement l'administration.
  manifest: "/admin-app/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "MONÉA Admin",
    statusBarStyle: "default",
  },
  icons: {
    apple: [{ url: "/admin-app/apple-touch-icon.png", sizes: "180x180" }],
  },
};
export const viewport: Viewport = {
  themeColor: "#454c28",
};
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
