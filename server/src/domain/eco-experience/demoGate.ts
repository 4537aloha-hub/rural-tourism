import type { EcoExperienceResponse } from './types.js';

/** 演示生态结果仅在显式开启的本机演示环境中参与体验推荐和个性化重排。 */
export function gateDemoEcoExperience(
  response: EcoExperienceResponse,
  demoEnabled: boolean,
): EcoExperienceResponse {
  if (!response.isDemo) return { ...response, demoModeEnabled: false };
  if (demoEnabled) return { ...response, demoModeEnabled: true };
  return {
    ...response,
    strengths: [],
    recommendations: [],
    demoModeEnabled: false,
  };
}
