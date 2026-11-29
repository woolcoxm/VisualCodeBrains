import type { HintKind } from './types';

export interface KindStyle {
  /** Short name shown in badges. */
  label: string;
  /** A small symbol that still works as plain text inside the editor. */
  icon: string;
  /** Base colour, used in the focus window. */
  color: string;
  /** Line highlight and label colours for each theme. */
  dark: { background: string; foreground: string };
  light: { background: string; foreground: string };
}

export const KINDS: Record<HintKind, KindStyle> = {
  task: {
    label: 'To do',
    icon: '📝',
    color: '#4ec9b0',
    dark: { background: 'rgba(78, 201, 176, 0.13)', foreground: '#6fdcc6' },
    light: { background: 'rgba(0, 128, 128, 0.10)', foreground: '#0b7a6d' },
  },
  explain: {
    label: 'Explain',
    icon: '🔎',
    color: '#4fa6ff',
    dark: { background: 'rgba(79, 166, 255, 0.14)', foreground: '#6fb6ff' },
    light: { background: 'rgba(0, 90, 180, 0.10)', foreground: '#0b5cad' },
  },
  bug: {
    label: 'Bug',
    icon: '🐞',
    color: '#f14c4c',
    dark: { background: 'rgba(241, 76, 76, 0.15)', foreground: '#ff8a8a' },
    light: { background: 'rgba(229, 20, 0, 0.10)', foreground: '#c40d0d' },
  },
  'better-way': {
    label: 'Better way',
    icon: '✨',
    color: '#89d185',
    dark: { background: 'rgba(137, 209, 133, 0.13)', foreground: '#9fdcab' },
    light: { background: 'rgba(0, 128, 0, 0.10)', foreground: '#1f7a1f' },
  },
  security: {
    label: 'Security',
    icon: '🔒',
    color: '#e0a15a',
    dark: { background: 'rgba(224, 161, 90, 0.15)', foreground: '#e8b877' },
    light: { background: 'rgba(190, 105, 0, 0.12)', foreground: '#9a5300' },
  },
  design: {
    label: 'Design',
    icon: '🧩',
    color: '#c586c0',
    dark: { background: 'rgba(197, 134, 192, 0.14)', foreground: '#d9a3d4' },
    light: { background: 'rgba(101, 63, 156, 0.10)', foreground: '#653f9c' },
  },
};
