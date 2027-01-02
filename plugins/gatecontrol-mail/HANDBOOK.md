<!-- version: 1.26.2 -->
# Mail

## What the plugin does

- **All mail accounts in one place:** GMX, WEB.DE, T-Online, Gmail, Outlook.com, Microsoft 365 or any other IMAP account – in the GateControl app and the portal tab “Mail”.
- **One shared inbox** (“All inboxes”), split into **Relevant** and **Other**. Push for new mail.
- **Protection against tracking pixels:** pictures from the internet only load after “Load pictures” or “Always from this sender”.
- **Sending** with “Undo” (10 seconds) and “Send later”.
- **Attachments in Drive:** save them there and attach files from Drive.
- **AI** through GateControl's AI provider: “In short”, to-dos and reply suggestions.
- **Calendars:** own GateControl calendars, the accounts' calendars (Microsoft 365, CalDAV such as GMX or WEB.DE, Gmail read only), invitations, reminders; events from Family and Everyday and birthdays shown alongside.
- **“Tasks” calendar** (since 1.15.0, with Notes & Tasks 1.3.0 or newer): tasks with a date and a time are a 30-minute event in a calendar of their own, “Tasks” – without an event reminder, because the task itself reminds. Changes are made in Notes & Tasks; a task that is done stays as “✓ …”. The calendar is always a GateControl calendar, even if you have a Microsoft or CalDAV account. You can hide it like any calendar; switch it off in Notes & Tasks › Settings.
- **Contacts:** an address book with the accounts' contacts, groups and duplicate merging.
- **Free/busy, shared calendars and resources** (since 1.9.0): plan meetings with others, share calendars, book rooms, vehicles and devices.

## Requirements

