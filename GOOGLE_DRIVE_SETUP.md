Update: Google Drive sign-in and pull workflow

1. Run `npm install` then `npm run dev` (port 8080).
2. Select the Google Drive button in the header.
3. Enter a Google OAuth Web Client ID and the WMS-Activities parent folder ID.
4. Configure the OAuth client for this app's web origin (including `http://localhost:8080`) and enable the Google Drive API in its Google Cloud project.
5. Sign in with Google. The app searches a `data` subfolder if present (otherwise the selected folder), downloads `message-*.json` files, normalizes them, and refreshes the KPIs/calendar.
6. Creating an activity while signed in uploads the JSON to the Drive data folder. Deleting a selected file attempts to delete it from Drive.

Google access tokens are held in memory only and are not written to localStorage. The client ID and folder ID are saved locally for convenience. This remains a browser-only prototype: review OAuth consent, scopes, Drive sharing permissions, and application security before using with production operational data. Data is pulled from Drive, so the browser's sandbox cache is replaced by the latest Drive file listing on sync.
