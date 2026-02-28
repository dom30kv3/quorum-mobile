/**
 * Photo Storage Service
 *
 * Handles uploading, listing, and deleting photos via Quilibrium's S3-compatible
 * storage bucket. Photos are stored per-user with presigned URL support.
 */

import { API_CONFIG } from '@/services/api/config';
import { logger } from '@quilibrium/quorum-shared';

const PHOTOS_PATH = '/photos';

export interface StoredPhoto {
  /** Unique photo ID */
  id: string;
  /** Public URL to access the photo */
  url: string;
  /** Thumbnail URL (smaller version) */
  thumbnailUrl: string;
  /** Original filename */
  filename: string;
  /** MIME type */
  mimeType: string;
  /** File size in bytes */
  size: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Upload timestamp (epoch ms) */
  createdAt: number;
}

export interface UploadPhotoParams {
  /** Local file URI */
  uri: string;
  /** MIME type */
  mimeType: string;
  /** Original filename */
  filename: string;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
}

export interface PhotosListResponse {
  photos: StoredPhoto[];
  nextCursor?: string;
  total: number;
}

interface PresignedUploadResponse {
  uploadUrl: string;
  photoId: string;
  photoUrl: string;
  thumbnailUrl: string;
}

/**
 * Request a presigned upload URL from the Quilibrium API
 */
async function getPresignedUploadUrl(
  userAddress: string,
  filename: string,
  mimeType: string,
  signMessage: (message: string) => Promise<string>,
): Promise<PresignedUploadResponse> {
  const timestamp = Date.now().toString();
  const signature = await signMessage(`upload:${filename}:${timestamp}`);

  const response = await fetch(
    `${API_CONFIG.baseUrl}${PHOTOS_PATH}/upload-url`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_address: userAddress,
        filename,
        mime_type: mimeType,
        timestamp,
        signature,
      }),
    },
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to get upload URL: ${response.status} ${errorBody}`);
  }

  return response.json();
}

/**
 * Upload a photo to S3 using a presigned URL
 */
async function uploadToS3(
  uploadUrl: string,
  uri: string,
  mimeType: string,
  onProgress?: (progress: number) => void,
): Promise<void> {
  // Use XMLHttpRequest for upload progress tracking
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(event.loaded / event.total);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`S3 upload failed with status ${xhr.status}`));
      }
    });

    xhr.addEventListener('error', () => {
      reject(new Error('S3 upload network error'));
    });

    xhr.addEventListener('abort', () => {
      reject(new Error('S3 upload aborted'));
    });

    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', mimeType);

    // React Native supports sending file URIs directly
    xhr.send({ uri } as any);
  });
}

/**
 * Upload a photo to Quilibrium S3 storage
 */
export async function uploadPhoto(
  userAddress: string,
  params: UploadPhotoParams,
  signMessage: (message: string) => Promise<string>,
  onProgress?: (progress: number) => void,
): Promise<StoredPhoto> {
  logger.log('[PhotoStorage] Uploading photo:', params.filename);

  // 1. Get presigned upload URL
  onProgress?.(0);
  const { uploadUrl, photoId, photoUrl, thumbnailUrl } = await getPresignedUploadUrl(
    userAddress,
    params.filename,
    params.mimeType,
    signMessage,
  );

  // 2. Upload to S3
  await uploadToS3(uploadUrl, params.uri, params.mimeType, (p) => {
    // Scale progress: 0-90% for upload, 90-100% for registration
    onProgress?.(p * 0.9);
  });

  // 3. Register the photo metadata with Quilibrium API
  const timestamp = Date.now();
  const signature = await signMessage(`register:${photoId}:${timestamp}`);

  const registerResponse = await fetch(
    `${API_CONFIG.baseUrl}${PHOTOS_PATH}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_address: userAddress,
        photo_id: photoId,
        url: photoUrl,
        thumbnail_url: thumbnailUrl,
        filename: params.filename,
        mime_type: params.mimeType,
        width: params.width,
        height: params.height,
        timestamp,
        signature,
      }),
    },
  );

  if (!registerResponse.ok) {
    const errorBody = await registerResponse.text();
    throw new Error(`Failed to register photo: ${registerResponse.status} ${errorBody}`);
  }

  onProgress?.(1);

  const photo: StoredPhoto = {
    id: photoId,
    url: photoUrl,
    thumbnailUrl,
    filename: params.filename,
    mimeType: params.mimeType,
    size: 0, // Server will compute from S3
    width: params.width,
    height: params.height,
    createdAt: timestamp,
  };

  logger.log('[PhotoStorage] Photo uploaded successfully:', photoId);
  return photo;
}

/**
 * Fetch the user's photos from Quilibrium storage
 */
export async function fetchPhotos(
  userAddress: string,
  cursor?: string,
  limit: number = 30,
): Promise<PhotosListResponse> {
  const queryParams = new URLSearchParams();
  if (cursor) queryParams.set('cursor', cursor);
  queryParams.set('limit', limit.toString());

  const query = queryParams.toString();
  const url = `${API_CONFIG.baseUrl}${PHOTOS_PATH}/${userAddress}${query ? `?${query}` : ''}`;

  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    if (response.status === 404) {
      return { photos: [], total: 0 };
    }
    const errorBody = await response.text();
    throw new Error(`Failed to fetch photos: ${response.status} ${errorBody}`);
  }

  return response.json();
}

/**
 * Delete a photo from Quilibrium storage
 */
export async function deletePhoto(
  userAddress: string,
  photoId: string,
  signMessage: (message: string) => Promise<string>,
): Promise<void> {
  const timestamp = Date.now().toString();
  const signature = await signMessage(`delete:${photoId}:${timestamp}`);

  const response = await fetch(
    `${API_CONFIG.baseUrl}${PHOTOS_PATH}/${photoId}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_address: userAddress,
        timestamp,
        signature,
      }),
    },
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to delete photo: ${response.status} ${errorBody}`);
  }

  logger.log('[PhotoStorage] Photo deleted:', photoId);
}
