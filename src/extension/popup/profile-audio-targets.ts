import { presetValue, type PresetTarget } from "../../platform/settings/preset-transaction";
import { PROFILE_AUDIO_PRESETS, type ReskinProfile } from "../../platform/visuals/reskin-profile";

export function profileAudioTargets(profileAudio: ReskinProfile): PresetTarget[] {
  const targets: PresetTarget[] = [];
  const audio = PROFILE_AUDIO_PRESETS[profileAudio];
  for (const [key, label, value] of [
    ["soundEnabled", "Maxxer sound feedback", audio.miladySoundEnabled],
    ["soundsEnabled", "RemiStats sounds", audio.remistatsSoundsEnabled],
    ["soundVolume", "RemiStats sound volume", audio.remistatsSoundVolume],
    ["endOfTweetDing", "Post-reading completion ding", audio.postReadingEndOfTweetDing],
  ] as const) targets.push({ area: "sync", key, label, value: presetValue(value) });
  return targets;
}
