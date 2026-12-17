// src/components/ContentEditorCard.tsx
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import { LocalMediaItem } from '../types/post';

interface ContentEditorCardProps {
  caption: string;
  onChangeCaption: (val: string) => void;
  images: LocalMediaItem[];
  onCopyCaption: () => void;
  onClearAll: () => void;
  onOpenImageManager: () => void;
  onAddImagesFromGallery: () => void;
}

export function ContentEditorCard({
  caption,
  onChangeCaption,
  images,
  onCopyCaption,
  onClearAll,
  onOpenImageManager,
  onAddImagesFromGallery,
}: ContentEditorCardProps) {
  const firstImage = images[0];

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>2. Chỉnh sửa nội dung</Text>

        <View style={styles.actionsRow}>
          <Pressable
            onPress={onCopyCaption}
            style={({ pressed }) => [
              styles.copyBtn,
              pressed && styles.copyBtnPressed,
            ]}
          >
            <Text style={styles.actionBtnText}>Chép</Text>
          </Pressable>

          <Pressable
            onPress={onClearAll}
            style={({ pressed }) => [
              styles.clearBtn,
              pressed && styles.clearBtnPressed,
            ]}
          >
            <Text style={styles.actionBtnText}>Xoá</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.editorBox}>
        <TextInput
          value={caption}
          onChangeText={onChangeCaption}
          placeholder="Nội dung bài viết Facebook sẽ hiện tại đây. Em có thể sửa chữ trước khi đăng..."
          placeholderTextColor={Colors.textMuted}
          multiline
          textAlignVertical="top"
          style={styles.textArea}
          selectionColor={Colors.primaryStart}
        />

        {/* Compact image preview dock matching mockup */}
        <View style={styles.mediaDock}>
          {firstImage ? (
            <Pressable
              onPress={onOpenImageManager}
              style={({ pressed }) => [
                styles.thumbCard,
                pressed && styles.pressed,
              ]}
            >
              <Image
                source={{ uri: firstImage.localUri }}
                style={styles.thumbImage}
                resizeMode="cover"
              />
              <View style={styles.thumbBadge}>
                <Text style={styles.thumbBadgeText}>{images.length} ảnh</Text>
              </View>
            </Pressable>
          ) : (
            <Pressable
              onPress={onAddImagesFromGallery}
              style={({ pressed }) => [
                styles.emptyMediaBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="images-outline"
                size={20}
                color={Colors.textSecondary}
              />
              <Text style={styles.emptyMediaText}>Thêm ảnh</Text>
            </Pressable>
          )}

          {firstImage && (
            <Pressable
              onPress={onAddImagesFromGallery}
              style={({ pressed }) => [
                styles.addMorePill,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="add" size={14} color={Colors.textSecondary} />
              <Text style={styles.addMoreText}>Thêm</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  copyBtn: {
    backgroundColor: Colors.bgPill,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  copyBtnPressed: {
    backgroundColor: Colors.bgPillPressed,
  },
  clearBtn: {
    backgroundColor: Colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  clearBtnPressed: {
    backgroundColor: Colors.dangerPressed,
  },
  actionBtnText: {
    color: Colors.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  editorBox: {
    flexDirection: 'row',
    backgroundColor: Colors.bgCardInner,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    borderRadius: Radius.md,
    padding: Spacing.md,
    minHeight: 132,
    gap: Spacing.sm,
  },
  textArea: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 106,
    maxHeight: 220,
    paddingTop: 0,
    paddingBottom: 0,
  },
  mediaDock: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  thumbCard: {
    width: 74,
    height: 82,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.borderAccent,
  },
  thumbImage: {
    width: '100%',
    height: 60,
  },
  thumbBadge: {
    height: 22,
    backgroundColor: '#131E33',
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbBadgeText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  emptyMediaBtn: {
    width: 74,
    height: 78,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.borderInput,
    backgroundColor: Colors.bgInput,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  emptyMediaText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  addMorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    width: 74,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bgPill,
  },
  addMoreText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
  },
});
