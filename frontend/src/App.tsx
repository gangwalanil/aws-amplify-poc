import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { getUrl, list, uploadData } from 'aws-amplify/storage';
import outputs from '../amplify_outputs.json';
import './App.css';

type DemoItem = {
  id: string;
  name: string;
  category: string;
  description: string;
};

type UserProfile = {
  userId: string | null;
  email: string | null;
};

type PrivateImage = {
  path: string;
  url: string;
  name: string;
};

type SignedInUser = {
  userId: string;
  signInDetails?: { loginId?: string };
};

const apiUrl = outputs.custom?.apiUrl?.replace(/\/$/, '');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDemoItemList(value: unknown): value is DemoItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.category === 'string' &&
        typeof item.description === 'string',
    )
  );
}

function isUserProfile(value: unknown): value is UserProfile {
  return (
    isRecord(value) &&
    (typeof value.userId === 'string' || value.userId === null) &&
    (typeof value.email === 'string' || value.email === null)
  );
}

async function requestApi(path: string, token: string): Promise<unknown> {
  if (!apiUrl) {
    throw new Error('The API is not configured. Deploy the Amplify backend first.');
  }

  const response = await fetch(`${apiUrl}${path}`, {
    headers: { Authorization: token },
  });

  if (!response.ok) {
    throw new Error(`The API request failed with status ${response.status}.`);
  }

  return response.json();
}

function App() {
  return (
    <Authenticator loginMechanisms={['email']}>
      {({ user, signOut }) => (
        <Dashboard
          user={user}
          onSignOut={() => {
            signOut?.();
          }}
        />
      )}
    </Authenticator>
  );
}

