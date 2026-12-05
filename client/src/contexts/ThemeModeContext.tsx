import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "white" | "lightblue" | "beige" | "lightdark" | "darkblue" | "red";

const ALL_THEMES: ThemeMode[] = ["white", "lightblue", "beige", "lightdark", "darkblue", "red"];

interface ThemeModeContextValue {
  themeMode: ThemeMode;
  hasThemePreference: boolean;
  visitorThemeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeModeContext = createContext<ThemeModeContextValue>({
  themeMode: "white",
  hasThemePreference: false,
  visitorThemeMode: "lightblue",
  setThemeMode: () => {},
});

export function ThemeModeProvider({ children }: { children: React.ReactNode }) {
  const [storedTheme] = useState<ThemeMode | null>(() => {
    try {
      const stored = localStorage.getItem("facingface-theme") as ThemeMode | null;
      return stored && ALL_THEMES.includes(stored) ? stored : null;
    } catch {
      return null;
    }
  });
  const [themeMode, setThemeModeState] = useState<ThemeMode>(storedTheme ?? "white");
  const [hasThemePreference, setHasThemePreference] = useState(storedTheme !== null);
  const visitorThemeMode = hasThemePreference ? themeMode : "lightblue";

  const setThemeMode = (mode: ThemeMode) => {
    setThemeModeState(mode);
    // Selecting White must replace the blue visitor default even when the member mode is already White.
    setHasThemePreference(true);
    try { localStorage.setItem("facingface-theme", mode); } catch { /* Keep an in-memory theme. */ }
  };

  useEffect(() => {
    const root = document.documentElement;
    ALL_THEMES.forEach((t) => root.classList.remove(`theme-${t}`));
    // Also remove old themes that may be stored in localStorage
    ["black", "brown"].forEach((t) => root.classList.remove(`theme-${t}`));
    root.classList.add(`theme-${themeMode}`);
  }, [themeMode]);

  return (
    <ThemeModeContext.Provider value={{ themeMode, hasThemePreference, visitorThemeMode, setThemeMode }}>
      {children}
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode() {
  return useContext(ThemeModeContext);
}
