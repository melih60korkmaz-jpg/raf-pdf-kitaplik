import { emaSpeech } from '../src/features/audio/ema/synth.ts';
import { numberWords, pieces, spokenTurkish } from '../src/features/audio/ema/spoken.ts';
import { createServer } from 'node:http';
import { NeuralSpeaker } from '../src/features/audio/neuralSpeaker.ts';
import { cleanServerUrl, synthesize, voiceKey } from '../src/services/voice/voiceServer.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { migrate } from '../src/database/migrations/index.ts';
import { deleteBook, listBooks, savePosition, setCover, updateBook } from '../src/database/repositories/bookRepository.ts';
import { createFolder, deleteFolder, listFolders, moveBooks, moveFolders } from '../src/database/repositories/folderRepository.ts';
import { DEFAULT_SETTINGS, loadSettings, saveSetting } from '../src/database/repositories/settingsRepository.ts';
import { addChapter, deleteChapter, importOutline, listChapters, listReadPages, markPagesRead, updateChapter } from '../src/database/repositories/chapterRepository.ts';
import { chapterAt, chapterProgress, neighborChapter } from '../src/features/chapters/chapters.ts';
import { pageFraction, percent, scrubSpeed } from '../src/features/pdf-reader/scrub.ts';
import { listActivities } from '../src/database/repositories/activityRepository.ts';
import { groupByDay } from '../src/features/history/groupByDay.ts';
import { deleteRecord, deskCounts, listRecords, saveRecord } from '../src/database/repositories/deskRepository.ts';
import { cleanWord, exampleSentence, filterWords, parseDate, searchNotes, searchQuotes, shortDate, wordCategories } from '../src/features/desk/desk.ts';
import { deleteTheme, listThemes, saveTheme } from '../src/database/repositories/themeRepository.ts';
import type { SqlDb } from '../src/database/types.ts';
import { analyzePage, type Quad } from '../src/services/pdf/pageAnalysis.ts';
import { contrast, isDarkTheme, parseHex, readability, READING_THEMES, resolveTheme } from '../src/services/pdf/readingTheme.ts';
import type { Book, Chapter } from '../src/types/models.ts';
import type { Manifest } from '../src/services/backup/backupFormat.ts';
import { booksUnder, childFolders, folderNameError, folderPath } from '../src/features/library/folders.ts';
import { queryBooks } from '../src/features/library/query.ts';
import { coverGrid, packShelves, spineWidth } from '../src/features/library/shelfLayout.ts';
import { continueBook, summarize } from '../src/features/statistics/summary.ts';
import { importPdf, type BookFiles } from '../src/services/file-import/importPdf.ts';
import { hasPdfHeader, titleFromFileName } from '../src/services/file-import/pdf.ts';
import { formatBytes, greetingFor, initials } from '../src/utils/format.ts';
import { searchKey, trCompare } from '../src/utils/turkish.ts';
import { addBookmark, addHighlight, addNote, deleteMark, listBookmarks, listHighlights, listNotes, updateNote } from '../src/database/repositories/marksRepository.ts';
import { insertSession, listSessions } from '../src/database/repositories/sessionRepository.ts';
import { SpeechController } from '../src/features/audio/speechController.ts';
import { fixEncoding, pageSentences, splitSentences, toSpeech } from '../src/features/audio/textCleaning.ts';
import { dailyAverage, finishForecast, formatDuration, lastDays, monthDays, periods, readingSummary, streak } from '../src/features/statistics/reading.ts';
import { clock, elapsedOf, pauseTimer, remainingOf, resumeTimer, shouldAutoResume, startTimer } from '../src/features/timer/timer.ts';
import { SessionTracker } from '../src/features/statistics/sessionTracker.ts';
import { readHeader, writeHeader } from '../src/services/backup/backupFormat.ts';
import { collectManifest, planRestore, restoreInto } from '../src/services/backup/restoreData.ts';
import { insertRecords, collectRecords, turnRects } from '../src/database/repositories/recordsRepository.ts';
import { transaction } from '../src/database/transaction.ts';
import { exportBlocks, collectExport, EXPORT_KINDS } from '../src/services/export/exportData.ts';
import { toJson, toMarkdown, toText } from '../src/services/export/formats.ts';
import { toPdf } from '../src/services/export/pdfWriter.ts';
import { addOutput, replaceOutput } from '../src/services/pdf-tools/saveOutput.ts';
import { changeOf, estimateBytes, movePages, pagesOf, parseRanges, rotatePages, splitAt, splitByChapters, splitEvery } from '../src/features/pdf-tools/pageList.ts';
import { FREE_BOOKS, roomFor } from '../src/features/pro/limits.ts';
import { landscapeReading, textLayout } from '../src/features/pdf-reader/landscape.ts';
import { headingIndex } from '../src/services/pdf/textMatch.ts';
import { layoutLines } from '../src/services/pdf/textLines.ts';
import { findAll } from '../src/services/pdf/textMatch.ts';
import { plausibleAuthor } from '../src/services/pdf/metadata.ts';
import { neighborSpread, spreadPages, spreadStart } from '../src/services/pdf/spreads.ts';

function openDb(raw = new DatabaseSync(':memory:')): SqlDb {
  return {
    execAsync: async (sql) => void raw.exec(sql),
    runAsync: async (sql, params) => raw.prepare(sql).run(...params),
    getAllAsync: async (sql, params) => raw.prepare(sql).all(...params) as never,
    getFirstAsync: async (sql, params) => (raw.prepare(sql).get(...params) ?? null) as never,
  };
}

async function freshDb() {
  const db = openDb();
  await migrate(db);
  return db;
}

function memoryFiles(sources: Record<string, string>) {
  const stored = new Map<string, string>();
  const read = (path: string) => stored.get(path) ?? assert.fail(`dosya yok: ${path}`);
  const files: BookFiles = {
    copyIn: async (uri, path) => void stored.set(path, sources[uri]),
    readHead: async (path) => new TextEncoder().encode(read(path).slice(0, 1024)),
    size: (path) => read(path).length,
    hash: async (path) => createHash('md5').update(read(path)).digest('hex'),
    move: async (from, to) => {
      stored.set(to, read(from));
      stored.delete(from);
    },
    remove: (path) => void stored.delete(path),
  };
  return { files, stored };
}

const md5 = (text: string) => createHash('md5').update(text).digest('hex');
/** Dosya içerikleri önemsizken yedek: her dosya "veri" sayılır. */
const collect = async (db: SqlDb) => (await collectManifest(db, async () => ({ size: 4, hash: md5('veri') }))).manifest;

/** Yedeği bellekteki dosyalara geri yükler; `body` dosyaların art arda içeriği. */
async function restore(db: SqlDb, manifest: Manifest, { merge = false, body = 'veri'.repeat(manifest.files.length), stored = new Map<string, string>() } = {}) {
  const bytes = Buffer.from(body, 'latin1');
  let offset = 0;
  const result = await restoreInto(
    db,
    { read: async (n) => Uint8Array.from(bytes.subarray(offset, (offset += n))), skip: (n) => void (offset += n) },
    {
      write: async (path, fill) => {
        let text = '';
        try {
          await fill({ write: async (b) => void (text += Buffer.from(b).toString('latin1')) });
        } finally {
          stored.set(path, text);
        }
      },
      hash: async (path) => md5(stored.get(path)!),
      move: async (from, to) => {
        assert.ok(!stored.has(to));
        stored.set(to, stored.get(from)!);
        stored.delete(from);
      },
      remove: (path) => void stored.delete(path),
    },
    manifest,
    await planRestore(db, manifest),
    merge,
  );
  return result;
}

const PDF = '%PDF-1.7\nörnek içerik\n%%EOF';

test('Türkçe arama ve sıralama', () => {
  assert.equal(searchKey('İSTANBUL Şiirleri'), 'istanbul siirleri');
  assert.equal(searchKey('IŞIK'), 'isik');
  const sorted = ['Zaman', 'Çalıkuşu', 'Iğdır', 'İnce Memed', 'Cesur', 'Dune', 'Şeker', 'Sefiller'].sort(trCompare);
  assert.deepEqual(sorted, ['Cesur', 'Çalıkuşu', 'Dune', 'Iğdır', 'İnce Memed', 'Sefiller', 'Şeker', 'Zaman']);
});

test('biçimlendirme', () => {
  assert.equal(formatBytes(900), '900 B');
  assert.equal(formatBytes(1536), '1,5 KB');
  assert.equal(formatBytes(25 * 1024 * 1024), '25 MB');
  assert.equal(initials('ilker ışık'), 'İI');
  assert.equal(greetingFor(new Date(2026, 0, 1, 8)), 'Günaydın');
  assert.equal(greetingFor(new Date(2026, 0, 1, 2)), 'İyi geceler');
});

test('PDF başlığı ve dosya adından başlık', () => {
  assert.ok(hasPdfHeader(new TextEncoder().encode('junk\n%PDF-1.4')));
  assert.ok(!hasPdfHeader(new TextEncoder().encode('<html>')));
  assert.ok(!hasPdfHeader(new Uint8Array()));
  // iOS dosya adları ayrışık (NFD) Unicode gelebilir.
  assert.equal(titleFromFileName('Çalıkuşu_-_Reşat.PDF'.normalize('NFD')).title, 'Çalıkuşu - Reşat');
  assert.equal(titleFromFileName('.pdf').title, 'Adsız kitap');
});

test('geçiş tekrar çalıştırılabilir', async () => {
  const db = await freshDb();
  await migrate(db);
  assert.deepEqual(await listBooks(db), []);
});

