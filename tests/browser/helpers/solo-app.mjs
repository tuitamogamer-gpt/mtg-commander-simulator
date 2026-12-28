import {fileURLToPath} from 'node:url';
import express from 'express';
import {createAccountHandler, MemoryAccountStore} from '../../../api/account.js';

export const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));

// Solo pages check for public tables on localhost. Match the private room
// server response while keeping unrelated 404s visible to the browser test.
export function privateTables(request, response, next) {
  if (request.query.tables === undefined) return next();
  response.json({ok:true, serverTables:false});
}

export function soloApp(root = projectRoot) {
  return express()
    .get('/api/ws', privateTables)
    .use('/api/account', createAccountHandler({store:new MemoryAccountStore(), limiter:null}))
    .use(express.static(root));
}

// Card definitions are available before setup finishes drawing. Waiting for
// the deck list prevents a late setup render from covering a test table.
export async function openSoloDeckPicker(page) {
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.locator('#setup .deckentry').first().waitFor({state:'visible', timeout:90000});
}
