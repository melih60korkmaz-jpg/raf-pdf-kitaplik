/** Ücretsiz sürümde eklenebilen kitap sayısı. Var olan kitaplar bu sınırı aşsa da hiçbir zaman kilitlenmez. */
export const FREE_BOOKS = 10;

/** Daha kaç kitap eklenebilir; Pro'da sınır yoktur. */
export const roomFor = (books: number, pro: boolean) => (pro ? Infinity : Math.max(0, FREE_BOOKS - books));
