// src/services/storageService.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AdvancedSettings,
  DEFAULT_ADVANCED_SETTINGS,
  HistoryItem,
} from '../types/post';

const SETTINGS_KEY = '@fb_reup/advanced_settings_v1';
const HISTORY_KEY = '@fb_reup/history_v1';
const MAX_HISTORY_ITEMS = 25;

export async function loadAdvancedSettings(): Promise<AdvancedSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ADVANCED_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AdvancedSettings>;
    return {
      ...DEFAULT_ADVANCED_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_ADVANCED_SETTINGS };
  }
}

export async function saveAdvancedSettings(
  settings: AdvancedSettings
): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Non-fatal storage error
  }
}

export async function loadHistory(): Promise<HistoryItem[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function pushHistoryItem(item: HistoryItem): Promise<HistoryItem[]> {
  const existing = await loadHistory();
  const filtered = existing.filter((h) => h.sourceUrl !== item.sourceUrl);
  const next = [item, ...filtered].slice(0, MAX_HISTORY_ITEMS);
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal storage error
  }
  return next;
}

export async function removeHistoryItem(id: string): Promise<HistoryItem[]> {
  const existing = await loadHistory();
  const next = existing.filter((h) => h.id !== id);
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

export async function clearHistory(): Promise<void> {
  try {
    await AsyncStorage.removeItem(HISTORY_KEY);
  } catch {
    // Non-fatal
  }
}
