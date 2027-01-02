<!-- version: 1.38.2 -->
# Drive

## What the plugin does

- **The files of the family and the team on your own storage** – this server, a NAS or S3.
- **Areas with rights:** My files, Family, the children's folders and team folders.
- **Versions, trash, links** for people without an account and **sync** with every device (apps).
- **Photos:** timeline, albums, memories, places and people, a photo frame on the wall tablet and the GateControl TV.
- **Vault folders:** end-to-end encrypted folders only your devices open – if you like, also a folder that lies **on one of your devices only**.
- **AI for documents:** recognise kind, name and deadlines, ask your files, turn scans into documents, deadlines into the family calendar.
- **Ransomware protection:** Drive stops a device that changes unusually many files.
- **Import** from Google Drive and OneDrive, **office in the browser** with an office server of your own.
- **Home cache:** gateways keep often used files and the previews at home; “available offline” for single files and folders.

Drive is a subscription of its own (Family, Business or Combo, five people included, more on callmetechie.de) and not part of GateControl Lifetime.

## Requirements

- GateControl **1.216.0** or later (home cache from 1.231.0, previews in it from 1.249.0).
- A Drive licence.
- For the family and the children's folders: a GateControl group of the kind family.
- For AI and import: the AI provider or cloud accounts in GateControl.
- Optionally a storage target (NAS over SMB or WebDAV, S3 …) under **Settings › Plugins › Storage**.

## Setting up

1. **Switch people on:** admin page **“People”** – per person **Family** or **Business** (depending on the licence). Only people switched on use Drive.
2. **Storage places:** **Settings › Plugins › Drive › Storage places** – per area this server or a storage target. On a NAS in the readable form the files are plain files.
3. **Team folders** (Business): admin page **“Team folders”** – create folders and enter people or groups with read, write or manage.
4. **Settings** (**Settings › Plugins › Drive › Settings**): keep versions, empty the trash after … days, space per person, “parents may view the children's folders”, ransomware protection (from how many files or percent within what time), photo frame, AI for documents, import, address of the office server, address of GateControl for direct links, vault “Only on this device” (from 1.32.0, off at first – switch it on only once everyone's apps are up to date).
5. **Backup:** GateControl's backup holds **no Drive files**, only the database. When the files are in one place only, the overview shows a note. Back the files up yourself (e.g. a storage target in S3 or a backup of the NAS).
6. **Home cache** (optional): switch it on at the gateway under **Gateways › Home cache** and choose which kinds it keeps.

## Using it

