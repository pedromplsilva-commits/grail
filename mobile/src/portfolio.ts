/**
 * The portfolio: cards this install is setting aside to send for grading.
 *
 * Deliberately separate from the centering checker's own "My checked cards", which lives inside
 * the checker's WebView and keeps measurements. This list is the simpler, earlier thing — a name
 * and a note, kept locally, before a card has necessarily been measured at all. Local-only, like
 * `device.ts`'s id: there is no server concept of a portfolio, so nothing here is synced or sent
 * anywhere.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'ptw.portfolio';

export type PortfolioCard = {
  id: string;
  name: string;
  note: string | null;
  addedAt: string;
};

function mint(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isCard(value: unknown): value is PortfolioCard {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    (v.note === null || typeof v.note === 'string') &&
    typeof v.addedAt === 'string'
  );
}

export async function loadPortfolio(): Promise<PortfolioCard[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isCard) : [];
  } catch {
    // A corrupted value is treated as an empty portfolio rather than crashing the screen — the
    // same bargain `device.ts` makes for a stored value that no longer fits its shape.
    return [];
  }
}

async function save(cards: PortfolioCard[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(cards));
}

export async function addCard(name: string, note: string | null): Promise<PortfolioCard[]> {
  const cards = await loadPortfolio();
  const next = [{ id: mint(), name, note, addedAt: new Date().toISOString() }, ...cards];
  await save(next);
  return next;
}

export async function removeCard(id: string): Promise<PortfolioCard[]> {
  const next = (await loadPortfolio()).filter((c) => c.id !== id);
  await save(next);
  return next;
}
