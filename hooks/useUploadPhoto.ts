/**
 * useUploadPhoto - Hook for uploading photos to Quilibrium S3 storage
 */

import { useAuth } from '@/context';
import { uploadPhoto, type StoredPhoto, type UploadPhotoParams } from '@/services/media/photoStorage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PHOTOS_QUERY_KEY } from './usePhotos';

export function useUploadPhoto() {
  const { user, signMessage } = useAuth();
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState(0);

  const mutation = useMutation({
    mutationFn: async (params: UploadPhotoParams): Promise<StoredPhoto> => {
      if (!user?.address) throw new Error('Not authenticated');
      if (!signMessage) throw new Error('Sign function not available');

      setUploadProgress(0);
      return uploadPhoto(user.address, params, signMessage, setUploadProgress);
    },
    onSuccess: () => {
      setUploadProgress(0);
      // Invalidate photos list to refetch
      queryClient.invalidateQueries({ queryKey: [PHOTOS_QUERY_KEY] });
    },
    onError: () => {
      setUploadProgress(0);
    },
  });

  return {
    ...mutation,
    uploadProgress,
  };
}
