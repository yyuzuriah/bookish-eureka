const STORAGE_KEY = "halo.prototype.accounts.v1";
const SESSION_KEY = "halo.prototype.session.v1";
const DEMO_ACCOUNT = {
  name: "Maya Rivera",
  username: "mayamakes",
  email: "",
  bio: "Collecting little moments, making things with my hands, and finding magic in the everyday.",
  location: "Portland, Oregon",
  links: [
    { label: "My creative journal", url: "https://example.com/creative-journal" },
    { label: "Things I’m listening to", url: "https://example.com/listening" }
  ],
  accent: "#b89af3",
  background: "#29243a",
  font: "manrope",
  avatar: ""
};
const RESERVED_USERNAMES = new Set([
  "admin", "api", "dashboard", "help", "login", "logout", "new", "signup",
  "support", "terms", "www"
]);

const signupTab = document.querySelector("#signup-tab");
const loginTab = document.querySelector("#login-tab");
const signupForm = document.querySelector("#signup-panel");
const loginForm = document.querySelector("#login-panel");
const authPanel = document.querySelector(".auth-panel");
const dashboardPanel = document.querySelector("#dashboard-panel");
const profileEditor = document.querySelector("#profile-editor");
const profilePanel = document.querySelector("#public-profile");
const profileNotFoundPanel = document.querySelector("#profile-not-found");
const introPanel = document.querySelector(".intro");
const mainContent = document.querySelector(".main-content");
const message = document.querySelector("#form-message");
const usernameInput = document.querySelector("#username");
const availability = document.querySelector("#username-availability");
const linkEditorList = document.querySelector("#link-editor-list");
const MAX_PROFILE_LINKS = 12;
const MEDIA_DB_NAME = "halo.profile-media.v1";
const MEDIA_STORE_NAME = "assets";
const MAX_CLOUD_MEDIA_BYTES = 50 * 1024 * 1024;
const cloudConfig = window.HALO_SUPABASE_CONFIG;
const cloudConfigIsIncomplete = Boolean(cloudConfig?.url || cloudConfig?.anonKey) &&
  (!cloudConfig?.url || !cloudConfig?.anonKey);
let supabaseClient = null;
let cloudClientError = "";
if (cloudConfig?.url && cloudConfig?.anonKey) {
  try {
    if (!window.supabase?.createClient) throw new Error("The Supabase client library didn’t load.");
    supabaseClient = window.supabase.createClient(cloudConfig.url, cloudConfig.anonKey);
  } catch (error) {
    cloudClientError = error instanceof Error ? error.message : "Supabase couldn’t be initialized.";
  }
}
const cloudMediaBucket = cloudConfig?.mediaBucket || "halo-media";
let currentAccount = null;
let currentCloudUserId = null;
let draggedLinkIndex = null;
let isDemoMode = false;
let profileMediaUrls = new Set();
let profileCursorUrl = "";
let linkObjectUrls = new Set();
let profileRenderId = 0;
let cloudSaveTimer = null;
let cloudSaveQueue = Promise.resolve();

function cloudSignupSettings(account) {
  return {
    bio: account.bio,
    location: account.location,
    links: account.links.map((link) => ({
      label: link.label,
      url: link.url,
      iconUrl: safeMediaUrl(link.iconUrl) || ""
    })),
    accent: account.accent,
    background: account.background,
    font: account.font,
    is_public: account.public,
    avatar_url: safeMediaUrl(account.avatar) || "",
    layout_mode: account.layoutMode,
    background_url: safeMediaUrl(account.backgroundUrl) || "",
    background_kind: account.backgroundKind,
    overlay_opacity: account.overlayOpacity,
    audio_url: safeMediaUrl(account.audioUrl) || "",
    audio_loop: account.audioLoop,
    cursor_url: safeMediaUrl(account.cursorUrl) || "",
    cursor_preset: account.cursorPreset,
    cursor_size: account.cursorSize,
    cursor_hotspot_x: account.cursorHotspotX,
    cursor_hotspot_y: account.cursorHotspotY
  };
}

function profileTransfer(account) {
  const {
    name, username, bio, location, links, accent, background, font, public: isPublic,
    avatar, layoutMode, backgroundAsset, backgroundUrl, backgroundKind, overlayOpacity,
    audioAsset, audioUrl, audioLoop, cursorAsset, cursorUrl, cursorPreset, cursorSize,
    cursorHotspotX, cursorHotspotY
  } = account;
  return {
    name, username, bio, location, links, accent, background, font, public: isPublic,
    avatar, layoutMode, backgroundAsset, backgroundUrl, backgroundKind, overlayOpacity,
    audioAsset, audioUrl, audioLoop, cursorAsset, cursorUrl, cursorPreset, cursorSize,
    cursorHotspotX, cursorHotspotY
  };
}

function accountFromCloudRow(row, email = "") {
  if (!row) return null;
  const links = Array.isArray(row.links) ? row.links.map((link) => ({
    label: typeof link.label === "string" ? link.label : "",
    url: typeof link.url === "string" ? link.url : "",
    iconUrl: typeof link.iconUrl === "string" ? link.iconUrl : ""
  })) : [];
  return normalizeAccount({
    cloudUserId: row.id,
    name: row.name,
    username: row.username,
    email,
    bio: row.bio,
    location: row.location,
    links,
    accent: row.accent,
    background: row.background,
    font: row.font,
    public: row.is_public,
    avatar: row.avatar_url,
    createdAt: row.created_at,
    layoutMode: row.layout_mode,
    backgroundUrl: row.background_url,
    backgroundKind: row.background_kind,
    overlayOpacity: row.overlay_opacity,
    audioUrl: row.audio_url,
    audioLoop: row.audio_loop,
    cursorUrl: row.cursor_url,
    cursorPreset: row.cursor_preset,
    cursorSize: row.cursor_size,
    cursorHotspotX: row.cursor_hotspot_x,
    cursorHotspotY: row.cursor_hotspot_y
  });
}

function cloudProfileValues(account, userId) {
  return {
    id: userId,
    username: account.username,
    name: account.name,
    bio: account.bio,
    location: account.location,
    links: account.links.map((link) => ({
      label: link.label,
      url: link.url,
      iconUrl: safeMediaUrl(link.iconUrl) || ""
    })),
    accent: account.accent,
    background: account.background,
    font: account.font,
    is_public: account.public,
    avatar_url: safeMediaUrl(account.avatar) || "",
    layout_mode: account.layoutMode,
    background_url: safeMediaUrl(account.backgroundUrl) || "",
    background_kind: account.backgroundKind,
    overlay_opacity: account.overlayOpacity,
    audio_url: safeMediaUrl(account.audioUrl) || "",
    audio_loop: account.audioLoop,
    cursor_url: safeMediaUrl(account.cursorUrl) || "",
    cursor_preset: account.cursorPreset,
    cursor_size: account.cursorSize,
    cursor_hotspot_x: account.cursorHotspotX,
    cursor_hotspot_y: account.cursorHotspotY
  };
}