- GateControl **1.219.0** or later (the tab “Resources” and booking requests by e-mail from 1.225.0, sender name and signature suggested from the profile from 1.280.0).
- A **licence** with seats for people (family or business).
- For attachments in Drive: the Drive plugin 1.15.0 or later. For the AI: an AI provider in GateControl.
- For Outlook.com and Microsoft 365: the Microsoft sign-in (the publisher's registration is preset).

## Setting up

### As an administrator

Under **Settings › Plugins › Mail › Settings**:

1. **Who may use Mail:** everybody or selected people and groups. Every allowed person gets a licence seat the first time they open Mail, while there is room. The card **“People and licence”** shows “x of y people” and every person's seat.
2. **Accounts per person** (1–20), **retention** (1/3/6/12/24 months or all), **attachments** (load on demand or always up to 10 MB) and **storage per person** (1–100 GB).
3. Switch the **AI** (the “In short” bar, sorting, filing to Drive), **calendars** and **contacts** on or off.
4. **Microsoft:** the preset registration or an own client ID. If your company blocks user consent, the Microsoft admin opens the consent link on this page.
5. **Storage places** (optional): where attachments are kept is chosen under **Settings › Plugins › Mail › Overview › Storage places** – this server or a storage target (NAS, S3, OneDrive, Google Drive).
6. **Resources** (optional): tab **“Resources”** – rooms, vehicles, devices with name, kind, location, seats, who may book, automatic answer or approval, and rules.

Administrators only see numbers – never other people's mail, events or contacts.

### As a person: add an account

In the portal tab **“Mail”** (or the app) › settings › **“Add account”** and pick the provider:

- **GMX / WEB.DE:** first allow IMAP access in the webmail under Settings › POP3/IMAP, then email and password.
- **T-Online:** the e-mail password from the Telekom customer centre, not the password of your Telekom login.
- **Gmail:** an **app password** – turn on 2-step verification, then create one under myaccount.google.com › Security › App passwords.
- **Outlook.com / Microsoft 365:** sign in at Microsoft. In the portal Mail shows a code you enter on Microsoft's page. GateControl never sees your password.
- **Other account (IMAP):** your provider's servers and credentials.

Mail suggests the sender name and the signature from your profile (“My profile”: first and last name). You can change or clear both before you connect.

Credentials are stored encrypted. The first sync fetches the newest mail first.

## Using it

### Reading and writing mail

- **Several mails at once:** in the app press and hold a mail, in the portal click the box in front of it (Shift-click picks a range). Archive, delete, move, copy, read/unread, flag and spam then apply to all selected ones. **“Select all N”** takes every mail of the folder, including the ones not loaded yet (up to 2000). Afterwards **“Undo”** in the note at the bottom brings everything back – for two minutes.
- **Move and copy** into a folder of the same account; folders used last are on top. Copying into folders of other accounts comes later.
- **Delete:** the mails go to the trash. With **“Ask before deleting”** (settings) Mail asks first, otherwise there is “Undo”. In the trash they are deleted for good – Mail always asks then. If an account has no trash, Mail deletes nothing and says so.
- **Swipe / quick actions:** in the settings one of seven actions per direction: archive, delete, read/unread, flag, move, to spam or nothing. It applies to all your devices; older apps show the three new actions as “nothing”.
- **Relevant / Other:** newsletters and automatic mail usually go to “Other”, mail from people you write to goes to “Relevant”. When you move a sender, Mail remembers it.
- **Conversations and filters:** with “With attachment” (or in Relevant/Other) a conversation shows with its newest mail that matches the filter.
- **Searching:** Results appear while you type (from two characters on). The words may come in any order and the last one need not be finished; ä/ae/a and ß/ss are the same. "In quotes" keeps a piece of text together. Shortly after the last letter (or with Enter) results from the texts of the mails and older mail from the provider are added below. The provider is asked for three words at most, the longest ones; another word may be missing there. Esc brings back the list from before.
- **Reading:** pictures only after “Load pictures”. Attachments with **“Save in Drive”** (with a folder suggestion) or “Save all in Drive”.
- **Writing:** “Send” goes out after 10 seconds – until then “Undo”. “Send later” schedules the mail. When the server is unreachable, Mail tries three times; then the notification “A mail could not be sent” follows.
- **AI:** “In short” summarises, to-dos lists tasks, plus reply suggestions. Tap a to-do › **“Done”** ticks it off (struck through), “Open again” undoes it.
- **“Notes & Tasks”** (when installed): to-dos are suggestions only – **“Take over as a task”** (tap the to-do) adds one there; your flagged mails always show there. Both appear in “My day” and among the tasks – mails of business accounts under “Work”. Ticking one off there marks the to-do done in Mail or removes the mail's flag; tapping it opens the mail.

### Calendars and contacts

- **Calendar:** day, week, month, list; create, change, delete events; answer invitations (the card in the mail). Reminders arrive as push.
- **Free/busy:** in an event Mail shows per person and resource free or busy – never titles – and **suggestions when everyone can** within your working hours.
- **Working hours:** in the portal under Calendar › Calendar settings, in the apps under Mail › Settings › Calendar – the working days and “From”/“To” (default Mon–Fri 8–18). Suggestions only come from this time.
- **Sharing:** in an own calendar's menu “Share” with people or groups – free/busy, read or edit. What is shared with you is under “Shared with me”. When a calendar is shared with you at “Edit”, you can also create new events in it (without attendees).
- **Book a resource** in the calendar or “Add resource” in an event. With approval a request goes to the approvers; they see it under “Requests”.
- **Events in “Notes & Tasks”** (1.18.0 or newer, with Notes & Tasks 1.9.0 or newer): the quick entry there creates real events in your calendar, and your events of the next 30 days show on its overview. See “New in 1.18.0”.
- **Contacts:** search, groups, merging duplicates, vCard import and export, “Save as contact” from a mail.

### Notifications

New mail, mail not sent, event reminder, invitation, shared calendar, booking request, approval or refusal of a booking. Everyone switches topics off in GateControl's notification settings.

From GateControl 1.225.0, booking requests and the approvals or refusals also come by e-mail to the address of your GateControl account. Switch that off per topic with **“Also by e-mail”**: in the portal under Notifications and in the apps under Settings › Notifications.

## Permissions

- Only people the administrator allows and who have a licence seat use Mail. Without a seat the portal says “Mail is not switched on for you yet”.
- Everyone only sees their own accounts, mail, calendars and contacts – and what others share with them.
- Private events are “busy” at every sharing level. Everyone can switch free/busy off in their Mail settings.
- Resources can only be booked by the people and groups the administrator enters.

## FAQ / troubleshooting

**GMX or WEB.DE refuses the sign-in.**
Allow IMAP access in the webmail under Settings › POP3/IMAP.

**Gmail refuses the password.**
Gmail needs an app password instead of your normal password.

**“The Microsoft sign-in is not set up yet”.**
The administrator sets it up under Settings › Plugins › Mail › Settings.

**My Microsoft account lacks the rights for calendars and contacts.**
Sign in at Microsoft once more. If your company only allows that to the Microsoft admin, pass on the consent link.

**“Notes & Tasks” says “Microsoft still needs your consent”.**
Tap “Consent at Microsoft” there under “Move over › Microsoft To Do” and enter the code. If your company blocks consent by users, the Microsoft administrator grants `Tasks.ReadWrite` through the consent link.

**An attachment cannot be opened right now.**
When attachments live on a storage target that is unreachable, Mail tries again later.

**Free/busy shows “unknown”.**
The person switched free/busy off or is not in GateControl. Colleagues in Microsoft 365 appear through your Microsoft account.

## New in 1.26.2

- **A draft on two devices:** Mail asks which text counts also when the connection is poor.
- **Discard:** A mail that is in the outbox already is not deleted. You can stop it there with “Edit”.

## New in 1.26.1

- **An empty draft stays** if you have gone on writing in it on another device meanwhile. You find it under “Drafts”.

## New in 1.26.0

- **Drafts in the web interface:** What you write in a new mail is saved as a draft by itself shortly after, also when you close the window. Open it again under “Drafts” in the menu, with its attachments and sender.
- **It cannot be saved** (without a connection, for example): the window stays open and Mail keeps trying. “Discard” still lets you out.
- **Open on two devices:** If the draft was changed elsewhere, Mail shows you the other text and asks what stays. “Keep both” makes yours a draft of its own.
- **Deleting:** with the bin in the list or “Discard”, both ask first. A deleted draft cannot be brought back.

## New in 1.25.2

- **These work again in the web interface:** removing an account, deleting a calendar, contact or group, unlinking a contact and undoing a merge. Mail asks first in a window of its own.
- **Attachment from Drive:** the new mail stays open. For files over 20 MB you choose “As a copy” or “As a link”.

## New in 1.25.1

- **Empty entries go away:** some folders had entries without a sender and a subject. After the update Mail reads these mails again once, in the background. If a mail is no longer on the mail server, its entry goes. There is nothing for you to do.

## New in 1.25.0

- **AI search in the browser:** “With AI” and “Answer from the results” are now in the portal too, on a computer and on a phone.
- **“With AI”:** Write a sentence into the search field and press “With AI” or Ctrl+Enter. The filters stand below it. Tap one to change it, ✕ to remove it.
- **“Answer from the results”:** The button is above the results. You see first which mails go to whom. Only “Send mails and ask” sends them.
- **Proof for every sentence:** The quote stands below it with name, mail address and date. A click opens the mail. The AI can be wrong, so check what matters.
- **Fewer traces:** What you search for in the browser no longer stands in the server's access log.
- **What it costs (for administrators):** Under Settings › Plugins › Mail › “AI” both switches say what the last sentences and questions cost. GateControl works the amounts out. Where it does not know the price of the model, it assumes a deliberately high one. Before the first question there is no number, because the price depends on the AI model and on how long the mails are. An AI at home costs nothing per question.

## New in 1.24.1

- **Folders no longer get stuck:** when more than 500 mails in a folder changed at once, for example in the trash after deleting very many mails, Mail stopped syncing it with some providers. Mail now catches up by itself.
- **Slow providers:** Mail moves and deletes in smaller groups and waits longer for the answer.
- **If the provider refuses a move,** for instance because the mailbox is full, the mails stay in the list and Mail says so.

## New in 1.24.0

- **“Answer from the results”:** Ask a question about the mails found, for example “When does my contract end?”. The AI answers and names the mail and the place in it for every statement. The apps show the button after their next update, the portal from version 1.25.0.
- **You decide what goes out:** Before anything is sent you see which mails go to whom and can untick them. Five at most, advertising is unticked already. The sender's name, subject, date and text go along. Recipients and attachments stay here.
- **If the AI runs in your home**, nothing leaves it, and the app says so.
- **No answer without proof:** Every sentence needs a word-for-word quote from the mail it names, or it is left out. Links, phone and account numbers are removed, you find them in the mail itself. The AI can still be wrong, so check what matters.
- **Limits:** ten questions per person and hour, and the monthly limit. Mails of accounts excluded from AI cannot be chosen.
- **For administrators:** The switch “Answer from the results” of its own is under Settings › Plugins › Mail › “AI”. If the summaries or “AI in the search” were off before the update, it starts off.

## New in 1.23.0

- **Very many mails at once:** deleting, moving, archiving, spam, read and flag now also work with thousands of mails and with slow providers. In the browser you see how far it is (“120 of 600 mails done”).
- **If something does not work,** those mails stay in the list and selected. “Undo” is for everything that was moved, also while the job still runs.
- **Microsoft accounts** are much faster with this.

## New in 1.22.0

- **Search “With AI”:** Describe in one sentence what you are looking for, for example “bill from the electricity company in summer with attachment”. The AI turns it into search filters you can change or remove. The apps show the button after their next update, the portal from version 1.25.0.
- **Only the sentence goes to the AI**, with today's date and the language. No mail, no address, no account name. It is asked only when you press the button.
- **If nothing is found from the guessed sender**, the app searches on without it and says so.
- **For administrators:** The switch “AI in the search” is under Settings › Plugins › Mail › “AI”. It is on, unless the summaries and the sorting with AI were both off before the update. The monthly limit and accounts excluded from AI apply as well. A person can ask 20 sentences an hour at most.

## New in 1.21.1

- **Account without a clear trash:** in the browser, deleting now says what to do.

## New in 1.21.0

- **Search while typing:** In the portal the results appear while you write, without Enter. The apps can do this after their next update.
- **Quick first, then thorough:** The search starts with subject, sender, recipients and snippet. Once you pause, the texts of the mails follow and then older mail at the provider. Those results have headings of their own, so nothing moves.
- **Several words** all have to occur, but not side by side. Umlauts do not matter: “muller” finds “Müller”. The place found is highlighted.
- **Tip for administrators:** With the full-text search on (Settings › Plugins › Mail › “Search”) the texts of the mails are included from the start.

## New in 1.20.5

- **Copy in “Sent”:** the folder used so far stays the one, also when it lies further down or two would fit. If an account has none, Mail tells you after sending that the copy is missing.
- **Trash not clear:** Mail names the folders it could be.

## New in 1.20.4

- **Deleting reliably puts mail in the trash**, also many at once and with whole conversations. Only what you pick in the trash is deleted for good. Older apps leave mail in the trash: update the app then, or open Mail in the browser.
- **An account without a trash:** Mail then deletes nothing and tells you. Create a folder “Trash” on the top level at your provider and Mail finds it the next time you delete. The same goes for two equally good folders, such as “Trash” and “Papierkorb”: Mail then picks neither.
- **“Undo” after copying** only removes what is certainly the copy.

## New in 1.20.3

- **Check in the background:** where several people use Mail, it slowly compares stored texts with the mail server once and loads again what does not match. You can go on working as usual. Nothing changes in your mailbox.

## New in 1.20.2

- **Tidied up:** after the update Mail tidies up once in the background. For some mails the text, the attachments or the AI summary are loaded again the next time you open them, which may take a moment. Nothing changes in your mailbox.

## New in 1.20.1

- **Mail says when an attachment is missing:** if you forward a mail and the original is deleted before yours is sent, your mail does not go out without the attachment. You get a notification with the name of the attachment, and the draft stays. Remove the attachment or add it again, then send once more.

## New in 1.20.0

- **Unread mail easier to spot:** in the portal tab "Mail" an unread mail now has a green dot in front of the row, a light green tint, the sender in bold, the subject semibold and the time in green. Read mail is quieter in grey. The small dot on the picture still shows the account's colour. An open or ticked mail has a stronger tint and a frame. Screen readers announce "Unread".

## New in 1.19.2

- **No more signing in again and again:** When your mail provider refuses the sign-in once (maintenance, too many connections, a short outage), Mail tries again after 10 minutes instead of asking for the password at once. Only when the sign-in fails again does Mail show “sign-in refused” – and it keeps trying by itself (after 15 minutes, after 1 hour, then every 6 hours). Once it works, Mail goes on without a new password. A send that was refused no longer changes the fetching of your mailbox.

## New in 1.19.1

- **Tasks from advertising cleaned up:** tasks made automatically before 1.19.0 from advertising mails or newsletters (deadlines of discounts or coupons, for example) leave „Notizen & Aufgaben“ once on the update. What you took over yourself with „Als Aufgabe übernehmen“ and automatic ones from other mails stay.

## New in 1.19.0

- **No more tasks from mail without asking:** Until now everything the AI found as a to-do in an opened mail went to “Notes & Tasks” on its own – deadlines from advertising too. Now a to-do stays a suggestion in the mail. Tap it › **“Take over as a task”** adds it, “Remove from the tasks” takes it out again.
- **Advertising and newsletters:** mails with an unsubscribe link (List-Unsubscribe), mailing-list mail, mails the AI or you sorted into “Other” and mails with typical discount, coupon or sale subjects get no to-do suggestions any more. Single discount or coupon to-dos are left out of other mails too.
- **What was added before stays:** tasks made automatically from mails before the update do not disappear on their own. Tick them off there or use “Remove from the tasks” in the mail; after 30 days they go as before.
- For administrators: no new consent, no new setting.

## New in 1.18.0

- **Events from “Notes & Tasks”:** Its quick entry now has the kind “Event” (Notes & Tasks 1.9.0 or newer). Such an event goes straight into your calendar here – your default calendar or the one you choose. With a place, with your calendar’s reminder (or a chosen one), all day or with a time, also as a series.
- **Your events on the task overview:** Mail reports the events of the next 30 days to “Notes & Tasks”. They show there under “Today’s events”, “Coming up” and “Planned”. Which calendars show up is set in “Notes & Tasks” (Settings › “Events from the calendar”). Subscribed calendars and the “Tasks” calendar start switched off there.
- **What is not reported:** invitations you have not answered or have declined, cancelled events, and from shared calendars everything you only see as “Busy”.
- **Straight to the event:** Tapping an event in “Notes & Tasks” in the portal opens the calendar here with that event.
- **“More details …”:** In the quick entry of “Notes & Tasks” in the portal, this button opens the “New event” form here – already filled in with title, day, time, place, calendar, reminder and repeat. You save it here, with everything the form offers (attendees, description …).
- For administrators: the update of Mail needs no new consent. The update of “Notes & Tasks” to 1.9.0 asks once for the permission “List the calendars in Mail”.

## New in 1.17.3

- **“Save to Drive” for unusual attachments:** Attachments with an unusual or missing file type – forwarded mails (.eml), HTML pages or files without a type, for example – now open and save to Drive in Microsoft accounts; Mail then takes the type from the file ending or keeps the file as a download. Before, this ended in “Something went wrong”.
- **A clear message instead of an error:** When GateControl or Drive still does not take a file of this kind, Mail now says so (“GateControl cannot take this kind of file”) instead of “Something went wrong” or “Drive cannot be reached”.

## New in 1.17.2

- **Older mail in the right order:** When you scroll past the retention, Mail now fetches the older mails from the server by their date. Before, they came in the order they had landed in the folder – in imported or moved folders newer mails slipped above the place you had already reached and never showed (or the list jumped).
- **The end of the list stays the end:** Once Mail has fetched all older mails of a folder, it now remembers that beyond the next sync too. Before, the list asked the server again at its end every time and showed “Load more” although nothing came. When Mail clears away old unread mail again, the list fetches it again as you scroll on.

## New in 1.17.1

- **“With attachment” shows every conversation:** If the attachment is only in an older mail that lies on the server beyond the retention, the conversation now shows too. When you scroll on, Mail fetches older mail from the server until the page is full; “Load more” only stops when the server has no older mail.
- **Faster with “With attachment”:** The list reads only the mails with an attachment, no longer every mail of the folder.
- **Contacts:** The sync no longer rewrites contacts that did not change. Your apps get no notice for them any more – less work for the server and the phone.
- **Virus scan:** Many results at once (for example after the nightly re-check) are written together; results that stay the same are not written at all.

## New in 1.17.0

- **Sender name and signature from your profile:** With GateControl 1.280.0 you have a profile of your own (“My profile” in the portal and the app). When you add an account, your first and last name from there are already filled in as sender name and signature. You can change or clear both.
- **Editing an account:** If the sender name differs from your profile or the signature is empty, the account dialog offers “Use it”. Nothing is saved until you press “Save”.
- **Only a suggestion:** If you change your name in the profile later, the sender name and signature of your accounts stay as they are. They still belong to each account.
- Without names in the profile or on an older GateControl, Mail suggests your display name as before. On the update GateControl asks once for the new permission “User profile” (reads first and last name).

## New in 1.16.0

- **Your address book in the Messenger:** With the Messenger (1.18.0 or newer) linked to WhatsApp, “New chat” shows your contacts with a phone number in the section “From your address book”. The Messenger reads only your own contacts, only names and phone numbers, and changes nothing.
- **Mobile first:** With several numbers, mobile numbers come first, then work and home; landlines are greyed out at the bottom.
- With contacts switched off in Mail, or without a place in Mail, the section is missing in the Messenger.

## New in 1.15.1

- **Faster search with full-text search switched on:** the search no longer also looks at each mail that is already in the search index. That saves many disk reads with every search – most with large mailboxes and slow disks. The results are the same.
- With full-text search switched off, nothing changes.

## New in 1.15.0

- **“Tasks” calendar:** With Notes & Tasks (1.3.0 or newer) installed, every task with a date and a time is a 30-minute event in a calendar of its own, “Tasks” – for the person the task belongs to. You see tasks next to your appointments.
- **No double message:** The event has no reminder of its own. The task reminds, with the buttons “Done” and “Later”.
- **Change it in Notes & Tasks:** title, time, moving, completing and deleting follow in the calendar. A task that is done stays as “✓ …” and frees its time; a deleted one disappears. What you change on the event in the calendar is overwritten by the task's next change.
- **Always a GateControl calendar:** also with a Microsoft 365 or CalDAV account. Everyone has it, it does not depend on a provider being reachable, and no provider adds a reminder of its own to the event.
- **Switching off:** for everyone in the plugin settings of Notes & Tasks (“Add tasks with a time to the calendar”), for yourself in Notes & Tasks › Settings. The events are then removed again.

## New in 1.14.0

- **Full-text search as an option:** under Settings › Plugins › Mail there is a new card “Search” with the switch **“Full-text search”**. It is off until an administrator switches it on – so nothing changes right after the update.
- **Switched on**, Mail keeps a search index of the subject, sender, recipients and text of every mail. The search then no longer reads every mail for each request and gets much faster. It finds what it found before, also in the middle of a word (“bill” finds “phonebill”), and upper and lower case no longer matter for umlauts either.
- **Storage:** the index takes about as much storage as the texts of the mails themselves. Once switched on, Mail builds it in the background, newest mails first – with large mailboxes and slow disks this takes a while. The search still finds everything meanwhile. Beside the switch you see the state: off, being built (N mails to go), ready or being removed.
- **One or two characters:** only with the full-text search on, one or two characters are looked for in subject, sender, recipients and snippet, not in the whole text. From three characters on the text is searched too. With the full-text search off everything stays as before.
- **Switching it off** removes the index again, piece by piece in the background. Its room becomes free in the database and is used by new mail; the database file itself does not get smaller.

## New in 1.13.1

- **The background sync keeps its pace:** when a mail provider does not answer or is slow, the other accounts no longer wait for it. Every account gets its turn; large mailboxes are synced in portions and continued in the next run.
- **Clearer messages in the log:** when an account cannot be reached, the log says once which account it is and why – and when it is back.
- **Easier on slow disks:** when a folder has nothing new, Mail no longer writes to the disk.

## New in 1.13.0

- **Several mails at once:** select them (app: long press, portal: the box and Shift-click), “Select all N” for the whole folder, then archive, delete, move, copy, read/unread, flag or spam for all of them.
- **Copy** into another folder of the same account, and **move** now in the portal too.
- **“Undo”** after moving, copying, archiving, deleting and spam – for two minutes; deleted mail comes back from the trash into its folder.
- **Conversations:** an action on a conversation applies to all its mails in that folder – the row really goes.
- **Swiping with seven actions** (new: flag, move, to spam) and **“Ask before deleting”** in the settings.

## New in 1.12.1

- **Less writing when syncing Microsoft 365 calendars:** Mail only writes events and folders when something really changed. On a slow disk (a NAS with hard disks) GateControl stays more responsive.

## New in 1.12.0

- **Moving over from Microsoft To Do:** “Notes & Tasks” can take over your tasks from Microsoft To Do – through your Microsoft account in Mail. Microsoft asks once for your consent (a code at microsoft.com/devicelogin). “Notes & Tasks” only gets access to your tasks, never to your mail. Your mail goes on as usual meanwhile.
- An own Microsoft registration additionally needs the permission `Tasks.ReadWrite` (shown on the admin page).

## New in 1.11.0

- **Ticking off to-dos:** the AI's to-dos can be marked done.
- **“Notes & Tasks”:** with the plugin “Notes & Tasks” the to-dos and flagged mails show there and can be ticked off there. Without that plugin nothing changes.

## New in 1.10.1

- **Faster with large mailboxes:** Mail no longer reads every stored mail for the used storage and the background sync. The first start after the update prepares this once – with very many mails it takes up to a minute.
- **“With attachment”** in the conversation view now shows every conversation with an attachment, even when the last reply has none.

Last in 1.10.0: set your **working hours** in the portal (calendar settings). In 1.9.1: this manual in the tab “Manual” (GateControl ≥ 1.241.0). In 1.9.0: free/busy with meeting suggestions, shared GateControl calendars and bookable resources (rooms, vehicles, devices).
