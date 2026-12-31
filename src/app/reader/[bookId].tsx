import Ionicons from '@expo/vector-icons/Ionicons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../../components/common/Button';
import { Chip } from '../../components/common/Chip';
import { EmptyState } from '../../components/common/EmptyState';
import { IconButton } from '../../components/common/IconButton';
import { Sheet } from '../../components/common/Sheet';
import { Text } from '../../components/common/Text';
import { TextDialog } from '../../components/common/TextDialog';
import { AudioBar } from '../../components/reader/AudioBar';
import { LandscapeProgress, LandscapeTitle } from '../../components/reader/LandscapeFrame';
import { ChaptersPanel } from '../../components/reader/ChaptersPanel';
import { NoteForm, QuoteForm, WordForm } from '../../components/desk/forms';
import { COLOR_NAMES, COLORS, HIGHLIGHT_COLORS } from '../../constants/colors';
import { cleanWord, exampleSentence, wordCategories } from '../../features/desk/desk';
import { reportError, useAddRecord, useRecords } from '../../features/desk/useRecords';
import { MarksList } from '../../components/reader/MarksList';
import { ReaderFooter } from '../../components/reader/ReaderFooter';
import { ReadingThemePanel } from '../../components/reader/ReadingThemePanel';
import { ReaderSettingsScroll } from '../../components/reader/ReaderSettingsSheet';
import { SearchPanel, type SearchState } from '../../components/reader/SearchPanel';
import { pageSentences } from '../../features/audio/textCleaning';
import { useReaderSpeech } from '../../features/audio/useReaderSpeech';
import { useMarks } from '../../features/bookmarks/useMarks';
import { chapterAt, neighborChapter } from '../../features/chapters/chapters';
import { useChapters } from '../../features/chapters/useChapters';
import { useLibrary } from '../../features/library/LibraryProvider';
import { EngineView, type EngineHandle } from '../../features/pdf-reader/EngineView';
import { isPhone, isSideways, landscapeReading, textLayout, type LandscapeView } from '../../features/pdf-reader/landscape';
import { usePageFeedback } from '../../features/pdf-reader/usePageFeedback';
import { TimerPill } from '../../components/timer/TimerPill';
import { TimerSheet, TimerSummarySheet } from '../../components/timer/TimerSheet';
import { useReadingTimer } from '../../features/timer/useReadingTimer';
import { useReadingSession } from '../../features/pdf-reader/useReadingSession';
import { useSettings } from '../../features/settings/SettingsProvider';
import { PAGE_DWELL } from '../../features/statistics/sessionTracker';
import { canRotate, rotateSideways, rotateUpright } from '../../services/orientation';
import { frameColor, mix, ORIGINAL_THEME, READING_THEMES, resolveTheme } from '../../services/pdf/readingTheme';
import { spreadPages, spreadStart } from '../../services/pdf/spreads';
import type { EngineMessage, ReaderOptions } from '../../services/pdf/protocol';
import { bookFileExists } from '../../services/storage/bookFiles';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Book, HighlightColor } from '../../types/models';

