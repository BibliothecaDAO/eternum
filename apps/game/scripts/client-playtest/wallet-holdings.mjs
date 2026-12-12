export const readHoldings = (browser) =>
  browser.read(`JSON.stringify((() => {
    const rows = [...document.querySelectorAll("[data-wallet-holding]")];
    const reading = document.querySelector("[data-wallet-reading]") !== null;
    return rows.length > 0 && !reading ? rows.map((row) => ({ token: row.dataset.walletHolding, shown: row.textContent.trim() })) : null;
  })())`);
