import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";
import { cn } from "@/lib/utils";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";
import { BUILD_THEME_INIT_SCRIPT } from "@/lib/ui/theme";

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

export const viewport = {
  themeColor: "#F8FAFC",
};

export const metadata: Metadata = {
  title: "FIORIX - Gestão de Qualidade",
  description: "FIORIX Gestão de Qualidade — Plataforma de Gestão, Qualidade, Avaliações e BI de Prazos do 7º Registro de Imóveis de SP",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon-fiorix.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={cn("font-sans light", inter.variable)}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: BUILD_THEME_INIT_SCRIPT,
          }}
        />
      </head>
      <body className={`${inter.variable} bg-slate-50 text-slate-900 dark:bg-[#050B14] dark:text-[#f8fafc]`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
        >
          <TooltipProvider>
            {children}
            <div className="print:hidden">
              <Toaster position="bottom-right" richColors />
            </div>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
