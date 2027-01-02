<!-- version: 1.34.0 -->
# Family

## New in 1.34.0

- **DNS Protection:** children who are 18 or older according to Familie count as adults there. Nothing to set up.
- Needs GateControl 1.423.0 or later.

## New in 1.33.4

- **Places for rules:** when you delete a place and add a new one, no phone takes the new one for the old one any more, even before it knows about the change. There is nothing to set.

## New in 1.33.3

- **Very long packing lists:** many or very long packing lists held up the move from Family to “Notes & Tasks” and the sync after it. Now they go in parts. When the move breaks off, everything in Family stays as it is, and it starts again by itself later. This needs both plugins in their new version.

## New in 1.33.2

- **Pinboard and packing lists:** what somebody changed or deleted in “Notes & Tasks” right during a sync could be missing in Family until the next day. Now it comes with the next sync. There is nothing to set.

## New in 1.33.1

- **Shopping list:** what somebody ticked or wrote down right while the devices synced could be missing on the other devices. Now it comes with the next sync. There is nothing to set.

## New in 1.33.0

- **The rules' log:** some actions are only under way at first, e.g. “Lock” for the car. The log then says “under way” and later “done”, “failed” with the reason or “not confirmed”. This needs GateControl 1.391.0 and Vehicles 1.8.0.
- **No second notification:** if such an action fails later, the other plugin tells you itself, e.g. Vehicles tells the owners of the car.

## New in 1.32.0

- **A notification when a rule does not work:** if a step could not be carried out, e.g. “Lock”, the person who owns the rule gets a notification with the reason. Family reports the same reason again only after the rule worked in between, or after about a day. The exception: if locking a car or a door fails, a notification comes every time; it replaces the previous one. If only a condition was not met or there was nothing to do, nothing comes.
- **Switching it off:** topic “Rule did not work” in your notification settings. In quiet hours the notification comes without a sound.

## New in 1.31.0

- **The TV shows the family wall:** from GateControl 1.329.0 the TV belongs to nobody. Without signing in it shows dates, tasks and the shopping list like a wall tablet; ticking off and adding items works. Locating, SOS and the emergency card are not there.

## New in 1.30.0

- **My places:** a place reminder can use a place from “My profile › My places”. Point and radius come from the profile. When you move the place there, the reminder follows.
- **Rules with your own places:** for a rule “arrives” or “leaves”, the portal offers the places you share with the family in your profiles (“Visible to family” or “Everyone”) next to the family places. A place set to “Only me” does not appear.
- **Deleted or no longer shared:** the reminder or rule stays at the last point. The rule says “no longer shared”, and you can choose another place.
- The profile shows for each place how many reminders and rules use it.
- Needs GateControl 1.298.0 or newer.

## New in 1.29.0

- **Telegram under “Other messengers”:** when your server offers the Telegram bridge (Messenger plugin 1.24.0 or later), each child has a row **Telegram** with its own switch, off at first. Below it the switch **“Telegram channels”** – only once Telegram is allowed, and off at first: off means Telegram channels do not appear for the child.

## New in 1.28.0

- **Signal under “Other messengers”:** when your server offers the Signal bridge (Messenger plugin 1.23.0 or later), the card **“Other messengers”** shows a row **Signal** next to WhatsApp for each child – with its own switch, off at first. Taking it back ends the child's link at Signal. The services' age limits still apply; parents check them themselves.

## New in 1.27.0

- **“Who can see your picture?” from the profile:** With the new GateControl everybody chooses in their profile who sees their picture. Family follows it: members, presence and wishes show the picture as the person shows it to the family. With “Only me” the others see the initials in the person’s colour.
- **Wall tablet:** It shows only pictures shared with everyone on the server, otherwise the initials.
- On an older GateControl nothing changes.

## New in 1.26.0

