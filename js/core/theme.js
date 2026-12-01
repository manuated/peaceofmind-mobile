// Preset temi minimali v2 (1.9.1) + Zoom (1.9.2) + Programmazione automatica Tema Deaffaticante.
import { Vault } from './vault.js';

export const THEME_PRESETS = {
  tema_chiaro: {
    label: 'Tema chiaro',
    subtitle: 'Bianco e grigiolino chiaro',
    isDark: false,
    bgApp: '#F4F4F6',
    bgSidebar: '#EAEAEF',
    bgSurface: '#FFFFFF',
    fgPrimary: '#18181B',
    fgSecondary: '#4B4B53',
    fgMuted: '#868690',
    accent: '#18181B',
    accentFg: '#FAFAFA'
  },
  tema_scuro: {
    label: 'Tema scuro',
    subtitle: 'Nero e grigio scuro',
    isDark: true,
    bgApp: '#141417',
    bgSidebar: '#0E0E11',
    bgSurface: '#1D1D22',
    fgPrimary: '#ECECEF',
    fgSecondary: '#A4A4AE',
    fgMuted: '#6E6E78',
    accent: '#ECECEF',
    accentFg: '#121215'
  },
  tema_panna: {
    label: 'Tema panna',
    subtitle: 'Carta avorio morbida',
    isDark: false,
    bgApp: '#F6F1E5',
    bgSidebar: '#EDE6D6',
    bgSurface: '#FCF9F2',
    fgPrimary: '#24211C',
    fgSecondary: '#595348',
    fgMuted: '#8E8679',
    accent: '#28241E',
    accentFg: '#FAF7F0'
  },
  tema_deaffaticante: {
    label: 'Tema deaffaticante',
    subtitle: 'Caldo serale anti-abbaglio (miopia-friendly)',
    isDark: false,
    // Luminanza media ambrata/sabbia calda: niente sfondo bianco accecante di sera,
    // ma contrasto positivo nitido con inchiostro espresso scuro (zero aloni su lettere piccole).
    bgApp: '#D6C5AE',
    bgSidebar: '#CBB89F',
    bgSurface: '#E0D1BC',
    fgPrimary: '#231C14',
    fgSecondary: '#4D4133',
    fgMuted: '#756553',
    accent: '#2B2218',
    accentFg: '#EFE5D6'
  }
};

// Mappa di migrazione trasparente dai nomi preset V1
const LEGACY_PRESET_MAP = {
  notion_light: 'tema_chiaro',
  ios_clean: 'tema_chiaro',
  obsidian_sand: 'tema_panna',
  obsidian_dark: 'tema_scuro',
  oled_black: 'tema_scuro'
};

export const ZOOM_OPTIONS = [
  { value: 0.8, label: '80%' },
  { value: 1.0, label: '100% (Corrente)' },
  { value: 1.2, label: '120%' },
  { value: 1.4, label: '140%' }
];

export const FONT_STACKS = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Inter", "Segoe UI", system-ui, sans-serif',
  serif: '"Georgia", "Iowan Old Style", "Times New Roman", serif',
  mono: '"SF Mono", "Cascadia Mono", "Consolas", ui-monospace, monospace'
};

export const MOTION_PRESETS = {
  ios_spring: { label: 'iOS Fluida', duration: 220, ease: 'cubic-bezier(0.22, 1, 0.36, 1)', lift: -1 },
  notion_crisp: { label: 'Notion Rapida', duration: 135, ease: 'cubic-bezier(0.2, 0, 0, 1)', lift: -1 },
  zen_slow: { label: 'Zen Morbida', duration: 320, ease: 'cubic-bezier(0.16, 1, 0.3, 1)', lift: -1 },
  instant: { label: 'Istantanea (0ms)', duration: 0, ease: 'linear', lift: 0 }
};

export function normalizeThemePresetKey(key) {
  if (THEME_PRESETS[key]) return key;
  return LEGACY_PRESET_MAP[key] || 'tema_chiaro';
}

export function createDefaultSettings() {
  return {
    themePreset: 'tema_chiaro',
    customColors: null,
    autoRestTheme: {
      enabled: false,
      startTime: '22:00',
      endTime: '08:00'
    },
    zoomLevel: 1.0,
    fontStyle: 'sans',
    baseFontSize: 13.5,
    radiusBase: 8,
    density: 1,
    motionPreset: 'ios_spring',
    customDurationMs: 220,
    hoverLift: true,
    sidebarCollapsed: false,
    showFutureModulesInSidebar: true,
    clock: {
      size: 96,
      swapOrder: false,
      smoothSeconds: false,
      showSecondsOnRome: true,
      minimized: false
    }
  };
}

export function isWithinRomeSchedule(startTime = '22:00', endTime = '08:00', nowDate = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(nowDate);
  let h = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  if (h === 24) h = 0;
  const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const curMin = h * 60 + m;

  const [sh, sm] = (startTime || '22:00').split(':').map(Number);
  const [eh, em] = (endTime || '08:00').split(':').map(Number);
  const startMin = (sh || 0) * 60 + (sm || 0);
  const endMin = (eh || 0) * 60 + (em || 0);

  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Fascia notturna che attraversa la mezzanotte (es. 22:00 -> 08:00)
  return curMin >= startMin || curMin < endMin;
}

