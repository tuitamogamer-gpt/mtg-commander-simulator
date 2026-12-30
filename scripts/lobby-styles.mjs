import { basename } from 'node:path';
import { transform } from 'esbuild';
import postcss from 'postcss';

// Reuse the real menu rules, including responsive and accessibility overrides.
// The full cascade loads separately for the setup screens and table.
const wholeSheets = new Set([
  'design-system.css', 'eclipse.css', 'experience-theme.css', 'deck-compass.css',
  // Shared hands, practice positions and the other menu dialogs can open
  // before the table bundles finish, especially on the first visit.
  'quick-match.css', 'player-home.css', 'combat-lab.css', 'combat-formations.css', 'defense-plans.css',
  'turn-trials.css', 'table-compass.css', 'replay-practice.css', 'table-studio.css',
  'deck-atlas.css', 'daily-pod.css', 'account-experience.css',
]);
const menu = /\.(?:sr-only\b|mainmenu|lobby-|gameicon|solo-formats|std-entry|tt-invite|tc-demo-|ts-actions|ts-message|watch-spells)|#setup\[data-app-view=["']?home/;
const globalElement = /^(?:\*|:root|::selection|:where\(button|html\b|body(?:$|:)|(?:a|h[1-6]|p|img|button|input|select|textarea|summary|#game)(?:$|:))/;
const setup = /^#setup(?:$|:|\s+(?:h1|:is\(|\[hidden\]|>\s*\*))/;

export function lobbyRules(file, css) {
  if (wholeSheets.has(basename(file))) return css;
  const root = postcss.parse(css, { from:file });
  root.walkAtRules(/keyframes$/, rule => {
    if (!/lobby|menu|scene|hero|loading|eclipse/i.test(rule.params)) rule.remove();
  });
  root.walkRules(rule => {
    if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
    if (menu.test(rule.selector)) return;
    if (!rule.selectors.some(s => globalElement.test(s) || setup.test(s))) rule.remove();
  });
  root.walkComments(comment => comment.remove());
  root.walkAtRules(rule => {
    if (rule.nodes && !rule.nodes.length) rule.remove();
  });
  return root.toString();
}

// Whitespace only. Preserve class names, rule order and custom properties.
export async function compactCSS(css) {
  const result = await transform(css, { loader:'css', minifyWhitespace:true, charset:'utf8' });
  return result.code;
}
