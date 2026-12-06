import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { RegistrationForm } from './components/RegistrationForm.tsx';
import { SubmissionOverlay } from './components/SubmissionOverlay.tsx';
import { SuccessPage } from './components/SuccessPage.tsx';
import {
  appendRecordToGoogleSheet,
  getAccessToken,
  getFirebaseIdToken,
  initAuth,
  uploadProofToDrive,
} from './services/googleWorkspace.ts';
import type {
  PublicAppConfig,
  RegistrationFields,
  SubmissionSuccessData,
} from './types/psb.ts';
import { parseApiJson } from './utils/api.ts';

const AdminPage = lazy(() =>
  import('./components/AdminPage.tsx').then((mod) => ({ default: mod.AdminPage }))
);

function isAdminLocation(pathname: string, hash: string): boolean {
  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const normalizedHash = hash.toLowerCase().replace(/\/+$/, '');
  return (
    normalizedPath === '/admin' ||
    normalizedHash === '#admin' ||
    normalizedHash === '#/admin'
  );
}

export default function App() {
  const [publicConfig, setPublicConfig] = useState<PublicAppConfig | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<SubmissionSuccessData | null>(null);
  const [locationState, setLocationState] = useState<{ pathname: string; hash: string }>(() => ({
    pathname: window.location.pathname,
    hash: window.location.hash,
  }));

  const isAdminRoute = isAdminLocation(locationState.pathname, locationState.hash);

  const loadPublicConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/public-config');
      if (res.ok) {
        const cfg = await parseApiJson<PublicAppConfig>(res);
        setPublicConfig(cfg);
      }
    } catch {
      // Non-blocking fallback
    }
  }, []);

  useEffect(() => {
    void loadPublicConfig();
    const unsubscribe = initAuth();
    return () => unsubscribe();
  }, [loadPublicConfig]);

  useEffect(() => {
    const syncLocation = () => {
      const nextPath = window.location.pathname;
      const nextHash = window.location.hash;
      setLocationState({ pathname: nextPath, hash: nextHash });
      if (isAdminLocation(nextPath, nextHash) || nextHash !== '#berhasil-mendaftar') {
        setSuccessData(null);
      }
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  useEffect(() => {
    if (isAdminRoute) {
      document.body.style.overflow = '';
      window.scrollTo({ top: 0 });
    }
  }, [isAdminRoute]);

  const handleNavigateHome = useCallback(() => {
    setSuccessData(null);
    if (isAdminLocation(window.location.pathname, window.location.hash) || window.location.hash) {
      window.history.pushState(null, '', '/');
      setLocationState({ pathname: '/', hash: '' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleReturnToForm = useCallback(() => {
    setSuccessData(null);
    if (window.location.hash === '#berhasil-mendaftar') {
      window.history.replaceState(null, '', '/');
    }
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 60);
  }, []);

  const handleSubmitRegistration = useCallback(
    async (fields: RegistrationFields, file: File, base64Data: string): Promise<boolean> => {
      setIsSubmitting(true);
      setSubmitError(null);
      setLoadingStage(0);

      try {
        await new Promise((resolve) => setTimeout(resolve, 260));
        setLoadingStage(1);

        const res = await fetch('/api/registrations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...fields,
            buktiTransferName: file.name,
            buktiTransferMime: file.type,
            buktiTransferSize: file.size,
            buktiTransferBase64: base64Data,
          }),
        });

        const payload = await parseApiJson<SubmissionSuccessData & { error?: string }>(res);

        if (!res.ok) {
          throw new Error(payload.error || 'Gagal mengirim pendaftaran. Silakan periksa kembali.');
        }

        setLoadingStage(2);

        let finalResult: SubmissionSuccessData = payload;

        const accessToken = getAccessToken();
        const idToken = await getFirebaseIdToken();
        if (
          accessToken &&
          idToken &&
          publicConfig?.spreadsheetId &&
          publicConfig?.sheetTabName &&
          !payload.record.sheetSynced
        ) {
          try {
            const driveUrl = await uploadProofToDrive(
              accessToken,
              file,
              payload.record.buktiTransferName,
              file.type,
              publicConfig?.driveFolderId
            );
            const updatedRange = await appendRecordToGoogleSheet(
              accessToken,
              publicConfig.spreadsheetId,
              publicConfig.sheetTabName,
              payload.record,
              driveUrl
            );
            await fetch(`/api/admin/registrations/${payload.record.id}/mark-synced`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                sheetRowRange: updatedRange,
                driveFileUrl: driveUrl,
              }),
            });
            finalResult = {
              ...payload,
              syncedVia: 'google-sheets-api',
              record: {
                ...payload.record,
                sheetSynced: true,
                sheetRowRange: updatedRange,
                driveFileUrl: driveUrl,
              },
            };
          } catch {
            // Submission already persisted on server & queued cleanly for sync
          }
        }

        setLoadingStage(3);
        await new Promise((resolve) => setTimeout(resolve, 240));

        window.history.pushState(null, '', '#berhasil-mendaftar');
        setSuccessData(finalResult);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim pendaftaran.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [publicConfig]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar onNavigateHome={handleNavigateHome} />

      {isAdminRoute ? (
        <Suspense
          fallback={
            <main className="flex-1 bg-slate-50 py-14">
              <div className="mx-auto max-w-5xl px-4 text-center text-sm text-slate-600">
                Memuat panel admin...
              </div>
            </main>
          }
        >
          <AdminPage
            onBackToForm={handleNavigateHome}
            onConfigUpdated={() => void loadPublicConfig()}
          />
        </Suspense>
      ) : successData ? (
        <SuccessPage data={successData} onRegisterAnother={handleReturnToForm} />
      ) : (
        <main className="flex-1">
          <RegistrationForm
            onSubmitRegistration={handleSubmitRegistration}
            isSubmitting={isSubmitting}
            submitError={submitError}
          />
        </main>
      )}

      <Footer />

      <SubmissionOverlay visible={isSubmitting} stage={loadingStage} />
    </div>
  );
}
