import type { SqlDb } from '../types.ts';

// Yeni sürüm eklerken mevcut girdileri değiştirmeyin; dizinin sonuna ekleyin.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE collections (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE books (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    content_hash TEXT NOT NULL UNIQUE,
    page_count INTEGER,
    cover_uri TEXT,
    added_at INTEGER NOT NULL,
    last_opened_at INTEGER,
    last_read_page INTEGER NOT NULL DEFAULT 1,
    progress REAL NOT NULL DEFAULT 0,
    reading_status TEXT NOT NULL DEFAULT 'unread'
      CHECK (reading_status IN ('unread','reading','completed','later')),
    completed_at INTEGER,
    collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE bookmarks (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE notes (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    content TEXT NOT NULL,
    selected_text TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE highlights (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    selected_text TEXT NOT NULL,
    color TEXT NOT NULL,
    position TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE reading_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    duration INTEGER NOT NULL,
    pages_read INTEGER NOT NULL
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE INDEX idx_bookmarks_book ON bookmarks(book_id);
  CREATE INDEX idx_notes_book ON notes(book_id);
  CREATE INDEX idx_highlights_book ON highlights(book_id);
  CREATE INDEX idx_sessions_book ON reading_sessions(book_id);
  `,
  // 2: iç içe klasörler ve ilk iki raf klasörü (kullanıcı silebilir).
  `
  ALTER TABLE collections ADD COLUMN parent_id TEXT REFERENCES collections(id) ON DELETE SET NULL;
  INSERT INTO collections (id, name, created_at) VALUES ('raf-romanlar', 'Romanlar', 0), ('raf-psikoloji', 'Psikoloji', 0);
  `,
  // 3: kitap başına yakınlaştırma.
  `
  ALTER TABLE books ADD COLUMN zoom REAL NOT NULL DEFAULT 1;
  `,
  // 4: okuma temaları; kitap başına tema ve kullanıcının kendi temaları.
  `
  CREATE TABLE custom_themes (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    background TEXT NOT NULL,
    text_color TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  ALTER TABLE books ADD COLUMN reading_theme TEXT;
  INSERT INTO settings (key, value)
    SELECT 'readingTheme', CASE value WHEN '"sepia"' THEN '"warm-paper"' WHEN '"dark"' THEN '"midnight"' ELSE '"white"' END
    FROM settings WHERE key = 'readerTheme';
  DELETE FROM settings WHERE key = 'readerTheme';
  `,
  // 5: bölümler ve okunan sayfalar. Önceki okumalarda sayfa sayfa kayıt yoktu;
  // kitap ilerlemesinin de varsaydığı gibi, kalınan sayfaya kadarı okunmuş kabul edilir.
  `
  CREATE TABLE chapters (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    start_page INTEGER NOT NULL,
    depth INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX idx_chapters_book ON chapters(book_id, start_page);
  CREATE TABLE read_pages (
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page INTEGER NOT NULL,
    read_at INTEGER NOT NULL,
    PRIMARY KEY (book_id, page)
  ) WITHOUT ROWID;
  ALTER TABLE books ADD COLUMN chapters_imported INTEGER NOT NULL DEFAULT 0;
  WITH RECURSIVE numbers(page) AS (
    SELECT 1 UNION ALL SELECT page + 1 FROM numbers WHERE page < (SELECT MAX(last_read_page) FROM books)
  )
  INSERT INTO read_pages (book_id, page, read_at)
    SELECT books.id, numbers.page, books.last_opened_at
    FROM books JOIN numbers ON numbers.page <= books.last_read_page
    WHERE books.last_opened_at IS NOT NULL;
  `,
  // 6: Kitap Masası; not başlığı ve rengi, özet, alıntı, kelime ve değerlendirme.
  `
  ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT '';
  ALTER TABLE notes ADD COLUMN color TEXT;
  CREATE TABLE summaries (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE quotes (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    text TEXT NOT NULL,
    personal_comment TEXT NOT NULL DEFAULT '',
    color TEXT,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE vocabulary (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    word TEXT NOT NULL,
    meaning TEXT NOT NULL DEFAULT '',
    example TEXT NOT NULL DEFAULT '',
    personal_comment TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE book_reviews (
    id TEXT PRIMARY KEY NOT NULL,
    book_id TEXT NOT NULL UNIQUE REFERENCES books(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    strengths TEXT NOT NULL DEFAULT '',
    weaknesses TEXT NOT NULL DEFAULT '',
    favorite_chapter TEXT NOT NULL DEFAULT '',
    reread TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX idx_summaries_book ON summaries(book_id);
  CREATE INDEX idx_quotes_book ON quotes(book_id);
  CREATE INDEX idx_vocabulary_book ON vocabulary(book_id);
  `,
  // 7: oturumun başladığı ve bittiği sayfa; okuma geçmişi. Geçmiş ayrıca yazılmaz: tarih ve sayfa
  // kayıtların kendisindedir. Böylece eski kayıtlar da görünür ve silinen kaydın izi kalmaz.
  `
  ALTER TABLE reading_sessions ADD COLUMN start_page INTEGER;
  ALTER TABLE reading_sessions ADD COLUMN end_page INTEGER;
  CREATE VIEW reading_activities (id, book_id, type, page_number, description, created_at) AS
    SELECT 'added:' || id, id, 'added', NULL, '', added_at FROM books
    UNION ALL SELECT 'completed:' || id, id, 'completed', page_count, '', completed_at FROM books WHERE completed_at IS NOT NULL
    UNION ALL SELECT 'started:' || book_id, book_id, 'started', start_page, '', MIN(started_at) FROM reading_sessions GROUP BY book_id
    UNION ALL SELECT 'chapter:' || MIN(id), book_id, CASE COUNT(*) WHEN 1 THEN 'chapter' ELSE 'chapters' END,
      CASE COUNT(*) WHEN 1 THEN MIN(start_page) END,
      CASE COUNT(*) WHEN 1 THEN MIN(title) ELSE COUNT(*) || ' bölüm' END, created_at
      FROM chapters GROUP BY book_id, created_at
    UNION ALL SELECT 'note:' || id, book_id, 'note', page_number, CASE title WHEN '' THEN substr(content, 1, 200) ELSE title END, created_at FROM notes
    UNION ALL SELECT 'quote:' || id, book_id, 'quote', page_number, substr(text, 1, 200), created_at FROM quotes
    UNION ALL SELECT 'bookmark:' || id, book_id, 'bookmark', page_number, title, created_at FROM bookmarks
    UNION ALL SELECT 'highlight:' || id, book_id, 'highlight', page_number, substr(selected_text, 1, 200), created_at FROM highlights
    UNION ALL SELECT 'word:' || id, book_id, 'word', page_number, word, created_at FROM vocabulary
    UNION ALL SELECT 'summary:' || id, book_id, 'summary', NULL, title, created_at FROM summaries
    UNION ALL SELECT 'review:' || id, book_id, 'review', NULL, CASE rating WHEN 0 THEN '' ELSE rating || ' yıldız' END, created_at FROM book_reviews;
  `,
];

export async function migrate(db: SqlDb): Promise<void> {
  // foreign_keys bağlantı başına açılır; her açılışta gerekir.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  for (let version = row?.user_version ?? 0; version < MIGRATIONS.length; version++) {
    // Şema ve sürüm numarası birlikte yazılır; yarıda kalan geçiş geri alınır.
    try {
      await db.execAsync(`BEGIN; ${MIGRATIONS[version]}; PRAGMA user_version = ${version + 1}; COMMIT;`);
    } catch (error) {
      await db.execAsync('ROLLBACK;').catch(() => {});
      throw error;
    }
  }
}