export default function ReaderRoute() {
  const { bookId, page, visit } = useLocalSearchParams<{ bookId: string; page?: string; visit?: string }>();
  const book = useLibrary().books.find((b) => b.id === bookId);
  if (!book || !bookFileExists(book.filePath)) {
    return (
      <SafeAreaView style={styles.center}>
        <EmptyState icon="alert-circle-outline" title="Kitap açılamadı" message="Dosya cihazda bulunamadı. Kitabı silip yeniden ekleyebilirsin." />
        <Button variant="secondary" label="Geri dön" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }
  return <Reader key={book.id} book={book} startPage={Number(page) || book.lastReadPage} visit={visit} />;
}

type Panel = 'menu' | 'contents' | 'marks' | 'search' | 'settings' | 'themes' | 'timer' | null;
type Selection = Extract<EngineMessage, { type: 'selection' }>;

/** `visit`: Kitap Masası'ndan dönüldüğünde değişir ve `startPage`e gidilir. */
function Reader({ book, startPage: target, visit }: { book: Book; startPage: number; visit?: string }) {
  const [startPage] = useState(target);
  const { settings } = useSettings();
  const { colors } = useTheme();
  const { savePosition, update, themes } = useLibrary();
  const engine = useRef<EngineHandle>(null);
  const marks = useMarks(book.id);
  const session = useReadingSession(book.id, [startPage]);

  const [page, setPage] = useState(startPage);
  const [pageCount, setPageCount] = useState(book.pageCount ?? 0);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [chrome, setChrome] = useState(true);
  // Odaklanma: sayfa tam ekranı kaplar, araç çubukları yalnızca dokununca üstüne gelir ve sayfayı oynatmaz.
  const [focus, setFocus] = useState(false);
  // Uzağa atlanınca kalınan yere tek dokunuşla dönülür.
  const [jump, setJump] = useState<{ from: number; to: number } | null>(() =>
    book.lastOpenedAt && startPage !== book.lastReadPage ? { from: book.lastReadPage, to: startPage } : null,
  );
  // Bir nota veya alıntıya bakmak için açıldıysa, okumaya oradan devam edilene kadar kalınan yer korunur.
  const peeking = useRef(jump !== null);
  const [barHeight, setBarHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const [panel, setPanel] = useState<Panel>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [search, setSearch] = useState<SearchState | null>(null);
  const [searching, setSearching] = useState(false);
  const [audio, setAudio] = useState(false);
  // Parola saklanmaz; her açılışta sorulur.
  const [password, setPassword] = useState<{ wrong: boolean } | null>(null);
  const passwordSent = useRef(false);
  const passwordAsked = useRef(0);
  // Sayfa → metin katmanı var mı; mesajlar konumdan önce gelebileceği için sayfa başına tutulur.
  const [textPages, setTextPages] = useState<Record<number, boolean>>({});
  // Formdaki metin, form açılırken seçili olandır; yazarken PDF'teki seçim kaybolsa da form etkilenmez.
  const [picked, setPicked] = useState<Selection | null>(null);
  const [dialog, setDialog] = useState<'jump' | 'note' | 'bookmark' | 'quote' | 'word' | null>(null);

  const feedback = usePageFeedback();
  const dims = useWindowDimensions();
  // Yatay okuma: telefon yatırılınca sayfa ekranın enine sığdırılır ya da metin yeniden dizilir. `choice` elle yapılan seçimdir.
  const [hasText, setHasText] = useState(true);
  const [choice, setChoice] = useState<LandscapeView | null>(null);
  const landscape = settings.landscape ? landscapeReading(dims, settings.landscapeView, choice, hasText) : null;
  const wide = landscape !== null;
  const twoUp = !wide && settings.pageLayout === 'original' && settings.pageMode === 'paged' && (settings.twoPages || (isPhone(dims) ? settings.landscape && isSideways(dims) : settings.landscapeSpread && dims.width > dims.height));
  /** Okuma etkinliği; sayfa verilirse o an görünen sayfalarla birlikte. */
  const touch = (at?: number) => session.touch(at === undefined ? undefined : spreadPages(spreadStart(at, twoUp), twoUp, pageCount || at));
  const theme = resolveTheme([...READING_THEMES, ...themes], book.readingTheme, settings.readingTheme);
  const options: ReaderOptions = {
    page: startPage,
    zoom: book.zoom,
    mode: wide ? 'scroll' : settings.pageMode,
    direction: settings.pageDirection,
    transition: settings.pageTransition,
    fit: wide ? 'width' : settings.pageFit,
    spread: twoUp,
    crop: landscape === 'page',
    theme: { background: theme.background, text: theme.text, original: theme.id === ORIGINAL_THEME },
    layout: landscape === 'text' ? 'reflow' : landscape === 'page' ? 'original' : settings.pageLayout,
    text: textLayout(settings, dims, landscape === 'text'),
    brightness: settings.brightness,
    paper: settings.paperEffect && !wide,
  };
  const { page: _page, zoom: _zoom, ...view } = options;
  const optionsKey = JSON.stringify(view);
  // İlk açılış seçenekleri sabit kalır; sonraki değişiklikler `update` ile gönderilir.
  const [initial] = useState(options);

  const call = useCallback((command: string, ...args: unknown[]) => engine.current?.call(command, ...args), []);
  const speech = useReaderSpeech({
    pageCount,
    requestPage: (p) => call('pageText', p),
    onSentence: (p, sentence) => {
      call('speak', p, sentence);
      if (p !== null) touch(p);
    },
  });

  useEffect(() => {
    if (!opened) return;
    call('update', view);
    // Seçenekler düz veridir; içerik değişmedikçe motora yeniden gönderilmez.
  }, [opened, optionsKey]);

  useEffect(() => {
    if (!opened) return;
    call('setHighlights', marks.highlights.map((h) => ({ id: h.id, page: h.pageNumber, color: h.color, text: h.selectedText, rects: JSON.parse(h.position) })));
  }, [opened, marks.highlights]);

  const chapters = useChapters(book.id, pageCount);
  // Çift sayfada ikisi de görünür; ilerleme sonuncusuna göre hesaplanır.
  const visible = spreadPages(spreadStart(page, twoUp), twoUp, pageCount);
  const lastVisible = visible[visible.length - 1] ?? page;
  const progress = pageCount ? lastVisible / pageCount : 0;

  // Metin görünümünde bölümler ayraçla başlar; en alt başlıklar metni bölmesin.
  useEffect(() => {
    if (!opened) return;
    call('setChapters', chapters.chapters.filter((c) => c.depth < 2).map((c) => ({ page: c.startPage, title: c.title })));
  }, [opened, chapters.chapters.map((c) => `${c.startPage}${c.title}`).join('|')]);

  const readingTimer = useReadingTimer(book.id, visible, session);

  // Üzerinde birkaç saniye kalınan sayfa okunmuş sayılır.
  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => chapters.markRead(visible), PAGE_DWELL);
    return () => clearTimeout(timer);
  }, [opened, page, twoUp]);

  const leaveFocus = () => {
    setFocus(false);
    setChrome(true);
  };
  useEffect(() => {
    if (!focus) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      leaveFocus();
      return true;
    });
    return () => subscription.remove();
  }, [focus]);

  // Yatay okuma sade açılır; dikeye dönünce araç çubukları geri gelir.
  const wasWide = useRef(false);
  useEffect(() => {
    if (!opened || wide === wasWide.current) return;
    wasWide.current = wide;
    setSelection(null);
    if (!focus) setChrome(!wide);
  }, [opened, wide]);

  // Metin görünümü seçiliyken metni olmayan kitap yatırılırsa nedenini kısa süre açıklar.
  const [explain, setExplain] = useState(false);
  const textMissing = opened && wide && !hasText && settings.landscapeView === 'text';
  useEffect(() => {
    if (!textMissing) return;
    setExplain(true);
    const timer = setTimeout(() => setExplain(false), 6000);
    return () => {
      clearTimeout(timer);
      setExplain(false);
    };
  }, [textMissing]);

  // "Yatay oku" ile yön kilitlendiyse okuyucudan çıkınca telefona bırakılır.
  const [rotated, setRotated] = useState(false);
  const rotate = (sideways: boolean) => {
    setPanel(null);
    setRotated(sideways);
    if (sideways && settings.landscapeView === 'double') setChoice('page');
    (sideways ? rotateSideways() : rotateUpright()).catch(() => {
      setRotated(false);
      Alert.alert('Ekran döndürülemedi', 'Telefonun yön kilidini kapatıp telefonu yatay çevirebilirsin.');
    });
  };
  useEffect(() => {
    if (!rotated) return;
    return () => void rotateUpright().catch(() => {});
  }, [rotated]);

  useEffect(() => {
    if (!settings.keepAwake) return;
    activateKeepAwakeAsync('reader').catch(() => {});
    return () => void deactivateKeepAwake('reader').catch(() => {});
  }, [settings.keepAwake]);

  // Konum sık yazılmaz: değişiklikler biriktirilir, çıkışta ve arka planda hemen kaydedilir.
  const pending = useRef<{ page: number; progress: number; zoom: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(savePosition);
  save.current = savePosition;
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const position = pending.current;
    pending.current = null;
    if (position) save.current(book.id, position.page, position.progress, position.zoom).catch(() => {});
  }, [book.id]);
  const remember = (next: number, zoom: number, count = pageCount) => {
    if (peeking.current && Math.abs(next - startPage) <= 1) return;
    peeking.current = false;
    const last = spreadPages(spreadStart(next, twoUp), twoUp, count).at(-1) ?? next;
    pending.current = { page: next, progress: count ? last / count : 0, zoom };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1500);
  };
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => state !== 'active' && flush());
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  // Son sayfada biraz kalınca kitap tamamlanmış sayılır.
  useEffect(() => {
    // Sona yalnızca göz atmak için atlandıysa kitap bitmiş sayılmaz.
    if (!opened || pageCount < 2 || lastVisible < pageCount || jump || book.readingStatus === 'completed') return;
    const done = setTimeout(() => {
      flush();
      update(book.id, { readingStatus: 'completed' }).catch(() => {});
    }, PAGE_DWELL);
    return () => clearTimeout(done);
  }, [opened, lastVisible, pageCount, jump, book.readingStatus]);

  const onMessage = (message: EngineMessage) => {
    switch (message.type) {
      case 'opened':
        setPageCount(message.pageCount);
        setHasText(message.hasText);
        setOpened(true);
        if (!book.chaptersImported) call('outline');
        setPage(Math.min(startPage, message.pageCount));
        remember(Math.min(startPage, message.pageCount), book.zoom, message.pageCount);
        break;
      case 'password':
        passwordSent.current = false;
        passwordAsked.current++;
        setPassword({ wrong: message.wrong });
        break;
      case 'outline':
        chapters.importOutline(message.items);
        break;
      case 'position':
        setPage(message.page);
        setSelection(null);
        // Atlanan yerden okumaya devam edildiyse dönüş önerisi kalkar.
        setJump((current) => (current && Math.abs(message.page - current.to) > 1 ? null : current));
        touch(message.page);
        remember(message.page, message.zoom);
        break;
      case 'rendered':
        setTextPages((current) =>
          current[message.page] === message.hasText ? current : { ...current, [message.page]: message.hasText },
        );
        break;
      case 'turn':
        // Sesli okuma sayfayı kendisi çevirirken hışırtı konuşmayı bölmesin.
        feedback(speech.state.status === 'playing');
        break;
      case 'tap':
        touch();
        setChrome((value) => !value);
        break;
      case 'selection':
        touch();
        setSelection(message);
        break;
      case 'selection-clear':
        setSelection(null);
        break;
      case 'highlight-tap': {
        const highlight = marks.highlights.find((h) => h.id === message.id);
        if (!highlight) break;
        Alert.alert('Vurgu', highlight.selectedText.slice(0, 200), [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Vurguyu kaldır', style: 'destructive', onPress: () => marks.remove('highlight', highlight.id) },
        ]);
        break;
      }
      case 'search':
        setSearch((current) => (current?.query === message.query ? { ...current, matches: message.matches, done: message.done } : current));
        break;
      case 'page-text':
        speech.controller.provide(message.page, pageSentences(message.page, message.pages));
        if (wordPage.current === message.page) openWord(pageSentences(message.page, message.pages).map((s) => s.mark));
        break;
      case 'error':
        // Açıldıktan sonraki tek sayfalık hata okumayı kesmez.
        if (!opened) setError('PDF açılamadı. Dosya bozuk olabilir.');
        break;
    }
  };

  const goTo = (target: number, title?: string) => {
    const next = Math.min(Math.max(1, target), pageCount || 1);
    touch(next);
    if (Math.abs(next - page) > (title ? 0 : 2)) setJump({ from: jump?.from ?? page, to: next });
    call('goTo', next, title);
  };
  const goToChapter = (delta: 1 | -1) => {
    const target = neighborChapter(chapters.chapters, page, delta);
    if (target) goTo(target.startPage, target.title);
    else if (delta === -1) goTo(1);
  };

  useEffect(() => {
    if (!visit || !opened) return;
    goTo(target);
    // Dönüş yeri, masaya gidilirken okunan sayfadır; daha önceki atlamaların başlangıcı değil.
    if (Math.abs(target - page) > 2) setJump({ from: page, to: target });
  }, [visit]);

  const addRecord = useAddRecord();
  const words = useRecords('words', null);
  // Kelime seçilince sayfanın cümleleri istenir; geçtiği cümle örnek olarak forma yazılır.
  const wordPage = useRef<number | null>(null);
  const [example, setExample] = useState('');
  const word = cleanWord(selection?.text ?? '');
  const openWord = (sentences: string[]) => {
    wordPage.current = null;
    setExample(exampleSentence(sentences, cleanWord(picked?.text ?? word)));
    setDialog('word');
  };
  const askWord = () => {
    if (!selection) return;
    setPicked(selection);
    wordPage.current = selection.page;
    call('pageText', selection.page);
    setTimeout(() => wordPage.current !== null && openWord([]), 1500);
  };

  const startSearch = (query: string) => {
    setSearch({ query, matches: [], done: false, index: 0 });
    call('markSearch', query);
    call('search', query);
  };
  const openResult = (index: number) => {
    if (!search?.matches[index]) return;
    setSearch({ ...search, index });
    setSearching(true);
    setPanel(null);
    goTo(search.matches[index].page);
  };
  const closeSearch = () => {
    setSearching(false);
    setSearch(null);
    call('cancelSearch');
    call('markSearch', '');
  };

  const clearSelection = () => {
    call('clearSelection');
    setSelection(null);
  };
  const highlight = (color: HighlightColor) => {
    if (!selection) return;
    marks.addHighlight(selection.page, selection.text, color, JSON.stringify(selection.rects));
    clearSelection();
  };

  const bookmark = marks.bookmarks.find((b) => b.pageNumber === page);
  const noText = textPages[page] === false;
  const chapter = chapterAt(chapters.chapters, page);
  const barsShown = chrome && opened;
  // Odaklanmada ve yatay okumada araç çubukları sayfayı oynatmadan üstüne gelir.
  const overlay = focus || wide;
  const dim = (color: string) => mix(color, '#000000', 1 - settings.brightness);
  const background = wide ? dim(theme.background) : frameColor(theme);
  const ink = dim(theme.text);
  const sides = overlay && { paddingLeft: insets.left, paddingRight: insets.right };

  if (error) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <EmptyState icon="alert-circle-outline" title="Kitap açılamadı" message={error} />
        <Button
          label="Tekrar dene"
          onPress={() => {
            setError(null);
            setOpened(false);
            setAttempt(attempt + 1);
          }}
        />
        <Button variant="secondary" label="Geri dön" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const bar = [styles.bar, { backgroundColor: colors.card, borderColor: colors.divider }];
  const menu: [keyof typeof Ionicons.glyphMap, string, () => void][] = [
    ['list-outline', 'Bölümler', () => setPanel('contents')],
    ['bookmarks-outline', 'Yer imleri, notlar, vurgular', () => setPanel('marks')],
    ['file-tray-full-outline', 'Kitap Masası', () => { setPanel(null); router.push({ pathname: '/desk/[bookId]', params: { bookId: book.id, inReader: '1' } }); }],
    ['create-outline', 'Bu sayfaya not ekle', () => { setPanel(null); setPicked(null); setDialog('note'); }],
    ['volume-high-outline', 'Sesli oku', () => { setPanel(null); setAudio(true); speech.controller.start(page); }],
    ['timer-outline', 'Okuma zamanlayıcısı', () => setPanel('timer')],
    ['color-palette-outline', 'Okuma modları', () => setPanel('themes')],
    ['settings-outline', 'Okuma ayarları', () => setPanel('settings')],
    ...(canRotate && settings.landscape && isPhone(dims)
      ? [rotated
          ? ['phone-portrait-outline', 'Dikey okumaya dön', () => rotate(false)] as [keyof typeof Ionicons.glyphMap, string, () => void]
          : ['phone-landscape-outline', 'Yatay oku', () => rotate(true)] as [keyof typeof Ionicons.glyphMap, string, () => void]]
      : []),
    focus
      ? ['contract-outline', 'Odaklanma modundan çık', () => { setPanel(null); leaveFocus(); }]
      : ['expand-outline', 'Odaklanma modu', () => { setPanel(null); setFocus(true); setChrome(false); }],
    ['information-circle-outline', 'Kitap bilgileri', () => { setPanel(null); router.push({ pathname: '/book/[bookId]', params: { bookId: book.id } }); }],
  ];

  return (
    <SafeAreaView edges={chrome && !overlay ? ['top', 'left', 'right', 'bottom'] : ['left', 'right']} style={[styles.fill, { backgroundColor: chrome && !overlay ? colors.card : background }]}>
      <Stack.Screen options={{ autoHideHomeIndicator: overlay && !chrome }} />
      {chrome && (
        <View style={[bar, styles.top, overlay && [styles.overTop, sides, { paddingTop: insets.top }]]}>
          <IconButton icon="chevron-back" label="Geri dön" onPress={() => router.back()} />
          <Text variant="heading" numberOfLines={1} style={styles.title}>
            {book.title}
          </Text>
          {settings.landscape && isSideways(dims) && hasText && (
            <IconButton
              icon={landscape === 'text' ? 'document-outline' : 'document-text-outline'}
              label={landscape === 'text' ? 'Kitabın sayfası' : 'Metin görünümü'}
              onPress={() => setChoice(landscape === 'text' ? 'page' : 'text')}
            />
          )}
          {!wide && <IconButton
            accent={focus}
            icon={focus ? 'contract-outline' : 'expand-outline'}
            label={focus ? 'Odaklanmadan çık' : 'Odaklan'}
            onPress={() => {
              if (focus) return leaveFocus();
              setFocus(true);
              setChrome(false);
            }}
          />}
          <IconButton
            accent={!!bookmark}
            icon={bookmark ? 'bookmark' : 'bookmark-outline'}
            label={bookmark ? 'Yer imini kaldır' : 'Yer imi ekle'}
            onPress={() => (bookmark ? marks.remove('bookmark', bookmark.id) : setDialog('bookmark'))}
          />
          <IconButton icon="search" label="Kitapta ara" onPress={() => setPanel('search')} />
          <IconButton icon="ellipsis-horizontal" label="Diğer işlemler" onPress={() => setPanel('menu')} />
        </View>
      )}

      {wide && <LandscapeTitle title={book.title} color={ink} />}

      <View style={[styles.fill, { backgroundColor: background }]}>
        <EngineView
          key={attempt}
          ref={engine}
          sources={[{ path: book.filePath, size: book.fileSize }]}
          reader={initial}
          onMessage={onMessage}
          onFail={setError}
        />
        {!opened && (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text variant="caption" tone="secondary">
              Kitap açılıyor…
            </Text>
          </View>
        )}
        {readingTimer.timer && barsShown && (
          <TimerPill timer={readingTimer.timer} top={focus || wide ? insets.top + 52 - (wide ? 28 : 0) : spacing.sm} onPress={() => setPanel('timer')} />
        )}
        {jump && barsShown && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setJump(null);
              touch(jump.from);
              call('goTo', jump.from);
            }}
            style={[styles.back, { bottom: (dims.height < 500 ? spacing.sm : 40) + (overlay ? barHeight - (wide ? footerHeight : 0) : 0), backgroundColor: colors.card, borderColor: colors.divider }]}>
            <Ionicons name="arrow-undo" size={14} color={colors.accent} />
            <Text variant="caption">{jump.from}. sayfaya dön</Text>
          </Pressable>
        )}
        {(explain || (!wide && noText && opened && chrome && !focus && !jump)) && (
          <View style={[styles.notice, { backgroundColor: colors.card }]}>
            <Text variant="small" tone="secondary">
              {hasText
                ? 'Bu sayfada metin katmanı yok (taranmış olabilir): seçim, arama ve sesli okuma çalışmaz.'
                : 'Bu kitapta seçilebilir metin bulunamadı. Orijinal PDF görünümünü kullanabilirsiniz.'}
            </Text>
          </View>
        )}
      </View>

      {wide && (
        <View onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>
          <LandscapeProgress page={page} pageCount={pageCount} progress={progress} chapter={chapter?.title ?? null} color={ink} accent={colors.accent} bottom={insets.bottom} />
        </View>
      )}

      <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)} style={overlay && [styles.overBottom, sides, { backgroundColor: colors.card, paddingBottom: chrome || (wide && (selection || searching)) ? insets.bottom : 0 }]}>
      {selection && (
        <View style={[bar, styles.selection, dims.height >= 500 && styles.wrap]}>
          <View style={styles.selectionRow}>
            {COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`${COLOR_NAMES[color]} ile vurgula`}
                onPress={() => highlight(color)}
                style={[styles.color, { backgroundColor: HIGHLIGHT_COLORS[color] }]}
              />
            ))}
            <IconButton icon="close" label="Seçimi kapat" onPress={clearSelection} />
          </View>
          <View style={styles.selectionRow}>
            <Chip label="Alıntı" selected={false} onPress={() => { setPicked(selection); setDialog('quote'); }} />
            {!!word && word.split(' ').length <= 3 && <Chip label="Kelime" selected={false} onPress={askWord} />}
            <Chip label="Not" selected={false} onPress={() => { setPicked(selection); setDialog('note'); }} />
            <Chip label="Buradan dinle" selected={false} onPress={() => { clearSelection(); setAudio(true); speech.controller.start(selection.page, selection.text); }} />
          </View>
        </View>
      )}

      {searching && search && (
        <View style={[bar, styles.selection]}>
          <IconButton icon="chevron-back" label="Önceki sonuç" onPress={() => openResult(search.index - 1)} />
          <Text variant="caption">
            “{search.query}” {search.index + 1}/{search.matches.length}
          </Text>
          <IconButton icon="chevron-forward" label="Sonraki sonuç" onPress={() => openResult(search.index + 1)} />
          <IconButton icon="list" label="Sonuç listesi" onPress={() => setPanel('search')} />
          <IconButton icon="close" label="Aramayı kapat" onPress={closeSearch} />
        </View>
      )}

      {audio && (chrome || !overlay) && (
        <>
          <AudioBar
            state={speech.state}
            controller={speech.controller}
            book={book}
            chapter={chapter?.title ?? null}
            page={page}
            pageCount={pageCount}
            onVoices={() => {
              speech.controller.pause();
              router.push('/voices');
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              speech.controller.stop();
              setAudio(false);
            }}
            style={[styles.closeAudio, { backgroundColor: colors.card }]}>
            <Text variant="caption" tone="accent">
              Sesli okumayı kapat
            </Text>
          </Pressable>
        </>
      )}

      {barsShown && (
        <View style={[bar, styles.bottom]}>
          <ReaderFooter
            page={page}
            pageCount={pageCount}
            progress={progress}
            chapters={chapters.chapters}
            chapter={chapter}
            onGoTo={goTo}
            onPrevious={() => { touch(); call('previous'); }}
            onNext={() => { touch(); call('next'); }}
            onJump={() => setDialog('jump')}
            onChapters={() => setPanel('contents')}
            onView={() => setPanel('settings')}
            onChapter={wide && chapters.chapters.length ? goToChapter : undefined}
          />
        </View>
      )}
      </View>

      {panel === 'menu' && (
        <Sheet title={book.title.slice(0, 40)} onClose={() => setPanel(null)}>
          <ScrollView>
          {menu.map(([icon, label, onPress]) => (
            <Pressable key={label} accessibilityRole="button" onPress={onPress} style={[styles.menuRow, { borderColor: colors.divider }]}>
              <Ionicons name={icon} size={22} color={colors.accent} />
              <Text>{label}</Text>
            </Pressable>
          ))}
          </ScrollView>
        </Sheet>
      )}
      {panel === 'timer' && <TimerSheet store={readingTimer} onClose={() => setPanel(null)} />}
      <TimerSummarySheet store={readingTimer} />
      {panel === 'contents' && (
        <Sheet title="Bölümler" onClose={() => setPanel(null)}>
          <ChaptersPanel
            store={chapters}
            page={page}
            pageCount={pageCount}
            progress={progress}
            current={chapter}
            onOpenPage={(target, title) => {
              setPanel(null);
              goTo(target, title);
            }}
          />
        </Sheet>
      )}
      {password && (
        <TextDialog
          key={passwordAsked.current}
          title={password.wrong ? 'Parola yanlış' : 'Parola korumalı PDF'}
          label="Parola"
          secure
          maxLength={128}
          validate={(value) => (value ? null : 'Parolayı gir')}
          onSubmit={(value) => {
            passwordSent.current = true;
            call('password', value);
          }}
          onClose={() => {
            setPassword(null);
            if (!passwordSent.current) router.back();
          }}
        />
      )}
      {panel === 'marks' && (
        <Sheet title="İşaretlerim" onClose={() => setPanel(null)}>
          <ScrollView>
            <MarksList
              store={marks}
              pageCount={pageCount}
              onOpenPage={(target) => {
                setPanel(null);
                goTo(target);
              }}
            />
          </ScrollView>
        </Sheet>
      )}
      {panel === 'search' && (
        <Sheet title="Kitapta ara" onClose={() => setPanel(null)}>
          <SearchPanel state={search} onSearch={startSearch} onOpen={openResult} />
        </Sheet>
      )}
      {panel === 'settings' && (
        <Sheet title="Okuma ayarları" onClose={() => setPanel(null)}>
          <ReaderSettingsScroll book={book} landscape={landscape} />
        </Sheet>
      )}
      {panel === 'themes' && (
        <Sheet clear title="Okuma modları" onClose={() => setPanel(null)}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <ReadingThemePanel book={book} />
          </ScrollView>
        </Sheet>
      )}

      {dialog === 'jump' && (
        <TextDialog
          title="Sayfaya git"
          submitLabel="Git"
          label="Sayfa numarası"
          numeric
          maxLength={6}
          validate={(value) => (/^\d+$/.test(value.trim()) && +value >= 1 && +value <= pageCount ? null : `1 ile ${pageCount} arasında bir sayı gir`)}
          onSubmit={(value) => goTo(Number(value))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'bookmark' && (
        <TextDialog
          title="Yer imi"
          label="Ad"
          initialValue={`Sayfa ${page}`}
          maxLength={60}
          onSubmit={(value) => marks.addBookmark(page, value)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'note' && (
        <NoteForm
          page={picked?.page ?? page}
          pageCount={pageCount}
          onSave={(note) => {
            marks.addNote(note, picked?.text ?? null);
            clearSelection();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'quote' && picked && (
        <QuoteForm
          page={picked.page}
          text={picked.text}
          pageCount={pageCount}
          onSave={(quote) => {
            addRecord('quotes', book.id, quote).catch(reportError);
            clearSelection();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'word' && picked && (
        <WordForm
          page={picked.page}
          word={cleanWord(picked.text)}
          example={example}
          categories={wordCategories(words.items ?? [])}
          pageCount={pageCount}
          onSave={(entry) => {
            words.add(book.id, entry);
            clearSelection();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, pointerEvents: 'none' },
  notice: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.sm, padding: spacing.sm, borderRadius: radius.md },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xs, borderColor: 'transparent' },
  top: { borderBottomWidth: StyleSheet.hairlineWidth },
  bottom: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', borderTopWidth: StyleSheet.hairlineWidth },
  back: {
    position: 'absolute',
    alignSelf: 'center',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    zIndex: 3,
  },
  overTop: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2 },
  overBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2 },
  title: { flex: 1, marginHorizontal: spacing.xs },
  selection: { justifyContent: 'space-around', minHeight: 52, borderTopWidth: StyleSheet.hairlineWidth },
  wrap: { flexDirection: 'column', alignItems: 'stretch', paddingVertical: spacing.sm, gap: spacing.sm },
  selectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', gap: spacing.md },
  color: { width: 32, height: 32, borderRadius: 16 },
  closeAudio: { alignItems: 'center', paddingBottom: spacing.sm },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth },
});
