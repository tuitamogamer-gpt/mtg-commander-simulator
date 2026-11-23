export async function openLiveDeckGallery(page, seat) {
  const trigger = page.locator(seat === undefined ? '.online-deck-trigger' : `.online-deck-trigger[data-seat="${seat}"]`);
  await trigger.click({ timeout: 120000 });
  const dialog = page.locator('dialog.online-deck-dialog');
  await dialog.waitFor();
  return dialog;
}

export async function chooseLiveDeck(page, deck, { seat, library = false } = {}) {
  const dialog = await openLiveDeckGallery(page, seat);
  if (library) await dialog.locator('[data-deck-tab="library"]').click();
  await dialog.locator('.online-deck-search').fill(deck);
  await dialog.locator(`button.online-deck-option[data-deck-id=${JSON.stringify(deck)}]`).click();
}