export function resolveEffectivePresetKey(settings) {
  const s = settings || createDefaultSettings();
  if (s.autoRestTheme?.enabled && isWithinRomeSchedule(s.autoRestTheme.startTime, s.autoRestTheme.endTime)) {
    return 'tema_deaffaticante';
  }
  return normalizeThemePresetKey(s.themePreset);
}

function hexToRgb(hex) {
  const clean = (hex || '#18181B').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 24, g: 24, b: 27 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function luminance({ r, g, b }) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function applySettingsToDOM(settings) {
  const s = settings || createDefaultSettings();
  const effectiveKey = resolveEffectivePresetKey(s);
  const autoForcedRest = effectiveKey === 'tema_deaffaticante' && normalizeThemePresetKey(s.themePreset) !== 'tema_deaffaticante' && s.autoRestTheme?.enabled;
  const basePreset = THEME_PRESETS[effectiveKey] || THEME_PRESETS.tema_chiaro;
  const palette = (!autoForcedRest && s.customColors) ? { ...basePreset, ...s.customColors } : basePreset;

  const bgRgb = hexToRgb(palette.bgApp);
  const surfaceRgb = hexToRgb(palette.bgSurface);
  const fgRgb = hexToRgb(palette.fgPrimary);
  const accRgb = hexToRgb(palette.accent);
  const isDark = luminance(bgRgb) < 0.36;

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.style.setProperty('--bg-app', palette.bgApp);
    root.style.setProperty('--bg-sidebar', palette.bgSidebar);
    root.style.setProperty('--bg-surface', palette.bgSurface);
    root.style.setProperty('--bg-elevated', `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, ${isDark ? 0.88 : 0.92})`);
    root.style.setProperty('--bg-subtle', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, ${isDark ? 0.065 : 0.048})`);
    root.style.setProperty('--bg-hover', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, ${isDark ? 0.105 : 0.078})`);
    root.style.setProperty('--bg-active', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, ${isDark ? 0.16 : 0.12})`);

    root.style.setProperty('--fg-primary', palette.fgPrimary);
    root.style.setProperty('--fg-secondary', palette.fgSecondary);
    root.style.setProperty('--fg-muted', palette.fgMuted);

    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--accent-fg', luminance(accRgb) < 0.5 ? (palette.accentFg || '#FAFAF9') : '#141416');
    root.style.setProperty('--accent-soft', `rgba(${accRgb.r}, ${accRgb.g}, ${accRgb.b}, ${isDark ? 0.15 : 0.09})`);
    root.style.setProperty('--accent-bar', `rgba(${accRgb.r}, ${accRgb.g}, ${accRgb.b}, 0.86)`);
    root.style.setProperty('--accent-bar-done', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, 0.22)`);

    root.style.setProperty('--border-hairline', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, ${isDark ? 0.12 : 0.095})`);
    root.style.setProperty('--border-strong', `rgba(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}, ${isDark ? 0.24 : 0.19})`);

    root.style.setProperty('--font-family', FONT_STACKS[s.fontStyle] || FONT_STACKS.sans);
    root.style.setProperty('--base-font-size', `${s.baseFontSize || 13.5}px`);
    root.style.setProperty('--radius-base', `${s.radiusBase ?? 8}px`);
    root.style.setProperty('--density', String(s.density || 1));

    const motion = MOTION_PRESETS[s.motionPreset] || MOTION_PRESETS.ios_spring;
    const dur = s.customDurationMs !== undefined ? s.customDurationMs : motion.duration;
    root.style.setProperty('--anim-duration', `${dur}ms`);
    root.style.setProperty('--anim-ease', motion.ease);
    root.style.setProperty('--hover-translate', s.hoverLift && dur > 0 ? '-1px' : '0px');

    if (document.body) {
      if (dur === 0 || s.motionPreset === 'instant') {
        document.body.dataset.motion = 'none';
      } else {
        delete document.body.dataset.motion;
      }
    }

    root.style.setProperty('--clock-size', `${s.clock?.size || 96}px`);
  }

  Vault.syncNativeWindowTheme(isDark, palette.bgApp, palette.fgPrimary);
  Vault.syncNativeZoom(s.zoomLevel || 1.0);
}

let schedulerTimer = null;
let lastAppliedEffectiveKey = null;

export function startThemeAutoScheduler(getSettingsFn) {
  if (schedulerTimer) clearInterval(schedulerTimer);
  const check = () => {
    const s = getSettingsFn();
    if (!s?.autoRestTheme?.enabled) {
      lastAppliedEffectiveKey = null;
      return;
    }
    const eff = resolveEffectivePresetKey(s);
    if (eff !== lastAppliedEffectiveKey) {
      lastAppliedEffectiveKey = eff;
      applySettingsToDOM(s);
    }
  };
  check();
  schedulerTimer = setInterval(check, 20000);
}
