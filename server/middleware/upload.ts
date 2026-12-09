import multer, { FileFilterCallback } from 'multer';
import type { Request, Response, NextFunction } from 'express';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
]);

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15MB

const storage = multer.memoryStorage();

function normalizeMime(rawMime: string): string {
  return rawMime.split(';')[0].trim().toLowerCase();
}

function intakeFileFilter(
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback
): void {
  const mime = normalizeMime(file.mimetype);
  if (file.fieldname === 'image') {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      cb(
        new Error(
          `Unsupported image format "${file.mimetype}". Allowed formats: JPEG, PNG, WEBP.`
        )
      );
      return;
    }
    cb(null, true);
    return;
  }

  if (file.fieldname === 'audio') {
    if (!ALLOWED_AUDIO_MIME_TYPES.has(mime)) {
      cb(
        new Error(
          `Unsupported audio format "${file.mimetype}". Allowed formats: WEBM, OGG, MP4/M4A, MP3, WAV.`
        )
      );
      return;
    }
    cb(null, true);
    return;
  }

  cb(new Error(`Unexpected upload field "${file.fieldname}".`));
}

const intakeUpload = multer({
  storage,
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
    files: 2,
  },
  fileFilter: intakeFileFilter,
});

const audioOnlyUpload = multer({
  storage,
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
    files: 1,
  },
  fileFilter: intakeFileFilter,
});

/**
 * Verifies the actual file signature (magic bytes) in memory so spoofed
 * Content-Type headers are rejected before sending data to Gemini.
 */
export function hasValidImageSignature(buffer: Buffer, mimetype: string): boolean {
  if (buffer.length < 12) return false;
  const mime = normalizeMime(mimetype);

  if (mime === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mime === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mime === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    return riff === 'RIFF' && webp === 'WEBP';
  }

  return false;
}

/**
 * Rejects text/HTML/SVG/executable payloads disguised as audio uploads
 * and validates WAV RIFF headers when WAV is declared.
 */
export function hasPlausibleAudioPayload(
  buffer: Buffer,
  mimetype: string
): boolean {
  if (buffer.length < 4) return false;
  const headAscii = buffer.subarray(0, 32).toString('utf8').trimStart().toLowerCase();
  if (
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<script') ||
    headAscii.startsWith('<?xml')
  ) {
    return false;
  }
  // Reject Windows PE ("MZ") and Linux ELF binaries
  if (
    (buffer[0] === 0x4d && buffer[1] === 0x5a) ||
    (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46)
  ) {
    return false;
  }

  const mime = normalizeMime(mimetype);
  if ((mime === 'audio/wav' || mime === 'audio/x-wav') && buffer.length >= 12) {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  if (mime === 'audio/ogg') {
    return buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  return true;
}

export interface UploadedIntakeFiles {
  image?: Express.Multer.File;
  audio?: Express.Multer.File;
}

export function handleIntakeUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const fieldsMiddleware = intakeUpload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'audio', maxCount: 1 },
  ]);

  fieldsMiddleware(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Uploaded media exceeds the maximum allowed size limit.',
        });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }

    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }

    const files = (req.files ?? {}) as Record<
      string,
      Express.Multer.File[] | undefined
    >;
    const imageFile = files.image?.[0];
    const audioFile = files.audio?.[0];

    if (imageFile) {
      if (imageFile.size > MAX_IMAGE_SIZE_BYTES) {
        res.status(413).json({
          error: 'Uploaded image exceeds the maximum 10MB size limit.',
        });
        return;
      }
      if (!hasValidImageSignature(imageFile.buffer, imageFile.mimetype)) {
        res.status(400).json({
          error:
            'Image file signature does not match its declared MIME type (JPEG/PNG/WEBP).',
        });
        return;
      }
    }

    if (audioFile) {
      if (audioFile.size === 0) {
        res.status(400).json({ error: 'Uploaded audio recording is empty.' });
        return;
      }
      if (audioFile.size > MAX_AUDIO_SIZE_BYTES) {
        res.status(413).json({
          error: 'Uploaded audio exceeds the maximum 15MB size limit.',
        });
        return;
      }
      if (!hasPlausibleAudioPayload(audioFile.buffer, audioFile.mimetype)) {
        res.status(400).json({
          error: 'Audio payload does not match an allowed audio format.',
        });
        return;
      }
      audioFile.mimetype = normalizeMime(audioFile.mimetype);
    }

    (req as Request & { intakeFiles?: UploadedIntakeFiles }).intakeFiles = {
      image: imageFile,
      audio: audioFile,
    };

    next();
  });
}

export function handleAudioUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const single = audioOnlyUpload.single('audio');
  single(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Audio recording exceeds the maximum 15MB size limit.',
        });
        return;
      }
      res.status(400).json({ error: `Audio upload error: ${err.message}` });
      return;
    }

    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }

    if (!req.file || req.file.size === 0) {
      res.status(400).json({ error: 'Provide a non-empty audio recording.' });
      return;
    }
    if (!hasPlausibleAudioPayload(req.file.buffer, req.file.mimetype)) {
      res.status(400).json({
        error: 'Audio payload does not match an allowed audio format.',
      });
      return;
    }

    req.file.mimetype = normalizeMime(req.file.mimetype);
    next();
  });
}
