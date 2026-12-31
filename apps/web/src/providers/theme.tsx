import type { Theme } from "@/lib/theme";
import { createContext, useContext, useLayoutEffect, useState } from "react";
import { drawnTheme, THEME_STORAGE_KEY } from "@/lib/theme";

interface ThemeProviderProps {
  children: React.ReactNode;
  /** The route of the page on screen. */
  routeId: string;
}

interface ThemeProviderState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const initialState: ThemeProviderState = {
  theme: "system",
  setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({ children, routeId }: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>("dark");
  // Both effects run before the paint: a page is never drawn in the default theme or in that of the page before it.
  // The server has no saved choice, so it is read here.
  useLayoutEffect(() => {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme) {
      setTheme(savedTheme as Theme);
    }
  }, []);

  useLayoutEffect(() => {
    const root = window.document.documentElement;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

    root.classList.remove("light", "dark");
    root.classList.add(drawnTheme(routeId, theme, prefersDark));
  }, [routeId, theme]);

  const value = {
    theme,
    setTheme: (theme: Theme) => {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      setTheme(theme);
    },
  };

  return <ThemeProviderContext.Provider value={value}>{children}</ThemeProviderContext.Provider>;
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");

  return context;
};
