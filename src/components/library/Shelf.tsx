import Ionicons from '@expo/vector-icons/Ionicons';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';

import { spineWidth } from '../../features/library/shelfLayout';
import { useTheme } from '../../theme/ThemeProvider';
import type { Book, Collection } from '../../types/models';
import { BookCover, CoverProgress, coverColorFor } from '../book/BookCover';

const BACK = require('../../../assets/wood-back.png');
const PLANK = require('../../../assets/wood-plank.png');

export const SHELF_PADDING = 6;
export const SHELF_GAP = 1;
export const COVER_PADDING = 14;
export const COVER_GAP = 12;
const FOLDER_WIDTH = 82;

export type ShelfItem = { kind: 'folder'; folder: Collection; books: Book[] } | { kind: 'book'; book: Book };

export const shelfItemWidth = (item: ShelfItem) =>
  item.kind === 'folder' ? FOLDER_WIDTH : spineWidth(item.book.pageCount);

interface Props {
  items: ShelfItem[];
  height: number;
  selected: Set<string> | null;
  onFolder: (folder: Collection) => void;
  onBook: (book: Book) => void;
}

/** Tek bir raf: ahşap arka duvar, üzerinde sırtı dönük kitaplar ve klasörler, önde raf tahtası. */
export function ShelfRow({ items, height, selected, onFolder, onBook }: Props) {
  const { isDark } = useTheme();
  return (
    <View>
      <ImageBackground source={BACK} resizeMode="cover" style={[styles.row, styles.back, { height: height + 18 }]}>
        <View style={styles.shadow} />
        {items.map((item) =>
          item.kind === 'book' ? (
            <Pressable
              key={item.book.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.book.title}, ${item.book.author}`}
              accessibilityState={{ selected: selected?.has(item.book.id) }}
              onPress={() => onBook(item.book)}
              style={({ pressed }) => (pressed ? styles.pulled : undefined)}>
              <Spine book={item.book} width={spineWidth(item.book.pageCount)} height={height} />
              {selected?.has(item.book.id) && (
                <View style={styles.selected}>
                  <Ionicons name="checkmark-circle" size={22} color="#FFF3D6" />
                </View>
              )}
            </Pressable>
          ) : (
            <Pressable
              key={item.folder.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.folder.name} klasörü, ${item.books.length} kitap`}
              accessibilityState={{ selected: selected?.has(item.folder.id) }}
              onPress={() => onFolder(item.folder)}
              style={({ pressed }) => [styles.folder, pressed && styles.pulled]}>
              <FolderContents books={item.books} height={height} />
              {selected?.has(item.folder.id) && (
                <View style={styles.selected}>
                  <Ionicons name="checkmark-circle" size={22} color="#FFF3D6" />
                </View>
              )}
            </Pressable>
          ),
        )}
        {isDark && <View style={styles.night} />}
      </ImageBackground>
      <ImageBackground source={PLANK} resizeMode="cover" style={[styles.row, styles.plank]}>
        {items.map((item) =>
          item.kind === 'folder' ? (
            <View key={item.folder.id} style={styles.folder}>
              <View style={styles.plate}>
                <Text allowFontScaling={false} numberOfLines={1} style={styles.plateText}>
                  {item.folder.name}
                </Text>
              </View>
            </View>
          ) : (
            <View key={item.book.id} style={{ width: spineWidth(item.book.pageCount) }} />
          ),
        )}
        {isDark && <View style={styles.night} />}
      </ImageBackground>
    </View>
  );
}

interface CoverRowProps extends Omit<Props, 'height'> {
  width: number;
  height: number;
}

/** Ön kapakların dizildiği raf: her kitap bütün kapağıyla ve aynı boyda durur. */
export function CoverShelfRow({ items, width, height, selected, onFolder, onBook }: CoverRowProps) {
  const { isDark } = useTheme();
  return (
    <View>
      <ImageBackground source={BACK} resizeMode="cover" style={[styles.back, styles.coverRow, { height: height + 26 }]}>
        <View style={styles.shadow} />
        {items.map((item) => {
          const id = item.kind === 'book' ? item.book.id : item.folder.id;
          const marked = selected?.has(id);
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={
                item.kind === 'book' ? `${item.book.title}, ${item.book.author}` : `${item.folder.name} klasörü, ${item.books.length} kitap`
              }
              accessibilityState={{ selected: marked }}
              onPress={() => (item.kind === 'book' ? onBook(item.book) : onFolder(item.folder))}
              style={({ pressed }) => [styles.standing, { width, height }, pressed && styles.pulled]}>
              {item.kind === 'book' ? (
                <View style={styles.face}>
                  <BookCover book={item.book} width={width} />
                  <View style={styles.hinge} />
                  <CoverProgress book={item.book} />
                </View>
              ) : (
                <FolderCrate books={item.books} width={width} height={height} />
              )}
              {marked && (
                <View style={styles.selected}>
                  <Ionicons name="checkmark-circle" size={26} color="#FFF3D6" />
                </View>
              )}
            </Pressable>
          );
        })}
        {isDark && <View style={styles.night} />}
      </ImageBackground>
      <ImageBackground source={PLANK} resizeMode="cover" style={[styles.coverRow, styles.plank]}>
        {items.map((item) => (
          <View key={item.kind === 'book' ? item.book.id : item.folder.id} style={{ width }}>
            {item.kind === 'folder' && (
              <View style={[styles.plate, { maxWidth: width }]}>
                <Text allowFontScaling={false} numberOfLines={1} style={styles.plateText}>
                  {item.folder.name}
                </Text>
              </View>
            )}
          </View>
        ))}
        {isDark && <View style={styles.night} />}
      </ImageBackground>
    </View>
  );
}

