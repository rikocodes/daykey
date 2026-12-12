# Turning on "Sign in with Google"

Two-way Google Calendar and Google Drive need Daykey to be registered with Google once. This is free and takes about ten minutes. Until it's done, the Google Calendar option in Daykey only offers the read-only private address.

## 1. Create the Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/) and sign in with your Google account.
2. Create a project, for example **Daykey**.
3. Open **APIs & Services → Library**, search for **Google Calendar API** and click **Enable**. Do the same for **Google Drive API**.

## 2. Set up the consent screen

Open **Google Auth Platform** (APIs & Services → OAuth consent screen).

1. **Branding:** app name `Daykey`, your email as the support and developer contact.
2. **Audience:** choose **External**. Leave it in **Testing**, then under **Test users** add every Google account that will sign in (yours first). Testing allows up to 100 people.
3. **Data access:** add these scopes:
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
   - `https://www.googleapis.com/auth/drive.file` (Drive: only files Daykey creates, never the rest of the Drive)

## 3. Create the client

1. Open **Clients → Create client**.
2. Application type: **Desktop app**. Name: `Daykey desktop`.
3. Click **Create**, then **Download JSON**.

## 4. Give the file to Daykey

Rename the downloaded file to `google-oauth.json` and put it in **one** of these places:

| Where | Who gets Google sign-in |
| --- | --- |
| `%APPDATA%\dailies\google-oauth.json` | Only this computer. No rebuild needed: restart Daykey. |
| `electron\google-oauth.json` in this project, then `npm run dist` | Everyone who installs that build. |

Then in Daykey: **Settings → Connected apps → Google Calendar** (or **Google Drive**) **→ Sign in with Google**. Your browser opens Google's consent page; after you click **Allow**, come back to Daykey.

## Good to know

- While the project is in **Testing**, Google shows "Google hasn't verified this app". Click **Continue**. Only the test users you added can sign in.
- In Testing, Google ends the sign-in after **7 days**. Daykey then shows "Google signed Daykey out of this account"; disconnect and sign in again. To remove the 7-day limit, publish the app to **Production** in Google Auth Platform. Because Daykey edits calendar events, Google will ask you to go through its verification review first.
- The file's "client secret" isn't a real secret for desktop apps (Google says so); the sign-in is protected by PKCE. What matters is the refresh token Daykey receives, which is stored encrypted with your Windows account in `%APPDATA%\dailies\dailies-connections.json`.
- What Daykey can do with the account: read your calendar list; see, add, change and delete events. It shows all calendars that are ticked in Google Calendar, and you can hide any of them under Settings → Connected apps.
