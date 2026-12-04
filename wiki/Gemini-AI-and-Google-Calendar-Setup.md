# ✦ Gemini AI & Google Calendar Setup

Both **Ask Gemini** and **Google Calendar** are **100% optional** and use your own personal credentials stored strictly in `chrome.storage.local` on your computer (never synced and never sent to any third-party server).

---

## Part 1: Setting Up a Free Gemini API Key (2 Minutes)

Adding a Gemini API key unlocks:
1. **Inline Ask Gemini** inside the Side Panel (`⌘J`, with optional active-tab title & URL context).
2. **Ask Gemini Bar & `> gemini` Command Palette** on the New Tab Command Dashboard (with formatted Markdown replies).
3. **Smart AI Tab Categorization** (optional Tier-2 fallback that groups unrecognized `Other` tabs into matching folders).

### Step-by-Step Instructions

1. Visit **[Google AI Studio](https://aistudio.google.com/apikey)** and sign in with your Google account.
2. Click **Create API key** and copy the generated key (`AIza...`).
3. Open **Rainbow Sidebar → ⚙ Settings** (`options.html`).
4. Scroll to **Ask Gemini & Dashboard**:
   - Paste your key into **Gemini API Key**.
   - Keep the default **Gemini Model** (`gemini-flash-lite-latest` — fast and free-tier friendly) or enter another Gemini model ID (such as `gemini-2.5-flash`).
5. Click **Save Settings** in the top-right header.

> [!NOTE]
> If you prefer not to use an API key, you can still click **↗ Gemini Web** inside the Sidebar AI drawer at any time — Rainbow Sidebar copies your prompt (and optional page context) to your clipboard and opens `gemini.google.com`.

---

## Part 2: Connecting Google Calendar (`±12h` Strip & Agenda)

Connecting Google Calendar unlocks:
- **Top-of-Sidebar Slim Calendar Strip** (toggle via the calendar icon in the Sidebar header, drag the bottom pill handle to resize height, double-click handle to auto-fit).
- **Dashboard Schedule Card** with **`‹` Prev / `Today ±12h` / Next `›`** day navigation.
- **1-Click `Join ↗`** buttons for Google Meet, Zoom, Microsoft Teams, and Webex links.
- **1-Click `+1d` Rescheduling** (shifts an event to tomorrow at the exact same wall-clock time, with instant **Undo**).

### Step-by-Step OAuth 2.0 Setup in Google Cloud Console

Because Rainbow Sidebar runs unpacked with no intermediary backend, you authorize directly against your own Google Cloud OAuth Client ID via `chrome.identity.launchWebAuthFlow`:

1. **Copy Your Extension Redirect URI:**
   - Open **Rainbow Sidebar → ⚙ Settings** and scroll to **Google Calendar (±12h Events & +1d Push)**.
   - Click **Copy** next to **Extension Redirect URI** (it looks like `https://<your-extension-id>.chromiumapp.org/oauth2`).
2. **Enable the Google Calendar API:**
   - Open the [Google Cloud Console](https://console.cloud.google.com/).
   - Create a new project (or select an existing personal project).
   - Go to **APIs & Services → Library**, search for **Google Calendar API**, and click **Enable**.
3. **Configure OAuth Consent Screen:**
   - Go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Audience**).
   - Choose **External** (or **Internal** if using Google Workspace), enter an app name (e.g. `Rainbow Sidebar Local`), and add your own Google email under **Test users**.
4. **Create OAuth 2.0 Client ID (Web Application):**
   - Go to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**.
   - For **Application type**, choose **Web application** (required by `chrome.identity.launchWebAuthFlow` for `.chromiumapp.org` redirect URLs).
   - Under **Authorized redirect URIs**, click **+ Add URI** and paste the exact `https://<your-extension-id>.chromiumapp.org/oauth2` URL you copied in Step 1.
   - Click **Create** and copy the **Client ID** (`xxxx.apps.googleusercontent.com`).
5. **Connect in Rainbow Sidebar:**
   - Paste your **Client ID** into **Google OAuth Client ID (Web application)** in **Rainbow Sidebar → Settings**.
   - Click **Save Settings**, then click **Connect Google Calendar** and approve access to `calendar.events`.

> [!IMPORTANT]
> Rainbow Sidebar requests only the `https://www.googleapis.com/auth/calendar.events` scope so it can list events in your window and perform `+1d` rescheduling when you click `+1d`. Click **Disconnect** in Settings anytime to clear the local token immediately.