async function loadCloudProfile(userId, includePrivate = true) {
  let query = supabaseClient.from("profiles").select("*").eq("id", userId);
  if (!includePrivate) query = query.eq("is_public", true);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function loadPublicCloudProfile(username) {
  const { data, error } = await supabaseClient.from("profiles")
    .select("*")
    .eq("username", username)
    .eq("is_public", true)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function queueCloudProfileSave() {
  if (!supabaseClient || !currentCloudUserId || !currentAccount) return;
  clearTimeout(cloudSaveTimer);
  setDashboardStatus("Syncing profile to your account…");
  cloudSaveTimer = setTimeout(() => {
    flushCloudProfileSave().catch((error) => {
      setDashboardStatus(error instanceof Error ? `Cloud sync failed: ${error.message}` : "Cloud sync failed.", true);
    });
  }, 500);
}

function flushCloudProfileSave() {
  if (!supabaseClient || !currentCloudUserId || !currentAccount) return Promise.resolve();
  clearTimeout(cloudSaveTimer);
  const userId = currentCloudUserId;
  const profile = cloudProfileValues(currentAccount, userId);
  cloudSaveQueue = cloudSaveQueue.catch(() => {}).then(async () => {
    const { error } = await supabaseClient.from("profiles").update(profile).eq("id", userId).select("id").single();
    if (error) throw error;
    if (currentCloudUserId === userId) {
      setDashboardStatus("Your profile and media are synced for access on other devices.");
    }
  });
  return cloudSaveQueue;
}

async function uploadCloudMedia(file) {
  if (!supabaseClient || !currentCloudUserId) {
    throw new Error("Sign in to your cloud account before uploading media.");
  }
  if (file.size > MAX_CLOUD_MEDIA_BYTES) {
    throw new Error("This file exceeds the 50 MB cloud upload limit. Choose a smaller file or use a media URL.");
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "upload";
  const path = `${currentCloudUserId}/${crypto.randomUUID()}-${safeName}`;
  const { data, error } = await supabaseClient.storage.from(cloudMediaBucket).upload(path, file, {
    cacheControl: "3600",
    contentType: file.type || "application/octet-stream",
    upsert: false
  });
  if (error) throw error;
  return supabaseClient.storage.from(cloudMediaBucket).getPublicUrl(data.path).data.publicUrl;
}

async function migratePendingDemoMedia(email) {
  if (!supabaseClient || !currentCloudUserId ||
      localStorage.getItem("halo.pending-cloud-migration-email.v1") !== email) return;
  const transfer = JSON.parse(localStorage.getItem("halo.cloud-media-transfer.v1") || "null");
  if (!transfer) {
    localStorage.removeItem("halo.pending-cloud-migration-email.v1");
    return;
  }
  const patch = {};
  const uploadAsset = async (id, name) => {
    if (!id) return "";
    const blob = await readMedia(id);
    if (!blob) throw new Error(`Couldn’t find the local ${name} file to transfer.`);
    const extension = blob.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin";
    return uploadCloudMedia(new File([blob], `${name}.${extension}`, { type: blob.type }));
  };
  try {
    if (transfer.backgroundAsset) {
      patch.backgroundUrl = await uploadAsset(transfer.backgroundAsset, "background");
      patch.backgroundAsset = "";
      patch.backgroundKind = transfer.backgroundKind || "image";
    }
    if (transfer.audioAsset) {
      patch.audioUrl = await uploadAsset(transfer.audioAsset, "audio");
      patch.audioAsset = "";
    }
    if (transfer.cursorAsset) {
      patch.cursorUrl = await uploadAsset(transfer.cursorAsset, "cursor");
      patch.cursorAsset = "";
      patch.cursorPreset = "default";
    }
    if (isSafeAvatar(transfer.avatar)) {
      const avatarBlob = await (await fetch(transfer.avatar)).blob();
      patch.avatar = await uploadCloudMedia(new File([avatarBlob], "avatar.jpg", { type: avatarBlob.type || "image/jpeg" }));
    }
    if (Array.isArray(transfer.links)) {
      const links = currentAccount.links.map((link, index) => ({ ...link }));
      for (let index = 0; index < Math.min(links.length, transfer.links.length); index++) {
        if (transfer.links[index]?.iconAsset) {
          links[index].iconUrl = await uploadAsset(transfer.links[index].iconAsset, `link-emblem-${index + 1}`);
          links[index].iconAsset = "";
        }
      }
      if (links.some((link, index) => link.iconUrl !== currentAccount.links[index]?.iconUrl)) patch.links = links;
    }
    if (Object.keys(patch).length) {
      if (!saveProfilePatch(patch)) throw new Error("Couldn’t save the transferred media to your profile.");
      await flushCloudProfileSave();
    }
    localStorage.removeItem("halo.cloud-media-transfer.v1");
    localStorage.removeItem("halo.pending-cloud-migration-email.v1");
  } catch (error) {
    setDashboardStatus(error instanceof Error
      ? `Cloud media transfer failed: ${error.message}. Your original files remain on this device.`
      : "Cloud media transfer failed. Your original files remain on this device.", true);
  }
}

function openMediaDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(MEDIA_STORE_NAME, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Browser media storage is unavailable."));
  });
}

async function storeMedia(file) {
  const db = await openMediaDatabase();
  const id = crypto.randomUUID();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(MEDIA_STORE_NAME, "readwrite");
    transaction.objectStore(MEDIA_STORE_NAME).put({ id, blob: file, name: file.name, type: file.type });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Couldn’t save this file in browser storage."));
    transaction.onabort = () => reject(transaction.error || new Error("Couldn’t save this file in browser storage."));
  }).finally(() => db.close());
  return id;
}

async function readMedia(id) {
  if (typeof id !== "string" || !id) return null;
  const db = await openMediaDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(MEDIA_STORE_NAME, "readonly").objectStore(MEDIA_STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result?.blob instanceof Blob ? request.result.blob : null);
    request.onerror = () => reject(request.error || new Error("Couldn’t read this file from browser storage."));
    request.transaction.oncomplete = () => db.close();
    request.transaction.onerror = () => db.close();
    request.transaction.onabort = () => db.close();
  });
}

async function deleteMedia(id) {
  if (typeof id !== "string" || !id) return;
  const db = await openMediaDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(MEDIA_STORE_NAME, "readwrite");
    transaction.objectStore(MEDIA_STORE_NAME).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Couldn’t remove the old media file."));
    transaction.onabort = () => reject(transaction.error || new Error("Couldn’t remove the old media file."));
  }).finally(() => db.close());
}

function newObjectUrl(blob) {
  return URL.createObjectURL(blob);
}

function releaseProfileMediaUrls() {
  profileMediaUrls.forEach((url) => URL.revokeObjectURL(url));
  profileMediaUrls.clear();
  if (profileCursorUrl) URL.revokeObjectURL(profileCursorUrl);
  profileCursorUrl = "";
}

function clearPublishedExperience() {
  const video = document.querySelector("#profile-background-video");
  const image = document.querySelector("#profile-background-image");
  const audio = document.querySelector("#profile-audio");
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.hidden = true;
  image.removeAttribute("src");
  image.hidden = true;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  document.querySelector("#profile-audio-pill").hidden = true;
  document.querySelector("#profile-cursor").hidden = true;
  profilePanel.classList.remove("has-custom-cursor");
  releaseProfileMediaUrls();
}

function releaseLinkObjectUrls() {
  linkObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  linkObjectUrls.clear();
}

function getAccounts() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];

  const accounts = JSON.parse(stored);
  if (!Array.isArray(accounts) || accounts.some((account) =>
    !account ||
    typeof account !== "object" ||
    Array.isArray(account) ||
    typeof account.name !== "string" ||
    typeof account.email !== "string" ||
    typeof account.username !== "string" ||
    typeof account.salt !== "string" ||
    typeof account.passwordHash !== "string"
  )) {
    throw new Error("Saved account data is not in the expected format.");
  }
  return accounts;
}

function setMessage(text, kind = "error") {
  message.textContent = text;
  message.className = `form-message is-${kind}`;
  message.hidden = false;
}

function clearMessage() {
  message.textContent = "";
  message.hidden = true;
  message.className = "form-message";
}

function updateAuthStorageNotice() {
  const notice = document.querySelector("#auth-storage-notice");
  const copy = notice.lastElementChild;
  if (supabaseClient) {
    notice.classList.remove("is-local-only");
    copy.textContent = "Cloud login is enabled. Your account and profile sync through Supabase across devices.";
    return;
  }

  notice.classList.add("is-local-only");
  const reason = cloudClientError
    ? `Supabase couldn't load: ${cloudClientError}`
    : cloudConfigIsIncomplete
      ? "Supabase settings are incomplete."
      : "Supabase is not configured.";
  copy.textContent = `${reason} Local accounts are saved per browser and website address, so an account created on localhost won't sign in at the published GitHub Pages site.`;
}

function switchTab(tab) {
  const isSignup = tab === "signup";
  signupTab.classList.toggle("is-active", isSignup);
  loginTab.classList.toggle("is-active", !isSignup);
  signupTab.setAttribute("aria-selected", String(isSignup));
  loginTab.setAttribute("aria-selected", String(!isSignup));
  signupForm.hidden = !isSignup;
  loginForm.hidden = isSignup;
  document.querySelector("#form-heading").textContent = isSignup
    ? "Find your little corner."
    : "Good to have you back.";
  document.querySelector("#form-subheading").textContent = isSignup
    ? "Claim your name and make it yours."
    : "Pick up right where you left off.";
  clearMessage();
}

function usernameStatus(value, checkLocalAccounts = true) {
  const username = value.trim().toLowerCase();
  if (!username) return { valid: false, text: "" };
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { valid: false, text: "Use 3–20 letters, numbers, or underscores." };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { valid: false, text: "That username is reserved. Try another." };
  }
  if (checkLocalAccounts && getAccounts().some((account) => account.username === username)) {
    return { valid: false, text: "That name is already claimed in this browser." };
  }
  return { valid: true, text: "Lovely choice — it’s available." };
}

function announceUsernameStatus() {
  try {
    const status = usernameStatus(usernameInput.value);
    availability.textContent = status.text;
    availability.classList.toggle("is-available", status.valid);
    availability.classList.toggle("is-unavailable", Boolean(status.text) && !status.valid);
  } catch {
    availability.textContent = "Couldn’t check username availability. Try again.";
    availability.classList.remove("is-available");
    availability.classList.add("is-unavailable");
  }
}

