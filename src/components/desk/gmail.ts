// Link the user's own Gmail and send a letter from it (Gmail API, gmail.send scope only).
// - Runs fully in the browser: Google Identity Services gives a 1-hour access token, the
//   message goes straight from the browser to Gmail. Hakku's server never sees the token or the letter.
// - Hakku can only SEND as the user. It cannot read their inbox (no read scope is requested).
// - Needs NEXT_PUBLIC_GOOGLE_CLIENT_ID (a Google OAuth "Web application" client ID, public by design).
//   Without it, linking is hidden and the desk falls back to Gmail drafts / mailto.

/** JTKSM's official complaint e-mail (jtksm.mohr.gov.my → Services → Labour complaint). */
export const JTKSM_EMAIL = "jtksm@mohr.gov.my";

// Hakku's own Google OAuth web client (Cloud project "Hakku"). An OAuth client ID is public by design, so it
// can live in the code; NEXT_PUBLIC_GOOGLE_CLIENT_ID overrides it for another deployment.
const DEFAULT_CLIENT_ID = "513555424247-8t0h6ap82nv7m4t04g6ng6gmt3f79jk2.apps.googleusercontent.com";
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;
const SCOPES = "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email";
const GIS_SRC = "https://accounts.google.com/gsi/client";
const STORE_KEY = "hakku.gmailLink.v1";
const MAX_ATTACH_BYTES = 20 * 1024 * 1024; // Gmail allows 25 MB per message; leave room for base64.

export interface GmailLink {
  email: string;
  token: string;
  expiresAt: number;
}

export interface GmailAttachment {
  name: string;
  file: Blob;
}

export interface GmailMessage {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  attachments?: GmailAttachment[];
}

type TokenResponse = { access_token?: string; expires_in?: number; error?: string; error_description?: string };
type TokenClient = { requestAccessToken: (o?: { prompt?: string; login_hint?: string }) => void };
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient: (cfg: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }) => TokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
};

const gis = (): Gis | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { google?: Gis }).google);

export const gmailConfigured = () => CLIENT_ID.length > 0;

let scriptPromise: Promise<void> | null = null;
/** Load Google's sign-in script early (on page load) so the popup can open straight from a click. */
export function preloadGmail(): Promise<void> {
  if (!gmailConfigured() || typeof document === "undefined") return Promise.resolve();
  if (gis()?.accounts?.oauth2) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GIS_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error("gis-load"));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export function loadGmailLink(): GmailLink | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const link = JSON.parse(raw) as GmailLink;
    return link?.token && link.email ? link : null;
  } catch {
    return null;
  }
}

function saveGmailLink(link: GmailLink | null) {
  try {
    if (link) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(link));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch {
    /* private mode: the link just lasts until reload */
  }
}

export const linkIsFresh = (link: GmailLink | null): link is GmailLink => !!link && link.expiresAt - Date.now() > 60_000;

/**
 * Opens Google's consent popup and returns the linked address.
 * Call it directly from a click handler: browsers block popups opened after an await.
 */
export function linkGmail(hint?: string): Promise<GmailLink> {
  return new Promise<GmailLink>((resolve, reject) => {
    const g = gis();
    if (!gmailConfigured()) return reject(new Error("not-configured"));
    if (!g?.accounts?.oauth2) {
      // Script not ready yet: load it, then the user taps again (a popup now would be blocked).
      void preloadGmail();
      return reject(new Error("gis-not-ready"));
    }
    const client = g.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: async (r) => {
        if (!r.access_token) return reject(new Error(r.error || "denied"));
        try {
          const who = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${r.access_token}` } });
          const info = (await who.json()) as { email?: string };
          if (!info.email) throw new Error("no-email");
          const link: GmailLink = { email: info.email, token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
          saveGmailLink(link);
          resolve(link);
        } catch (e) {
          reject(e instanceof Error ? e : new Error("userinfo"));
        }
      },
      error_callback: (e) => reject(new Error(e?.type === "popup_closed" ? "popup-closed" : e?.type || "popup-failed")),
    });
    client.requestAccessToken(hint ? { login_hint: hint } : undefined);
  });
}

export function unlinkGmail(link: GmailLink | null) {
  if (link?.token) gis()?.accounts?.oauth2?.revoke(link.token);
  saveGmailLink(null);
}

// ---------- building the e-mail (RFC 2822 / MIME) ----------

const utf8Base64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");
/** Subjects in BM, Chinese or Tamil must be encoded or Gmail shows garbage. */
const encodeHeader = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${utf8Base64(text)}?=`);
const cleanAddr = (a: string) => a.replace(/[\r\n,;<>]/g, "").trim();

const blobBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

/** Which uploads fit in one e-mail (largest skipped first). */
export function attachmentsThatFit(list: GmailAttachment[]): GmailAttachment[] {
  const out: GmailAttachment[] = [];
  let total = 0;
  for (const a of list) {
    if (total + a.file.size > MAX_ATTACH_BYTES) continue;
    total += a.file.size;
    out.push(a);
  }
  return out;
}

export async function buildMime(m: GmailMessage, from: string): Promise<string> {
  const head = [
    `From: ${cleanAddr(from)}`,
    `To: ${cleanAddr(m.to)}`,
    ...(m.cc ? [`Cc: ${cleanAddr(m.cc)}`] : []),
    `Subject: ${encodeHeader(m.subject.replace(/[\r\n]+/g, " "))}`,
    "MIME-Version: 1.0",
  ];
  const textPart = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap76(utf8Base64(m.body.replace(/\r?\n/g, "\r\n")))].join("\r\n");
  const files = attachmentsThatFit(m.attachments ?? []);
  if (!files.length) return [...head, textPart].join("\r\n");

  const boundary = `hakku_${Math.random().toString(36).slice(2)}`;
  const parts = [`--${boundary}\r\n${textPart}`];
  for (const a of files) {
    const name = encodeHeader(a.name.replace(/["\r\n]/g, ""));
    parts.push(
      [
        `--${boundary}`,
        `Content-Type: ${a.file.type || "application/octet-stream"}; name="${name}"`,
        `Content-Disposition: attachment; filename="${name}"`,
        "Content-Transfer-Encoding: base64",
        "",
        wrap76(await blobBase64(a.file)),
      ].join("\r\n")
    );
  }
  return [...head, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", ...parts, `--${boundary}--`, ""].join("\r\n");
}

/** Sends from the linked Gmail. Returns Gmail's message id. The e-mail also appears in the user's Sent folder. */
export async function sendGmail(link: GmailLink, m: GmailMessage): Promise<string> {
  const raw = await buildMime(m, link.email);
  // The media-upload endpoint takes the raw message as-is and allows attachments up to 35 MB.
  const res = await fetch("https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media", {
    method: "POST",
    headers: { Authorization: `Bearer ${link.token}`, "Content-Type": "message/rfc822" },
    body: raw,
  });
  if (res.status === 401) {
    saveGmailLink(null);
    throw new Error("expired");
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? "";
    } catch {
      /* not JSON */
    }
    throw new Error(detail || `gmail-${res.status}`);
  }
  return ((await res.json()) as { id?: string }).id ?? "";
}
