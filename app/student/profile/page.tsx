'use client';

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, CheckCircle2 } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import StudentAvatar from '@/components/StudentAvatar';
import { MAX_PROFILE_PHOTO_BYTES, PROFILE_PHOTO_MIME_TYPES } from '@/lib/profile-photo';

export default function StudentProfilePage() {
  const { user, profile, ready, refreshProfile } = useDashboardAccess('student');
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', school: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoMessage, setPhotoMessage] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const fullName = profile?.full_name;
  const email = user?.email;
  const phone = profile?.phone;
  const school = profile?.school;

  useEffect(() => {
    if (fullName !== undefined && email)
      setForm({ full_name: fullName, email, phone: phone || '', school: school || '' });
  }, [fullName, email, phone, school]);

  async function changePhoto(event?: ChangeEvent<HTMLInputElement>) {
    const file = event?.target.files?.[0];
    if (event) event.target.value = '';
    if (event && !file) return;
    setError('');
    setPhotoMessage('');
    if (
      file &&
      (!PROFILE_PHOTO_MIME_TYPES.includes(file.type) ||
        file.size === 0 ||
        file.size > MAX_PROFILE_PHOTO_BYTES)
    ) {
      setError('Choose a JPEG, PNG, WebP, or GIF image smaller than 2 MB.');
      return;
    }
    setPhotoSaving(true);
    try {
      const body = new FormData();
      if (file) body.append('file', file);
      await apiRequest(
        '/api/profile/photo',
        file ? { method: 'POST', body } : { method: 'DELETE' }
      );
      await refreshProfile();
      setPhotoMessage(file ? 'Profile photo updated.' : 'Profile photo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update your photo.');
    } finally {
      setPhotoSaving(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await apiRequest('/api/profile', { method: 'PATCH', body: JSON.stringify(form) });
      await refreshProfile();
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-6 lg:p-8">
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Keep your personal and school details up to date.
        </p>
        {!ready ? (
          <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading profile" />
        ) : (
          <form onSubmit={save} className="mt-6 space-y-6 rounded-xl border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-4 border-b pb-5">
              <StudentAvatar
                name={profile?.full_name || 'Student'}
                url={profile?.avatar_url}
                className="h-20 w-20 text-xl"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{profile?.full_name}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    ref={photoInput}
                    type="file"
                    accept={PROFILE_PHOTO_MIME_TYPES.join(',')}
                    onChange={changePhoto}
                    disabled={saving || photoSaving}
                    className="sr-only"
                    aria-label="Choose a profile photo"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving || photoSaving}
                    onClick={() => photoInput.current?.click()}
                  >
                    {photoSaving ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="mr-2 h-4 w-4" />
                    )}
                    {profile?.avatar_url ? 'Change photo' : 'Upload photo'}
                  </Button>
                  {profile?.avatar_url && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving || photoSaving}
                      onClick={() => changePhoto()}
                    >
                      Remove photo
                    </Button>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  JPEG, PNG, WebP, or GIF, up to 2 MB. Your photo appears in Top Performers.
                </p>
              </div>
              {profile?.has_groups && (
                <span className="ml-auto rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                  Class member
                </span>
              )}
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {(
                [
                  ['full_name', 'Full name', 'text', 200],
                  ['email', 'Email', 'email', 254],
                  ['phone', 'Phone number', 'tel', 40],
                  ['school', 'School', 'text', 200],
                ] as const
              ).map(([key, label, type, maxLength]) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={key}>{label}</Label>
                  <Input
                    id={key}
                    type={type}
                    maxLength={maxLength}
                    value={form[key]}
                    disabled={saving}
                    required={key === 'full_name' || key === 'email'}
                    autoComplete={
                      key === 'full_name'
                        ? 'name'
                        : key === 'phone'
                          ? 'tel'
                          : key === 'email'
                            ? 'email'
                            : 'organization'
                    }
                    onChange={(event) => {
                      setForm((previous) => ({ ...previous, [key]: event.target.value }));
                      setSaved(false);
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Your teacher manages your class assignments and exam access.
            </p>
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {saved && (
              <p role="status" className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Profile updated.
              </p>
            )}
            {photoMessage && (
              <p role="status" className="text-sm text-emerald-700">
                {photoMessage}
              </p>
            )}
            <Button type="submit" disabled={saving || photoSaving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
