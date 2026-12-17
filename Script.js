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
let currentAccount = null;
let draggedLinkIndex = null;
let isDemoMode = false;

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

function usernameStatus(value) {
  const username = value.trim().toLowerCase();
  if (!username) return { valid: false, text: "" };
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { valid: false, text: "Use 3–20 letters, numbers, or underscores." };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { valid: false, text: "That username is reserved. Try another." };
  }
  if (getAccounts().some((account) => account.username === username)) {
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
          url: typeof link.url === "string" ? link.url.slice(0, 2048) : ""
        }))
      : [],
    accent: typeof account.accent === "string" && /^#[\da-f]{6}$/i.test(account.accent) ? account.accent : "#b89af3",
    background: typeof account.background === "string" && /^#[\da-f]{6}$/i.test(account.background) ? account.background : "#29243a",
    font: ["manrope", "dm-sans", "serif"].includes(account.font) ? account.font : "manrope",
    public: account.public !== false,
    avatar: isSafeAvatar(account.avatar) ? account.avatar : ""
  };
}

function isSafeAvatar(value) {
  return typeof value === "string" &&
    value.length <= 150000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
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

function setAvatar(image, initial, account) {
  if (isSafeAvatar(account.avatar)) {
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
  icon.textContent = linkIcon(url);
  icon.setAttribute("aria-hidden", "true");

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
    document.querySelector("#profile-location").lastChild.textContent = ` ${account.location.trim() || "Location not added yet"}`;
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
  updateProfileText(account, "profile");
  setAvatar(
    document.querySelector("#profile-avatar-image"),
    document.querySelector("#profile-avatar-initial"),
    account
  );
  applyProfileTheme(document.querySelector("#profile-card"), account);
  const count = renderLinkCards(
    document.querySelector("#profile-link-list"),
    document.querySelector("#profile-empty-links"),
    account.links
  );
  document.querySelector("#profile-empty-links").textContent = count
    ? ""
    : "Favorite links will find a home here soon.";
}

function currentEditorLinks() {
  return Array.from(linkEditorList.querySelectorAll(".link-editor-row")).map((row) => ({
    label: row.querySelector("[data-link-label]").value.slice(0, 50),
    url: row.querySelector("[data-link-url]").value.trim().slice(0, 2048)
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

    const error = document.createElement("span");
    error.className = "link-url-error";
    error.textContent = urlInput.value && !safeExternalUrl(urlInput.value)
      ? "Use a secure https:// link."
      : "";

    fields.append(labelInput, urlInput, error);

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
  if (!currentAccount) return;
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
    } else if (key === "avatar" && (value === "" || isSafeAvatar(value))) {
      cleanPatch.avatar = value;
    } else if (key === "links" && Array.isArray(value)) {
      cleanPatch.links = value.slice(0, MAX_PROFILE_LINKS).map((link) => ({
        label: typeof link.label === "string" ? link.label.slice(0, 50) : "",
        url: typeof link.url === "string" ? link.url.trim().slice(0, 2048) : ""
      }));
    } else {
      setDashboardStatus("That change couldn’t be saved. Check the value and try again.", true);
      return;
    }
  }

  currentAccount = { ...currentAccount, ...cleanPatch };
  renderDashboardPreview(currentAccount);
  if (isDemoMode) {
    setDashboardStatus("Demo changes are temporary; nothing is saved or published.");
    return;
  }
  try {
    const accounts = getAccounts();
    const accountIndex = accounts.findIndex((account) => account.email === currentAccount.email);
    if (accountIndex < 0) throw new Error("Your local account could not be found.");
    accounts[accountIndex] = { ...accounts[accountIndex], ...cleanPatch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
    setDashboardStatus("Your changes are saved in this browser.");
  } catch (error) {
    setDashboardStatus(error instanceof Error ? error.message : "Couldn’t save your changes.", true);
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
  currentAccount = normalizeAccount(account);
  isDemoMode = demo;
  document.title = "halo — your corner of the internet";
  introPanel.hidden = true;
  authPanel.hidden = true;
  dashboardPanel.hidden = false;
  document.querySelector("#demo-banner").hidden = !isDemoMode;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = true;
  mainContent.classList.remove("is-profile");
  mainContent.classList.add("is-dashboard");
  document.querySelector("#profile-preview-link").href = `?username=${encodeURIComponent(account.username)}`;
  document.querySelector("#profile-preview-link").textContent = isDemoMode
    ? "Preview sample page ↗"
    : "View public page ↗";
  document.querySelector(".dashboard-intro").textContent = isDemoMode
    ? "Try the controls and watch your sample page come to life."
    : "Shape your little corner. Changes save in this browser as you go.";
  document.querySelector(".preview-help").textContent = isDemoMode
    ? "This sample is just for exploring. Your edits reset when you leave."
    : "This preview updates as you edit. Your page opens in a new tab.";
  document.querySelector("#signout-button").textContent = isDemoMode ? "Exit demo" : "Sign out";
  setDashboardStatus(isDemoMode
    ? "Demo changes are temporary; nothing is saved or published."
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
  currentAccount = normalizeAccount(account);
  renderPublicProfile(currentAccount);
  document.title = `${currentAccount.name} on halo`;
}

function showProfileNotFound(detail) {
  currentAccount = null;
  introPanel.hidden = true;
  authPanel.hidden = true;
  dashboardPanel.hidden = true;
  profilePanel.hidden = true;
  profileNotFoundPanel.hidden = false;
  mainContent.classList.remove("is-dashboard");
  mainContent.classList.add("is-profile");
  if (detail) {
    profileNotFoundPanel.querySelector("p").textContent = detail;
  }
}

function saveSession(account) {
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
usernameInput.addEventListener("input", announceUsernameStatus);

profileEditor.addEventListener("submit", (event) => event.preventDefault());
profileEditor.addEventListener("input", (event) => {
  const field = event.target.dataset.profileField;
  if (!field) return;
  if (field === "bio") {
    document.querySelector("#bio-count").textContent = `${event.target.value.length} / 180`;
  }
  saveProfilePatch({ [field]: event.target.value });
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
  if (event.target.closest("[data-remove-link]")) {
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
    const status = usernameStatus(username);
    if (!status.valid) {
      setMessage(status.text || "Please choose a valid username.");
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
      font: transferred?.font || "manrope", avatar: transferred?.avatar || ""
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
  setDashboardStatus(isDemoMode
    ? "Demo changes remain local and are not published."
    : "Profile changes saved in this browser.");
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

document.querySelector("#signout-button").addEventListener("click", () => {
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

try {
  const requestedUsername = new URLSearchParams(window.location.search).get("username");
  if (requestedUsername !== null) {
    const account = getAccounts().find((item) => item.username === requestedUsername.toLowerCase());
    if (account) {
      showPublicProfile(account);
    } else {
      showProfileNotFound("Check the username, or come back once they’ve claimed their halo.");
    }
  } else {
    const savedEmail = sessionStorage.getItem(SESSION_KEY);
    if (savedEmail) {
      const account = getAccounts().find((item) => item.email === savedEmail);
      if (account) showDashboard(account);
      else sessionStorage.removeItem(SESSION_KEY);
    }
  }
} catch (error) {
  if (new URLSearchParams(window.location.search).has("username")) {
    showProfileNotFound(error instanceof Error ? error.message : "Couldn’t load this profile.");
  } else {
    setMessage(error instanceof Error ? error.message : "Couldn’t restore your saved account.");
  }
}