function Dashboard({
  user,
  onSignOut,
}: {
  user: SignedInUser;
  onSignOut: () => void;
}) {
  const [items, setItems] = useState<DemoItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [apiError, setApiError] = useState('');
  const [isLoadingApi, setIsLoadingApi] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [images, setImages] = useState<PrivateImage[] | null>(null);
  const [imageError, setImageError] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadApiData() {
      setApiError('');

      try {
        const session = await fetchAuthSession();
        const token = session.tokens?.idToken?.toString();
        if (!token) {
          throw new Error('Your sign-in session is missing an ID token. Sign in again.');
        }

        const [itemsResult, profileResult] = await Promise.all([
          requestApi('/items', token),
          requestApi('/profile', token),
        ]);

        if (!isDemoItemList(itemsResult) || !isUserProfile(profileResult)) {
          throw new Error('The API returned data in an unexpected format.');
        }

        if (!cancelled) {
          setItems(itemsResult);
          setProfile(profileResult);
        }
      } catch (error) {
        if (!cancelled) {
          setApiError(error instanceof Error ? error.message : 'Unable to load API data.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingApi(false);
        }
      }
    }

    void loadApiData();

    return () => {
      cancelled = true;
    };
  }, [user.userId, refreshKey]);

  const loadImages = useCallback(async () => {
    try {
      const session = await fetchAuthSession();
      if (!session.identityId) {
        throw new Error('Your private S3 identity is unavailable. Sign in again.');
      }

      const directory = `private/${session.identityId}/`;
      const { items: storedItems } = await list({ path: directory });
      const imageItems = storedItems.filter((item) =>
        /\.(avif|gif|jpe?g|png|webp)$/i.test(item.path),
      );
      const privateImages = await Promise.all(
        imageItems.map(async (item) => {
          const { url } = await getUrl({ path: item.path });
          return {
            path: item.path,
            url: url.toString(),
            name: item.path.split('/').pop() ?? 'Uploaded image',
          };
        }),
      );
      setImages(privateImages);
    } catch (error) {
      setImageError(error instanceof Error ? error.message : 'Unable to load your images.');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void loadImages();
  }, [loadImages]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploadError('');

    if (!selectedFile) {
      setUploadError('Choose an image before uploading.');
      return;
    }

    if (!selectedFile.type.startsWith('image/')) {
      setUploadError('Only image files can be uploaded.');
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setUploadError('Choose an image smaller than 5 MB.');
      return;
    }

    setUploadProgress(0);
    try {
      const session = await fetchAuthSession();
      if (!session.identityId) {
        throw new Error('Your private S3 identity is unavailable. Sign in again.');
      }

      const safeName =
        selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80) || 'image';
      const path = `private/${session.identityId}/${crypto.randomUUID()}-${safeName}`;
      await uploadData({
        path,
        data: selectedFile,
        options: {
          onProgress: ({ transferredBytes, totalBytes }) => {
            if (totalBytes) {
              setUploadProgress(Math.round((transferredBytes / totalBytes) * 100));
            }
          },
        },
      }).result;

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setImageError('');
      await loadImages();
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'The image upload failed.');
    } finally {
      setUploadProgress(null);
    }
  }

  const email = profile?.email ?? user.signInDetails?.loginId ?? 'Signed-in user';

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Imagewell home">
          <span className="brand-mark" aria-hidden="true">i</span>
          <span>imagewell</span>
        </a>
        <div className="account">
          <span className="account-email">{email}</span>
          <button className="button button-quiet" onClick={onSignOut} type="button">
            Sign out
          </button>
        </div>
      </header>

      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">YOUR PRIVATE SPACE</p>
          <h1>A little room for <em>every image.</em></h1>
          <p className="welcome-description">
            Upload a favorite, explore the sample API, and keep your library private to you.
          </p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <span className="art-sun" />
          <span className="art-hill art-hill-back" />
          <span className="art-hill art-hill-front" />
          <span className="art-label">A place to keep what you see.</span>
        </div>
      </section>

      <section className="section-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h2>Today, in your studio</h2>
        </div>
        <span className="secure-label"><span aria-hidden="true">●</span> Private to your account</span>
      </section>

      <div className="workspace-grid">
        <section className="panel upload-panel">
          <div className="panel-heading">
            <div className="panel-icon upload-icon" aria-hidden="true">↑</div>
            <div>
              <p className="eyebrow">S3 STORAGE</p>
              <h3>Add to your library</h3>
            </div>
          </div>
          <p className="panel-description">
            Images are stored in your own private S3 folder. Only you can view or manage them.
          </p>
          <form className="upload-form" onSubmit={handleUpload}>
            <label className="file-picker">
              <input
                accept="image/*"
                ref={fileInputRef}
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setUploadError('');
                }}
                type="file"
              />
              <span className="file-picker-icon" aria-hidden="true">＋</span>
              <span>{selectedFile?.name ?? 'Choose an image'}</span>
              <span className="file-picker-meta">JPG, PNG, GIF or WEBP · up to 5 MB</span>
            </label>
            <button
              className="button button-primary upload-button"
              disabled={!selectedFile || uploadProgress !== null}
              type="submit"
            >
              {uploadProgress === null ? 'Upload image' : `Uploading ${uploadProgress}%`}
              <span aria-hidden="true">↗</span>
            </button>
          </form>
          {uploadProgress !== null && (
            <progress className="upload-progress" max="100" value={uploadProgress} />
          )}
          {uploadError && <p className="message message-error" role="alert">{uploadError}</p>}
        </section>

        <section className="panel api-panel">
          <div className="panel-heading">
            <div className="panel-icon api-icon" aria-hidden="true">{'{}'}</div>
            <div>
              <p className="eyebrow">LAMBDA + API GATEWAY</p>
              <h3>Sample API</h3>
            </div>
          </div>
          <p className="panel-description">
            Protected GET endpoints, verified by a Cognito user-pool authorizer.
          </p>
          {isLoadingApi ? (
            <p className="inline-status">Loading authenticated data…</p>
          ) : apiError ? (
            <div className="message message-error" role="alert">
              <p>{apiError}</p>
              <button
                className="text-button"
                onClick={() => {
                  setIsLoadingApi(true);
                  setRefreshKey((value) => value + 1);
                }}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              <div className="profile-summary">
                <span className="profile-avatar" aria-hidden="true">
                  {email.slice(0, 1).toUpperCase()}
                </span>
                <span>
                  <strong>{profile?.email ?? 'Cognito user'}</strong>
                  <small>Verified by GET /profile</small>
                </span>
                <span className="api-check" aria-label="Authenticated">✓</span>
              </div>
              <div className="endpoint-label">
                <span>GET</span> /items <span className="endpoint-count">{items.length} records</span>
              </div>
              <ul className="item-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <span className="item-dot" aria-hidden="true" />
                    <span className="item-details">
                      <strong>{item.name}</strong>
                      <small>{item.category} · {item.description}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="library-section">
        <div className="section-heading library-heading">
          <div>
            <p className="eyebrow">YOUR S3 LIBRARY</p>
            <h2>Saved moments <span className="image-count">{images?.length ?? 0}</span></h2>
          </div>
          <button
            className="button button-quiet"
            onClick={() => {
              setImages(null);
              setImageError('');
              void loadImages();
            }}
            type="button"
          >
            Refresh library <span aria-hidden="true">↻</span>
          </button>
        </div>

        {imageError && <p className="message message-error" role="alert">{imageError}</p>}
        {imageError ? null : images === null ? (
          <p className="inline-status">Loading your private images…</p>
        ) : images.length > 0 ? (
          <div className="image-grid">
            {images.map((image) => (
              <figure className="image-card" key={image.path}>
                <img alt={image.name} loading="lazy" src={image.url} />
                <figcaption>{image.name.replace(/^[0-9a-f-]+-/i, '')}</figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="empty-library">
            <span className="empty-icon" aria-hidden="true">✳</span>
            <div>
              <h3>Your next favorite starts here</h3>
              <p>Upload an image above and it will appear in this private gallery.</p>
            </div>
          </div>
        )}
      </section>

      <footer className="page-footer">
        <span>IMAGEWELL <span aria-hidden="true">·</span> AMPLIFY GEN 2 SAMPLE</span>
        <span>Sign-in secured by Amazon Cognito</span>
      </footer>
    </main>
  );
}

export default App;
