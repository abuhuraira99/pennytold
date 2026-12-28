import { signal } from '@preact/signals';

/** True on a narrow screen, and it follows when the screen is turned. */
const narrow = matchMedia('(max-width: 760px)');
export const phone = signal(narrow.matches);
narrow.addEventListener('change', (e) => (phone.value = e.matches));

export type Look = 'dusk' | 'dawn';
const saved = (): Look => {
  try {
    const l = localStorage.getItem('pennytold-look');
    if (l === 'dusk' || l === 'dawn') return l;
  } catch {
    // A browser that keeps nothing still gets a look.
  }
  return 'dusk';
};
export const look = signal<Look>(saved());
export function setLook(l: Look): void {
  document.documentElement.dataset.look = l;
  look.value = l;
  try {
    localStorage.setItem('pennytold-look', l);
  } catch {
    // Not kept. It is only a colour.
  }
}
document.documentElement.dataset.look = look.value;
