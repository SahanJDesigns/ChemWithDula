import type { PaperQuestion } from '@/lib/types';

export type McqAnswer = 'a' | 'b' | 'c' | 'd' | 'e';
export const MCQ_ZIP_LIMIT = 25 * 1024 * 1024;
const IMAGE_LIMIT = 5 * 1024 * 1024;
const QUESTION_FILE = /^(?:q(?:uestion)?[_.\s-]*)?(\d+)[_.\s-]+([1-5a-e])\.(png|jpe?g|webp|gif)$/i;
const answers = ['a', 'b', 'c', 'd', 'e'] as const;
interface ImageStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): ImageStream;
  on(event: 'error' | 'end', callback: () => void): ImageStream;
  pause(): void;
  resume(): void;
}
export class McqZipError extends Error {}
export interface ZipMcqQuestion {
  number: number;
  filename: string;
  answer: McqAnswer;
  mimeType: string;
  data: Uint8Array;
}

export function mcqAnswer(value: unknown): McqAnswer | null {
  if (typeof value !== 'string') return null;
  const normalized = value.toLowerCase();
  return /^[1-5]$/.test(normalized)
    ? answers[Number(normalized) - 1]
    : answers.includes(normalized as McqAnswer)
      ? (normalized as McqAnswer)
      : null;
}
export function isEmptyQuestionSlot(question: PaperQuestion) {
  return (
    question.question_text === `Question ${question.order_index + 1}` &&
    !question.image_url &&
    !question.correct_option &&
    question.points === 1 &&
    answers.every(
      (letter, index) =>
        question[`option_${letter}`] === `(${index + 1})` && !question[`option_${letter}_image_url`]
    )
  );
}
export function imageMime(data: Uint8Array, extension: string) {
  const starts = (...bytes: number[]) => bytes.every((byte, index) => data[index] === byte);
  const text = (start: number, end: number) =>
    String.fromCharCode(...Array.from(data.subarray(start, end)));
  if (extension === 'png' && starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'image/png';
  if (['jpg', 'jpeg'].includes(extension) && starts(255, 216, 255)) return 'image/jpeg';
  if (extension === 'gif' && ['GIF87a', 'GIF89a'].includes(text(0, 6))) return 'image/gif';
  if (extension === 'webp' && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function readMcqZip(bytes: ArrayBuffer) {
  if (!bytes.byteLength || bytes.byteLength > MCQ_ZIP_LIMIT)
    throw new McqZipError('Choose a ZIP file up to 25 MB.');
  const { default: JSZip } = await import('jszip');
  let zip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new McqZipError('This ZIP could not be read. Upload a valid, unencrypted ZIP archive.');
  }
  const entries = Object.values(zip.files);
  if (entries.length > 1000)
    throw new McqZipError('The ZIP contains too many files. Include only the question images.');
  const matched: {
    number: number;
    filename: string;
    answer: McqAnswer;
    extension: string;
    entry: (typeof entries)[number];
  }[] = [];
  const ignoredFiles: string[] = [],
    numbers = new Set<number>();
  for (const entry of entries) {
    if (entry.dir) continue;
    const segments = entry.name.split('/');
    if (segments.some((segment) => segment.startsWith('.') || segment === '__MACOSX')) continue;
    const filename = segments[segments.length - 1],
      match = filename.match(QUESTION_FILE);
    if (!match) {
      ignoredFiles.push(entry.name);
      continue;
    }
    const number = Number(match[1]);
    if (!Number.isSafeInteger(number) || number < 1 || number > 10000)
      throw new McqZipError('Question numbers must be from 1 to 10,000.');
    if (numbers.has(number))
      throw new McqZipError(
        `Question ${number} appears more than once. Give each question a unique number.`
      );
    numbers.add(number);
    matched.push({
      number,
      filename,
      answer: mcqAnswer(match[2])!,
      extension: match[3].toLowerCase(),
      entry,
    });
  }
  if (!matched.length)
    throw new McqZipError('No question images found. Use names such as 1-3.png or Q2_b.jpg.');
  if (matched.length > 200) throw new McqZipError('A paper can contain at most 200 questions.');
  matched.sort((a, b) => a.number - b.number);
  const questions: ZipMcqQuestion[] = [];
  let expanded = 0;
  for (const item of matched) {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const data = await new Promise<Uint8Array>((resolve, reject) => {
      // JSZip file streams work in the browser and server; its file-entry
      // typings omit internalStream. Bound extraction as data arrives.
      const stream = (
        item.entry as typeof item.entry & { internalStream(type: 'uint8array'): ImageStream }
      ).internalStream('uint8array');
      stream
        .on('data', (chunk) => {
          size += chunk.byteLength;
          expanded += chunk.byteLength;
          if (size > IMAGE_LIMIT || expanded > MCQ_ZIP_LIMIT) {
            stream.pause();
            reject(
              new McqZipError(
                'Images must be at most 5 MB each and 25 MB in total after extraction.'
              )
            );
            return;
          }
          chunks.push(chunk);
        })
        .on('error', () => reject(new McqZipError(`Unable to extract ${item.filename}.`)))
        .on('end', () => {
          const result = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            result.set(chunk, offset);
            offset += chunk.byteLength;
          }
          resolve(result);
        })
        .resume();
    });
    const mimeType = imageMime(data, item.extension);
    if (!mimeType)
      throw new McqZipError(`${item.filename} is not a valid PNG, JPEG, GIF, or WebP image.`);
    questions.push({
      number: item.number,
      filename: item.filename,
      answer: item.answer,
      mimeType,
      data,
    });
  }
  return { questions, ignoredFiles };
}