/** Klasör: içindeki ilk dört kitabın küçük kapaklarıyla ahşap kutu. */
function FolderCrate({ books, width, height }: { books: Book[]; width: number; height: number }) {
  const small = Math.floor((width - 18) / 2);
  return (
    <View style={[styles.crate, { width, height }]}>
      {books.length === 0 ? (
        <Ionicons name="folder-open-outline" size={28} color="#F1E3C4" />
      ) : (
        <View style={styles.crateGrid}>
          {books.slice(0, 4).map((book) => (
            <BookCover key={book.id} book={book} width={small} />
          ))}
        </View>
      )}
    </View>
  );
}

/** Kitap sırtı: düz renk ve üzerinde dikey kitap adı. */
function Spine({ book, width, height }: { book: Book; width: number; height: number }) {
  // Raftaki kitaplar aynı boyda görünmesin diye dosyaya özgü küçük bir fark.
  const variation = (parseInt(book.contentHash.slice(0, 2), 16) || 0) % 5;
  const tall = Math.round(height * (1 - variation * 0.018));
  const length = tall - 24;
  // Klasördeki minik sırtlara ad sığmaz.
  const named = width >= 26;
  return (
    <View style={[styles.spine, { width, height: tall, backgroundColor: coverColorFor(book.contentHash) }]}>
      <View style={[styles.rule, { top: 7 }]} />
      <View style={[styles.rule, { bottom: 7 }]} />
      {named && (
        <View style={[styles.spineLabel, { width: length, top: tall / 2 - 13, left: (width - length) / 2 }]}>
          <Text allowFontScaling={false} numberOfLines={2} style={styles.spineText}>
            {book.title}
          </Text>
        </View>
      )}
      <View style={styles.light} />
      <View style={styles.shade} />
    </View>
  );
}

/** Klasör, içindeki ilk kitapların sırtlarıyla durur; boşsa klasör simgeli bir kutu. */
function FolderContents({ books, height }: { books: Book[]; height: number }) {
  if (books.length === 0) {
    return (
      <View style={[styles.box, { height: height * 0.7 }]}>
        <Ionicons name="folder-open-outline" size={26} color="#F1E3C4" />
        <Text allowFontScaling={false} style={styles.boxText}>
          Boş
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.cluster}>
      {books.slice(0, 4).map((book) => (
        <Spine key={book.id} book={book} width={18} height={height * 0.92} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: SHELF_PADDING, gap: SHELF_GAP },
  back: { alignItems: 'flex-end' },
  coverRow: { flexDirection: 'row', paddingHorizontal: COVER_PADDING, gap: COVER_GAP },
  standing: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 5, shadowOffset: { width: 2, height: 3 } },
  face: { borderRadius: 6, overflow: 'hidden' },
  hinge: { position: 'absolute', top: 0, bottom: 0, left: 3, width: 1.5, backgroundColor: 'rgba(0,0,0,0.16)' },
  crate: { alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: '#5A3A22', borderWidth: 1, borderColor: '#C9A86A' },
  crateGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 6, width: '100%', height: '100%', alignContent: 'center' },
  plank: { height: 24 },
  shadow: { position: 'absolute', top: 0, left: 0, right: 0, height: 9, backgroundColor: 'rgba(0,0,0,0.3)' },
  night: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.36)', pointerEvents: 'none' },
  pulled: { transform: [{ translateY: -6 }] },
  spine: { overflow: 'hidden', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  rule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(241,227,196,0.55)' },
  spineLabel: { position: 'absolute', height: 26, justifyContent: 'center', transform: [{ rotate: '-90deg' }] },
  spineText: { color: '#FFF6E0', fontSize: 10.5, lineHeight: 13, fontWeight: '600', textAlign: 'center' },
  light: { position: 'absolute', top: 0, bottom: 0, left: 1, width: 2, backgroundColor: 'rgba(255,255,255,0.28)' },
  shade: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 3, backgroundColor: 'rgba(0,0,0,0.35)' },
  selected: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: '#FFF3D6',
    alignItems: 'center',
    paddingTop: 4,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  folder: { width: FOLDER_WIDTH, alignItems: 'center', justifyContent: 'flex-end', marginRight: 6 },
  cluster: { flexDirection: 'row', alignItems: 'flex-end', gap: 1 },
  box: {
    width: 68,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 6,
    backgroundColor: '#5A3A22',
    borderWidth: 1,
    borderColor: '#C9A86A',
  },
  boxText: { color: '#F1E3C4', fontSize: 11 },
  plate: {
    alignSelf: 'center',
    maxWidth: FOLDER_WIDTH,
    backgroundColor: '#E9D5A6',
    borderColor: '#8A6A35',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 5,
  },
  plateText: { color: '#2B1B0E', fontSize: 11, fontWeight: '700', lineHeight: 16 },
});
