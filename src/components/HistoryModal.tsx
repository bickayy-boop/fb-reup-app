// src/components/HistoryModal.tsx
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import { HistoryItem } from '../types/post';

interface HistoryModalProps {
  visible: boolean;
  items: HistoryItem[];
  onClose: () => void;
  onSelect: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} • ${dd}/${mo}`;
}

export function HistoryModal({
  visible,
  items,
  onClose,
  onSelect,
  onDelete,
  onClearAll,
}: HistoryModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Bài đã lấy gần đây ({items.length})</Text>
          <View style={styles.headerRight}>
            {items.length > 0 && (
              <Pressable onPress={onClearAll} style={styles.clearAllBtn}>
                <Text style={styles.clearAllText}>Xoá hết</Text>
              </Pressable>
            )}
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Ionicons name="time-outline" size={44} color={Colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có lịch sử bài viết nào.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const thumb = item.localImages[0]?.localUri || item.imageUrls[0];
            return (
              <Pressable
                onPress={() => onSelect(item)}
                style={({ pressed }) => [
                  styles.rowCard,
                  pressed && styles.pressed,
                ]}
              >
                {thumb ? (
                  <Image
                    source={{ uri: thumb }}
                    style={styles.thumb}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.thumb, styles.thumbPlaceholder]}>
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color={Colors.textMuted}
                    />
                  </View>
                )}

                <View style={styles.infoCol}>
                  <Text style={styles.caption} numberOfLines={2}>
                    {item.caption || '(Chỉ có ảnh, không có chữ)'}
                  </Text>
                  <Text style={styles.meta}>
                    {formatTime(item.createdAt)} •{' '}
                    {item.localImages.length || item.imageUrls.length} ảnh
                  </Text>
                </View>

                <Pressable
                  onPress={() => onDelete(item.id)}
                  hitSlop={8}
                  style={styles.deleteIconBtn}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={Colors.textMuted}
                  />
                </Pressable>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bgPill,
  },
  clearAllText: {
    color: Colors.textBannerError,
    fontSize: 12,
    fontWeight: '600',
  },
  closeBtn: {
    padding: 4,
  },
  listContent: {
    padding: Spacing.lg,
    gap: 10,
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 60,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: Radius.md,
    padding: 10,
  },
  thumb: {
    width: 54,
    height: 54,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bgInput,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    gap: 4,
  },
  caption: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '500',
    lineHeight: 18,
  },
  meta: {
    color: Colors.textMuted,
    fontSize: 11.5,
  },
  deleteIconBtn: {
    padding: 6,
  },
  pressed: {
    opacity: 0.85,
  },
});