test('içe aktarma: ekleme, tekrar, geçersiz, iptal; artık dosya kalmaz', async () => {
  const db = await freshDb();
  const { files, stored } = memoryFiles({ a: PDF, b: PDF, bad: 'merhaba', empty: '', c: `${PDF}c` });

  const added = await importPdf(db, files, { uri: 'a', name: 'Kürk Mantolu Madonna.pdf' });
  assert.equal(added.status, 'added');
  assert.equal(stored.size, 1);

  const duplicate = await importPdf(db, files, { uri: 'b', name: 'kopya.pdf' });
  assert.deepEqual(duplicate, { status: 'duplicate', name: 'kopya.pdf', existingTitle: 'Kürk Mantolu Madonna' });
  assert.equal((await importPdf(db, files, { uri: 'bad', name: 'x.pdf' })).status, 'invalid');
  assert.equal((await importPdf(db, files, { uri: 'empty', name: 'y.pdf' })).status, 'invalid');

  let checks = 0;
  const cancelled = await importPdf(db, files, { uri: 'c', name: 'c.pdf' }, () => ++checks > 1);
  assert.equal(cancelled.status, 'cancelled');

  assert.equal(stored.size, 1);
  assert.equal((await listBooks(db)).length, 1);
});

test('içe aktarma: kayıt veya kopyalama hatasında dosya silinir', async () => {
  const db = await freshDb();
  const { files, stored } = memoryFiles({ a: PDF });
  const failingDb: SqlDb = { ...db, runAsync: async () => Promise.reject(new Error('disk dolu')) };
  const result = await importPdf(failingDb, files, { uri: 'a', name: 'a.pdf' });
  assert.equal(result.status, 'failed');
  assert.equal(stored.size, 0);
  const copyFails = { ...files, copyIn: async () => Promise.reject(new Error('erişim yok')) };
  assert.equal((await importPdf(db, copyFails, { uri: 'a', name: 'a.pdf' })).status, 'failed');
});

test('güncelleme, silme ve ilişkili kayıtlar', async () => {
  const raw = new DatabaseSync(':memory:');
  const db = openDb(raw);
  await migrate(db);
  const { files } = memoryFiles({ a: PDF });
  const result = await importPdf(db, files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  const { id } = result.book;

  await updateBook(db, id, { title: "O'Brien'ın Kitabı", readingStatus: 'completed', isFavorite: true }, 123);
  let [book] = await listBooks(db);
  assert.equal(book.title, "O'Brien'ın Kitabı");
  assert.equal(book.completedAt, 123);
  assert.ok(book.isFavorite);
  await updateBook(db, id, { readingStatus: 'reading' });
  [book] = await listBooks(db);
  assert.equal(book.completedAt, null);
  assert.equal(continueBook([book])?.id, id);

  raw.prepare('INSERT INTO bookmarks VALUES (?,?,?,?,?)').run('m', id, 1, 't', 1);
  await deleteBook(db, id);
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM bookmarks').get()!.n, 0);
  assert.deepEqual(await listBooks(db), []);
});

test('ayarlar kalıcı; bozuk değer varsayılana döner', async () => {
  const db = await freshDb();
  assert.deepEqual(await loadSettings(db), DEFAULT_SETTINGS);
  await saveSetting(db, 'userName', 'Şule');
  await saveSetting(db, 'dailyGoalMinutes', 30);
  await saveSetting(db, 'dailyGoalMinutes', 45);
  await db.runAsync("INSERT INTO settings VALUES ('themeMode', '{bozuk')", []);
  assert.deepEqual(await loadSettings(db), { ...DEFAULT_SETTINGS, userName: 'Şule', dailyGoalMinutes: 45 });
});

test('kitaplık sorgusu ve özetler', () => {
  const base = {
    filePath: '', fileSize: 10, contentHash: '', pageCount: null, coverUri: null, lastReadPage: 1, progress: 0,
    completedAt: null, collectionId: null, zoom: 1, readingTheme: null, chaptersImported: false,
  };
  const books = [
    { ...base, id: '1', title: 'Zeytin', author: 'Ömer', addedAt: 1, lastOpenedAt: 9, readingStatus: 'reading' as const, isFavorite: false },
    { ...base, id: '2', title: 'Ada', author: 'Işıl', addedAt: 2, lastOpenedAt: null, readingStatus: 'unread' as const, isFavorite: true },
  ];
  const ids = (list: { id: string }[]) => list.map((b) => b.id);
  assert.deepEqual(ids(queryBooks(books, '', 'all', 'title')), ['2', '1']);
  assert.deepEqual(ids(queryBooks(books, '', 'all', 'author')), ['2', '1']);
  assert.deepEqual(ids(queryBooks(books, '', 'all', 'addedAt')), ['2', '1']);
  assert.deepEqual(ids(queryBooks(books, '', 'all', 'lastOpenedAt')), ['1', '2']);
  assert.deepEqual(ids(queryBooks(books, 'omer', 'all', 'title')), ['1']);
  assert.deepEqual(ids(queryBooks(books, '', 'favorite', 'title')), ['2']);
  assert.deepEqual(ids(queryBooks(books, '', 'completed', 'title')), []);
  assert.equal(summarize(books).totalBytes, 20);
  assert.equal(continueBook(books)?.id, '1');
});

test('klasörler: iç içe, taşıma, ad denetimi; silmek kitap silmez', async () => {
  const db = await freshDb();
  let folders = await listFolders(db);
  assert.deepEqual(childFolders(folders, null).map((f) => f.name), ['Psikoloji', 'Romanlar']);

  const roman = folders.find((f) => f.name === 'Romanlar')!;
  const turk = await createFolder(db, 'Türk Romanı', roman.id);
  const klasik = await createFolder(db, 'Klasikler', turk);
  const { files } = memoryFiles({ a: PDF, b: `${PDF}b` });
  await importPdf(db, files, { uri: 'a', name: 'a.pdf' }, undefined, klasik);
  await importPdf(db, files, { uri: 'b', name: 'b.pdf' });
  folders = await listFolders(db);
  let books = await listBooks(db);
  assert.equal(booksUnder(folders, books, roman.id).length, 1);
  assert.deepEqual(folderPath(folders, klasik).map((f) => f.name), ['Romanlar', 'Türk Romanı', 'Klasikler']);
  assert.ok(folderNameError(folders, ' TÜRK ROMANI ', roman.id));
  assert.equal(folderNameError(folders, 'Türk Romanı', null), null);
  assert.ok(folderNameError(folders, '  ', null));

  await moveBooks(db, books.map((b) => b.id), turk);
  await deleteFolder(db, folders.find((f) => f.id === turk)!);
  folders = await listFolders(db);
  books = await listBooks(db);
  assert.equal(books.length, 2);
  assert.ok(books.every((b) => b.collectionId === roman.id));
  assert.equal(folders.find((f) => f.id === klasik)!.parentId, roman.id);
});

test('raf dizilimi ve kapak kaydı', async () => {
  assert.equal(spineWidth(null), 32);
  assert.equal(spineWidth(10), 28);
  assert.equal(spineWidth(5000), 44);
  assert.deepEqual(packShelves([40, 40, 40, 200, 10], (w) => w, 100, 1), [[40, 40], [40], [200], [10]]);
  assert.deepEqual(packShelves([], (w: number) => w, 100, 1), []);

  const db = await freshDb();
  const { files } = memoryFiles({ a: PDF });
  const result = await importPdf(db, files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  await setCover(db, result.book.id, 312, 'covers/a.jpg');
  const [book] = await listBooks(db);
  assert.equal(book.pageCount, 312);
  assert.equal(book.coverUri, 'covers/a.jpg');
});

test('metin eşleştirme: boşluk, tire ve büyük harf farkı yok sayılır', () => {
  const text = 'İnsanın an-\nlam arayışı ve ANLAM';
  assert.deepEqual(findAll(text, 'anlam').map(([a, b]) => text.slice(a, b)), ['an-\nlam', 'ANLAM']);
  assert.equal(findAll(text, 'insanın')[0][0], 0);
  assert.deepEqual(findAll(text, '   '), []);
});

const L = (text: string, paragraph = false) => ({ text, paragraph });
const said = (page: number, pages: Parameters<typeof pageSentences>[1]) => pageSentences(page, pages).map((s) => s.say);

test('sesli okuma metni temizlenir', () => {
  const lines = [L('KÜRK MANTOLU MADONNA 12', true), L('Raif Efendi sessiz bir adam-', true), L('dı. Dr. Ahmet A. Bey geldi.'), L('"Nasılsın?" dedi. 3. bölüm'), L('burada biter…'), L('13', true)];
  const other = { page: 11, lines: [L('KÜRK MANTOLU MADONNA 11', true), L('Bitti.')] };
  assert.deepEqual(said(12, [other, { page: 12, lines }]), ['Raif Efendi sessiz bir adamdı.', 'Doktor Ahmet A. Bey geldi.', '"Nasılsın?" dedi.', '3. bölüm burada biter…']);
  assert.ok(said(1, [{ page: 1, lines: [L('a '.repeat(600), true)] }]).every((s) => s.length <= 420));
  assert.deepEqual(said(1, []), []);
  assert.deepEqual(splitSentences('Geldi. Gitti.'), ['Geldi.', 'Gitti.']);
});

test('sesli okuma: sayfayı aşan cümle bir kez ve bütün okunur', () => {
  const pages = [
    { page: 14, lines: [L('Önceki sayfa bitti.', true), L('Bu kaynakları, Char-')] },
    { page: 15, lines: [L('Teşekkür', true), L('17', true), L('les Darwin’in eserleriyle birlikte. kitabın sonunda', true), L('bulabilirsiniz.'), L('Bu isimler çok değerli.', true)] },
    { page: 16, lines: [L('18', true), L('Teşekkür', true), L('Yeni sayfa.', true)] },
  ];
  assert.deepEqual(said(14, pages), ['Önceki sayfa bitti.', 'Bu kaynakları, Charles Darwin’in eserleriyle birlikte, kitabın sonunda bulabilirsiniz.']);
  assert.deepEqual(said(15, pages), ['Bu isimler çok değerli.']);
  assert.equal(pageSentences(14, pages)[1].mark, 'Bu kaynakları, Char-');
});

test('sesli okuma: okunuş düzeltmeleri', () => {
  assert.equal(toSpeech('İnsanların %60’ı böyledir.12'), 'İnsanların yüzde 60’ı böyledir.');
  assert.equal(toSpeech('T e ş e k k ü r'), 'Teşekkür');
  assert.equal(toSpeech('BEDEN DİLİ ve ABD'), 'Beden Dili ve ABD');
  assert.equal(toSpeech('Elma, armut vb. meyveler, bkz. s. 12'), 'Elma, armut ve benzeri meyveler, bakınız sayfa 12');
  assert.equal(toSpeech('Giriş ........ 7'), 'Giriş, 7');
  assert.equal(fixEncoding('þimdi aðýr'), 'şimdi ağır');
});

test('satır düzeni: eğik tarama, sözcük araları, girinti ve iki sütun', () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y: y + x * 0.012, width: text.length * 5, height: 10 });
  const row = (text: string, x: number, y: number) => {
    let at = x;
    return text.split(' ').map((w) => (at += w.length * 5 + 4, word(w, at - w.length * 5 - 4, y)));
  };
  const text = 'bir iki üç dört beş altı yedi sekiz dokuz on onbir oniki onüç';
  const page = [...row('Teşekkür', 40, 20), ...row('17', 330, 18), ...row(text, 40, 50), ...row(text, 40, 64), ...row(text.slice(4), 58, 78), ...row(text, 40, 92)];
  const lines = layoutLines(page.reverse());
  assert.deepEqual(lines.map((l) => l.text), ['Teşekkür', '17', text, text, text.slice(4), text]);
  assert.deepEqual(lines.slice(2).map((l) => l.paragraph), [true, false, true, false]);
  const columns = Array.from({ length: 8 }, (_, i) => [...row(`sol sütunun satırı no ${i}`, 40, 50 + i * 14), ...row(`sağ sütunun satırı no ${i}`, 200, 50 + i * 14)]).flat();
  assert.deepEqual(layoutLines(columns).map((l) => l.text.slice(0, 3)), [...Array(8).fill('sol'), ...Array(8).fill('sağ')]);
});