- **Portal tab “Drive” and apps:** the menu on the left with “Personal” (My files) and “Shared” (Family, children's folders, team folders) as a folder tree, “Photos”, “Albums” and “Vaults”. Drive opens on the **overview**: to do, recently opened, new in the family, memories, people, places.
- **Files:** upload (whole folders too), new folder, rename, move, copy, versions, trash, share, “copy direct link”. Choose several with Ctrl/Shift and download them as a ZIP, move or delete them.
- **Sharing:** links for people without an account; “Shared links” lists them.
- **Devices:** your devices with their backed-up folders and the last backup.
- **Viewing pictures and videos:** a click on a picture or video – in “Files”, in the search and in “Photos” – opens it large, without downloading it first. The arrows, the arrow keys or a swipe go to the next picture or video in the same folder. Zoom pictures with the mouse wheel, “+”/“−”, a double click or two fingers. Videos play right in Drive (play, pause, seek, sound, full screen); Drive remembers where you stopped while the tab is open. At the top: download, share, details and the file's menu.
- **Viewing PDFs and texts (apps):** in the Android app and the Windows app a tap on a PDF, text or Markdown file opens it right in the app – in the same view as vault files. Texts can be selected and copied there. “Open with another app” (Android) or “Open with another program” (Windows) stays in the view. Very large files (a PDF over 100 MB, a text over 2 MB) and Office files still open in another app. In the portal a click on a PDF still offers “Download”.
- **Photos:** timeline by month, “camera uploads only”, “All · Photos · Videos” (show only photos or only videos; a video shows its length when the device sent it), albums, “show in the photo frame”, search by people, places and content, map, “Who is this?”. Faces are recognised on the devices only; Drive keeps no face pictures.
- **Photo frame and GateControl TV:** in the apps pick one or more photos under “Photos” and tap **“Share for the photo frame”** (back with **“Remove from the photo frame”**). The photos go into your album **“Photo frame”** (under “Albums”, made when you first share). The photo frame on your GateControl TV shows only what was shared on purpose: your shared photos and family albums with “Show in the photo frame” – never other people's private photos. Only pictures can be shared (no videos), nothing from a vault, nothing from the children's folders and nothing the virus scan holds back. Children cannot share photos. The wall tablets show the shared photos too.
- **Memories:** in the overview “All” opens the page **“Memories”** (portal, Android and Windows app with Drive 1.26.0). It has: **Today X years ago** (every earlier year in which you took more than 10 photos on this day – counting the day before and after), **Trips** (days in a row at a place at least 40 km from home, from 10 photos), **With Noah** and so on (your named people, from 10 photos), **This month X years ago** (from 20 photos), **Year in review** (every past year from 50 photos) and **Places** (e.g. “Langenlonsheim · 12 photos”, from 10 photos). Tap a card to see its photos; tap a photo to open it large. “Home” is the place where you took photos on the most days. **Memories show private photos only:** nothing from your work folder, nothing still waiting under “Check”, nothing from team folders. The overview's cards “Today X years ago” also need more than 10 photos on that day; on other days the tile “Memories” shows other collections of the page (since Drive 1.28.0).
- **Vault folders:** “New” › “New vault”, who may open it (only me, family, team folder). Keep the recovery key safe. A new device asks with “Request access”, a device already approved grants it. Vaults lock after some minutes without input; the AI never reads them. A tap on a file opens it in the vault viewer (pictures, PDFs, texts, in the apps also videos) – see below.
- **Finding videos:** in the search, “All · Photos · Videos” (portal) or “Videos” (apps) filters the hits. Without a search word “Videos” shows the newest videos.
- **Backing up photos and videos from the phone (Android):** in the app under **Drive › Photo backup**. “Videos too” is off at first. If you switch it on later, the app asks: **“All videos”** also backs up the videos already on the phone (photos are not uploaded again), **“Only new”** only those from now on. What the backup leaves out is listed under **“Skipped”** with the reason; **“Try again”** tries once more.
- **AI for documents:** “Document info” on a file, “Ask” below the search, the page “Deadlines” with “Into the family calendar”, “Remind me” and “Done”, “Turn into a document” for scans. A deadline marked done counts for everyone who sees the file and sends no more reminders.
- **“Notes & Tasks”** (when installed): the deadlines of your files show there with date and amount – deadlines from team folders under “Work”. Ticking one off there is the same as “Done” in Drive; tapping it opens the file.
- **Import** from Google Drive and OneDrive: connect, choose, pick the target.
- **Edit in the browser** for office documents when an office server is entered.

### Viewing files in a vault – why it stays safe

A vault folder stays end-to-end encrypted while you look at a file in it:

- **In memory only:** the file is decrypted only on your device and shown from its working memory – in the portal in the browser tab, in the apps in the app. No unencrypted file is written to the disk, the cache, the gallery or a thumbnail. The apps load videos encrypted and decrypt only the piece that is playing.
- **No detour through other programs:** the viewer hands nothing to other apps or programs. Only “Download” (portal) and “Open with another app” (apps) take the file out of the vault on purpose – and ask first, because the other app gets it unencrypted.
- **Locking closes the viewer:** when the vault locks (after the time set without input, when you leave the tab or app, by hand), the viewer closes at once and what was decrypted is deleted. Scrolling, zooming and a playing video count as use.
- **No screenshots:** in the Android app and on Windows the viewer cannot be captured and does not show in the recent apps.
- **The server sees nothing new:** it serves encrypted data and the viewer's program only. Administrators still cannot open vaults.
- **Office files (portal):** Word, Excel, PowerPoint and OpenDocument files (docx, xlsx, pptx, odt, ods, odp) open in the portal as a **reading view**: the text with headings, lists and tables, each sheet of a workbook as a tab, a presentation slide by slide. The layout, pictures and charts are missing; formulas show the value saved last. Macros, embedded objects and links are not run and nothing is loaded from the network. Older formats (doc, xls, ppt), RTF and password-protected files get a note with “Download”. The apps (Android, Windows) do not have this view yet.
- **Limits:** very large files and, in the browser, videos are not shown – you get a note and can download the file on purpose or view it in the app.
- **Offline (Android app):** see “Where does a vault folder lie?” right below.

### Where does a vault folder lie? An extra copy offline, or only on this device

For each folder in a vault there are three choices. They sound alike but are something quite different:

| Choice | On the server | On this phone | On your other devices |
|---|---|---|---|
| **Only on the server** (default) | the content (encrypted) | nothing | open it with a connection |
| **Also offline** (“Keep this folder offline”, “Available offline”) | the content stays there | an **extra** encrypted copy | open it as always |
| **Only on this device** (from Drive 1.32.0) | **a placeholder only**, no content | the **only** copy | see only “Only on ‹device›”, open nothing |

- **“Keep this folder offline” / “Available offline” is only an extra copy.** Nothing is taken off the server: the folder stays on the server and in the versions, and all your approved devices keep opening it. Next to that the phone keeps an encrypted copy so it opens without a connection too. If the phone is lost or you delete the app, nothing is lost. The phone keeps only the encrypted content, exactly as the server has it; as always a file opens only after unlocking, in memory only. For that the phone keeps the wrapped vault key; it stays protected by the phone's device key. If the device is removed from the vault or you sign out, the app deletes these copies. On the PC the same mark is called “Available offline on mobile devices”.
- **“Only on this device” takes the folder off the server.** The phone fetches everything, checks every file and encrypts it with a key of its own that lies only on the phone. Only then does Drive delete the content on the server – with all versions, the time travel, the trash entries from this folder and the offline copies on your other phones. What is left is a placeholder: that the folder exists, on which device it lies and since when – no files, no sizes.
- **Only in vaults “Only me”.** In a vault of the family or of a team folder it is not possible, as the folder would be taken away from the others. Only folders inside a vault, not the whole vault.
- **24 hours “Undo”.** After the move the old content stays on the server, invisible, for 24 hours. Until then “Undo” on the device brings everything back as it was. After that it is gone for good. All your devices get a notification “a folder on one device only” – if that was not you, tap “Undo” on that device within the 24 hours.
- **Important: if the device is lost, the content is gone.** Uninstalling the app, clearing the app's data, resetting the phone, losing it or breaking it – GateControl has no copy. So export an encrypted backup regularly (in the app, in the folder menu); it opens only with the vault's recovery key.
- **On other devices** the folder shows greyed with “Only on Pixel 8” (the name of your device). Putting something into it, moving or copying into it is not possible there. If the device is lost, remove the placeholder on another of your devices (“Remove placeholder …”, at the earliest 24 hours after the move).
- **Back to the server:** on the device, “Save on the server again” in the folder menu. The app uploads everything again; then the folder is a plain vault folder.
- **What the server cannot delete:** backups outside Drive (NAS snapshots, Hyper Backup, the recycle bin of a NAS share, S3 versioning) may keep the old, encrypted content as long as they keep things. A home gateway no longer offers the files but may keep an encrypted copy it already has until it needs the space.

### Deleting a vault

A vault you no longer need you delete in the portal inside the vault with the menu **⋯ › “Delete vault …”** or with a right click on the vault in the menu under “Vaults” (in the apps with their next update at the same places).

- **At once and for good:** The vault is deleted at once and for good – with everything in it, every version, the files in the storage (on a NAS or in S3 too), every key, the approved devices and the recovery access. There is **no trash and no undo**. Nobody can open the content afterwards, no administrator and not with the recovery key either.
- **Confirming:** The dialog names the number of files, the size and whether the vault is private or shared (with the number of people with an approved device). Type the vault's name to confirm – only then the red button **“Delete for good”** turns on. Without a key for the vault in the browser you type **“DELETE”** instead.
- **Who may (from Drive 1.37.0):** The write right in the area is always needed. Plus one of these:
  - **You have a device of your own approved for the vault.** Then you can delete it from any device or browser, also one not approved for the vault – without the recovery key. No key in the browser: you type “DELETE”.
  - **You manage the area** (you yourself for “My files”, the managers of a team folder) **or, for a family vault, you are a parent** of the family (whoever is a parent in the family). This holds while devices are still approved for the vault too.
  - **The recovery key** – this way stays open to everyone with the write right.
  Children and other family members without an approved device of their own delete a vault only with the recovery key.
- **The security trade-off:** Up to 1.36.0 deleting needed the key of an approved device or the recovery key. Since 1.37.0 the sign-in plus the confirmation is enough for people with an approved device of their own and for managers and parents. So someone who gets hold of their sign-in (a stolen sign-in token, say) can delete a vault – reading it still takes a key. Protection: sign out devices and sessions you no longer use; the other people with an approved device get the notification “Vault was deleted” on every delete, and the server logs the way.
- **No device approved any more:** Then nobody can open the vault with a device. Managers and parents remove it as above with “DELETE”; the block by folders “Only on this device” (see below) does not apply then.
- **Shared vaults** disappear for everyone. The other people with an approved device get the notification “Vault was deleted”. Who only no longer wants to see a shared vault removes their device instead.
- **Offline copies** of the vault on the devices are deleted as soon as the apps learn of it.
- **Folders “Only on this device”:** While a folder of the vault lies on one device only, the vault cannot be deleted yet – its content is not on the server and would be lost with no way back. Drive then shows those folders and devices. Bring them back to the server first, or export and delete them on that device.
- **What the server cannot delete:** backups outside Drive (NAS snapshots, the recycle bin of a NAS share, S3 versioning) may keep the encrypted content as long as their retention runs. Without a key it cannot be read.

### Deleting files in a vault

What you delete **in a vault** – a file, a folder, several at once – **never goes into the trash**. It is deleted **at once and for good** (from Drive 1.37.0):

- **What is gone:** the content, every version, the files in the storage (on a NAS or in S3 too), offline marks and the home gateway's copies. There is no “Restore” and no “Undo” for it, not through the ransomware protection either.
- **In the portal** the menu item in a vault reads **“Delete for good”**; the dialog warns that nothing goes into the trash. For several files the question reads “… delete for good?”.
- **The same on every way:** also when deleting by “Deleted on the device, will be deleted on …” (then for good at that time), in a time travel of a vault folder (what is new since is deleted for good – the preview says so) and when removing a placeholder “Only on this device”. Older apps that still offer “Move to trash” delete for good in a vault too – the server decides.
- **The vault folder itself** cannot be deleted this way, only by “Delete vault …” (see above).
- **What was in the trash already:** vault files that went into the trash before 1.37.0 Drive deletes for good on the first start of 1.37.0.
- **Ransomware protection:** deletes in a vault still count. When it strikes it locks the device as usual – but its “Undo” cannot bring back what was deleted for good.

### Putting files into a vault – what happens to the original

A file you put into a vault is encrypted on your device and uploaded that way. What happens afterwards to the unencrypted file on your device depends on what you upload it with:

- **Android app (from 1.103.1):** the app **moves** the file into the vault – after the upload it deletes the original on the phone.
- **Windows app (GateControl Pro, from 1.81.3):** the app **moves** the file into the vault as well – after the upload it deletes the original on the PC for good (it does not go to the recycle bin). If the original is open in another program, is read-only or changed during the upload, it stays – the app then tells you so.
- **Portal in the browser:** a browser may not delete files on your computer. So the original stays. **Delete it yourself after the upload** so no unencrypted copy is left. The portal says so in the vault above the file list, while you drag files in and after the upload (“3 files are now in the vault. Please delete the originals on your device now.”). Think of copies in the downloads folder too – the browser does not delete those either.

## Permissions

| Area | Who | Right |
|---|---|---|
| My files | every person switched on | manage |
| Family | members of the family with a family seat | write |
| Children · name | the child | manage |
| | its parents, while “parents may view the children's folders” is on | read (the child gets a note once a day) |
| Team folder | people and groups entered, with a business seat | read / write / manage |

“Read” means view and download, “write” also upload, create, rename, move, delete. Without a seat Drive answers “not switched on”, without a valid licence nothing works but the display. Administrators see numbers, people and areas on their pages – they cannot open vaults either.

## FAQ / troubleshooting

**Someone does not see Drive.**
Switch them on on the page “People”. If the licence is full, only after booking another seat.

**A device is “stopped”.**
The ransomware protection saw unusually many changes. In the red banner choose “Undo” or, if it was you, release it.

**The overview warns that Drive files are not backed up.**
GateControl's backup does not hold the files. Set up a backup of your own or use a storage target with its own backup.

**“Edit in the browser” is missing.**
No office server address is entered in the settings.

**A vault does not open on a new device.**
Request access and grant it on a device already approved – or open it with the recovery key.

**A video from a vault does not play in the browser.**
The portal tab may not play videos from memory, and a decrypted copy on the disk would no longer be protected. Watch the video in the Android or Windows app or download it on purpose.

**A vault folder shows “Only on Pixel 8” and does not open.**
The folder lies only on that device (see “Where does a vault folder lie?”). Open it there, or bring it back there with “Save on the server again”. Uploading into it works nowhere else; an older app then says “This folder lies only on …”.

**“Only on this device” is missing in the app.**
An administrator has to switch it on under **Settings › Plugins › Drive**. It works only in vaults “Only me” and needs an up-to-date app.

**Files are “held back by the virus scan”.**
GateControl's virus scan checks new files; Drive does not open or share blocked files. The picture and video view then only shows the reason. A file marked as malware shows only after “Show anyway”.

**A video does not play in the browser.**
Browsers cannot play some videos, often MKV or HEVC (H.265, e.g. from newer iPhones). Drive says so and offers “Download”. Most of them play in the GateControl apps. If you only hear the sound, the browser cannot decode the picture.

**Videos from the phone are missing in Drive.**
In the Android app under **Drive › Photo backup**, check that “Videos too” is on. If it says “GateControl may not see your videos yet”, tap **“Allow access”** and choose **“Allow all”** for “Photos and videos”. The app then catches up on the videos that are not in Drive yet. **“Skipped”** lists the files that did not go up, and why.

**“Full screen” is missing in the portal.**
Full screen in the portal needs GateControl 1.244.0. Older versions show the video in the Drive window.

**A day is missing from the memories.**
“Today X years ago” only shows days with more than 10 private photos (the day before and after count too). Photos in the work folder, in team folders and those still waiting under “Check” do not count – sort them as “Private” under **Photos › Check** and they do. Trips and places need photos with a location.

**At home the photos do not show up faster.**
The previews reach the gateway bit by bit (a few hundred per run, every 15 minutes). Check at the gateway under **Gateways › Home cache** that it is “on” and that “Photos” or “Drive” are switched on. Previews from the home network need GateControl 1.249.0 and a current app.

## New in 1.38.2

- **Browser removed from a vault:** if the page is still open, it says so and closes the vault.
- Small improvements to the lock of the vaults.

## New in 1.38.1

- **A lock also closes the windows of the vaults**, and what you typed there is gone. Open the vault again and start over.

## New in 1.38.0

- **Content in vaults that is not confirmed:** when the portal cannot confirm a name or a file with the key of the vault, it says “Not
  confirmed”. Open “Look at it”, check the content and then choose “Repair” or “Delete permanently”. Afterwards change any passwords in
  it. Older backups still hold the version of before.
- **New recovery key:** in the open vault with the menu **⋯**. If a key is damaged in this browser, “Fix” helps.

## New in 1.37.9

- If a vault is locked in the portal while it is just opening, it stays closed. If the browser lacks an older key, the page tells you to
  use another device.

## New in 1.37.8

- If you lock a vault in the portal while something is still being uploaded or approved, it is finished correctly or not sent at
  all.

## New in 1.37.7

- **New key for a vault:** Before you create it in the portal, you compare the numbers of the other devices and enter the recovery key once. If you no longer have it, the page creates a new one.

## New in 1.37.6

- **New key for a vault:** When you create it in the portal, the apps see that it comes from one of your devices and do not ask. You do not have to do anything.

## New in 1.37.5

- **After a backup was put in:** Drive now tells the apps on phones as well. They will use this with one of their next versions. There is nothing to do.

## New in 1.37.4

- **After a backup was put in:** Drive now tells devices when they were ahead of the backup. The apps will use this with one of their next versions. There is nothing to do.

## New in 1.37.3

- **Ending links more reliably:** if GateControl could not end a link right away when something was renamed, moved or deleted, Drive keeps trying in the background. Until then the list still shows the link as active.

## New in 1.37.2

- **Deleting for good also ends the links:** this now also holds when a file is deleted directly on the NAS or a team folder is removed. Your list of links still shows them as “ended”.
- **Check at the first start:** Drive checks older links once. If it ends any, administrators get a notification with the number. Whoever made the link can make a new one.

## New in 1.37.1

- **Storage target gone:** If the NAS no longer exists, the administrator removes it in GateControl under **Settings › Plugins › Storage**. Drive then goes on with the files that are still on the server. Of a lost file the newest older version stays, if it is still there.
- **Uploading lost files again:** While the storage target is retired, Drive takes the same file at the same place again instead of saying “already there”. Links, versions and albums stay.

## New in 1.37.0

- **Deleting files in a vault – for good:** What you delete in a vault no longer goes into the trash; it is gone at once and for good – with every version. Vault files still in the trash Drive deletes for good on start. See “Deleting files in a vault”.
- **Deleting a vault without the recovery key:** Whoever has an approved device of their own for the vault now deletes it from any device or browser with “DELETE”. Managers and – for family vaults – parents may too, while devices are still approved. See “Deleting a vault” (with the security trade-off).
- **Portal:** In a vault the menu item reads “Delete for good” (the menu ⋯ of files in a vault opens again).

## New in 1.36.0

- **Family vault without an approved device:** The family's parents may now delete it – after typing “DELETE”, without the recovery key. Children and other family members still need the recovery key. See “Deleting a vault”.
- **Apps:** The Android and the Windows app offer this way with their menu item “Delete vault” without a change of their own.

## New in 1.35.0

- **Delete a vault:** In the portal inside the vault with **⋯ › “Delete vault …”** or with a right click in the list “Vaults”. The vault is deleted at once and for good – with everything in it, every version and every key, without a trash. You type its name to confirm. See “Deleting a vault”.
- **Shared vaults:** The other people with an approved device get the notification “Vault was deleted”.
- **Apps:** the Android and the Windows app get the menu item with their next update.

## New in 1.34.0

- **Family albums on the TV without signing in:** the TV without signing in shows a family album only once someone of the family shares it on purpose — in the portal, in the album, with "Show on the TV without signing in". Every family member can take the share back with "Take off the TV without signing in". If the person who shared it no longer belongs to the family, the album leaves the TV.

## New in 1.33.0

- **Photo frame on the TV without signing in:** from GateControl 1.329.0 the TV belongs to nobody. Its photo frame only shows photos someone picked in the app with "Share for photo frame". Take a photo out there and it leaves the TV as well. The TV never sees your other files.

## New in 1.32.0

- **Vault: “Only on this device”** – a folder of a vault “Only me” can be taken off the server and then lies on one of your devices only (with the next update of the Android app; the PC only shows such folders at first). The server keeps a placeholder only. For 24 hours it can be undone, all your devices get a notification. See “Where does a vault folder lie?”.
- **Explained more clearly:** “Keep this folder offline” is only an **extra** copy on the phone – the folder stays on the server. “Only on this device” is the opposite: the only copy lies on the device.
- **For administrators:** the new setting “Vault: Only on this device” is off at first. Switch it on only once the Android and Windows apps of everyone are up to date – older apps show such a folder empty.
- **In the portal** such a folder shows greyed with “Only on ‹device›”; a click explains it.

## New in 1.31.0

- **“Share for the photo frame”:** in the apps pick several photos in the photos tab and share them for the photo frame – or take them out again with “Remove from the photo frame” (with the next update of the apps). The first time, Drive makes your album **“Photo frame”** for it; in the portal you see and change it like every album.
- **Photo frame on the GateControl TV:** the TV shows only photos shared on purpose – your own shared ones and the family albums a parent put on the photo frame. Other people's private photos never show there. Seconds per picture and the order are set by the administrator as before under Settings › Plugins › Drive; “Photo frame” off also switches it off on the TV.
- **Pictures only:** no videos, nothing from a vault, nothing from the children's folders, nothing the virus scan holds back. Children do not share photos.
- **Work photos:** a photo from your work folder that you share yourself shows on the photo frame – you chose it on purpose. In other albums it stays out as before.
- **Wall tablets** show every photo frame album as before – now including the shared photos.

## New in 1.30.1

- **“Clean up” in the Android app stops asking again:** The photo list now tells the app which content a photo is. A photo you already sorted as a work or a private photo while cleaning up is recognised again – also after it was moved, renamed or uploaded once more – and is not suggested again (with the next update of the Android app).
- **Nothing else changes for you:** The portal looks and works as before.

## New in 1.30.0

- **Who reminds of deadlines?** New in the plugin’s settings (Settings › Plugins › Drive): **“Deadlines are reminded by”** with “Drive” or “Notes & Tasks”. The default is “Drive” – nothing changes unless you choose.
- **With “Notes & Tasks”** (version 1.7.0 or later) the reminder comes from there: as a task with **“Done”**, **“Later”** and **“Open file”**, also as an alarm on the phone and in “Left open yesterday” in the morning. Drive sends no notification of its own for it – you get every reminder only once.
- **The deadline stays with the file:** it is still found, shown and set here. You choose “Remind” and “Remove reminder” at the deadline as before; the reminder then says “through Notes & Tasks”.
- **Done counts everywhere:** tick the deadline off here or there, and it is done on both sides.
- **Back at any time:** set “Drive” again and Drive reminds itself as before. When “Notes & Tasks” is missing, older or not reachable just then, Drive reminds itself as well; the reason is shown below the settings.
- **Vault:** files in a vault have no deadlines and no reminders; their name appears in no notification.
- With the update GateControl asks once for a new service of “Notes & Tasks” that Drive calls for it.

## New in 1.29.1

- **Faster on slow disks:** the photo pages, the overview and the deadlines read far less from the disk – above all with a great many photos and when you use a work folder or the camera folder.
- **Fewer writes in the background:** Drive writes its internal notes only when something changed and puts the entries for the home cache together. This eases servers whose disk is slow to write (fewer warnings “slow plugin database statements” in the log).
- **Nothing changes for you:** looks and handling stay the same. The update sets itself up when installed; even with a large photo collection this takes only a moment.

## New in 1.29.0

- **Viewing office files in a vault:** in the portal a click on a Word, Excel, PowerPoint or OpenDocument file (docx, xlsx, pptx, odt, ods, odp) in a vault now opens a reading view – text, headings, lists and tables; the sheets of a workbook as tabs, presentations slide by slide. The file is decrypted and read in the browser tab only; the server still sees nothing of it.
- **Read only, without the layout:** fonts, colours, pictures and charts are not shown; formulas appear with the value saved last. To edit a file, download it on purpose.
- **Safe with files from others too:** macros, embedded objects and links are not run, nothing is loaded. A file that is not built like an office file is not shown.
- **Not included:** the old formats doc, xls and ppt, RTF, Pages / Numbers / Keynote and password-protected files – they get a clear note with “Download”. The Android and the Windows app do not show office files of a vault yet.

## New in 1.28.3

- **Handbook: Windows app and vault:** the section “Putting files into a vault” now says from which version the Windows app (GateControl Pro) moves files into a vault: from 1.81.3. It then deletes the original on the PC for good (not via the recycle bin). If the original is open, read-only or changed during the upload, it stays and the app tells you so. Nothing changes on the server.

## New in 1.28.2

- **Vault: a note about the original (portal):** when you upload files into a vault in the portal, the original stays on your computer – a browser cannot delete it (the Android app moves files into the vault and deletes the original). The portal now says so clearly: in the vault above the file list, under “New” › “Upload files”, while you drag files in and after the upload with “… files are now in the vault. Please delete the originals on your device now.” See “Putting files into a vault”.

## New in 1.28.1

- **Less writing during the nightly virus scan:** Drive saves the results of the re-check together and only when something changed. On a slow disk there are no more warnings “scan state failed ERR_BUSY”; when the database is busy for a moment, Drive saves them later by itself.

## New in 1.28.0

- **Memories on the overview every day:** when there is no “Heute vor X Jahren” today (that needs more than 10 private photos on this day), the tile “Erinnerungen” now shows other collections of the page “Erinnerungen” – a trip, “Mit Noah”, “Diesen Monat vor X Jahren” or a year in review, for example. A tap opens the photos, “Alle” the page. Before, the tile was missing on those days.

## New in 1.27.1

- **Less writing** for the home cache. On a slow disk (a NAS with hard disks) GateControl stays more responsive.

## New in 1.27.0

- **Ticking off deadlines:** “Done” on the page “Deadlines” – for everyone who sees the file; no reminder comes after that.
- **Deadlines in “Notes & Tasks”:** with the plugin “Notes & Tasks” your deadlines show there (team folders under “Work”) and can be ticked off there. Without that plugin nothing changes.

## New in 1.26.1

- **Vault files offline (Android app):** Files, folders or the whole vault can be kept offline on the phone – encrypted only; a file opens after unlocking, in memory, also without a connection (see “Viewing files in a vault”). Nothing changes on the server.

## New in 1.26.0

- **Page “Memories”:** “All” at the memories of the overview now opens a page of its own with “Today X years ago” (every year, not only four), “Trips”, “With Noah” (your people), “This month X years ago”, “Year in review” and “Places” – each with a cover and a count. Tap one to see its photos.
- **Private photos only:** memories show no photos from the work folder, none still waiting under “Check” and none from team folders – whatever the old setting “Never show work photos in memories and on the photo frame” said. It is now called “Never show work photos on the photo frame” and is only for the photo frame.
- **Only from more than 10 photos:** “Today X years ago” shows – in the overview and on the page – only when more than 10 private photos were taken that day (± 1 day).
- Older apps open “Photos” with “All” as before.

## New in 1.25.0

- **Only photos or only videos:** in “Photos” choose “All · Photos · Videos”. Videos show their length.
- **Searching videos:** the search has the same filter; “Videos” without a search word shows the newest videos.
- **Backing up older videos (Android):** switching on “Videos too” can now also back up the videos already on the phone. If “Videos too” was on already, the app catches up on its own with the videos not in Drive yet. The app lists skipped files with the reason.

## New in 1.24.1

- **PDFs and texts in the apps:** the Android and the Windows app now show PDFs, texts and Markdown of normal files themselves instead of handing them to another app at once (see “Viewing PDFs and texts”). Nothing changes on the server.

## New in 1.24.0

- **Previews in the home cache:** the home gateways now also keep the small pictures of the photo and file lists. At home the photos show up in the app at once, older ones too. The large previews of new photos are kept there as well. Needs GateControl 1.249.0.

## New in 1.23.0

- **Find scanned documents by their content:** scans that “Print & Scan” files as a searchable PDF (text recognition on the gateway) bring their text along – the search and “Ask” find them by what is written in them.

## New in 1.22.0

- **View vault files:** pictures, PDFs, texts and Markdown open in the portal with one click in a viewer of their own – decrypted only in the browser tab's memory. Videos play in the apps.
- In the viewer: zoom, “Lock vaults now” and “Download” (asks first, because the copy is not encrypted).

Before that in 1.21.0: pictures and videos large in “Files”, videos played right in the browser; in 1.20.1 this manual in the tab “Manual”.