async function hashPassword(password, salt) {
  if (!crypto.subtle) {
    throw new Error("Secure password hashing is unavailable. Open this page on localhost or a secure connection.");
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: 120000, hash: "SHA-256" },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalizeAccount(account) {
  const cursorSize = Number.isFinite(Number(account.cursorSize))
    ? Math.max(12, Math.min(96, Number(account.cursorSize)))
    : 32;
  return {
    ...account,
    name: typeof account.name === "string" ? account.name.slice(0, 40) : "Halo user",
    username: typeof account.username === "string" ? account.username : "",
    email: typeof account.email === "string" ? account.email : "",
    bio: typeof account.bio === "string" ? account.bio.slice(0, 180) : "",
    location: typeof account.location === "string" ? account.location.slice(0, 60) : "",
    links: Array.isArray(account.links)
      ? account.links.slice(0, MAX_PROFILE_LINKS).filter((link) => link && typeof link === "object").map((link) => ({
          label: typeof link.label === "string" ? link.label.slice(0, 50) : "",
          url: typeof link.url === "string" ? link.url.slice(0, 2048) : "",
          iconAsset: typeof link.iconAsset === "string" ? link.iconAsset : "",
          iconUrl: typeof link.iconUrl === "string" && safeMediaUrl(link.iconUrl) ? link.iconUrl : ""
        }))
      : [],
    accent: typeof account.accent === "string" && /^#[\da-f]{6}$/i.test(account.accent) ? account.accent : "#b89af3",
    background: typeof account.background === "string" && /^#[\da-f]{6}$/i.test(account.background) ? account.background : "#29243a",
    font: ["manrope", "dm-sans", "serif"].includes(account.font) ? account.font : "manrope",
    public: account.public !== false,
    avatar: typeof account.avatar === "string" && (isSafeAvatar(account.avatar) || safeMediaUrl(account.avatar))
      ? account.avatar
      : "",
    layoutMode: account.layoutMode === "bleed" ? "bleed" : "panel",
    backgroundAsset: typeof account.backgroundAsset === "string" ? account.backgroundAsset : "",
    backgroundUrl: typeof account.backgroundUrl === "string" ? account.backgroundUrl.slice(0, 2048) : "",
    backgroundKind: account.backgroundKind === "video" ? "video" : "image",
    overlayOpacity: Number.isFinite(Number(account.overlayOpacity)) ? Math.max(0, Math.min(80, Number(account.overlayOpacity))) : 35,
    audioAsset: typeof account.audioAsset === "string" ? account.audioAsset : "",
    audioUrl: typeof account.audioUrl === "string" ? account.audioUrl.slice(0, 2048) : "",
    audioLoop: account.audioLoop !== false,
    cursorAsset: typeof account.cursorAsset === "string" ? account.cursorAsset : "",
    cursorUrl: typeof account.cursorUrl === "string" ? account.cursorUrl.slice(0, 2048) : "",
    cursorPreset: ["default", "sparkle", "crosshair", "pointer"].includes(account.cursorPreset) ? account.cursorPreset : "default",
    cursorSize,
    cursorHotspotX: Number.isFinite(Number(account.cursorHotspotX)) ? Math.max(0, Math.min(cursorSize, Number(account.cursorHotspotX))) : 0,
    cursorHotspotY: Number.isFinite(Number(account.cursorHotspotY)) ? Math.max(0, Math.min(cursorSize, Number(account.cursorHotspotY))) : 0
  };
}

function isSafeAvatar(value) {
  return typeof value === "string" &&
    value.length <= 150000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
}

function isAvatarSource(value) {
  return isSafeAvatar(value) || Boolean(safeMediaUrl(value));
}

function safeExternalUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function safeMediaUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function setAvatar(image, initial, account) {
  if (isAvatarSource(account.avatar)) {
    image.src = account.avatar;
    image.hidden = false;
    initial.hidden = true;
  } else {
    image.removeAttribute("src");
    image.hidden = true;
    initial.hidden = false;
    initial.textContent = account.name.trim().charAt(0).toUpperCase() || "H";
  }
}

function applyProfileTheme(element, account) {
  element.style.setProperty("--profile-accent", account.accent);
  element.style.setProperty("--profile-background", account.background);
  element.dataset.font = account.font;
}

function linkIcon(url) {
  const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  if (host.includes("instagram.com")) return "ig";
  if (host.includes("tiktok.com")) return "♪";
  if (host.includes("youtube.com") || host.includes("youtu.be")) return "▶";
  if (host === "x.com" || host === "twitter.com") return "𝕏";
  return "↗";
}

function createLinkCard(link, url, className = "profile-link-card") {
  const anchor = document.createElement("a");
  anchor.className = className;
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";

  const icon = document.createElement("span");
  icon.className = "profile-link-icon";
  icon.setAttribute("aria-hidden", "true");
  if (link.iconAsset) {
    readMedia(link.iconAsset).then((blob) => {
      if (!blob || !icon.isConnected) return;
      const objectUrl = newObjectUrl(blob);
      linkObjectUrls.add(objectUrl);
      const image = document.createElement("img");
      image.alt = "";
      image.onload = () => icon.replaceChildren(image);
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        icon.textContent = linkIcon(url);
      };
      image.src = objectUrl;
    }).catch(() => {
      icon.textContent = linkIcon(url);
    });
  } else if (safeMediaUrl(link.iconUrl)) {
    const image = document.createElement("img");
    image.alt = "";
    image.onerror = () => {
      icon.replaceChildren();
      icon.textContent = linkIcon(url);
    };
    image.src = safeMediaUrl(link.iconUrl);
    icon.append(image);
  } else {
    icon.textContent = linkIcon(url);
  }

  const label = document.createElement("span");
  label.className = "profile-link-label";
  label.textContent = link.label.trim().slice(0, 50);

  const arrow = document.createElement("span");
  arrow.className = "profile-link-arrow";
  arrow.textContent = "↗";
  arrow.setAttribute("aria-hidden", "true");

  anchor.append(icon, label, arrow);
  return anchor;
}

function renderLinkCards(container, emptyState, links) {
  releaseLinkObjectUrls();
  container.replaceChildren();
  const safeLinks = links
    .filter((link) => link && typeof link.label === "string" && link.label.trim())
    .map((link) => ({ link, url: safeExternalUrl(link.url) }))
    .filter((item) => item.url);

  safeLinks.forEach(({ link, url }) => container.append(createLinkCard(link, url)));
  if (emptyState) emptyState.hidden = safeLinks.length > 0;
  return safeLinks.length;
}

function updateProfileText(account, prefix) {
  const name = account.name.trim() || "Halo user";
  document.querySelector(`#${prefix}-name`).textContent = name;
  document.querySelector(`#${prefix}-handle`).textContent = `@${account.username}`;
  document.querySelector(`#${prefix}-bio`).textContent = account.bio.trim() || "Your little story will show up here.";
  if (prefix === "profile") {
    const location = document.querySelector("#profile-location");
    location.lastChild.textContent = account.location.trim() ? ` ${account.location.trim()}` : "";
    location.hidden = !account.location.trim();
  } else {
    document.querySelector("#preview-location-text").textContent = account.location.trim() || "Location not added yet";
  }
}

function renderDashboardPreview(account) {
  updateProfileText(account, "preview");
  setAvatar(
    document.querySelector("#preview-avatar-image"),
    document.querySelector("#preview-avatar-initial"),
    account
  );
  applyProfileTheme(document.querySelector("#dashboard-preview-card"), account);
  renderLinkCards(document.querySelector("#preview-link-list"), null, account.links);
}

function renderPublicProfile(account) {
  clearPublishedExperience();
  document.querySelector("#profile-audio").muted = false;
  const renderId = ++profileRenderId;
  updateProfileText(account, "profile");
  setAvatar(
    document.querySelector("#profile-avatar-image"),
    document.querySelector("#profile-avatar-initial"),
    account
  );
  applyProfileTheme(document.querySelector("#profile-card"), account);
  applyProfileTheme(profilePanel, account);
  const count = renderLinkCards(
    document.querySelector("#profile-link-list"),
    document.querySelector("#profile-empty-links"),
    account.links
  );
  document.querySelector("#profile-empty-links").textContent = count
    ? ""
    : "Favorite links will find a home here soon.";
  configurePublishedExperience(account, renderId);
}