test('sesli okuma denetimi: sırayla okur, duraklatır, boş sayfayı atlar', () => {
  const S = (say: string) => ({ say, mark: say, pause: 0 });
  const spoken: string[] = [];
  let done = () => {};
  const requested: number[] = [];
  const controller = new SpeechController(
    { speak: (text, cb) => { spoken.push(text); done = cb.onDone; }, stop: () => {} },
    (page) => requested.push(page),
    () => 3,
    () => {},
  );
  controller.start(1);
  controller.provide(1, [S('Bir.'), S('İki.')]);
  const stale = done;
  controller.pause();
  stale();
  assert.equal(controller.state.index, 0);
  controller.resume();
  done();
  done();
  assert.equal(controller.state.status, 'loading');
  controller.provide(2, []);
  controller.provide(3, [S('Üç.')]);
  done();
  assert.equal(controller.state.status, 'idle');
  assert.deepEqual(spoken, ['Bir.', 'Bir.', 'İki.', 'Üç.']);
  assert.deepEqual(requested, [1, 2, 3]);
});

test('sesli okuma: Roma rakamı ve sıra sayısı cümleyi bölmez', () => {
  assert.deepEqual(splitSentences('II. Mehmet geldi. 1. Dünya Savaşı bitti. XIX. yüzyıl.'), ['II. Mehmet geldi.', '1. Dünya Savaşı bitti.', 'XIX. yüzyıl.']);
  assert.equal(toSpeech('II. Mehmet ve XIX. yüzyıl'), 'ikinci Mehmet ve on dokuzuncu yüzyıl');
  assert.equal(toSpeech('V. Woolf, XVIII'), 'V. Woolf, XVIII');
  assert.equal(toSpeech('XX. yüzyıl'), 'yirminci yüzyıl');
});

test('sesli okuma: paragraf, saniye ve seçilen yerden başlama', () => {
  const S = (mark: string, paragraph: number) => ({ say: mark, mark, pause: 0, paragraph });
  const page = [S('Bir insan geldi.', 0), S('Sonra gitti.', 0), S('x'.repeat(300), 1), S('Yeni gün başladı.', 2)];
  const asked: number[] = [];
  const c = new SpeechController({ speak: () => {}, stop: () => {} }, (p) => asked.push(p), () => 2, () => {});
  c.start(1, 'gitti. ' + 'x'.repeat(9));
  c.provide(1, page);
  assert.equal(c.state.index, 1);
  c.skip(1);
  assert.equal(c.state.index, 2);
  c.skip(-1);
  assert.equal(c.state.index, 0);
  c.seek(15);
  assert.equal(c.state.index, 3);
  c.seek(-15);
  assert.equal(c.state.index, 2);
  c.seek(-90);
  assert.equal(c.state.index, 0);
  c.seek(90);
  assert.deepEqual([c.state.status, c.state.page, asked.join()], ['loading', 2, '1,2']);
});

test('yapay zekâ sesi: sıradakini hazırlar, gereksiz isteği iptal eder, hatada durur', async () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const S = (say: string) => ({ say, mark: say, pause: 0 });
  const loads: string[] = [];
  const aborted: string[] = [];
  const played: string[] = [];
  let end = () => {};
  const speaker = new NeuralSpeaker(
    async (text, signal) => {
      loads.push(text);
      signal.addEventListener('abort', () => aborted.push(text));
      if (text === 'bozuk') throw new Error('Sunucu yok');
      if (text === 'yavaş') await new Promise(() => {});
      return text;
    },
    { play: (uri, onEnd) => { played.push(uri); end = onEnd; }, stop: () => {} },
  );
  const asked: number[] = [];
  const c = new SpeechController(speaker, (p) => asked.push(p), () => 2, () => {});
  c.start(1);
  c.provide(1, [S('a'), S('b')]);
  assert.equal(c.state.buffering, true);
  await tick();
  assert.equal(c.state.buffering, false);
  // Sayfa bitmeden sonraki sayfanın metni ve sesi hazırlanır.
  assert.deepEqual([asked, [...new Set(loads)]], [[1, 2], ['a', 'b']]);
  c.provide(2, [S('c'), S('yavaş'), S('bozuk')]);
  await tick();
  assert.deepEqual([...new Set(loads)], ['a', 'b', 'c', 'yavaş']);
  end(); await tick(); end(); await tick();
  assert.deepEqual([played, c.state.page, asked], [['a', 'b', 'c'], 2, [1, 2]]);
  c.skip(1); c.start(2); c.provide(2, [S('bozuk')]);
  await tick();
  assert.deepEqual([c.state.status, c.state.notice], ['paused', 'Sunucu yok']);
  assert.ok(aborted.includes('yavaş'));
});

test('Ema: sayı, tarih, birim ve kısaltma okunuşu', () => {
  assert.equal(numberWords('1001'), 'bin bir');
  assert.equal(numberWords('2311000'), 'iki milyon üç yüz on bir bin');
  const says: [string, string][] = [
    ["29 Mayıs 1453'te İstanbul", 'yirmi dokuz mayıs bin dört yüz elli üçte istanbul'],
    ['15.10.2026 tarihinde', 'on beş ekim iki bin yirmi altı tarihinde'],
    ["saat 14:30'da, 9:05", 'saat on dört otuzda, dokuz sıfır beş'],
    ['1.250.000 TL, ₺45, 3,5 km', 'bir milyon iki yüz elli bin lira, kırk beş lira, üç virgül beş kilometre'],
    ["%60'ı ve 2'şer, 12'nci, 4'ü", 'yüzde altmışı ve ikişer, on ikinci, dördü'],
    ['1914-1918 yılları, 10-15 kişi', 'bin dokuz yüz on dört ile bin dokuz yüz on sekiz yılları, on ila on beş kişi'],
    ["21. yüzyıl, 1. Dünya Savaşı, TBMM ABD'nin", 'yirmi birinci yüzyıl, birinci dünya savaşı, te be me me a be denin'],
    ['Hâlâ “güzel” mi… BU VE ŞU', 'hala "güzel" mi... bu ve şu'],
  ];
  for (const [written, spoken] of says) assert.equal(spokenTurkish(written), spoken);
  assert.match(spokenTurkish('α 漢字 😀 w'), /^[ a-z]*$/);
});

