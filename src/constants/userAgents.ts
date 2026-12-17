// src/constants/userAgents.ts
import { UserAgentPreset } from '../types/post';

export const USER_AGENTS: Record<Exclude<UserAgentPreset, 'custom'>, string> = {
  mobile:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
  desktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
  crawler: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
};

export function resolveUserAgent(preset: UserAgentPreset, customUa: string): string {
  if (preset === 'custom' && customUa.trim().length > 0) {
    return customUa.trim();
  }
  if (preset === 'custom') {
    return USER_AGENTS.mobile;
  }
  return USER_AGENTS[preset];
}
