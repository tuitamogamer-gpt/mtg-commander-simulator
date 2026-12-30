// Identical UTC windows and allowed counters on the site and the API.
// No values from the page URL, deck, chat, user or game are accepted as labels.
export const events = Object.freeze([
  'visit_day','player_day','home_view','guide_view','deck_view','video_view','tool_view',
  'learn_view','board_view','compare_view','press_view','watch_start','watch_end','play_link',
  'list_copy','comparison_open','doctor_run','power_run','trainer_run','trainer_choice',
  'calculator_run','benchmark_run','benchmark_complete','live_unavailable','live_to_solo',
  'solo_start','solo_resume','solo_action','solo_finish','daily_start','daily_finish',
  'trial_start','trial_finish','challenge_copy','challenge_download','challenge_share',
  'reel_export','slot_saved','slot_resume',
]);
// Static files and the game bundle read the same deployment marker. The API
// independently enforces its own server-side switch.
export const communityPaused = () => !!globalThis.document?.querySelector?.(
  'meta[name="mtg-community"][content="paused"],meta[name="mtg-build"][content="ios-offline"]'
);
const iso = t=>new Date(t).toISOString().slice(0,10);
export function period(now = Date.now()) {
  const today = iso(now), start = Date.parse(today);
  const offset = (new Date(start).getUTCDay()+6)%7;
  const monday = start-offset*86400000;
  return { today, index:offset, monday:iso(monday), sunday:iso(monday+6*86400000) };
}
export const validTurns = value => Number.isSafeInteger(value) && value>=1 && value<=999;
