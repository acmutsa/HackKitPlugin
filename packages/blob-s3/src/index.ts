import { createBlobKey, storedFileReference } from "@hackkit/core/files";
import {
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
	BlobStorageAdapterWithView,
	BlobUploadTarget,
	BlobViewResult,
} from "@hackkit/core";

export type S3BlobStorageOptions = {
	bucket: string;
	region: string;
	endpoint?: string;
	accessKeyId?: string;
	secretAccessKey?: string;
	filesRoutePrefix?: string;
	presignExpiresInSeconds?: number;
};

export type S3BlobStorage = BlobStorageAdapterWithView & {
	getPresignedViewUrl(key: string, contentType?: string): Promise<string>;
};

export function createS3BlobStorage(
	options: S3BlobStorageOptions,
): S3BlobStorage {
	const filesRoutePrefix = options.filesRoutePrefix ?? "/api/files";
	const expiresIn = options.presignExpiresInSeconds ?? 3600;
	const client = new S3Client({
		region: options.region,
		// The browser supplies the body later. Never presign a checksum for zero bytes.
		requestChecksumCalculation: "WHEN_REQUIRED",
		endpoint: options.endpoint,
		credentials:
			options.accessKeyId && options.secretAccessKey
				? {
						accessKeyId: options.accessKeyId,
						secretAccessKey: options.secretAccessKey,
					}
				: undefined,
	});

	return {
		async getUploadTarget(input): Promise<BlobUploadTarget> {
			const key = createBlobKey(input);
			const uploadUrl = await getSignedUrl(
				client,
				new PutObjectCommand({
					Bucket: options.bucket,
					Key: key,
					ContentLength: input.size,
					ContentType: input.contentType,
				}),
				{ expiresIn, signableHeaders: new Set(["content-type"]) },
			);
			return {
				uploadUrl,
				storedFileReference: storedFileReference(key, filesRoutePrefix),
			};
		},

		async readObject(input): Promise<BlobViewResult | null> {
			try {
				const response = await client.send(
					new GetObjectCommand({
						Bucket: options.bucket,
						Key: input.key,
					}),
				);
				if (!response.Body) return null;
				return {
					body: response.Body.transformToWebStream(),
					contentType: response.ContentType,
				};
			} catch (error) {
				if (
					error instanceof S3ServiceException &&
					error.$metadata.httpStatusCode === 404
				)
					return null;
				throw error;
			}
		},

		async getPresignedViewUrl(key, contentType): Promise<string> {
			return getSignedUrl(
				client,
				new GetObjectCommand({
					Bucket: options.bucket,
					Key: key,
					ResponseContentType: contentType,
					ResponseContentDisposition:
						contentType && !contentType.startsWith("image/")
							? "attachment"
							: undefined,
					ResponseCacheControl: "private, no-store",
				}),
				{ expiresIn },
			);
		},
	};
}
