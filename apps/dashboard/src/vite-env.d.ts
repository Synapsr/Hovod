/// <reference types="vite/client" />

/** Colours read from src/palette.css by vite.config.ts (`define`). */
interface HovodThemeColors {
  background: string;
  surface: string;
  surfaceRaised: string;
  accent: string;
  accentText: string;
  logoTile: string;
  logoMark: string;
}
declare const __HOVOD_PALETTE__: { dark: HovodThemeColors; light: HovodThemeColors };
