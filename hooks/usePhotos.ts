/**
 * usePhotos - Hook for fetching the user's photo gallery with infinite scroll
 */

import { useAuth } from '@/context';
import { fetchPhotos, type StoredPhoto } from '@/services/media/photoStorage';
import { useInfiniteQuery } from '@tanstack/react-query';

export const PHOTOS_QUERY_KEY = 'photos';

export function usePhotos(enabled = true) {
  const { user } = useAuth();

  return useInfiniteQuery({
    queryKey: [PHOTOS_QUERY_KEY, user?.address],
    queryFn: async ({ pageParam }) => {
      if (!user?.address) throw new Error('Not authenticated');
      return fetchPhotos(user.address, pageParam as string | undefined);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: enabled && !!user?.address,
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
}

/**
 * Flatten all pages into a single photo array
 */
export function flattenPhotos(
  data: { pages: { photos: StoredPhoto[] }[] } | undefined,
): StoredPhoto[] {
  if (!data?.pages) return [];
  return data.pages.flatMap((page) => page.photos);
}