test('Ema: uzun metin bölünür, harf kaybolmaz, ses dosyası düzgün', async () => {
  const text = spokenTurkish('Uzun bir cümle, virgüllerle sürüp gidiyor. '.repeat(12) + 'son');
  const parts = pieces(text);
  assert.ok(parts.length > 2 && parts.every((p) => p.text.length <= 181 && /[.!?]$/.test(p.text)));
  assert.equal(parts.map((p) => p.text).join(' ').replace(/[^\p{L}]/gu, ''), text.replace(/[^\p{L}]/gu, ''));
  assert.deepEqual(pieces('... , -'), []);
  const fed: Record<string, { data: ArrayLike<number>; dims: number[] }>[] = [];
  const runtime = {
    text: { run: async (f: never) => { fed.push(f); const n = (f as { ids: { data: Int32Array } }).ids.data.length; return { h: { data: null }, dur: { data: new Float32Array(n).fill(2) } }; } },
    sound: { run: async (f: never) => { fed.push(f); return { z: { data: null } }; } },
    decoder: { run: async () => ({ audio: { data: new Int16Array([1, -2, 3]) } }) },
    tensor: (type: string, data: unknown, dims: number[]) => ({ type, data, dims }),
  };
  const file = await emaSpeech(runtime as never, 'Ali geldi', new AbortController().signal);
  // "ali " 4 harf, "geldi." 6 harf; harf başına iki kare.
  assert.deepEqual([...Array.from(fed[1].cw.data)], [0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([fed[1].fw.dims, Array.from(fed[1].fw.data).filter((w) => w === 0).length], [[1, 20], 8]);
  assert.deepEqual([fed[1].noise.dims, fed[1].noise.data.length], [[1, 4, 20, 64], 5120]);
  assert.equal(file.length, 50);
  assert.equal(new DataView(file.buffer).getUint32(40, true), 6);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(emaSpeech(runtime as never, 'Ali', stop.signal));
});

test('ses sunucusu istemcisi: adres, bekleme, yeniden deneme ve yetki', async () => {
  assert.equal(cleanServerUrl(' https://ses.ornek.com/ '), 'https://ses.ornek.com');
  assert.equal(cleanServerUrl('http://ornek.com'), null);
  assert.equal(cleanServerUrl('http://192.168.1.5:7860'), 'http://192.168.1.5:7860');
  assert.notEqual(voiceKey('ema', 'Merhaba.'), voiceKey('ayse', 'Merhaba.'));
  let busy = 1;
  const seen: string[] = [];
  const server = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    const send = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.headers.authorization !== 'Bearer dogru') return send(401, {});
    if (req.url === '/tts/generate') return busy-- > 0 ? send(429, {}) : send(200, { id: 'j', status: 'running' });
    if (req.url === '/tts/jobs/j') return send(200, { id: 'j', status: 'done' });
    res.end(Buffer.from([1, 2, 3]));
  });
  await new Promise<void>((r) => server.listen(0, r));
  const url = `http://localhost:${(server.address() as { port: number }).port}`;
  const never = new AbortController().signal;
  assert.deepEqual([...(await synthesize({ url, code: 'dogru' }, 'a', 'ema', never, 1))], [1, 2, 3]);
  assert.equal(seen.filter((s) => s.includes('generate')).length, 2);
  await assert.rejects(synthesize({ url, code: 'yanlis' }, 'a', 'ema', never, 1), /Erişim kodu geçersiz/);
  server.close();
  await assert.rejects(synthesize({ url: 'http://localhost:1', code: 'x' }, 'a', 'ema', never, 1), /ulaşılamadı/);
});

test('okuma süresi: açık bırakılan kitap sayılmaz', () => {
  const minute = 60_000;
  const t = new SessionTracker([1], 0);
  t.activity(1 * minute, [2]);
  t.activity(2 * minute, [3]);
  t.activity(32 * minute, [3]); // yarım saat hareketsiz
  t.activity(33 * minute, [4]);
  const session = t.finish(90 * minute)!;
  assert.equal(session.duration, 4 * 60);
  assert.equal(session.pagesRead, 4);
  assert.deepEqual([session.startPage, session.endPage], [1, 4]);
  // Çift sayfada açılımın iki sayfası da sayılır.
  const spread = new SessionTracker([2, 3], 0);
  spread.activity(minute, [4, 5]);
  assert.equal(spread.finish(2 * minute)!.pagesRead, 4);
  assert.equal(new SessionTracker([1], 0).finish(5_000), null);
  assert.equal(new SessionTracker([1], 0).finish(60 * minute)!.duration, 60);
});

test('istatistik: gün, seri ve en çok okunan', () => {
  const at = (day: number) => new Date(2026, 2, day, 21).getTime();
  const s = (day: number, duration: number, bookId = 'a') => ({ id: `${day}${bookId}`, bookId, startedAt: at(day), endedAt: at(day), duration, pagesRead: 2, startPage: null, endPage: null });
  const sessions = [s(25, 100), s(27, 1300), s(28, 600, 'b'), s(29, 1500)];
  assert.equal(streak(sessions, at(30)), 3);
  assert.equal(streak(sessions, at(31)), 0);
  assert.equal(lastDays(sessions, 7, at(29)).at(-1)!.seconds, 1500);
  const summary = readingSummary(sessions, [], 20, at(29));
  assert.equal(summary.totalSeconds, 3500);
  assert.equal(summary.todaySeconds, 1500);
  assert.equal(summary.goalDaysThisWeek, 2);
  assert.equal(summary.mostRead!.seconds, 2900);
  assert.equal(formatDuration(3720), '1 sa 2 dk');
});

test('yer imi, not, vurgu, konum ve yedekten geri yükleme', async () => {
  const db = await freshDb();
  const { files } = memoryFiles({ a: PDF });
  const result = await importPdf(db, files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  const { id, filePath } = result.book;
  await addBookmark(db, id, 3, 'Başlangıç');
  await addNote(db, id, { pageNumber: 4, title: '', content: 'not', color: null, selectedText: 'seçim' });
  await addHighlight(db, id, 5, 'metin', 'pink', '[]');
  const [note] = await listNotes(db, id);
  await updateNote(db, note.id, { pageNumber: 4, title: 'Başlık', content: 'yeni', color: 'blue' });
  await savePosition(db, id, 7, 0.5, 1.5, 99);
  await insertSession(db, { id: 's', bookId: id, startedAt: 1, endedAt: 2, duration: 30, pagesRead: 1, startPage: 1, endPage: 2 });
  const [book] = await listBooks(db);
  assert.deepEqual([book.lastReadPage, book.zoom, book.readingStatus, book.lastOpenedAt], [7, 1.5, 'reading', 99]);

  const bytes: number[] = [];
  const { manifest, missing } = await collectManifest(db, async (path) => (path === filePath ? { size: 4, hash: md5('veri') } : null));
  assert.deepEqual(missing, []);
  await writeHeader({ write: async (b) => void bytes.push(...b) }, manifest);
  let offset = 0;
  const parsed = await readHeader({ read: async (n) => Uint8Array.from(bytes.slice(offset, (offset += n))) });
  assert.deepEqual(parsed.files, [{ path: filePath, size: 4, hash: md5('veri') }]);

  const other = await freshDb();
  assert.deepEqual(await restore(other, parsed), { added: 1, existing: 0, damaged: [] });
  assert.deepEqual(await restore(other, parsed), { added: 0, existing: 1, damaged: [] });
  assert.equal((await listBookmarks(other, id)).length, 1);
  assert.equal((await listNotes(other, id))[0].content, 'yeni');
  assert.equal((await listHighlights(other, id))[0].color, 'pink');
  assert.equal((await listSessions(other)).length, 1);

  await deleteMark(other, 'note', note.id);
  assert.equal((await listNotes(other, id)).length, 0);
});

test('yedek: güvensiz yol ve yabancı dosya reddedilir', async () => {
  const from = (text: string) => {
    const data = new TextEncoder().encode(text);
    let offset = 0;
    return { read: async (n: number) => data.slice(offset, (offset += n)) };
  };
  await assert.rejects(readHeader(from('merhaba dünya, bu yedek değil')));
  const json = JSON.stringify({ version: 1, files: [{ path: '../SQLite/raf.db', size: 1 }] });
  await assert.rejects(readHeader(from(`RAFB1\n${String(json.length).padStart(12, '0')}${json}`)), /bozuk/);
});

test('klasör kendi altına taşınamaz', async () => {
  const db = await freshDb();
  const a = await createFolder(db, 'A', null);
  const b = await createFolder(db, 'B', a);
  await moveFolders(db, [a], b);
  assert.equal((await listFolders(db)).find((f) => f.id === a)!.parentId, null);
  await moveFolders(db, [b], null);
  assert.equal((await listFolders(db)).find((f) => f.id === b)!.parentId, null);
});

test('açık kitap: kapak tek, sonrası ikişer; uçlarda taşma yok', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((p) => spreadStart(p, true)), [1, 2, 2, 4, 4]);
  assert.deepEqual(spreadPages(1, true, 9), [1]);
  assert.deepEqual(spreadPages(8, true, 8), [8]);
  assert.equal(neighborSpread(1, 1, true, 9), 2);
  assert.equal(neighborSpread(3, -1, true, 9), 1);
  assert.equal(neighborSpread(1, -1, true, 9), null);
  assert.equal(neighborSpread(8, 1, true, 9), null);
  assert.equal(neighborSpread(5, 1, false, 9), 6);
});