async function configurePublishedExperience(account, renderId) {
  const profile = document.querySelector("#public-profile");
  const backdrop = document.querySelector("#profile-backdrop");
  const image = document.querySelector("#profile-background-image");
  const video = document.querySelector("#profile-background-video");
  const scrim = document.querySelector("#profile-scrim");
  profile.classList.toggle("is-bleed", account.layoutMode === "bleed");
  scrim.style.opacity = String(account.overlayOpacity / 100);
  image.hidden = true;
  image.removeAttribute("src");
  video.hidden = true;
  video.pause();
  video.removeAttribute("src");
  video.load();
  const mediaUrl = safeMediaUrl(account.backgroundUrl);
  if (account.backgroundAsset) {
    try {
      const blob = await readMedia(account.backgroundAsset);
      if (renderId !== profileRenderId) return;
      if (!blob) throw new Error("The saved background file is missing from this browser.");
      const objectUrl = newObjectUrl(blob);
      profileMediaUrls.add(objectUrl);
      if (account.backgroundKind === "video") {
        video.src = objectUrl;
        video.hidden = false;
        video.play().catch(() => {});
      } else {
        image.src = objectUrl;
        image.hidden = false;
      }
    } catch (error) {
      setDashboardStatus(error instanceof Error ? error.message : "Couldn’t load the background.", true);
    }
  } else if (mediaUrl) {
    const isVideo = /\.(mp4|webm)(?:$|[?#])/i.test(mediaUrl);
    if (isVideo) {
      video.src = mediaUrl;
      video.hidden = false;
      video.play().catch(() => {});
    } else {
      image.src = mediaUrl;
      image.hidden = false;
    }
  }

  const audio = document.querySelector("#profile-audio");
  const audioPill = document.querySelector("#profile-audio-pill");
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  audio.dataset.objectUrl = "";
  audio.loop = account.audioLoop;
  audio.volume = Number(document.querySelector("#audio-volume").value);
  let audioSource = safeMediaUrl(account.audioUrl);
  if (account.audioAsset) {
    try {
      const blob = await readMedia(account.audioAsset);
      if (renderId !== profileRenderId) return;
      if (!blob) throw new Error("The saved audio file is missing from this browser.");
      const audioUrl = newObjectUrl(blob);
      profileMediaUrls.add(audioUrl);
      audio.dataset.objectUrl = audioUrl;
      audioSource = audioUrl;
    } catch (error) {
      setDashboardStatus(error instanceof Error ? error.message : "Couldn’t load the audio track.", true);
    }
  }
  if (audioSource) {
    audio.src = audioSource;
    audioPill.hidden = false;
  } else {
    audioPill.hidden = true;
  }

  await configurePublishedCursor(account, renderId);
}

async function configurePublishedCursor(account, renderId) {
  const profile = document.querySelector("#public-profile");
  const cursor = document.querySelector("#profile-cursor");
  cursor.replaceChildren();
  cursor.className = "profile-cursor";
  cursor.style.width = `${account.cursorSize}px`;
  cursor.style.height = `${account.cursorSize}px`;
  cursor.style.setProperty("--cursor-hotspot-x", `${account.cursorHotspotX}px`);
  cursor.style.setProperty("--cursor-hotspot-y", `${account.cursorHotspotY}px`);
  if (account.cursorAsset || safeMediaUrl(account.cursorUrl)) {
    let source = safeMediaUrl(account.cursorUrl);
    if (account.cursorAsset) {
      try {
        const blob = await readMedia(account.cursorAsset);
        if (renderId !== profileRenderId) return;
        if (!blob) throw new Error("The saved cursor image is missing from this browser.");
        profileCursorUrl = newObjectUrl(blob);
        source = profileCursorUrl;
      } catch (error) {
        setDashboardStatus(error instanceof Error ? error.message : "Couldn’t load the cursor image.", true);
      }
    }
    if (source) {
      const image = document.createElement("img");
      image.alt = "";
      image.onerror = () => {
        profile.classList.remove("has-custom-cursor");
        cursor.hidden = true;
        if (profileCursorUrl) URL.revokeObjectURL(profileCursorUrl);
        profileCursorUrl = "";
      };
      image.src = source;
      cursor.append(image);
      cursor.hidden = false;
      profile.classList.add("has-custom-cursor");
      return;
    }
  }
  if (account.cursorPreset !== "default") {
    cursor.textContent = account.cursorPreset === "sparkle" ? "✦" : account.cursorPreset === "crosshair" ? "⊕" : "↗";
    cursor.style.fontSize = `${account.cursorSize}px`;
    cursor.hidden = false;
    profile.classList.add("has-custom-cursor");
  } else {
    cursor.hidden = true;
  }
}

function currentEditorLinks() {
  return Array.from(linkEditorList.querySelectorAll(".link-editor-row")).map((row) => ({
    label: row.querySelector("[data-link-label]").value.slice(0, 50),
    url: row.querySelector("[data-link-url]").value.trim().slice(0, 2048),
    iconAsset: row.dataset.iconAsset || "",
    iconUrl: row.dataset.iconUrl || ""
  }));
}

function renderLinkEditor(links) {
  linkEditorList.replaceChildren();
  const safeList = Array.isArray(links) ? links.slice(0, MAX_PROFILE_LINKS) : [];
  if (!safeList.length) {
    const empty = document.createElement("p");
    empty.className = "link-editor-empty";
    empty.textContent = "No links yet. Add your first one when you’re ready.";
    linkEditorList.append(empty);
    return;
  }

  safeList.forEach((link, index) => {
    const row = document.createElement("div");
    row.className = "link-editor-row";
    row.dataset.index = String(index);

    const dragHandle = document.createElement("button");
    dragHandle.className = "drag-handle";
    dragHandle.type = "button";
    dragHandle.draggable = true;
    dragHandle.textContent = "⠿";
    dragHandle.setAttribute("aria-label", `Drag to reorder ${link.label || "link"}`);
    dragHandle.title = "Drag to reorder";

    const fields = document.createElement("div");
    fields.className = "link-editor-fields";

    const labelInput = document.createElement("input");
    labelInput.className = "text-input link-label-input";
    labelInput.type = "text";
    labelInput.maxLength = 50;
    labelInput.placeholder = "Link title";
    labelInput.value = typeof link.label === "string" ? link.label : "";
    labelInput.dataset.linkLabel = "";
    labelInput.setAttribute("aria-label", "Link title");

    const urlInput = document.createElement("input");
    urlInput.className = "text-input link-url-input";
    urlInput.type = "url";
    urlInput.maxLength = 2048;
    urlInput.placeholder = "https://example.com";
    urlInput.value = typeof link.url === "string" ? link.url : "";
    urlInput.dataset.linkUrl = "";
    urlInput.setAttribute("aria-label", "Secure link URL");

    const iconInput = document.createElement("input");
    iconInput.className = "file-input link-icon-input";
    iconInput.type = "file";
    iconInput.accept = "image/*,.tif,.tiff,.heic,.heif,.raw,.dng,.cr2,.nef,.arw";
    iconInput.setAttribute("aria-label", "Upload a link emblem");
    iconInput.dataset.linkEmblem = "";
    iconInput.title = link.iconAsset ? "Replace link emblem" : "Import a link emblem";
    const removeIcon = document.createElement("button");
    removeIcon.className = "remove-avatar-button";
    removeIcon.type = "button";
    removeIcon.dataset.removeLinkEmblem = "";
    removeIcon.textContent = link.iconAsset || link.iconUrl ? "Remove emblem" : "No emblem added";
    removeIcon.disabled = !link.iconAsset && !link.iconUrl;

    const error = document.createElement("span");
    error.className = "link-url-error";
    error.textContent = urlInput.value && !safeExternalUrl(urlInput.value)
      ? "Use a secure https:// link."
      : "";

    fields.append(labelInput, urlInput, iconInput, removeIcon, error);
    row.dataset.iconAsset = link.iconAsset || "";
    row.dataset.iconUrl = link.iconUrl || "";

    const controls = document.createElement("div");
    controls.className = "link-row-controls";
    const moveUp = document.createElement("button");
    moveUp.className = "link-order-button";
    moveUp.type = "button";
    moveUp.dataset.moveLink = "-1";
    moveUp.disabled = index === 0;
    moveUp.setAttribute("aria-label", `Move ${link.label || "link"} up`);
    moveUp.textContent = "↑";

    const moveDown = document.createElement("button");
    moveDown.className = "link-order-button";
    moveDown.type = "button";
    moveDown.dataset.moveLink = "1";
    moveDown.disabled = index === safeList.length - 1;
    moveDown.setAttribute("aria-label", `Move ${link.label || "link"} down`);
    moveDown.textContent = "↓";

    const remove = document.createElement("button");
    remove.className = "link-remove-button";
    remove.type = "button";
    remove.dataset.removeLink = "";
    remove.setAttribute("aria-label", `Remove ${link.label || "link"}`);
    remove.textContent = "×";
    controls.append(moveUp, moveDown, remove);
    row.append(dragHandle, fields, controls);
    linkEditorList.append(row);
  });
}

function setDashboardStatus(text, isError = false) {
  const status = document.querySelector("#dashboard-status");
  status.textContent = text;
  status.classList.toggle("is-error", isError);
  status.classList.toggle("is-demo", isDemoMode && !isError);
}

function saveProfilePatch(patch) {
  if (!currentAccount) return false;
  const previousAccount = currentAccount;
  const cleanPatch = {};
  const textLimits = { name: 40, bio: 180, location: 60 };

  for (const [key, value] of Object.entries(patch)) {
    if (Object.hasOwn(textLimits, key) && typeof value === "string") {
      cleanPatch[key] = value.slice(0, textLimits[key]);
    } else if (key === "accent" && typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) {
      cleanPatch.accent = value;
    } else if (key === "background" && typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) {
      cleanPatch.background = value;
    } else if (key === "public" && typeof value === "boolean") {
      cleanPatch.public = value;
    } else if (key === "font" && ["manrope", "dm-sans", "serif"].includes(value)) {
      cleanPatch.font = value;
    } else if (key === "avatar" && (value === "" || isAvatarSource(value))) {
      cleanPatch.avatar = value;
    } else if (["backgroundAsset", "audioAsset", "cursorAsset"].includes(key) && typeof value === "string") {
      cleanPatch[key] = value;
    } else if (["backgroundUrl", "audioUrl", "cursorUrl"].includes(key) && typeof value === "string" && (value === "" || safeMediaUrl(value))) {
      cleanPatch[key] = value.trim().slice(0, 2048);
    } else if (key === "backgroundKind" && ["image", "video"].includes(value)) {
      cleanPatch.backgroundKind = value;
    } else if (key === "layoutMode" && ["panel", "bleed"].includes(value)) {
      cleanPatch.layoutMode = value;
    } else if (key === "overlayOpacity" && Number.isFinite(Number(value))) {
      cleanPatch.overlayOpacity = Math.max(0, Math.min(80, Number(value)));
    } else if (key === "audioLoop" && typeof value === "boolean") {
      cleanPatch.audioLoop = value;
    } else if (key === "cursorPreset" && ["default", "sparkle", "crosshair", "pointer"].includes(value)) {
      cleanPatch.cursorPreset = value;
    } else if (["cursorSize", "cursorHotspotX", "cursorHotspotY"].includes(key) && Number.isFinite(Number(value))) {
      const hotspotLimit = cleanPatch.cursorSize ?? currentAccount.cursorSize;
      const limits = { cursorSize: [12, 96], cursorHotspotX: [0, hotspotLimit], cursorHotspotY: [0, hotspotLimit] };
      cleanPatch[key] = Math.max(limits[key][0], Math.min(limits[key][1], Number(value)));
    } else if (key === "links" && Array.isArray(value)) {
      cleanPatch.links = value.slice(0, MAX_PROFILE_LINKS).map((link) => ({
        label: typeof link.label === "string" ? link.label.slice(0, 50) : "",
        url: typeof link.url === "string" ? link.url.trim().slice(0, 2048) : "",
        iconAsset: typeof link.iconAsset === "string" ? link.iconAsset : "",
        iconUrl: typeof link.iconUrl === "string" && safeMediaUrl(link.iconUrl) ? link.iconUrl : ""
      }));
    } else {
      setDashboardStatus("That change couldn’t be saved. Check the value and try again.", true);
      return false;
    }
  }

  if (cleanPatch.cursorSize !== undefined) {
    for (const key of ["cursorHotspotX", "cursorHotspotY"]) {
      cleanPatch[key] = Math.min(cleanPatch[key] ?? previousAccount[key], cleanPatch.cursorSize);
    }
  }
  const updatedAccount = { ...currentAccount, ...cleanPatch };
  if (isDemoMode) {
    currentAccount = updatedAccount;
    renderDashboardPreview(currentAccount);
    setDashboardStatus("Demo changes are temporary; nothing is saved or published.");
    return true;
  }
  if (supabaseClient && currentCloudUserId) {
    currentAccount = updatedAccount;
    renderDashboardPreview(currentAccount);
    queueCloudProfileSave();
    return true;
  }
  try {
    const accounts = getAccounts();
    const accountIndex = accounts.findIndex((account) => account.email === previousAccount.email);
    if (accountIndex < 0) throw new Error("Your local account could not be found.");
    accounts[accountIndex] = { ...accounts[accountIndex], ...cleanPatch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
    currentAccount = updatedAccount;
    renderDashboardPreview(currentAccount);
    setDashboardStatus("Your changes are saved in this browser.");
    const retainedAssets = new Set(accounts.flatMap((account) => [
      account.backgroundAsset, account.audioAsset, account.cursorAsset,
      ...(Array.isArray(account.links) ? account.links.map((link) => link.iconAsset) : [])
    ]).filter(Boolean));
    const removedAssets = [
      previousAccount.backgroundAsset, previousAccount.audioAsset, previousAccount.cursorAsset,
      ...previousAccount.links.map((link) => link.iconAsset)
    ].filter((id) => id && !retainedAssets.has(id));
    Promise.all(removedAssets.map(deleteMedia)).catch((error) => {
      setDashboardStatus(error instanceof Error ? error.message : "Couldn’t remove replaced media.", true);
    });
    return true;
  } catch (error) {
    setDashboardStatus(error instanceof Error ? error.message : "Couldn’t save your changes.", true);
    return false;
  }
}

function reorderLinks(from, to) {
  const links = currentEditorLinks();
  if (to < 0 || to >= links.length || from < 0 || from >= links.length || from === to) return;
  const [moved] = links.splice(from, 1);
  links.splice(to, 0, moved);
  saveProfilePatch({ links });
  renderLinkEditor(links);
}

async function convertAvatar(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG, or WebP image.");
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 2 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("That image couldn’t be opened."));
      image.src = objectUrl;
    });

    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser couldn’t prepare that image.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    if (!isSafeAvatar(dataUrl)) throw new Error("That image couldn’t be saved in the local profile.");
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function showDashboard(account, demo = false) {
  profileRenderId += 1;
  clearPublishedExperience();
  currentAccount = normalizeAccount(account);
  isDemoMode = demo;
  currentCloudUserId = !demo && typeof currentAccount.cloudUserId === "string" ? currentAccount.cloudUserId : null;
  document.title = "halo — your corner of the internet";
  introPanel.hidden = true;
  authPanel.hidden = true;
  dashboardPanel.hidden = false;
  document.querySelector("#demo-banner").hidden = !isDemoMode;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = true;
  mainContent.classList.remove("is-profile");
  mainContent.classList.add("is-dashboard");
  document.body.classList.remove("has-public-profile");
  document.querySelector("#profile-preview-link").href = `?username=${encodeURIComponent(account.username)}`;
  document.querySelector("#profile-preview-link").textContent = isDemoMode
    ? "Preview sample page ↗"
    : "View public page ↗";
  document.querySelector(".dashboard-intro").textContent = isDemoMode
    ? "Try the controls and watch your sample page come to life."
    : currentCloudUserId
      ? "Shape your little corner. Profile edits and uploaded media sync across your devices."
      : supabaseClient
        ? "This profile is browser-only. Create a Supabase account with the same email to migrate it and sync across devices."
        : "Shape your little corner. Changes save in this browser as you go.";
  document.querySelector(".preview-help").textContent = isDemoMode
    ? "This sample is just for exploring. Your edits reset when you leave."
    : "This preview updates as you edit. Your page opens in a new tab.";
  document.querySelector("#signout-button").textContent = isDemoMode ? "Exit demo" : "Sign out";
  setDashboardStatus(isDemoMode
    ? "Demo changes are temporary; nothing is saved or published."
    : currentCloudUserId
      ? "Your profile and media are stored in your cloud account."
      : supabaseClient
        ? "This is a browser-only profile. Sign out and create a cloud account with the same email to migrate it."
        : "Your changes are saved in this browser.");
  document.querySelector("#edit-name").value = currentAccount.name;
  document.querySelector("#edit-username").value = currentAccount.username;
  document.querySelector("#edit-bio").value = currentAccount.bio;
  document.querySelector("#bio-count").textContent = `${currentAccount.bio.length} / 180`;
  document.querySelector("#edit-location").value = currentAccount.location;
  document.querySelector("#edit-accent").value = currentAccount.accent;
  document.querySelector("#edit-background").value = currentAccount.background;
  document.querySelector("#edit-font").value = currentAccount.font;
  document.querySelector("#edit-avatar").value = "";
  document.querySelector("#edit-public").checked = currentAccount.public;
  document.querySelector("#edit-layout").value = currentAccount.layoutMode;
  document.querySelector("#edit-background-url").value = currentAccount.backgroundUrl;
  document.querySelector("#edit-overlay").value = String(currentAccount.overlayOpacity);
  document.querySelector("#overlay-value").textContent = `${currentAccount.overlayOpacity}%`;
  document.querySelector("#edit-cursor-preset").value = currentAccount.cursorPreset;
  document.querySelector("#edit-cursor-url").value = currentAccount.cursorUrl;
  document.querySelector("#edit-cursor-size").value = String(currentAccount.cursorSize);
  document.querySelector("#edit-cursor-hotspot-x").value = String(currentAccount.cursorHotspotX);
  document.querySelector("#edit-cursor-hotspot-y").value = String(currentAccount.cursorHotspotY);
  document.querySelector("#edit-audio-url").value = currentAccount.audioUrl;
  document.querySelector("#edit-audio-loop").checked = currentAccount.audioLoop;
  document.querySelector("#edit-background-file").value = "";
  document.querySelector("#edit-cursor-file").value = "";
  document.querySelector("#edit-audio-file").value = "";
  document.querySelector("#active-link-count").textContent = String(renderLinkCards(document.querySelector("#preview-link-list"), null, currentAccount.links));
  document.querySelector("#profile-created").textContent = typeof currentAccount.createdAt === "string" ? new Date(currentAccount.createdAt).toLocaleDateString() : "Not set";
  renderLinkEditor(currentAccount.links);
  renderDashboardPreview(currentAccount);
}

function showPublicProfile(account) {
  introPanel.hidden = true;
  authPanel.hidden = true;
  dashboardPanel.hidden = true;
  profileNotFoundPanel.hidden = true;
  profilePanel.hidden = false;
  mainContent.classList.remove("is-dashboard");
  mainContent.classList.add("is-profile");
  document.body.classList.add("has-public-profile");
  currentAccount = normalizeAccount(account);
  currentCloudUserId = null;
  profilePanel.classList.toggle("is-demo-profile", isDemoMode);
  renderPublicProfile(currentAccount);
  document.title = `${currentAccount.name} on halo`;
}

function showProfileNotFound(detail) {
  profileRenderId += 1;
  clearPublishedExperience();
  currentAccount = null;
  currentCloudUserId = null;
  introPanel.hidden = true;
  authPanel.hidden = true;
  dashboardPanel.hidden = true;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = false;
  mainContent.classList.remove("is-dashboard");
  mainContent.classList.add("is-profile");
  document.body.classList.remove("has-public-profile");
  if (detail) {
    profileNotFoundPanel.querySelector("p").textContent = detail;
  }
}

function saveSession(account) {
  currentCloudUserId = null;
  sessionStorage.setItem(SESSION_KEY, account.email);
  showDashboard(account);
}

signupTab.addEventListener("click", () => switchTab("signup"));
loginTab.addEventListener("click", () => switchTab("login"));
document.querySelectorAll("[data-switch-tab]").forEach((button) => {
  button.addEventListener("click", () => switchTab(button.dataset.switchTab));
});
document.querySelector("#try-demo-button").addEventListener("click", () => {
  showDashboard(DEMO_ACCOUNT, true);
  document.querySelector("#dashboard-title").focus();
});
document.querySelector("#demo-signup-button").addEventListener("click", () => {
  localStorage.setItem("halo.demo-transfer.v1", JSON.stringify(currentAccount));
  isDemoMode = false;
  currentAccount = null;
  dashboardPanel.hidden = true;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = true;
  authPanel.hidden = false;
  introPanel.hidden = false;
  mainContent.classList.remove("is-dashboard", "is-profile");
  switchTab("signup");
  document.querySelector("#form-heading").focus();
});
document.querySelector("#profile-preview-link").addEventListener("click", (event) => {
  if (!isDemoMode) return;
  event.preventDefault();
  showPublicProfile(currentAccount);
});
document.querySelector(".profile-home-link").addEventListener("click", (event) => {
  if (!isDemoMode) return;
  event.preventDefault();
  showDashboard(currentAccount, true);
  document.querySelector("#dashboard-title").focus();
});
document.querySelector("#audio-toggle").addEventListener("click", async () => {
  const audio = document.querySelector("#profile-audio");
  const button = document.querySelector("#audio-toggle");
  if (audio.paused) {
    try {
      await audio.play();
      button.textContent = "Ⅱ";
      button.setAttribute("aria-label", "Pause audio");
    } catch {
      button.textContent = "▶";
      button.setAttribute("aria-label", "Play audio");
    }
  } else {
    audio.pause();
    button.textContent = "▶";
    button.setAttribute("aria-label", "Play audio");
  }
});
document.querySelector("#audio-mute").addEventListener("click", () => {
  const audio = document.querySelector("#profile-audio");
  audio.muted = !audio.muted;
  document.querySelector("#audio-mute").textContent = audio.muted ? "×" : "♫";
  document.querySelector("#audio-mute").setAttribute("aria-label", audio.muted ? "Unmute audio" : "Mute audio");
});
document.querySelector("#audio-volume").addEventListener("input", (event) => {
  document.querySelector("#profile-audio").volume = Number(event.target.value);
});
document.querySelector("#profile-audio").addEventListener("ended", () => {
  document.querySelector("#audio-toggle").textContent = "▶";
  document.querySelector("#audio-toggle").setAttribute("aria-label", "Play audio");
});
document.querySelector("#public-profile").addEventListener("pointermove", (event) => {
  const profile = document.querySelector("#public-profile");
  const cursor = document.querySelector("#profile-cursor");
  if (!profile.classList.contains("has-custom-cursor") || event.pointerType !== "mouse") return;
  cursor.style.left = `${event.clientX}px`;
  cursor.style.top = `${event.clientY}px`;
});
usernameInput.addEventListener("input", announceUsernameStatus);

profileEditor.addEventListener("submit", (event) => event.preventDefault());
profileEditor.addEventListener("input", (event) => {
  const field = event.target.dataset.profileField;
  if (!field) return;
  if (field === "bio") {
    document.querySelector("#bio-count").textContent = `${event.target.value.length} / 180`;
  }
  if (event.target.type === "number" && event.target.value === "") return;
  const value = event.target.type === "checkbox"
    ? event.target.checked
    : event.target.type === "number" || event.target.type === "range"
      ? Number(event.target.value)
      : event.target.value;
  if (field === "overlayOpacity") document.querySelector("#overlay-value").textContent = `${value}%`;
  saveProfilePatch({ [field]: value });
});

async function saveUploadedMedia(file, type) {
  const status = document.querySelector("#media-status");
  const cloudUpload = Boolean(supabaseClient && currentCloudUserId);
  status.textContent = cloudUpload ? `Uploading ${file.name}…` : `Saving ${file.name} in this browser…`;
  status.classList.remove("is-error");
  try {
    if (cloudUpload) {
      if (type === "avatar" && file.size > 2 * 1024 * 1024) {
        throw new Error("Choose a profile photo smaller than 2 MB.");
      }
      const url = await uploadCloudMedia(file);
      const patch = {};
      if (type === "background") {
        patch.backgroundUrl = url;
        patch.backgroundAsset = "";
        patch.backgroundKind = file.type.startsWith("video/") || /\.(mp4|webm)$/i.test(file.name) ? "video" : "image";
      } else if (type === "audio") {
        patch.audioUrl = url;
        patch.audioAsset = "";
      } else if (type === "cursor") {
        patch.cursorUrl = url;
        patch.cursorAsset = "";
        patch.cursorPreset = "default";
      } else if (type === "avatar") {
        patch.avatar = url;
      }
      if (!saveProfilePatch(patch)) throw new Error("The upload finished, but its profile setting couldn’t be saved.");
      await flushCloudProfileSave();
      status.textContent = `${file.name} is saved to your cloud profile and available on other devices.`;
      if (type === "background") document.querySelector("#edit-background-url").value = url;
      if (type === "audio") document.querySelector("#edit-audio-url").value = url;
      if (type === "cursor") document.querySelector("#edit-cursor-url").value = url;
      return;
    }

    const id = await storeMedia(file);
    const patch = {};
    if (type === "background") {
      patch.backgroundAsset = id;
      patch.backgroundUrl = "";
      patch.backgroundKind = file.type.startsWith("video/") || /\.(mp4|webm)$/i.test(file.name) ? "video" : "image";
    } else if (type === "audio") {
      patch.audioAsset = id;
      patch.audioUrl = "";
    } else if (type === "cursor") {
      patch.cursorAsset = id;
      patch.cursorUrl = "";
      patch.cursorPreset = "default";
    }
    if (!saveProfilePatch(patch)) {
      await deleteMedia(id);
      throw new Error("The file was stored, but its profile setting couldn’t be saved.");
    }
    status.textContent = `${file.name} is saved in this browser.`;
    if (type === "background") {
      document.querySelector("#edit-background-url").value = "";
    } else if (type === "audio") {
      document.querySelector("#edit-audio-url").value = "";
    } else if (type === "cursor") {
      document.querySelector("#edit-cursor-url").value = "";
      document.querySelector("#edit-cursor-preset").value = "default";
    }
  } catch (error) {
    status.textContent = cloudUpload
      ? error instanceof Error ? `Cloud upload failed: ${error.message}` : "Cloud upload failed."
      : error instanceof Error && error.name === "QuotaExceededError"
        ? "This file is too large for the browser’s available storage. Choose a smaller file or use a media URL."
        : error instanceof Error
          ? error.message
          : "Couldn’t save this file in browser storage.";
    status.classList.add("is-error");
  }
}

function setMediaUrl(kind, value) {
  const status = document.querySelector("#media-status");
  if (value && !safeMediaUrl(value)) {
    status.textContent = "Enter a valid http:// or https:// media URL.";
    status.classList.add("is-error");
    return;
  }
  const patch = {};
  if (kind === "background") {
    patch.backgroundUrl = value.trim();
    patch.backgroundAsset = "";
    patch.backgroundKind = /\.(mp4|webm)(?:$|[?#])/i.test(value) ? "video" : "image";
  } else if (kind === "audio") {
    patch.audioUrl = value.trim();
    patch.audioAsset = "";
  } else {
    patch.cursorUrl = value.trim();
    patch.cursorAsset = "";
    patch.cursorPreset = "default";
  }
  if (saveProfilePatch(patch)) {
    status.textContent = value ? "Media URL saved." : "Media URL cleared.";
    status.classList.remove("is-error");
  }
}

document.querySelector("#edit-background-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (!file) return;
  const valid = file.type.startsWith("image/") || ["video/mp4", "video/webm"].includes(file.type) ||
    /\.(gif|tif|tiff|heic|heif|raw|dng|cr2|nef|arw|mp4|webm)$/i.test(file.name);
  if (!valid) {
    document.querySelector("#media-status").textContent = "Choose an image, MP4, or WebM file.";
    document.querySelector("#media-status").classList.add("is-error");
  } else {
    saveUploadedMedia(file, "background");
  }
  event.target.value = "";
});

document.querySelector("#edit-audio-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (!file) return;
  if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|aac|ogg|wav|flac|opus)$/i.test(file.name)) {
    document.querySelector("#media-status").textContent = "Choose a standard audio file such as MP3, M4A, OGG, or WAV.";
    document.querySelector("#media-status").classList.add("is-error");
  } else {
    saveUploadedMedia(file, "audio");
  }
  event.target.value = "";
});

