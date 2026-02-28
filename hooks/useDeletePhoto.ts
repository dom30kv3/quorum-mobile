/**
 * useDeletePhoto - Hook for deleting photos from Quilibrium S3 storage
 */

import { useAuth } from '@/context';
import { deletePhoto } from '@/services/media/photoStorage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PHOTOS_QUERY_KEY } from './usePhotos';

export function useDeletePhoto() {
  const { user, signMessage } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (photoId: string): Promise<void> => {
      if (!user?.address) throw new Error('Not authenticated');
      if (!signMessage) throw new Error('Sign function not available');

      return deletePhoto(user.address, photoId, signMessage);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [PHOTOS_QUERY_KEY] });
    },
  });
}
