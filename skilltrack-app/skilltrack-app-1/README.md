# SkillTrack

## Put it online (first time)
1. Get a free AI key at https://aistudio.google.com (Get API key). Keep it private.
2. Make a free account at https://github.com and create a new repository.
3. Choose "uploading an existing file" and drag in everything inside this folder, including the `api` folder. Never put your AI key in any file.
4. Make a free account at https://vercel.com using GitHub. Add New > Project > import your repository.
5. Before Deploy, open Environment Variables and add:
   - GEMINI_API_KEY = your AI key
6. Press Deploy. You get an address like https://your-name.vercel.app
7. Open it and share the address with others.

## Install on Android (easy way)
Open your address in Chrome > menu (three dots) > "Add to Home screen" or "Install app".

## Make an APK file (optional)
1. Go to https://www.pwabuilder.com and enter your Vercel address.
2. Package for stores > Android > Download.
3. Unzip, copy the .apk to your phone, open it and allow installing from that source.
4. Keep the signing key files and passwords from the zip somewhere safe. You need them to update the APK.
5. To hide the browser bar in the APK: upload the `assetlinks.json` from the zip to GitHub at `.well-known/assetlinks.json`.

## Release an update
1. Download a backup in the app (Settings).
2. On GitHub: Add file > Upload files > drag in the changed files > Commit. Put files in the same folders as before.
3. Vercel deploys by itself in a minute or two.
4. Close and reopen the app. The APK shows the update too.

Make a new APK only if you change the app name, icon or web address.
If an update breaks something: Vercel > Deployments > pick the older one > Instant Rollback.

## Add a feature
Give Claude the files (index.html, app.js, and api/ai.js if it is about AI), describe the feature, and upload the changed files as above.
Do not rename the saved data keys ("skilltrack"), or old data will not show.

## Files
- index.html: layout and colours
- app.js: what the app does
- api/ai.js: talks to the AI (set GEMINI_MODEL in Vercel if the model is retired)
- manifest.webmanifest, icons: app name and icon
- sw.js: offline support

## AI limits
- Without a key: 10 AI requests a day per skill, and 10 job searches (DAILY_LIMIT in app.js). The server also allows 60 a day per network (LIMIT in api/ai.js).
- With the user's own key (Settings): no app limit. The key stays on their device and goes only to Google.
- prompts.js holds the AI instructions.