document.querySelector("#edit-cursor-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (!file) return;
  if (!["image/png", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"].includes(file.type) &&
      !/\.(png|svg|ico)$/i.test(file.name)) {
    document.querySelector("#media-status").textContent = "Choose a PNG, SVG, or ICO cursor image.";
    document.querySelector("#media-status").classList.add("is-error");
  } else {
    saveUploadedMedia(file, "cursor");
  }
  event.target.value = "";
});

document.querySelector("#edit-background-url").addEventListener("change", (event) => setMediaUrl("background", event.target.value));
document.querySelector("#edit-audio-url").addEventListener("change", (event) => setMediaUrl("audio", event.target.value));
document.querySelector("#edit-cursor-url").addEventListener("change", (event) => setMediaUrl("cursor", event.target.value));

document.querySelector("#remove-background").addEventListener("click", () => {
  if (saveProfilePatch({ backgroundAsset: "", backgroundUrl: "" })) {
    document.querySelector("#edit-background-url").value = "";
    document.querySelector("#media-status").textContent = "Background removed.";
  }
});
document.querySelector("#remove-audio").addEventListener("click", () => {
  if (saveProfilePatch({ audioAsset: "", audioUrl: "" })) {
    document.querySelector("#edit-audio-url").value = "";
    document.querySelector("#media-status").textContent = "Audio removed.";
  }
});
document.querySelector("#reset-cursor").addEventListener("click", () => {
  if (saveProfilePatch({ cursorAsset: "", cursorUrl: "", cursorPreset: "default" })) {
    document.querySelector("#edit-cursor-url").value = "";
    document.querySelector("#edit-cursor-preset").value = "default";
    document.querySelector("#media-status").textContent = "Cursor reset to default.";
  }
});

