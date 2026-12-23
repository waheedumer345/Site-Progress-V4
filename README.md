# Site Progress

Android camera app that files every site photo under its location, stamps it with date, time and GPS, and records progress over time. Needs Android 8 or newer.

## Get the app on your phone (about 7 steps, free)

You need a computer for steps 1 to 5.

1. Create a free account at github.com.
2. Click **+** (top right) > **New repository**. Name it `site-progress`, choose **Private**, click **Create repository**.
3. Unzip `site-progress.zip` on your computer and open the `site-progress` folder.
   On a Mac, press **Cmd + Shift + .** so the `.github` folder becomes visible.
4. On the repository page click **uploading an existing file**. Select everything inside the folder, including `.github`, and drag it in. Click **Commit changes**.
5. Open the **Actions** tab. The run called **Build Android app** starts by itself. Wait for the green tick.
   If the tab is empty, `.github` was not uploaded. Click **Add file > Create new file**, name it `.github/workflows/build.yml`, paste in the text of that file from the unzipped folder, and commit.
6. On your phone, sign in to GitHub in Chrome, open the repository, tap **Releases**, and tap **SiteProgress.apk**.
7. Open the download. Android asks you to allow installs from Chrome: allow it, then tap **Install**. If Play Protect warns that the developer is unknown, that is because the app did not come from the Play Store.

On first use, allow **Camera** and **Location** (choose *Precise*).

If the build shows a red cross, open it, copy the last lines of the failed step and send them to Claude.

## Turn on AI estimates (optional)

**Free, with Google Gemini**
1. Sign in at aistudio.google.com with a Google account and click **Get API key > Create API key**. Do not add billing if you want it to stay free.
2. Send the key to your phone privately and copy it.
3. In the app: **More > AI estimates**, tick **Estimate progress automatically**, choose **Google Gemini (free)**, paste the key, **Save**.

Google limits free requests per day and can change the limit. Photos over the limit wait and are checked later while the app is open. Google may use free-tier photos to improve its products, so do not use it for confidential sites.

**Paid, with Anthropic Claude**
Create an account at platform.claude.com, add credit, set a monthly spending limit and create an API key. Choose **Anthropic Claude (paid)** in the same place and paste the key.

Each new photo and the previous one from that location are sent to the service you choose. Check that your client and employer allow this. Without signal, photos wait and are assessed when you are back online with the app open.

The figure is an estimate from what is visible in the picture. Check it before using it for payment or a formal report. Correct it on the photo's page: your figure replaces it and guides the next estimate.

## Update to a newer version

Upload the new files to the same repository, as in step 4. GitHub replaces the old ones and builds again. Install the new APK over the old app without uninstalling it, and your photos stay.

## What is where

- **Locations**: the latest photo of each place, with a blue level line at the percentage complete. The map icon shows all locations on a map.
- **Issues**: photograph a defect or hazard, assign it, set a date, send it on WhatsApp, then close it with a photo of the fix.
- **Camera button**: hold the phone upright or sideways. Switch between **Progress** and **Issue**. If pointing straight down, tap **Auto** to choose the direction.
- **Diary**: each day's photos and site log (weather, manpower, plant, delays), with **Share** and **PDF**.
- **More**: all photos (choose several to share or delete), daily and period PDF reports, Excel progress table, company name and logo, photo quality, coordinate system, daily reminder, AI, backup and restore.
- **Overall percentage**: the average of all locations. Edit a location to give it a weight, such as its cost or quantity.
- **A location**: time-lapse, before and now, progress against plan, and its point on the map. The plan is a straight line between your two dates.
- **A photo**: mark up, raise an issue, share, correct the percentage. The original is kept when you mark up.

## The stamp on photos

Under **More > Photo and stamp** choose where the stamp goes (on the photo, below it, or off), the text size, the background and the details it shows. The app keeps every photo clean and draws the stamp when you view or share it, so a change applies to old photos too. Copies already saved in Documents or sent to others keep the stamp they had. **Hide stamp** on a photo turns it off for that photo only.

Shared and saved files also carry the date, GPS and location name inside the file. WhatsApp usually removes this when sending as a photo.

## Photo quality

**Standard** and **Maximum** use the camera's full still photo. If your phone refuses, the app uses the preview picture instead. **Fast** always uses the preview. Zoom enlarges the picture digitally if the phone offers no camera zoom to the app, so move closer when you can.

## Coordinates and map

Choose the system under **More > Coordinate system**: decimal degrees, degrees minutes seconds, UTM (automatic, 39N or 40N) or Dubai Local TM. Changing it applies to all photos in the app. Phone GPS is usually accurate to a few metres, so do not use it for setting out.

The small map and place name come from OpenStreetMap, which receives the photo's position. Switch them off under **More > Photo and stamp**. OpenStreetMap's free service is for light use and has no guarantee. For a whole team or for satellite images, enter the address of a map service you have a licence for in the same place.

## Good to know

- Use one location per activity, for example "Level 2, Zone A" + "Blockwork".
- Stamped copies are saved in `Documents/SiteProgress`. For a full backup use **More > Back up everything** and save the file to Google Drive. Uninstalling the app erases its records; **Restore a backup** brings them back.
- GPS is often weak or missing inside buildings. The photo still saves and says so.
- Keep the repository private. `signing.keystore` lets later versions install over this one without losing your photos, so do not delete it.

## For developers

Capacitor 8 app: source in `src/`, bundled to `www/app.js`. `npm ci && npm run android` generates the `android/` project, which can be opened in Android Studio (Node 22+, JDK 21).
Records use UUIDs and `updatedAt`, ready for a sync service. For a team version, move the AI key to a server instead of storing it on each phone.
