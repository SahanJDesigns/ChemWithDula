import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { MAX_PROFILE_PHOTO_BYTES, PROFILE_PHOTO_MIME_TYPES } from '@/lib/profile-photo';

export async function POST(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile)
      return NextResponse.json({ error: 'Sign in to upload your photo.' }, { status: 401 });
    const form = await req.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string' || !PROFILE_PHOTO_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Choose a JPEG, PNG, WebP, or GIF image.' },
        { status: 400 }
      );
    }
    if (file.size === 0 || file.size > MAX_PROFILE_PHOTO_BYTES) {
      return NextResponse.json({ error: 'Choose an image smaller than 2 MB.' }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const isImage =
      file.type === 'image/jpeg'
        ? buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
        : file.type === 'image/png'
          ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : file.type === 'image/webp'
            ? buffer.toString('ascii', 0, 4) === 'RIFF' &&
              buffer.toString('ascii', 8, 12) === 'WEBP'
            : ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6));
    if (!isImage)
      return NextResponse.json(
        { error: 'This file is not a valid image of the selected type.' },
        { status: 400 }
      );
    const extension = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    }[file.type];
    const fileName = `profile.${extension}`;
    // Store the image and attach it to the signed-in profile atomically.
    const [updated] = await sql`
      WITH photo AS (
        INSERT INTO stored_files (file_name, mime_type, file_data, file_size)
        VALUES (${fileName}, ${file.type}, ${buffer}, ${buffer.length})
        RETURNING id, file_name
      )
      UPDATE users SET avatar_url = '/api/files/' || photo.id::text || '/' || photo.file_name
      FROM photo WHERE users.id = ${profile.id} RETURNING users.avatar_url
    `;
    return NextResponse.json({ avatar_url: updated.avatar_url });
  } catch (error) {
    console.error('Profile photo upload failed:', error);
    return NextResponse.json({ error: 'Unable to upload your photo.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const profile = await getCurrentProfile();
    if (!profile)
      return NextResponse.json({ error: 'Sign in to remove your photo.' }, { status: 401 });
    await sql`UPDATE users SET avatar_url = NULL WHERE id = ${profile.id}`;
    return NextResponse.json({ avatar_url: null });
  } catch (error) {
    console.error('Profile photo removal failed:', error);
    return NextResponse.json({ error: 'Unable to remove your photo.' }, { status: 500 });
  }
}