linkEditorList.addEventListener("change", async (event) => {
  const input = event.target.closest("[data-link-emblem]");
  const row = input?.closest(".link-editor-row");
  const [file] = input?.files || [];
  if (!row || !file) return;
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|gif|tiff?|heic|heif|webp|raw|dng|cr2|nef|arw)$/i.test(file.name)) {
    setDashboardStatus("Choose an image file for the link emblem.", true);
    input.value = "";
    return;
  }
  try {
    const isCloudUpload = Boolean(supabaseClient && currentCloudUserId);
    const iconUrl = isCloudUpload ? await uploadCloudMedia(file) : "";
    const id = isCloudUpload ? "" : await storeMedia(file);
    if (!row.isConnected) {
      if (id) await deleteMedia(id);
      return;
    }
    const links = currentEditorLinks();
    const index = Array.from(linkEditorList.querySelectorAll(".link-editor-row")).indexOf(row);
    if (index < 0) {
      if (id) await deleteMedia(id);
      return;
    }
    links[index].iconAsset = id;
    links[index].iconUrl = iconUrl;
    if (!saveProfilePatch({ links })) {
      if (id) await deleteMedia(id);
      return;
    }
    if (isCloudUpload) await flushCloudProfileSave();
    renderLinkEditor(links);
    setDashboardStatus(isCloudUpload
      ? "Link emblem is saved to your cloud profile for other devices."
      : "Link emblem saved in this browser.");
  } catch (error) {
    setDashboardStatus(error instanceof Error && error.name === "QuotaExceededError"
      ? "This image is too large for the browser’s available storage."
      : error instanceof Error ? error.message : "Couldn’t save this link emblem.", true);
  }
});

