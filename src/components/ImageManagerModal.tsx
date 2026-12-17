// src/components/ImageManagerModal.tsx
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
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
import { LocalMediaItem } from '../types/post';

interface ImageManagerModalProps {
  visible: boolean;
  images: LocalMediaItem[];
  onClose: () => void;
  onRemoveImage: (id: string) => void;
  onMoveImage: (index: number, direction: -1 | 1) => void;
  onAddImages: () => void;
}

export function ImageManagerModal({
  visible,
  images,
  onClose,
  onRemoveImage,
  onMoveImage,
  onAddImages,
}: ImageManagerModalProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (selectedIndex >= images.length) {
      setSelectedIndex(Math.max(0, images.length - 1));
    }
  }, [images.length, selectedIndex]);

  const activeImage = images[selectedIndex];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Ảnh đính kèm ({images.length})</Text>
          <View style={styles.headerActions}>
            <Pressable onPress={onAddImages} style={styles.addBtn}>
              <Ionicons name="add" size={16} color={Colors.white} />
              <Text style={styles.addBtnText}>Thêm ảnh</Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {activeImage ? (
          <View style={styles.previewWrap}>
            <Image
              source={{ uri: activeImage.localUri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
            <View style={styles.toolbar}>
              <Pressable
                disabled={selectedIndex === 0}
                onPress={() => {
                  onMoveImage(selectedIndex, -1);
                  setSelectedIndex((i) => Math.max(0, i - 1));
                }}
                style={[
                  styles.toolBtn,
                  selectedIndex === 0 && styles.toolBtnDisabled,
                ]}
              >
                <Ionicons
                  name="arrow-back"
                  size={16}
                  color={Colors.textPrimary}
                />
                <Text style={styles.toolText}>Lên trước</Text>
              </Pressable>

              <Pressable
                disabled={selectedIndex === images.length - 1}
                onPress={() => {
                  onMoveImage(selectedIndex, 1);
                  setSelectedIndex((i) => Math.min(images.length - 1, i + 1));
                }}
                style={[
                  styles.toolBtn,
                  selectedIndex === images.length - 1 && styles.toolBtnDisabled,
                ]}
              >
                <Text style={styles.toolText}>Ra sau</Text>
                <Ionicons
                  name="arrow-forward"
                  size={16}
                  color={Colors.textPrimary}
                />
              </Pressable>

              <Pressable
                onPress={() => onRemoveImage(activeImage.id)}
                style={styles.deleteBtn}
              >
                <Ionicons name="trash-outline" size={16} color={Colors.white} />
                <Text style={styles.toolText}>Xoá ảnh</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.emptyWrap}>
            <Ionicons
              name="images-outline"
              size={48}
              color={Colors.textMuted}
            />
            <Text style={styles.emptyText}>Chưa có ảnh nào được đính kèm.</Text>
          </View>
        )}

        <FlatList
          horizontal
          data={images}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.thumbStrip}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const isSelected = index === selectedIndex;
            return (
              <Pressable
                onPress={() => setSelectedIndex(index)}
                style={[
                  styles.stripItem,
                  isSelected && styles.stripItemSelected,
                ]}
              >
                <Image
                  source={{ uri: item.localUri }}
                  style={styles.stripImage}
                  resizeMode="cover"
                />
                <View style={styles.indexPill}>
                  <Text style={styles.indexText}>{index + 1}</Text>
                </View>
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primaryStart,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  addBtnText: {
    color: Colors.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  previewWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  previewImage: {
    flex: 1,
    width: '100%',
    borderRadius: Radius.md,
    backgroundColor: Colors.bgCardInner,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: Spacing.md,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.bgPill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  toolBtnDisabled: {
    opacity: 0.35,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  toolText: {
    color: Colors.white,
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyText: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  thumbStrip: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 10,
  },
  stripItem: {
    width: 68,
    height: 68,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  stripItemSelected: {
    borderColor: Colors.zaloStart,
  },
  stripImage: {
    width: '100%',
    height: '100%',
  },
  indexPill: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(0,0,0,0.68)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  indexText: {
    color: Colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
});
