/**
 * PhotoGalleryModal
 *
 * Google Photos-like image browser with:
 * - Grid view of uploaded photos (3 columns)
 * - Full-screen viewer with pinch-to-zoom
 * - Upload FAB with progress indicator
 * - Long-press to delete
 * - Pull-to-refresh and infinite scroll
 */

import { IconSymbol } from '@/components/ui/IconSymbol';
import { useDeletePhoto } from '@/hooks/useDeletePhoto';
import { flattenPhotos, usePhotos } from '@/hooks/usePhotos';
import { useUploadPhoto } from '@/hooks/useUploadPhoto';
import { pickImage } from '@/services/media/imageAttachment';
import type { StoredPhoto } from '@/services/media/photoStorage';
import { useTheme } from '@/theme';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const NUM_COLUMNS = 3;
const GRID_SPACING = 2;
const TILE_SIZE = (SCREEN_WIDTH - GRID_SPACING * (NUM_COLUMNS + 1)) / NUM_COLUMNS;

interface PhotoGalleryModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function PhotoGalleryModal({ visible, onClose }: PhotoGalleryModalProps) {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme, isDark, insets);

  const [viewerPhoto, setViewerPhoto] = useState<StoredPhoto | null>(null);

  // Data hooks
  const {
    data,
    isLoading,
    isRefetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = usePhotos(visible);

  const photos = useMemo(() => flattenPhotos(data), [data]);
  const uploadMutation = useUploadPhoto();
  const deleteMutation = useDeletePhoto();

  // Upload handler
  const handleUpload = useCallback(async () => {
    const result = await pickImage('library');
    if (!result.success || !result.attachment) {
      if (result.error) {
        Alert.alert('Error', result.error);
      }
      return;
    }

    const { localUri, mimeType, width, height } = result.attachment;
    const filename = localUri.split('/').pop() || `photo_${Date.now()}.jpg`;

    uploadMutation.mutate({
      uri: localUri,
      mimeType,
      filename,
      width,
      height,
    });
  }, [uploadMutation]);

  // Delete handler
  const handleDelete = useCallback(
    (photo: StoredPhoto) => {
      Alert.alert('Delete Photo', 'Are you sure you want to delete this photo?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(photo.id),
        },
      ]);
    },
    [deleteMutation],
  );

  // Render a grid tile
  const renderItem = useCallback(
    ({ item }: { item: StoredPhoto }) => (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => setViewerPhoto(item)}
        onLongPress={() => handleDelete(item)}
        style={styles.tile}
      >
        <Image
          source={{ uri: item.thumbnailUrl || item.url }}
          style={styles.tileImage}
          resizeMode="cover"
        />
      </TouchableOpacity>
    ),
    [handleDelete, styles],
  );

  const keyExtractor = useCallback((item: StoredPhoto) => item.id, []);

  const handleLoadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Upload progress bar
  const progressWidth = uploadMutation.uploadProgress * (SCREEN_WIDTH - 64);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <IconSymbol name="arrow.left" color={theme.colors.textMain} size={22} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Photos</Text>
          <View style={{ width: 22 }} />
        </View>

        {/* Upload progress */}
        {uploadMutation.isPending && (
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: progressWidth }]} />
            <Text style={styles.progressText}>
              Uploading... {Math.round(uploadMutation.uploadProgress * 100)}%
            </Text>
          </View>
        )}

        {/* Upload error */}
        {uploadMutation.isError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>
              Upload failed: {uploadMutation.error?.message || 'Unknown error'}
            </Text>
            <TouchableOpacity onPress={() => uploadMutation.reset()}>
              <IconSymbol name="xmark" color={theme.colors.textMuted} size={16} />
            </TouchableOpacity>
          </View>
        )}

        {/* Grid */}
        {isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : photos.length === 0 ? (
          <View style={styles.centered}>
            <IconSymbol name="photo" color={theme.colors.textMuted} size={64} />
            <Text style={styles.emptyTitle}>No photos yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap the + button to upload your first photo
            </Text>
          </View>
        ) : (
          <FlatList
            data={photos}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            numColumns={NUM_COLUMNS}
            contentContainerStyle={styles.gridContent}
            columnWrapperStyle={styles.gridRow}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.5}
            refreshing={isRefetching}
            onRefresh={() => refetch()}
            ListFooterComponent={
              isFetchingNextPage ? (
                <ActivityIndicator
                  style={styles.footer}
                  size="small"
                  color={theme.colors.primary}
                />
              ) : null
            }
          />
        )}

        {/* Upload FAB */}
        <TouchableOpacity
          style={styles.fab}
          onPress={handleUpload}
          disabled={uploadMutation.isPending}
          activeOpacity={0.8}
        >
          {uploadMutation.isPending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <IconSymbol name="plus" color="#fff" size={28} />
          )}
        </TouchableOpacity>
      </View>

      {/* Full-screen viewer */}
      <FullScreenViewer
        photo={viewerPhoto}
        onClose={() => setViewerPhoto(null)}
        onDelete={(photo) => {
          setViewerPhoto(null);
          handleDelete(photo);
        }}
        theme={theme}
        isDark={isDark}
      />
    </Modal>
  );
}