linkEditorList.addEventListener("input", (event) => {
  const row = event.target.closest(".link-editor-row");
  if (!row) return;
  const urlInput = row.querySelector("[data-link-url]");
  row.querySelector(".link-url-error").textContent = urlInput.value && !safeExternalUrl(urlInput.value)
    ? "Use a secure https:// link."
    : "";
  saveProfilePatch({ links: currentEditorLinks() });
});

linkEditorList.addEventListener("click", (event) => {
  const row = event.target.closest(".link-editor-row");
  if (!row) return;
  const index = Number(row.dataset.index);
  if (event.target.closest("[data-remove-link-emblem]")) {
    const links = currentEditorLinks();
    links[index].iconAsset = "";
    links[index].iconUrl = "";
    if (saveProfilePatch({ links })) renderLinkEditor(links);
  } else if (event.target.closest("[data-remove-link]")) {
    const links = currentEditorLinks();
    links.splice(index, 1);
    saveProfilePatch({ links });
    renderLinkEditor(links);
  } else {
    const moveButton = event.target.closest("[data-move-link]");
    if (moveButton) reorderLinks(index, index + Number(moveButton.dataset.moveLink));
  }
});

linkEditorList.addEventListener("dragstart", (event) => {
  const handle = event.target.closest(".drag-handle");
  if (!handle) return;
  draggedLinkIndex = Number(handle.closest(".link-editor-row").dataset.index);
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", String(draggedLinkIndex));
});

linkEditorList.addEventListener("dragover", (event) => {
  if (event.target.closest(".link-editor-row")) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }
});

linkEditorList.addEventListener("drop", (event) => {
  const row = event.target.closest(".link-editor-row");
  if (!row) return;
  event.preventDefault();
  const from = Number(event.dataTransfer.getData("text/plain") || draggedLinkIndex);
  reorderLinks(from, Number(row.dataset.index));
  draggedLinkIndex = null;
});

linkEditorList.addEventListener("dragend", () => {
  draggedLinkIndex = null;
});

document.querySelector("#add-link").addEventListener("click", () => {
  const links = currentEditorLinks();
  if (links.length >= MAX_PROFILE_LINKS) {
    setDashboardStatus(`You can add up to ${MAX_PROFILE_LINKS} links.`, true);
    return;
  }
  links.push({ label: "", url: "" });
  saveProfilePatch({ links });
  renderLinkEditor(links);
  linkEditorList.querySelector(".link-editor-row:last-child [data-link-label]").focus();
});

document.querySelector("#edit-public").addEventListener("change", (event) => {
  saveProfilePatch({ public: event.target.checked });
});

document.querySelector("#edit-avatar").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  if (supabaseClient && currentCloudUserId) {
    await saveUploadedMedia(file, "avatar");
    event.target.value = "";
    return;
  }
  setDashboardStatus("Preparing your photo…");
  try {
    const avatar = await convertAvatar(file);
    saveProfilePatch({ avatar });
  } catch (error) {
    setDashboardStatus(error instanceof Error ? error.message : "Couldn’t prepare that photo.", true);
  } finally {
    event.target.value = "";
  }
});

document.querySelector("#remove-avatar").addEventListener("click", () => {
  saveProfilePatch({ avatar: "" });
});

function passwordScore(password) {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return score;
}

const signupPassword = document.querySelector("#signup-password");
const confirmPassword = document.querySelector("#signup-confirm-password");
signupPassword.addEventListener("input", () => {
  const score = passwordScore(signupPassword.value);
  const labels = ["Too weak", "Fair", "Good", "Strong", "Very strong"];
  document.querySelector("#password-strength").textContent = `${labels[score]} password`;
  document.querySelector("#password-strength").dataset.score = String(score);
});
confirmPassword.addEventListener("input", () => {
  const match = confirmPassword.value === signupPassword.value;
  document.querySelector("#password-match").textContent = confirmPassword.value
    ? (match ? "Passwords match." : "Passwords do not match.")
    : "";
});