- **The parents’ birthdays from the profile:** With GateControl 1.280.0 everybody has a profile of their own (“My profile” in the portal and the app) with their birthday. For **adults** (parents) the profile now leads: Family shows the birthday from there, in the dates, on the wall tablet and in the reminder on the day. On the admin page **“Members & locating”** it is shown only, marked “from the profile”.
- **Children stay with the parents:** A child’s birthday is still entered by the parents on “Members & locating”. It gives the age, and locating ends at 18.
- **Taken over once:** If Family has no birthday for a parent yet and the profile has one with the year, Family takes it over once – but only when the person shows it at least to the family. A birthday set to “Only me” does not appear for the others. If the person deletes it in the profile, the copy goes too. A value you entered yourself earlier stays while the profile is empty.
- **Without the year:** If somebody hides the year of birth, Family shows only day and month, no age.
- **“Download my data”** in the profile now also holds your part of Family: your role, your birthday as Family keeps it and your own emergency card (yours only; for the emergency contacts only label and note, no numbers).
- On the update GateControl asks once for the new permission “User profile” (reads the birthday). On an older GateControl nothing changes: you keep the birthdays on “Members & locating” as before.

## New in 1.25.0

- **New chats by number – a switch of its own per child:** In the card **“Other messengers”** each service has a second switch “New chats by number”. When it is on, the child may start a new WhatsApp chat with a phone number in the chat itself. **Off at first**; it only works while the service itself is allowed. Answers in existing chats are not affected.
- The switch comes with the Messenger plugin 1.16.0 or later on a GateControl server that can check numbers through the bridge. With an older Messenger it is missing – new chats by number then stay off for children.

## New in 1.24.0

- **Tasks and place reminders move – by a button:** With “Notes & Tasks” (1.6.0 or later) the family’s tasks and the place reminders can move there. The button is under **Settings › Plugins › Family › Functions**, in the card “Tasks and place reminders in “Notes & Tasks””. The card shows beforehand what moves and how much. **Nothing moves by itself**, not with an update either.
- **What comes along:** repeats, assignments, “in turns” with whose turn it is, “whoever is first” and the number of stars. A task for several people that each one ticks off for themselves becomes one task per person.
- **Stars stay here:** they are still counted and settled in the Family plugin – also when a task is ticked off in “Notes & Tasks”. The weekly goal, pocket money and wishes are unchanged.
- **The wall tablet, the cards in the chat and older apps** keep working as before and show the tasks from “Notes & Tasks”.
- **Reminders** come from “Notes & Tasks” after the move – nothing rings twice.
- **Place reminders** become tasks with a place there. Reminders that tell others (“… has arrived”) and those that are switched off stay here.
- **The way back:** “Bring back” in the same card gives everything back to the Family plugin – as of the last sync. What only exists in “Notes & Tasks” (sub tasks, notes, attachments) does not come along.
- When updating, GateControl asks once for the new services of “Notes & Tasks” that the Family plugin calls for this.

## New in 1.23.0

- **Other messengers – parents decide:** When your GateControl server offers bridges to other messengers (still a preview there, with the Messenger plugin 1.13.0 or later), parents see the card **“Other messengers”** in the portal tab “Family”. Per child and service (WhatsApp first) there is a switch: may the child link its own account with the chat in GateControl? Everything is off at first. The child links itself, in the chat under “Settings › Linked services”.
- **Taking it back unlinks:** When you lock a service again, the child’s link is ended; its account at the service stays. The services’ age limits still apply.
- When updating, GateControl asks once for the two new services of the Messenger that the Family plugin calls for this.

## New in 1.22.0

- **Places for “Notes & Tasks”:** With “Notes & Tasks” 1.5.0 or later a task can hang on a place. “Home” (the location from the settings) and the family's rule places can be chosen there – for members of the family only.
- **Sharing the watched places:** Android allows an app 100 watched places. The Family plugin tells “Notes & Tasks” how many places your phone already watches for place reminders and rule places – only the number, no place. The family's place reminders come first.
- The place reminders stay where they are; nothing changes for you here.

## What the plugin does

The family in the GateControl app (a tab of its own), in the portal (tab “Family”) and on a wall tablet. Everything stays on your server. Each function is switched on or off on its own:

- **Everyday:** shared shopping lists (usable offline, “I'm going shopping”), tasks with reminders (fixed, in turn or whoever is first), events and birthdays, pinboard and packing lists, meal plan.
- **On the way:** pick-ups & rides (“Who picks up Tim?”), place reminders on arriving or leaving.
- **Children & safety:** stars for children, locating children on request (the child sees every request, it ends at 18), “I've arrived” and SOS, emergency card.
- **Money:** pocket money (bookkeeping only), wish lists, household book.
- **Home:** presence through the app or the home Wi-Fi with smart home rules (only with consent), rules and reminders, **internet at home** (pause and “longer today” for children).
- **Working together:** the group “Family” in GateControl and in the Messenger, events from Everyday and School, quick actions of other plugins in rules.

## Requirements

- GateControl **1.216.0** or later (presence through the home network from 1.230.0, internet at home from 1.231.0, “pause the internet” in rules from 1.259.0, birthdays from the profile from 1.280.0).
- GateControl accounts for every family member.
- For presence through the home network and internet at home: a GateControl gateway with the network watch or DNS filter on which the phones are assigned to the people.
- For the family chat: the Messenger plugin. For switching in the smart home: the device's plugin (e.g. Smart Home, Door & Camera).

## Setting up

1. **Members:** admin page **“Members & locating”** – add GateControl accounts as **parent** or **child**, with birth date (required for children), colour, star goal and the way each child is located (*child confirms*, *automatic*, *off*). From GateControl 1.280.0 the parents’ birthday comes from their profile; the field is locked for parents then.
2. **Functions:** admin page **“Features”** – switch the functions you want on. “Preview as …” shows the app tab as a member sees it. Here you also switch the group “Family” in the Messenger.
3. **Settings** (**Settings › Plugins › Family › Settings**): time zone, notification language, latitude and longitude of the home (for “after sunset”), “children may create their own reminders”, shopping and early end of school.
4. **Presence & smart home** (optional): everyone consents themselves (“Share presence” in the app, or in the portal the card about how the family knows you are at home). For the home Wi-Fi an administrator assigns the phone to the person at the gateway; the person switches it on. Parents create rules on the page **“Presence & smart home”** or in the portal.
5. **Wall tablet** (optional):
   1. Create a GateControl account of its own (e.g. “Kitchen”, role member, not an administrator).
   2. Add it under “Members & locating” as **“Wall tablet”**.
   3. In GateControl open the account › **“Pair kiosk device”**. On the tablet scan the QR code or open `https://<your portal>/portal/kiosk` and enter the code.
   4. Point the tablet's kiosk browser to `https://<your portal>/portal`.
   The pairing lasts 90 days and renews with every use. To end it: in GateControl at the user › “Kiosk devices” › “Revoke”, or “Sign out” on the tablet.

## Using it

- **App tab and portal tab “Family”:** the day's overview, shopping lists, tasks, events, pinboard, meal plan, wish lists, pocket money, rides and the functions switched on.
- **Locating children** (parents): a request with countdown and map. The child sees every request; with *child confirms* it sends or declines. At most 30 requests per child and day.
- **“I've arrived” and SOS** (app): “I've arrived” to the parents, SOS as an urgent notification with position – even during quiet hours.
- **Rules:** e.g. “Everyone is out” › lights off, “First person comes home” › scene, “Child home alone” › notify the parents; with a time window and “after sunset”. In the rule editor's tab **“Internet at home”** parents can have a rule pause or resume a child's internet, e.g. “daily 18:30 › pause Tim's internet for 30 min”.
- **Internet at home** (parents, portal): per minor child “Pause …” (30 min, 1 h, until 7 tomorrow, until a time), “End pause”, “Longer today …”. The child is told – also when a pause or extra time runs out by itself. The card shows whether the child is at home (if it shares its presence) and who or which rule paused. It does not apply on mobile data. The notifications run in the topic “Internet at home”, which everyone can switch off for themselves in the notification settings.
- **Wall tablet:** events, tasks to tick off, shopping, meals, who is at home, “School today” (with the School plugin), Wi-Fi card (with the Vault plugin).
- **“Notes & Tasks”** (when installed): your tasks, the children's tasks (for parents), shopping lists with something open and today's reminders show there in “My day”. Ticking off there counts in Family (with stars). **Pinboard and packing lists** then move into “Notes & Tasks” – you keep seeing and editing them in Family as before, and the hub has them as the notebooks “Pinboard” and “Packing lists” for the whole family. When the plugin cannot be reached for a while, Family works on and catches up later; templates stay in Family.

## Permissions

- **Parents** create tasks, events and rules, locate children, see the household book and every child's pocket money, control internet at home and decide which other messengers a child may link with the chat (card “Other messengers”, only with the bridges of the Messenger plugin).
- **Children** tick off tasks, see their pocket money, send “I've arrived” and SOS. Locating ends by itself at the 18th birthday.
- The **wall tablet** ticks off tasks and adds shopping, but sees no positions.
- Portal visits recognised only by device trust can only read – no positions, no SOS, no presence.
- Presence and places only count in rules for people who consented themselves.
- “Pause the internet” in a rule runs in the name of the parent who saved the rule last. If that person is no longer a parent of the family, the step does not run; the rule's log says so.

## FAQ / troubleshooting

**The app tab “Family” is missing.**
The person is not a member, or no function is switched on.

**Locating says the child's phone did not answer.**
The phone did not answer within 10 minutes (off, no network, app closed). Try again later; at least 60 seconds lie between two requests.

**A rule does not fire.**
Did everyone involved switch on “Share presence”? A rule fires once per change and at most every 10 minutes. The rules' log shows every run; if a step fails, the person who owns the rule gets a notification; “action no longer available” means the other plugin no longer offers the quick action.

**The wall tablet cannot be paired.**
An administrator account or a disabled account cannot be a wall tablet. Use an account of its own with the role member.

**A change of the pinboard is missing in “Notes & Tasks” (or the other way round).**
Changes in Family go over at once, changes in the hub come back within 15 minutes at the latest (mostly within half a minute). If “Notes & Tasks” could not be reached, Family catches up with the next run.

**A parent’s birthday is missing or cannot be changed.**
From GateControl 1.280.0 it comes from the person’s profile. They enter it under “My profile” and choose at least “Family” for who can see it. Set to “Only me”, the others do not see it.

**The card “Internet at home” is missing.**
It needs GateControl 1.231.0 and a gateway with the DNS filter, and it only shows for parents after signing in.

**A rule does not pause the internet (“not run”).**
The step needs GateControl 1.259.0 or later and a gateway with the DNS filter. “No longer allowed” means: whoever saved the rule last is no longer a parent of the family – a parent opens the rule and saves it again. “No longer a minor child of the family”: remove the step.

## New in 1.21.0

- **Shopping lists in “Notes & Tasks”:** With the plugin “Notes & Tasks” (1.4.0 or later) installed, the shopping lists can move there. Under **Settings › Plugins › Family › Functions** the card “Shopping lists in ‘Notes & Tasks’” shows what moves (e.g. “2 shopping lists with 14 items”); **Move** starts it. Nothing moves by itself.
- **What changes:** Afterwards the lists are under “Tasks”, stay shared with the whole family and a task can carry one (“shopping at Lidl”). Once every item is ticked, the task is done.
- **What stays:** The card “Shopping list” in the Family tab, the wall tablet and the cards in the chat stay and show the lists “from Notes & Tasks”. “I'm going shopping” and “Can you do the shopping?” work as before.
- **Safe:** The Family plugin keeps a copy. If “Notes & Tasks” is switched off or removed, it works on with it. **Bring back** gives the lists back to the Family plugin. Moving again never makes anything twice.
- **Without “Notes & Tasks”** nothing changes.

## New in 1.20.0

- **Rules can pause the internet:** the rule editor has the tab “Internet at home” – per child “Pause” (30 min, 1 h, 2 h, until a time) or “Resume”. The rule acts in the name of the parent who saved it (GateControl ≥ 1.259.0).
- **“Time is up”:** when a pause or extra time runs out by itself, the child is told.
- **Card “Internet at home”:** shows “at home · Wi-Fi”, “at home · app” or “away” and names the rule that paused.

## New in 1.19.0

- **“Notes & Tasks”:** with the plugin “Notes & Tasks” the family's tasks, shopping lists and reminders show in its “My day” and can be ticked off there. Pinboard and packing lists move there and stay visible and editable in Family. Without that plugin nothing changes.

## New in 1.18.1

- This manual in the tab “Manual” (GateControl ≥ 1.241.0).

Last in 1.18.0: internet at home – parents pause a child's internet in the home network or give it “longer today”; the child is told.