test('PDF yazar adı: yalnızca kişi adına benzeyen alınır ve elle girilen korunur', async () => {
  assert.equal(plausibleAuthor('  Joe  Navarro '), 'Joe Navarro');
  assert.equal(plausibleAuthor('Sabahattin Ali'), 'Sabahattin Ali');
  for (const bad of ['Admin', 'user', 'Microsoft Office User', 'DESKTOP-4F2 PC', 'www.kitap.com indir', 'Ali', '', undefined]) {
    assert.equal(plausibleAuthor(bad), '', String(bad));
  }
  const db = await freshDb();
  const { files } = memoryFiles({ a: PDF });
  const result = await importPdf(db, files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  await setCover(db, result.book.id, 10, 'covers/a.jpg', 'Joe Navarro');
  assert.equal((await listBooks(db))[0].author, 'Joe Navarro');
  await setCover(db, result.book.id, 10, 'covers/a.jpg', 'Başka Biri');
  assert.equal((await listBooks(db))[0].author, 'Joe Navarro');
});

test('ön kapaklı raf: telefonda dört eşit sütun ekrana tam sığar', () => {
  for (const screen of [320, 390, 430, 844, 1024]) {
    const { columns, width } = coverGrid(screen, 14, 12);
    assert.ok(columns >= 4 && columns * width + (columns - 1) * 12 <= screen - 28);
    assert.equal(packShelves(Array(columns + 1).fill(0), () => width, screen - 28, 12).length, 2);
  }
  assert.equal(coverGrid(390, 14, 12).columns, 4);
});

test('okuma temaları: renk, karşıtlık ve kitap/genel öncelik', async () => {
  assert.equal(parseHex('#abc'), '#AABBCC');
  assert.equal(parseHex('f4ebdd'), '#F4EBDD');
  assert.equal(parseHex('#12345'), null);
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(readability({ background: '#FFFFFF', text: '#EEEEEE' }), 'poor');
  assert.ok(READING_THEMES.length === 8 && READING_THEMES.every((t) => readability(t) === 'good'));
  assert.deepEqual(READING_THEMES.filter(isDarkTheme).map((t) => t.id), ['forest-dark', 'midnight']);
  assert.equal(resolveTheme(READING_THEMES, 'sage', 'midnight').id, 'sage');
  assert.equal(resolveTheme(READING_THEMES, 'silinmiş', 'midnight').id, 'midnight');
  assert.equal(resolveTheme(READING_THEMES, null, 'silinmiş').id, 'white');

  const db = await freshDb();
  for (let i = 0; i < 12; i++) await saveTheme(db, { id: `t${i}`, name: `Tema ${i}`, background: '#112233', text: '#FFFFFF' }, i);
  await saveTheme(db, { id: 't3', name: 'Yeni ad', background: '#000000', text: '#FFFFFF' });
  const themes = await listThemes(db);
  assert.equal(themes.length, 12);
  assert.deepEqual(themes[3], { id: 't3', name: 'Yeni ad', background: '#000000', text: '#FFFFFF', custom: true });

  const result = await importPdf(db, memoryFiles({ a: PDF }).files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  await updateBook(db, result.book.id, { readingTheme: 't3' });
  await saveSetting(db, 'readingTheme', 't3');
  const manifest = await collect(db);
  await deleteTheme(db, 't3');
  assert.equal((await listBooks(db))[0].readingTheme, null);
  assert.equal((await loadSettings(db)).readingTheme, 'white');

  const other = await freshDb();
  await restore(other, manifest);
  assert.equal((await listThemes(other)).length, 12);
  assert.equal((await listBooks(other))[0].readingTheme, 't3');
  // Tema bilgisi olmayan eski yedek de açılır.
  const old = await freshDb();
  delete manifest.themes;
  delete (manifest.books[0] as Partial<Book>).readingTheme;
  assert.deepEqual(await restore(old, manifest), { added: 1, existing: 0, damaged: [] });
});

test('eski okuma teması ayarı yeni temaya taşınır', async () => {
  const raw = new DatabaseSync(':memory:');
  const db = openDb(raw);
  await migrate(db);
  raw.exec("DROP VIEW reading_activities; ALTER TABLE reading_sessions DROP COLUMN start_page; ALTER TABLE reading_sessions DROP COLUMN end_page; DROP TABLE summaries; DROP TABLE quotes; DROP TABLE vocabulary; DROP TABLE book_reviews; ALTER TABLE notes DROP COLUMN title; ALTER TABLE notes DROP COLUMN color; DROP TABLE chapters; DROP TABLE read_pages; ALTER TABLE books DROP COLUMN chapters_imported; DROP TABLE custom_themes; ALTER TABLE books DROP COLUMN reading_theme; DELETE FROM settings; INSERT INTO settings VALUES ('readerTheme', '\"sepia\"'); PRAGMA user_version = 3;");
  await migrate(db);
  assert.equal((await loadSettings(db)).readingTheme, 'warm-paper');
});

test('sayfa çözümleme: metin, koyu sayfa, tarama, taramada fotoğraf ve tam sayfa resim', () => {
  const [w, h] = [300, 430];
  const page = (paint: (x: number, y: number) => number[]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([...paint(i % w, Math.floor(i / w)), 255], i * 4);
    return data;
  };
  const text = (x: number, y: number) => x > 30 && x < 270 && y % 12 < 6 && x % 5 < 3;
  const noise = (x: number, y: number) => [40 + ((x * 7 + y * 3) % 150), 60 + ((x * 3 + y * 11) % 120), 90 + ((x * 5 + y) % 130)];
  const full: Quad[] = [[0, 0, 0, 1, 1, 0]];
  const white = analyzePage(page((x, y) => (text(x, y) ? [0, 0, 0] : [255, 255, 255])), w, h, []);
  assert.deepEqual([white.kind, white.dark, white.high], ['text', false, [1, 1, 1]]);
  assert.equal(analyzePage(page((x, y) => (text(x, y) ? [240, 240, 240] : [20, 20, 26])), w, h, []).dark, true);
  const paper = [236, 226, 201];
  const scan = analyzePage(page((x, y) => (text(x, y) ? [60, 50, 45] : paper)), w, h, full);
  assert.deepEqual([scan.kind, scan.keep.length], ['scan', 0]);
  const inPhoto = (x: number, y: number) => x > 60 && x < 240 && y > 150 && y < 290;
  const mixed = analyzePage(page((x, y) => (inPhoto(x, y) ? noise(x, y) : text(x, y) && !(y > 140 && y < 300) ? [60, 50, 45] : paper)), w, h, full);
  assert.deepEqual([mixed.kind, mixed.keep.length], ['scan', 1]);
  assert.ok(Math.abs(mixed.keep[0][0] * w - 61) < 3 && Math.abs(mixed.keep[0][3] * h - 290) < 3);
  assert.equal(analyzePage(page(noise), w, h, full).kind, 'picture');
  // Beyaz zeminli yazı görseli temaya uyar, fotoğraf özgün kalır.
  const half: Quad[] = [[0.1, 0.1, 0.1, 0.4, 0.9, 0.1]];
  assert.equal(analyzePage(page((x, y) => (text(x, y) ? [0, 0, 0] : [255, 255, 255])), w, h, half).keep.length, 0);
  assert.equal(analyzePage(page((x, y) => (y > 43 && y < 172 && x > 30 && x < 270 ? noise(x, y) : [255, 255, 255])), w, h, half).keep.length, 1);
});

const chapter = (id: string, startPage: number, depth = 0) => ({ id, bookId: 'b', title: id, startPage, depth, sortOrder: 0, createdAt: 0 });

test('bölüm aralığı ve ilerlemesi gerçek okunan sayfalardan hesaplanır', () => {
  const read = new Set([1, 2, 5, 6, 7, 21, 40]);
  const list = chapterProgress([chapter('bir', 5), chapter('bir-a', 5, 1), chapter('bir-b', 9, 1), chapter('iki', 21), chapter('fazla', 90)], 40, read);
  assert.deepEqual(
    list.map((c) => [c.id, c.startPage, c.endPage, c.pagesRead, c.pageTotal]),
    [['bir', 5, 20, 3, 16], ['bir-a', 5, 8, 3, 4], ['bir-b', 9, 20, 0, 12], ['iki', 21, 40, 2, 20]],
  );
  assert.equal(list[1].progress, 0.75);
  assert.equal(chapterAt(list, 3), null);
  assert.equal(chapterAt(list, 6)?.id, 'bir-a');
  assert.equal(chapterAt(list, 20)?.id, 'bir-b');
  assert.equal(chapterAt(list, 40)?.id, 'iki');
  // Aynı sayfada başlayan iki bölüm boş kalmaz.
  assert.deepEqual(chapterProgress([chapter('x', 3), chapter('y', 3)], 5, new Set([3])).map((c) => [c.endPage, c.pagesRead]), [[3, 1], [5, 1]]);
});

test('bölümler: içindekiler bir kez aktarılır, düzenlenir, yedeklenir ve kitapla silinir', async () => {
  const db = await freshDb();
  const added = await importPdf(db, memoryFiles({ a: PDF }).files, { uri: 'a', name: 'a.pdf' });
  assert.ok(added.status === 'added');
  const id = added.book.id;
  const outline = [{ title: "Giriş 'bir'", page: 1, depth: 0 }, { title: 'İkinci', page: 12, depth: 0 }, { title: 'Alt', page: 14, depth: 1 }];
  await importOutline(db, id, outline);
  await importOutline(db, id, outline);
  let chapters = await listChapters(db, id);
  assert.deepEqual(chapters.map((c) => [c.title, c.startPage, c.depth]), [["Giriş 'bir'", 1, 0], ['İkinci', 12, 0], ['Alt', 14, 1]]);
  await deleteChapter(db, chapters[0].id);
  await updateChapter(db, chapters[1].id, 'Yeni ad', 10);
  await addChapter(db, id, 'Elle', 30, 0);
  // Yeniden açılışta silinen bölüm geri gelmez.
  await importOutline(db, id, outline);
  chapters = await listChapters(db, id);
  assert.deepEqual(chapters.map((c) => c.title), ['Yeni ad', 'Alt', 'Elle']);
  await markPagesRead(db, id, [10, 11]);
  await markPagesRead(db, id, [11, 12]);
  assert.deepEqual(await listReadPages(db, id), [10, 11, 12]);

  const manifest = await collect(db);
  const other = await freshDb();
  await restore(other, JSON.parse(JSON.stringify(manifest)));
  assert.deepEqual(await listChapters(other, id), chapters);
  assert.deepEqual(await listReadPages(other, id), [10, 11, 12]);
  assert.equal((await listBooks(other))[0].chaptersImported, true);
  // Bölüm bilgisi olmayan eski yedek de açılır.
  const old = await freshDb();
  delete manifest.chapters;
  delete manifest.readPages;
  delete (manifest.books[0] as Partial<Book>).chaptersImported;
  assert.deepEqual(await restore(old, manifest), { added: 1, existing: 0, damaged: [] });

  await deleteBook(db, id);
  assert.equal((await listChapters(db, id)).length + (await listReadPages(db, id)).length, 0);
});

test('önceki sürümden geçişte veriler korunur, kalınan sayfaya kadarı okunmuş sayılır', async () => {
  const raw = new DatabaseSync(':memory:');
  const db = openDb(raw);
  await migrate(db);
  const files = memoryFiles({ a: PDF, b: `${PDF}2` }).files;
  const [a, b] = [await importPdf(db, files, { uri: 'a', name: 'a.pdf' }), await importPdf(db, files, { uri: 'b', name: 'b.pdf' })];
  assert.ok(a.status === 'added' && b.status === 'added');
  await savePosition(db, a.book.id, 7, 0.5, 1);
  await addNote(db, a.book.id, { pageNumber: 3, title: '', content: 'notum', color: null, selectedText: null });
  raw.exec('DROP VIEW reading_activities; ALTER TABLE reading_sessions DROP COLUMN start_page; ALTER TABLE reading_sessions DROP COLUMN end_page; DROP TABLE summaries; DROP TABLE quotes; DROP TABLE vocabulary; DROP TABLE book_reviews; ALTER TABLE notes DROP COLUMN title; ALTER TABLE notes DROP COLUMN color; DROP TABLE chapters; DROP TABLE read_pages; ALTER TABLE books DROP COLUMN chapters_imported; PRAGMA user_version = 4;');
  await migrate(db);
  assert.deepEqual(await listReadPages(db, a.book.id), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(await listReadPages(db, b.book.id), []);
  assert.equal((await listNotes(db, a.book.id))[0].content, 'notum');
  assert.equal((await listBooks(db)).length, 2);
});

test('sayfa kaydırıcısı ve yüzde yazımı', () => {
  assert.deepEqual([pageFraction(1, 450), pageFraction(450, 450), pageFraction(1, 1)], [0, 1, 1]);
  assert.deepEqual([0, 80, 150, 400].map(scrubSpeed), [1, 0.5, 0.2, 0.08]);
  assert.deepEqual([0, 0.001, 0.42, 0.999, 1].map(percent), ['%0', '%1', '%42', '%99', '%100']);
});

test('Kitap Masası kayıtları: ekleme, güncelleme, kitap ayrımı, yedek ve silme', async () => {
  const db = await freshDb();
  const files = memoryFiles({ a: PDF, b: `${PDF}2` }).files;
  const [a, b] = [await importPdf(db, files, { uri: 'a', name: 'a.pdf' }), await importPdf(db, files, { uri: 'b', name: 'b.pdf' })];
  assert.ok(a.status === 'added' && b.status === 'added');
  const [A, B] = [a.book.id, b.book.id];
  const quote = { id: 'q1', bookId: A, pageNumber: 5, text: "O'nun sözü", comment: '', color: 'green' as const, isFavorite: false, createdAt: 1, updatedAt: 1 };
  await saveRecord(db, 'quotes', quote);
  await saveRecord(db, 'quotes', { ...quote, id: 'q2', bookId: B, color: null, createdAt: 2 });
  await saveRecord(db, 'quotes', { ...quote, isFavorite: true, comment: 'yorum', updatedAt: 9 });
  assert.deepEqual(await listRecords(db, 'quotes', A), [{ ...quote, isFavorite: true, comment: 'yorum', updatedAt: 9 }]);
  assert.deepEqual((await listRecords(db, 'quotes', null)).map((q) => q.id), ['q2', 'q1']);
  await saveRecord(db, 'words', { id: 'w', bookId: A, pageNumber: 2, word: 'ışık', meaning: '', example: '', comment: '', category: '', isFavorite: false, createdAt: 1, updatedAt: 1 });
  await saveRecord(db, 'summaries', { id: 's', bookId: A, title: 'Özet', content: 'İçerik', createdAt: 1, updatedAt: 1 });
  const review = { id: A, bookId: A, rating: 4, comment: 'iyi', strengths: '', weaknesses: '', favoriteChapter: '', reread: 'maybe' as const, createdAt: 1, updatedAt: 1 };
  await saveRecord(db, 'reviews', review);
  await saveRecord(db, 'reviews', { ...review, rating: 5 });
  await addNote(db, A, { pageNumber: 1, title: 'Baş', content: 'not', color: 'pink', selectedText: null });
  assert.deepEqual(await deskCounts(db, A), { summaries: 1, notes: 1, quotes: 1, chapters: 0, words: 1, sessions: 0, bookmarks: 0, highlights: 0, rating: 5 });
  assert.equal((await deskCounts(db, B)).rating, 0);

  const manifest = JSON.parse(JSON.stringify(await collect(db)));
  const other = await freshDb();
  await restore(other, manifest);
  for (const kind of ['summaries', 'quotes', 'words', 'reviews'] as const) {
    assert.deepEqual(await listRecords(other, kind, null), await listRecords(db, kind, null));
  }
  assert.deepEqual([(await listNotes(other, A))[0].title, (await listNotes(other, A))[0].color], ['Baş', 'pink']);
  // Masa bilgisi olmayan eski yedek de açılır.
  const old = await freshDb();
  delete manifest.desk;
  delete manifest.notes[0].title;
  delete manifest.notes[0].color;
  assert.equal((await restore(old, manifest)).added, 2);
  assert.equal((await listNotes(old, A))[0].content, 'not');

  await deleteRecord(db, 'quotes', 'q2');
  await deleteBook(db, A);
  for (const kind of ['summaries', 'quotes', 'words', 'reviews'] as const) assert.equal((await listRecords(db, kind, null)).length, 0);
});

test('Kitap Masası: arama, süzme, örnek cümle ve tarih', () => {
  const word = (id: string, text: string, extra = {}) => ({
    id, bookId: 'k', pageNumber: 1, word: text, meaning: '', example: '', comment: '', category: '', isFavorite: false, createdAt: 0, updatedAt: 0, ...extra,
  });
  const words = [word('1', 'zeytin'), word('2', 'çınar', { category: 'Ağaç', isFavorite: true }), word('3', 'ırmak', { bookId: 'l' }), word('4', 'cam', { meaning: 'Saydam Işık' })];
  const all = { query: '', favorites: false, category: null, bookId: null, sort: 'alphabet' as const };
  assert.deepEqual(filterWords(words, all).map((w) => w.word), ['cam', 'çınar', 'ırmak', 'zeytin']);
  assert.deepEqual(filterWords(words, { ...all, query: 'isik saydam' }).map((w) => w.id), ['4']);
  assert.deepEqual(filterWords(words, { ...all, favorites: true, category: 'Ağaç', bookId: 'k' }).map((w) => w.id), ['2']);
  assert.deepEqual(filterWords(words, { ...all, sort: 'recent' }).map((w) => w.id), ['1', '2', '3', '4']);
  assert.deepEqual(wordCategories([...words, word('5', 'x', { category: 'Yemek' })]), ['Ağaç', 'Yemek']);
  assert.equal(cleanWord('“melankoli,”'), 'melankoli');
  assert.equal(cleanWord('...'), '');
  assert.equal(exampleSentence(['Saat dokuzdu.', 'At koştu.', 'Hiç.'], 'at'), 'At koştu.');
  assert.equal(exampleSentence(['Hiç.'], 'yok'), '');
  const note = { id: 'n', bookId: 'k', pageNumber: 1, title: 'Şiir', content: 'uzun', color: null, selectedText: 'alıntı', createdAt: 0, updatedAt: 0 };
  assert.deepEqual([searchNotes([note], 'siir').length, searchNotes([note], 'ALINTI').length, searchNotes([note], 'yok').length], [1, 1, 0]);
  const quote = { ...note, text: 'söz', comment: 'yorum', isFavorite: false };
  assert.deepEqual([searchQuotes([quote], 'yorum', false).length, searchQuotes([quote], '', true).length], [1, 0]);
  const now = new Date(2026, 11, 31, 9).getTime();
  assert.equal(shortDate(parseDate('5.3.2026', now)!), '05.03.2026');
  assert.equal(parseDate('31.12.2026', now), now);
  assert.deepEqual(['31.2.2026', '1.1.2027', 'dün', '5.3'].map((d) => parseDate(d, now)), [null, null, null, null]);
});

test('okuma geçmişi kayıtlardan türetilir, eski kayıtları da gösterir', async () => {
  const db = await freshDb();
  const result = await importPdf(db, memoryFiles({ a: PDF }).files, { uri: 'a', name: 'a.pdf' });
  assert.ok(result.status === 'added');
  const id = result.book.id;
  const types = async (book: string | null = id) => (await listActivities(db, book, 50)).map((a) => a.type).sort();
  assert.deepEqual(await types(), ['added']);
  const session = { bookId: id, endedAt: 9, duration: 30, pagesRead: 1, startPage: 3, endPage: 4 };
  await insertSession(db, { ...session, id: 's2', startedAt: 8 });
  await insertSession(db, { ...session, id: 's1', startedAt: 5, startPage: 2 });
  await importOutline(db, id, [{ title: 'A', page: 1, depth: 0 }, { title: 'B', page: 2, depth: 0 }], 100);
  await addNote(db, id, { pageNumber: 4, title: '', content: 'içerik', color: null, selectedText: null });
  await updateBook(db, id, { readingStatus: 'completed' });
  assert.deepEqual(await types(), ['added', 'chapters', 'completed', 'note', 'started']);
  const list = await listActivities(db, null, 50);
  assert.deepEqual([list.find((a) => a.type === 'started')!.createdAt, list.find((a) => a.type === 'started')!.pageNumber], [5, 2]);
  assert.equal(list.find((a) => a.type === 'chapters')!.description, '2 bölüm');
  assert.deepEqual([list.find((a) => a.type === 'note')!.pageNumber, list.find((a) => a.type === 'note')!.description], [4, 'içerik']);
  assert.ok(list.every((a, i) => i === 0 || list[i - 1].createdAt >= a.createdAt));
  assert.equal((await listActivities(db, null, 2)).length, 2);
  await deleteMark(db, 'note', (await listNotes(db, id))[0].id);
  assert.ok(!(await types()).includes('note'));
  const now = new Date(2026, 2, 5, 12).getTime();
  const day = 86_400_000;
  const groups = groupByDay([now, now - 1000, now - day, now - 5 * day].map((createdAt) => ({ ...list[0], createdAt })), now);
  assert.deepEqual(groups.map((g) => [g.title, g.data.length]), [['Bugün', 2], ['Dün', 1], ['28 Şubat 2026', 1]]);
});

test('istatistik: haftalar, aylar, takvim, ortalama ve bitiş tahmini', () => {
  const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime();
  const s = (time: number, duration: number, pagesRead = 10, bookId = 'a') => ({
    id: String(time), bookId, startedAt: time, endedAt: time, duration, pagesRead, startPage: null, endPage: null,
  });
  // 2026-03-29 pazar, 2026-03-30 pazartesi.
  const sessions = [s(at(2, 28), 50), s(at(3, 23, 0), 100), s(at(3, 29, 23), 200), s(at(3, 30, 0), 400)];
  const now = at(3, 31);
  assert.deepEqual(periods(sessions, 'week', 3, now).map((b) => b.seconds), [0, 300, 400]);
  assert.deepEqual(periods(sessions, 'month', 2, now).map((b) => b.seconds), [50, 700]);
  assert.equal(periods(sessions, 'month', 12, now)[0].title, 'Nisan 2025');
  const march = monthDays(now, 0);
  assert.deepEqual([march.leading, march.dates.length], [6, 31]);
  assert.equal(monthDays(now, -1).dates.length, 28);
  // Son 30 gün 2 Mart'ta başlar; daha eski okuma olduğu için 30'a bölünür.
  assert.equal(dailyAverage(sessions, now), Math.round(700 / 30));
  assert.equal(dailyAverage(sessions.slice(3), now), 200);
  assert.equal(dailyAverage([], now), 0);
  const book = { id: 'a', pageCount: 200, progress: 0.4, readingStatus: 'reading' } as Book;
  // 23–31 Mart: 9 günde 30 sayfa; kalan 120 sayfa 36 gün.
  const forecast = finishForecast(book, sessions, now)!;
  assert.deepEqual([forecast.remaining, forecast.days], [120, 36]);
  assert.equal(forecast.date, at(5, 6));
  assert.equal(finishForecast(book, sessions.slice(3), now), null, 'tek günle tahmin yok');
  assert.equal(finishForecast({ ...book, readingStatus: 'completed' }, sessions, now), null);
  assert.equal(finishForecast({ ...book, pageCount: 20000 }, sessions, now), null, 'bir yıldan uzun');
});

test('zamanlayıcı: duraklama ve arka plan sayılmaz, süre hedefi aşmaz', () => {
  const minute = 60_000;
  let t = startTimer(25, 0);
  assert.equal(remainingOf(t, 10 * minute), 15 * minute);
  t = pauseTimer(t, 10 * minute, true);
  assert.equal(elapsedOf(t, 500 * minute), 10 * minute);
  assert.ok(shouldAutoResume(t, 20 * minute));
  assert.ok(!shouldAutoResume(t, 50 * minute), 'uzun aradan sonra kendiliğinden sürmez');
  t = resumeTimer(t, 20 * minute);
  assert.equal(elapsedOf(t, 25 * minute), 15 * minute);
  assert.ok(!shouldAutoResume(pauseTimer(t, 25 * minute, false), 26 * minute), 'elle duraklatılan bekler');
  assert.equal(elapsedOf(t, 900 * minute), 25 * minute);
  assert.equal(elapsedOf(t, 0), 10 * minute, 'saat geri alınırsa süre azalmaz');
  assert.deepEqual([clock(0), clock(59_001), clock(754_000), clock(3_600_000)], ['00:00', '01:00', '12:34', '1:00:00']);
});

async function bookWithRecords() {
  const db = await freshDb();
  const { files, stored } = memoryFiles({ a: PDF, yeni: `${PDF}yeni` });
  const result = await importPdf(db, files, { uri: 'a', name: 'Kitap.pdf' });
  assert.ok(result.status === 'added');
  const id = result.book.id;
  const at = { bookId: id, createdAt: 5, updatedAt: 5 };
  await insertRecords(db, id, {
    bookmarks: [2, 5].map((n) => ({ id: `y${n}`, pageNumber: n, title: `imi ${n}`, ...at })),
    notes: [2, 5].map((n) => ({ id: `n${n}`, pageNumber: n, title: '', content: `not ${n}`, color: null, selectedText: null, ...at })),
    highlights: [2, 5].map((n) => ({ id: `v${n}`, pageNumber: n, selectedText: `vurgu ${n}`, color: 'pink' as const, position: '[{"x":0.1,"y":0.2,"w":0.5,"h":0.1}]', ...at })),
    chapters: [1, 4].map((n) => ({ id: `b${n}`, title: `Bölüm ${n}`, startPage: n, depth: 0, sortOrder: 0, ...at })),
    readPages: [1, 2, 3, 4, 5],
    sessions: [{ id: 'o', bookId: id, startedAt: 1000, endedAt: 61000, duration: 60, pagesRead: 2, startPage: 1, endPage: 2 }],
    desk: {
      quotes: [{ id: 'a5', pageNumber: 5, text: 'Söz *yıldızlı*', comment: '', color: null, isFavorite: false, ...at }],
      words: [{ id: 'k2', pageNumber: 2, word: 'ışık', meaning: 'aydınlık', example: '', comment: '', category: '', isFavorite: false, ...at }],
      summaries: [{ id: 'oz', title: 'Özet', content: '1. satır\n- madde', ...at }],
      reviews: [{ id, rating: 4, comment: 'iyi', strengths: '', weaknesses: '', favoriteChapter: '', reread: null, ...at }],
    },
  }, 5);
  return { db, files, stored, id, book: (await listBooks(db))[0] };
}

test('PDF araçları: seçme, taşıma, döndürme ve bölme', () => {
  assert.deepEqual(parseRanges('1-3, 7, 9-', 10), [1, 2, 3, 7, 9, 10]);
  for (const bad of ['', '0', '11', '3-1', 'a', '1,,2', '1-11']) assert.equal(parseRanges(bad, 10), null, bad);
  const items = pagesOf(0, 5);
  const order = (list: { page: number }[]) => list.map((i) => i.page).join('');
  assert.equal(order(movePages(items, new Set(['0:4', '0:2']), 1)), '24135');
  assert.equal(order(movePages(items, new Set(['0:1']), 5)), '23451');
  assert.equal(order(movePages(items, new Set(['0:5']), 2)), '15234');
  let turned = items;
  for (let i = 0; i < 5; i++) turned = rotatePages(turned, new Set(['0:3']));
  assert.deepEqual(turned.map((i) => i.rotate), [0, 0, 90, 0, 0]);
  assert.deepEqual(splitEvery(items, 2).map((p) => order(p.items)), ['12', '34', '5']);
  assert.deepEqual(splitAt(items, new Set(['0:1', '0:4'])).map((p) => order(p.items)), ['123', '45']);
  const chapters = [{ startPage: 2, depth: 0, title: 'Bir' }, { startPage: 3, depth: 1, title: 'alt' }, { startPage: 4, depth: 0, title: 'İki' }] as Chapter[];
  assert.deepEqual(splitByChapters(items, chapters).map((p) => [p.name, order(p.items)]), [['Başlangıç', '1'], ['Bir', '23'], ['İki', '45']]);
  // İlk kaynaktan yalnızca kullanılan pay, ötekinin tamamı okunur.
  assert.equal(estimateBytes([...items.slice(0, 1), ...pagesOf(1, 2)], [{ size: 100, pageCount: 5 }, { size: 50, pageCount: 9 }]), 70);
});

test('vurgu yeri sayfayla birlikte döner', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const [r] = turnRects([{ x: 0.1, y: 0.2, w: 0.5, h: 0.1 }], 90);
  assert.ok(near(r.x, 0.7) && near(r.y, 0.1) && near(r.w, 0.1) && near(r.h, 0.5));
  const [full] = turnRects(turnRects([{ x: 0.1, y: 0.2, w: 0.5, h: 0.1 }], 270), 90);
  assert.ok(near(full.x, 0.1) && near(full.y, 0.2) && near(full.w, 0.5) && near(full.h, 0.1));
});

test('yeni PDF: yalnızca kalan sayfaların kayıtları aktarılır, asıl kitap değişmez', async () => {
  const { db, files, stored, id, book } = await bookWithRecords();
  const before = await collectRecords(db, id);
  const items = rotatePages(pagesOf(0, 6), new Set(['0:5'])).filter((i) => i.page >= 5).reverse();
  const created = await addOutput(db, files, 'yeni', { title: 'Parça', author: 'Yazar', folderId: null }, [{ book, change: changeOf(items, 0) }], true);
  const got = await collectRecords(db, created.id);
  assert.deepEqual([got.bookmarks, got.notes, got.highlights, got.desk.quotes!].map((l) => l.map((r) => r.pageNumber)), [[2], [2], [2], [2]]);
  assert.equal(got.desk.words!.length, 0);
  assert.equal(got.desk.reviews![0].rating, 4);
  assert.notEqual(got.highlights[0].position, before.highlights[1].position);
  // 4. sayfada başlayan bölüm, kalan ilk sayfasından (5 → 2) başlar.
  assert.deepEqual(got.chapters.map((c) => [c.title, c.startPage]), [['Bölüm 4', 2]]);
  assert.deepEqual(await collectRecords(db, id), before);
  assert.equal(stored.size, 2);
  // Aynı çıktı ikinci kez eklenmez, artık dosya bırakmaz.
  await assert.rejects(addOutput(db, files, 'yeni', { title: 'x', author: '', folderId: null }, [], false), /zaten var/);
  assert.equal(stored.size, 2);
});

test('asıl PDF değişince hiçbir not kaybolmaz; hata olursa her şey eski hâlinde kalır', async () => {
  const { db, files, stored, id } = await bookWithRecords();
  await savePosition(db, id, 5, 0.8, 1);
  const [book] = await listBooks(db);
  const before = await collectRecords(db, id);
  const change = changeOf(pagesOf(0, 6).filter((i) => i.page !== 2), 0);
  await assert.rejects(replaceOutput(db, { ...files, size: () => { throw new Error('disk'); } }, 'yeni', [{ book, change }], 5), /disk/);
  assert.deepEqual(await collectRecords(db, id), before);
  assert.deepEqual([...stored.keys()], [book.filePath]);

  await replaceOutput(db, files, 'yeni', [{ book, change }], 5);
  const after = await collectRecords(db, id);
  assert.deepEqual(after.notes.map((n) => [n.content, n.pageNumber]), [['not 2', 1], ['not 5', 4]]);
  assert.deepEqual(after.bookmarks.map((n) => n.pageNumber), [1, 4]);
  assert.equal(after.desk.words![0].pageNumber, 1);
  assert.deepEqual(after.highlights.map((h) => h.pageNumber), [4]);
  assert.deepEqual(after.readPages, [1, 2, 3, 4]);
  assert.equal(after.desk.summaries!.length, 1);
  assert.equal((await listSessions(db)).length, 1);
  const now = (await listBooks(db))[0];
  assert.deepEqual([now.lastReadPage, now.pageCount, now.title], [4, null, 'Kitap']);
  assert.deepEqual([...stored.keys()], [now.filePath]);
});

test('birleştirme: her kitabın kaydı kendi sayfalarına, bölümü olmayana kitap adı', async () => {
  const { db, files, book } = await bookWithRecords();
  const second = await importPdf(db, memoryFiles({ b: `${PDF}2` }).files, { uri: 'b', name: 'İkinci.pdf' });
  assert.ok(second.status === 'added');
  await addNote(db, second.book.id, { pageNumber: 1, title: '', content: 'öteki', color: null, selectedText: null });
  const items = [...pagesOf(0, 6), ...pagesOf(1, 3)];
  const sources = [{ book, change: changeOf(items, 0) }, { book: second.book, change: changeOf(items, 1) }];
  const created = await addOutput(db, files, 'yeni', { title: 'Birleşik', author: '', folderId: null }, sources, true);
  const got = await collectRecords(db, created.id);
  assert.deepEqual(got.notes.map((n) => [n.content, n.pageNumber]), [['not 2', 2], ['not 5', 5], ['öteki', 7]]);
  assert.deepEqual(got.chapters.map((c) => [c.title, c.startPage]), [['Bölüm 1', 1], ['Bölüm 4', 4], ['İkinci', 7]]);
  assert.equal((await listBooks(db)).find((b) => b.id === created.id)!.chaptersImported, true);
});

test('yedek: bozuk ve yarım dosya bildirilir, sağlam kitaplar gelir', async () => {
  const db = await freshDb();
  const files = memoryFiles({ a: PDF, b: `${PDF}2`, c: `${PDF}3` }).files;
  for (const key of ['a', 'b', 'c']) await importPdf(db, files, { uri: key, name: `${key}.pdf` });
  const manifest = await collect(db);
  const titles = manifest.books.map((b) => b.title);
  const stored = new Map<string, string>();
  const other = await freshDb();
  assert.deepEqual(await restore(other, manifest, { body: 'veriXeriveri', stored }), { added: 2, existing: 0, damaged: [titles[1]] });
  assert.deepEqual([...stored.keys()].sort(), (await listBooks(other)).map((b) => b.filePath).sort());
  const cut = await freshDb();
  assert.deepEqual(await restore(cut, manifest, { body: 'verive' }), { added: 1, existing: 0, damaged: titles.slice(1) });
  // Dosyası kayıp kitap yedeğe girmez ama adı bildirilir.
  assert.deepEqual((await collectManifest(db, async (p) => (p === manifest.books[0].filePath ? null : { size: 4, hash: '' }))).missing, [titles[0]]);
});

test('yedek: hata olursa mevcut veri ve dosyalar aynen kalır', async () => {
  const { db } = await bookWithRecords();
  const manifest = await collect(db);
  const other = await freshDb();
  const mine = await importPdf(other, memoryFiles({ b: `${PDF}2` }).files, { uri: 'b', name: 'benim.pdf' });
  assert.ok(mine.status === 'added');
  const stored = new Map([[mine.book.filePath, 'b']]);
  const broken = structuredClone(manifest);
  const folder = { id: 'f', name: 'Klasör', parentId: null, createdAt: 1 };
  broken.folders = [folder, folder];
  const folders = await listFolders(other);
  await assert.rejects(restore(other, broken, { stored }));
  assert.deepEqual((await listBooks(other)).map((b) => b.title), ['benim']);
  assert.deepEqual(await listFolders(other), folders);
  assert.deepEqual([...stored.keys()], [mine.book.filePath]);
  assert.equal((await restore(other, manifest, { stored })).added, 1);
});

test('yedek: çakışan kitapta cihazdaki kayıt korunur, istenirse eksikler eklenir', async () => {
  const { db, files, id, book } = await bookWithRecords();
  const manifest = await collect(db);
  await updateNote(db, 'n2', { pageNumber: 2, title: '', content: 'cihazda değişti', color: null });
  await deleteMark(db, 'note', 'n5');
  assert.deepEqual(await restore(db, manifest), { added: 0, existing: 1, damaged: [] });
  assert.equal((await listNotes(db, id)).length, 1);
  await restore(db, manifest, { merge: true });
  assert.deepEqual((await listNotes(db, id)).map((n) => n.content), ['cihazda değişti', 'not 5']);

  // PDF'i sonradan değiştirilen kitabın yedekteki hâli ayrı kitap olur; kayıtlar karışmaz.
  await replaceOutput(db, files, 'yeni', [{ book, change: changeOf(pagesOf(0, 4), 0) }], 4);
  assert.deepEqual(await restore(db, manifest), { added: 1, existing: 0, damaged: [] });
  const copy = (await listBooks(db)).find((b) => b.id !== id)!;
  assert.equal(copy.title, 'Kitap (yedekteki sürüm)');
  assert.deepEqual((await listNotes(db, copy.id)).map((n) => n.content), ['not 2', 'not 5']);
  assert.equal((await listNotes(db, id)).length, 2);
  assert.equal((await listSessions(db)).length, 2);
});

test('işlem: hata bütün yazmaları geri alır', async () => {
  const db = await freshDb();
  const before = await listFolders(db);
  await assert.rejects(transaction(db, async () => { await createFolder(db, 'X', null); throw new Error('dur'); }), /dur/);
  assert.deepEqual(await listFolders(db), before);
});

test('dışa aktarma: TXT, Markdown, JSON ve PDF', async () => {
  const { db, id } = await bookWithRecords();
  const books = await collectExport(db, id);
  const every = new Set(EXPORT_KINDS.map((k) => k.key));
  const blocks = exportBlocks(books, every);
  const text = toText(blocks);
  for (const part of ['Kitap\n=====', 'not 2', '“Söz *yıldızlı*”', 'ışık', 'Bölüm 4 · sayfa 4', 'Sayfa 5 · Bölüm 4', 'Puan: 4 / 5', '1 dk']) assert.ok(text.includes(part), part);
  const markdown = toMarkdown(blocks);
  for (const part of ['# Kitap', '## Notlar', '> Söz \\*yıldızlı\\*', '1\\. satır  \n\\- madde']) assert.ok(markdown.includes(part), part);
  const only = exportBlocks(books, new Set(['notes']));
  assert.ok(!toText(only).includes('Puan') && toText(only).includes('not 5'));
  const json = JSON.parse(toJson(books, every, 0));
  assert.equal(json.books[0].notes[0].createdAt, '1970-01-01T00:00:00.005Z');
  assert.ok(!JSON.stringify(json).includes('books/') && !JSON.stringify(json).includes('bookId'));
  assert.deepEqual(Object.keys(JSON.parse(toJson(books, new Set(['quotes']))).books[0]), ['title', 'author', 'quotes']);
  const font = (name: string) => new Uint8Array(readFileSync(`assets/fonts/Lora-${name}.ttf`));
  const pdf = Buffer.from(toPdf(blocks, { regular: font('Regular'), bold: font('Bold') }, 'Kitap')).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.7') && pdf.endsWith('%%EOF\n'));
  assert.equal(Number(pdf.match(/startxref\n(\d+)/)![1]), pdf.lastIndexOf('xref\n0'));
});

test('ücretsiz sınır var olan kitapları etkilemez, Pro sınırı kaldırır', () => {
  assert.equal(roomFor(0, false), FREE_BOOKS);
  assert.equal(roomFor(FREE_BOOKS - 1, false), 1);
  assert.equal(roomFor(FREE_BOOKS, false), 0);
  assert.equal(roomFor(FREE_BOOKS + 25, false), 0);
  assert.equal(roomFor(500, true), Infinity);
});

test('yatay okuma: ne zaman açılır, yazı nasıl ölçeklenir', () => {
  const sideways = { width: 844, height: 390 };
  assert.equal(landscapeReading(sideways, 'page', null, true), 'page');
  assert.equal(landscapeReading({ width: 390, height: 844 }, 'page', 'text', true), null);
  assert.equal(landscapeReading({ width: 1180, height: 820 }, 'page', null, true), null);
  assert.equal(landscapeReading(sideways, 'text', null, false), 'page');
  assert.equal(landscapeReading(sideways, 'page', 'text', true), 'text');
  assert.equal(landscapeReading(sideways, 'double', null, true), null);
  assert.deepEqual([textLayout(DEFAULT_SETTINGS, sideways, true).size, textLayout(DEFAULT_SETTINGS, { width: 568, height: 320 }, true).size], [19, 17]);
  assert.equal(textLayout(DEFAULT_SETTINGS, { width: 390, height: 844 }, false).measure, undefined);
});

test('bölüm düğmeleri ve başlığın sayfadaki yeri', () => {
  const chapters = [{ startPage: 3 }, { startPage: 10 }, { startPage: 20 }];
  assert.equal(neighborChapter(chapters, 12, -1)?.startPage, 10);
  assert.equal(neighborChapter(chapters, 10, -1)?.startPage, 3);
  assert.equal(neighborChapter(chapters, 12, 1)?.startPage, 20);
  assert.equal(neighborChapter(chapters, 25, 1), null);
  const parts = [{ text: 'Önceki bölümün sonu.', heading: false }, { text: '2. BÖLÜM: ISPARTA', heading: true }, { text: 'Metin', heading: false }];
  assert.equal(headingIndex(parts, '2. Bölüm: Isparta'), 1);
  assert.equal(headingIndex(parts, 'Isparta'), 1);
  assert.equal(headingIndex(parts, 'Yok böyle'), -1);
});