document.querySelector("#forgot-password").addEventListener("click", () => {
  setMessage("Password recovery needs Supabase email configuration. Configure Supabase, or use a local account password to continue.");
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  const formData = new FormData(signupForm);
  const name = String(formData.get("name")).trim();
  const email = String(formData.get("email")).trim().toLowerCase();
  const username = String(formData.get("username")).trim().toLowerCase();
  const password = String(formData.get("password"));
  const button = signupForm.querySelector(".submit-button");

  if (name.length < 1 || name.length > 40) {
    setMessage("Please enter a name between 1 and 40 characters.");
    return;
  }
  if (password.length < 8 || passwordScore(password) < 3) {
    setMessage("Use at least 8 characters with uppercase, lowercase, and a number.");
    return;
  }
  if (String(formData.get("confirmPassword")) !== password) {
    setMessage("Your passwords do not match.");
    return;
  }
  button.disabled = true;
  button.querySelector("span").textContent = "Saving your corner…";

  try {
    const status = usernameStatus(username, !supabaseClient);
    if (!status.valid) {
      setMessage(status.text || "Please choose a valid username.");
      return;
    }

    if (supabaseClient) {
      const demoTransfer = JSON.parse(localStorage.getItem("halo.demo-transfer.v1") || "null");
      const localAccount = getAccounts().find((account) => account.email === email);
      const transferred = demoTransfer || (localAccount ? profileTransfer(localAccount) : null);
      const signupAccount = normalizeAccount({
        ...transferred,
        name, email, username,
        public: transferred?.public ?? true,
        accent: transferred?.accent || "#b89af3",
        background: transferred?.background || "#29243a",
        font: transferred?.font || "manrope"
      });
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { name, username, profile_settings: cloudSignupSettings(signupAccount) } }
      });
      if (error) throw error;
      if (!data.user) throw new Error("Supabase didn’t return a new account.");
      if (transferred) {
        localStorage.setItem("halo.cloud-media-transfer.v1", JSON.stringify(transferred));
        localStorage.setItem("halo.pending-cloud-migration-email.v1", email);
      }
      if (!data.session) {
        setMessage("Account created. Confirm the email, then log in on any device.", "success");
        return;
      }

      currentCloudUserId = data.user.id;
      const profile = accountFromCloudRow(await loadCloudProfile(data.user.id), email);
      if (!profile) throw new Error("Your cloud profile wasn’t created. Apply the Supabase setup SQL and try again.");
      showDashboard(profile);
      await migratePendingDemoMedia(email);
      return;
    }

    const accounts = getAccounts();
    if (accounts.some((account) => account.email === email)) {
      setMessage("An account with that email already exists in this browser. Try logging in.");
      return;
    }

    const salt = randomSalt();
    const passwordHash = await hashPassword(password, salt);
    const transferred = JSON.parse(localStorage.getItem("halo.demo-transfer.v1") || "null");
    accounts.push(normalizeAccount({
      name, email, username, salt, passwordHash, createdAt: new Date().toISOString(), public: true,
      bio: transferred?.bio || "", location: transferred?.location || "", links: transferred?.links || [],
      accent: transferred?.accent || "#b89af3", background: transferred?.background || "#29243a",
      font: transferred?.font || "manrope", avatar: transferred?.avatar || "",
      layoutMode: transferred?.layoutMode || "panel",
      backgroundAsset: transferred?.backgroundAsset || "", backgroundUrl: transferred?.backgroundUrl || "",
      backgroundKind: transferred?.backgroundKind || "image", overlayOpacity: transferred?.overlayOpacity ?? 35,
      audioAsset: transferred?.audioAsset || "", audioUrl: transferred?.audioUrl || "",
      audioLoop: transferred?.audioLoop ?? true,
      cursorAsset: transferred?.cursorAsset || "", cursorUrl: transferred?.cursorUrl || "",
      cursorPreset: transferred?.cursorPreset || "default", cursorSize: transferred?.cursorSize ?? 32,
      cursorHotspotX: transferred?.cursorHotspotX ?? 0, cursorHotspotY: transferred?.cursorHotspotY ?? 0
    }));
    localStorage.removeItem("halo.demo-transfer.v1");
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
    saveSession({ name, email, username });
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Something went wrong while saving your account.");
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Create my halo";
  }
});

document.querySelector("#save-profile-button").addEventListener("click", () => {
  if (!currentAccount) return;
  if (currentCloudUserId) {
    flushCloudProfileSave().catch((error) => {
      setDashboardStatus(error instanceof Error ? `Cloud sync failed: ${error.message}` : "Cloud sync failed.", true);
    });
  } else {
    setDashboardStatus(isDemoMode
      ? "Demo changes remain local and are not published."
      : "Profile changes saved in this browser.");
  }
});

document.querySelector("#share-profile-button").addEventListener("click", () => {
  if (!currentAccount) return;
  const modal = document.querySelector("#share-modal");
  document.querySelector("#share-url").value = `${location.origin}${location.pathname}?username=${encodeURIComponent(currentAccount.username)}`;
  modal.classList.add("is-open");
});
document.querySelector("#close-share-modal").addEventListener("click", () => document.querySelector("#share-modal").classList.remove("is-open"));
document.querySelector("#copy-profile-url").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector("#share-url").value);
    const toast = document.querySelector("#share-toast");
    toast.style.display = "block";
    setTimeout(() => toast.style.display = "none", 1600);
  } catch {
    setDashboardStatus("Couldn’t copy the URL. Select it in the share window and copy manually.", true);
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  const formData = new FormData(loginForm);
  const email = String(formData.get("email")).trim().toLowerCase();
  const password = String(formData.get("password"));
  const button = loginForm.querySelector(".submit-button");
  button.disabled = true;
  button.querySelector("span").textContent = "Checking…";

  try {
    if (supabaseClient) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error("Supabase didn’t return a signed-in account.");
      const row = await loadCloudProfile(data.user.id);
      if (!row) throw new Error("Your cloud profile is missing. Apply the Supabase setup SQL or contact the site owner.");
      showDashboard(accountFromCloudRow(row, data.user.email || email));
      await migratePendingDemoMedia(data.user.email || email);
      return;
    }

    const account = getAccounts().find((item) => item.email === email);
    if (!account || await hashPassword(password, account.salt) !== account.passwordHash) {
      setMessage("We couldn’t find a matching email and password in this browser.");
      return;
    }
    saveSession(account);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Something went wrong while logging in.");
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Welcome back";
  }
});

document.querySelector("#signout-button").addEventListener("click", async () => {
  if (isDemoMode) {
    isDemoMode = false;
    currentAccount = null;
    dashboardPanel.hidden = true;
    profilePanel.hidden = true;
    profileNotFoundPanel.hidden = true;
    authPanel.hidden = false;
    introPanel.hidden = false;
    mainContent.classList.remove("is-dashboard", "is-profile");
    switchTab("signup");
    document.querySelector("#try-demo-button").focus();
    return;
  }
  if (currentCloudUserId && supabaseClient) {
    try {
      await flushCloudProfileSave();
      const { error } = await supabaseClient.auth.signOut();
      if (error) throw error;
    } catch (error) {
      setDashboardStatus(error instanceof Error ? `Couldn’t sign out: ${error.message}` : "Couldn’t sign out.", true);
      return;
    }
  }
  clearTimeout(cloudSaveTimer);
  currentCloudUserId = null;
  sessionStorage.removeItem(SESSION_KEY);
  currentAccount = null;
  dashboardPanel.hidden = true;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = true;
  authPanel.hidden = false;
  introPanel.hidden = false;
  mainContent.classList.remove("is-dashboard", "is-profile");
  switchTab("login");
});

async function initializeApp() {
  const requestedUsername = new URLSearchParams(window.location.search).get("username");
  updateAuthStorageNotice();
  if (cloudClientError) {
    setMessage(`Cloud accounts are unavailable: ${cloudClientError}`);
  } else if (cloudConfigIsIncomplete) {
    setMessage("Supabase config needs both a project URL and public anon key. Browser-only account mode remains available.");
  }

  if (requestedUsername !== null) {
    if (supabaseClient) {
      const row = await loadPublicCloudProfile(requestedUsername.toLowerCase());
      if (row) {
        showPublicProfile(accountFromCloudRow(row));
        return;
      }
    }
    const localAccount = getAccounts().find((item) => item.username === requestedUsername.toLowerCase());
    if (localAccount) showPublicProfile(localAccount);
    else showProfileNotFound("Check the username, or come back once they’ve claimed their halo.");
    return;
  }

  if (supabaseClient) {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session?.user) {
      const row = await loadCloudProfile(data.session.user.id);
      if (!row) throw new Error("Your cloud profile is missing. Apply the Supabase setup SQL or contact the site owner.");
      showDashboard(accountFromCloudRow(row, data.session.user.email || ""));
      await migratePendingDemoMedia(data.session.user.email || "");
      return;
    }
  }

  const savedEmail = sessionStorage.getItem(SESSION_KEY);
  if (savedEmail) {
    const account = getAccounts().find((item) => item.email === savedEmail);
    if (account) showDashboard(account);
    else sessionStorage.removeItem(SESSION_KEY);
  }
}

initializeApp().catch((error) => {
  if (new URLSearchParams(window.location.search).has("username")) {
    showProfileNotFound(error instanceof Error ? `Couldn’t load this profile: ${error.message}` : "Couldn’t load this profile.");
  } else {
    setMessage(error instanceof Error ? error.message : "Couldn’t restore your saved account.");
  }
});