// ─── Full-Screen Viewer ──────────────────────────────────────────────

interface FullScreenViewerProps {
  photo: StoredPhoto | null;
  onClose: () => void;
  onDelete: (photo: StoredPhoto) => void;
  theme: any;
  isDark: boolean;
}

function FullScreenViewer({ photo, onClose, onDelete, theme }: FullScreenViewerProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  React.useEffect(() => {
    if (photo) {
      scale.value = 1;
      savedScale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    }
  }, [photo]);

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(savedScale.value * e.scale, 5));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value < 1) {
        scale.value = withSpring(1);
        savedScale.value = 1;
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
      }
    });

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value > 1) {
        translateX.value = savedTranslateX.value + e.translationX;
        translateY.value = savedTranslateY.value + e.translationY;
      }
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1) {
        scale.value = withSpring(1);
        savedScale.value = 1;
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
      } else {
        scale.value = withSpring(2.5);
        savedScale.value = 2.5;
      }
    });

  const composedGesture = Gesture.Simultaneous(
    pinchGesture,
    Gesture.Race(doubleTapGesture, panGesture),
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  if (!photo) return null;

  return (
    <Modal visible={!!photo} transparent animationType="fade" onRequestClose={onClose}>
      <View style={viewerStyles.overlay}>
        {/* Top bar */}
        <View style={viewerStyles.topBar}>
          <TouchableOpacity onPress={onClose} style={viewerStyles.topButton}>
            <IconSymbol name="xmark" color="#fff" size={22} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDelete(photo)} style={viewerStyles.topButton}>
            <IconSymbol name="trash.fill" color="#fff" size={20} />
          </TouchableOpacity>
        </View>

        {/* Image */}
        <GestureDetector gesture={composedGesture}>
          <Animated.View
            style={[
              { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.75 },
              animatedStyle,
            ]}
          >
            <Image
              source={{ uri: photo.url }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="contain"
            />
          </Animated.View>
        </GestureDetector>

        {/* Info bar */}
        <View style={viewerStyles.infoBar}>
          <Text style={viewerStyles.filename} numberOfLines={1}>
            {photo.filename}
          </Text>
          <Text style={viewerStyles.date}>
            {new Date(photo.createdAt).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const viewerStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  topButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    padding: 10,
  },
  infoBar: {
    position: 'absolute',
    bottom: 60,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  filename: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  date: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 4,
  },
});

// ─── Grid Styles ─────────────────────────────────────────────────────

const createStyles = (theme: any, isDark: boolean, insets: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? theme.colors.surface00 : theme.colors.surface0,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: insets.top + 8,
      paddingBottom: 12,
      paddingHorizontal: 16,
      backgroundColor: isDark ? theme.colors.surface1 : theme.colors.surface0,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    headerTitle: {
      fontSize: 18,
      fontFamily: theme.fonts.medium.fontFamily,
      fontWeight: theme.fonts.medium.fontWeight,
      color: theme.colors.textMain,
    },
    progressBar: {
      height: 28,
      backgroundColor: isDark ? theme.colors.surface2 : theme.colors.surface3,
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    progressFill: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: theme.colors.primary,
      opacity: 0.3,
    },
    progressText: {
      color: theme.colors.textMain,
      fontSize: 12,
      fontFamily: theme.fonts.regular.fontFamily,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#3a1c1c' : '#fce4e4',
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    errorText: {
      color: theme.colors.danger,
      fontSize: 13,
      flex: 1,
      marginRight: 8,
    },
    centered: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 32,
    },
    emptyTitle: {
      fontSize: 18,
      fontFamily: theme.fonts.medium.fontFamily,
      fontWeight: theme.fonts.medium.fontWeight,
      color: theme.colors.textMain,
      marginTop: 16,
    },
    emptySubtitle: {
      fontSize: 14,
      color: theme.colors.textMuted,
      textAlign: 'center',
      marginTop: 8,
      lineHeight: 20,
    },
    gridContent: {
      padding: GRID_SPACING,
    },
    gridRow: {
      gap: GRID_SPACING,
    },
    tile: {
      width: TILE_SIZE,
      height: TILE_SIZE,
      marginBottom: GRID_SPACING,
    },
    tileImage: {
      width: '100%',
      height: '100%',
      borderRadius: 2,
    },
    footer: {
      paddingVertical: 16,
    },
    fab: {
      position: 'absolute',
      bottom: 24 + (insets.bottom || 0),
      right: 20,
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: theme.colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 4,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 4,
    },
  });
