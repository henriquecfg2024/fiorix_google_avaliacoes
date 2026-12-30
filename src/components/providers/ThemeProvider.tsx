"use client"

import * as React from "react"
import {
  ThemeProvider as NextThemesProvider,
  useTheme,
  type ThemeProviderProps,
} from "next-themes"
import {
  FIORIX_THEME_STORAGE_KEY,
  LEGACY_MINHA_MESA_THEME_KEY,
  normalizeThemeMode,
} from "@/lib/ui/theme"

function ThemeDocumentSync() {
  const { resolvedTheme, setTheme } = useTheme()
  const migratedRef = React.useRef(false)

  React.useEffect(() => {
    if (migratedRef.current) return
    migratedRef.current = true
    try {
      const primary = window.localStorage.getItem(FIORIX_THEME_STORAGE_KEY)
      if (!primary) {
        const legacy = window.localStorage.getItem(LEGACY_MINHA_MESA_THEME_KEY)
        if (legacy === "light" || legacy === "dark") {
          window.localStorage.setItem(FIORIX_THEME_STORAGE_KEY, legacy)
          setTheme(legacy)
        }
      }
    } catch {
      // Ignora bloqueio de localStorage
    }
  }, [setTheme])

  React.useEffect(() => {
    if (!resolvedTheme) return
    const mode = normalizeThemeMode(resolvedTheme, "light")
    try {
      document.documentElement.classList.toggle("light", mode === "light")
      document.documentElement.classList.toggle("dark", mode !== "light")
      document.documentElement.style.colorScheme = mode
      window.localStorage.setItem(LEGACY_MINHA_MESA_THEME_KEY, mode)
    } catch {
      // Ignora bloqueio de localStorage
    }
  }, [resolvedTheme])

  return null
}

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      {...props}
      attribute="class"
      storageKey={FIORIX_THEME_STORAGE_KEY}
      defaultTheme="light"
      enableSystem={false}
    >
      <ThemeDocumentSync />
      {children}
    </NextThemesProvider>
  )
}
