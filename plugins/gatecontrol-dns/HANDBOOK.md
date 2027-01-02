<!-- version: 1.4.0 -->
# DNS Protection

## What the plugin does

- **Blocks ads, trackers and malicious sites** – for every device that reaches the internet through GateControl’s VPN. The server filters itself; no second device and no Pi-hole are needed.
- **Lists from GateControl’s catalogue**: ads & trackers, malware & fraud, adult content, gambling. Plus own entries **“Always allowed”** and **“Always blocked”**.
- **Profiles** for groups, people and single devices – with their own lists, safe search and times (e.g. no social networks in the evening).
- **Allow a single page for a short time** without switching the protection off. Children ask their parents.
- **Suspending**: switch the protection off for a few minutes when a page does not work – in the Android app, the Windows app and the portal. It switches itself back on.
- **“Check a domain”** shows whether and why an address is blocked for a device.
- **Query log** (can be switched off, off after the installation) and counters: queries, blocked, top blocked domains.
- **At home and on the road:** a profile can be linked to a profile of the home network’s DNS filter. “Pause internet” of the Family plugin also reaches the VPN devices.
- **Harder to get around:** on request the server blocks foreign DNS servers and DNS over TLS for the filtered devices.
- **If the filter fails**, the devices’ internet goes on unfiltered. The server switches back by itself within seconds and tells the administrators.

## Requirements

- GateControl **1.428.0** or later.
- GateControl’s internal DNS is switched on (that is the default).
- A licence for the plugin. Without a licence, or when the plugin is switched off, the server does not filter; the settings are kept.
- For “parents suspend for their children” and “Pause internet”: the plugin **Familie** (1.15.0 or later). It creates the family as a group in GateControl.
- For “Link to a home profile”: a home gateway with a DNS filter.
- For the view in the apps: an app version with the screen “DNS protection”. Older apps do not show it; the portal always works.

> **Note:** Devices that use GateControl’s DNS server are filtered. A device with a DNS server of its own (entered in GateControl under Peers) does not ask the server and is not filtered. The tab “Devices” shows such devices.

## Setting up {#einrichten}

1. Open **Settings › Plugins › DNS Protection › Settings**. On the first visit the dialog **“Set up the DNS protection”** starts.
2. **Pick the lists.** “Ads & trackers” and “Malware & fraud” are suggested. The selection holds for all VPN devices and can be changed later.
3. **Switch on.** The server loads the lists, checks the filter with two probes and then switches the VPN devices’ DNS over. The DNS stays without an answer for about a second.
4. **Done.** Create profiles afterwards if you need them (tab “Profiles”).

**“Later”** closes the dialog. You find it again with “Set up” in the overview.

> **Note:** GateControl’s Pi-hole integration no longer exists since server 1.268.0. If you keep running a Pi-hole of your own, you do so independently of GateControl.

## Using it

### Overview

Shows whether filtering is on, today’s counters, the most blocked domains and the active lists. A click on a domain opens “Check a domain”.

- **Suspend for all VPN devices:** 5 min, 30 min, 1 h or “until I switch it back on”. Meanwhile nothing is blocked and nothing is counted. **“+30 min”** extends, **“Switch back on”** ends the suspension.
- **Blocked by:** splits today’s blocked queries – lists, blocked for everybody, blocked in a profile, times, internet paused.
- **Internet paused:** when somebody paused a person’s internet in the Family plugin, it is shown here with the name and the end.
- **Fallback:** when the filter does not answer, a red notice appears here and on the dashboard. The devices’ internet keeps working. **“Restart the filter service”** restarts it by hand; mostly the server switches back by itself.

### Lists & exceptions

- **Lists from the catalogue:** the switches hold for the default profile. Other profiles pick their own lists. Lists are loaded again every day; “Update now” loads them at once.
- **Check a domain:** enter the address, pick a device or profile, “Check”. The result names the profile, the reason and the entry that hit (e.g. “Match tiktok.com with all subdomains”) – for own entries also whether they hold for everybody or only in the profile – and offers “Allow for everybody” or “Allow only in the profile …”.
- **Always allowed / Always blocked:** hold in every profile. An entry covers the domain and all its subdomains. When a domain is in both fields, “Always allowed” wins. Several entries can be pasted as a list.

Names of the own network (devices, routes, portal) are never blocked.

### Profiles {#profile}

A profile bundles lists, safe search, times and own entries. Its members are **groups**, **people** and **devices**.

**Which profile holds?** Device beats person beats group beats default: if a device has a profile of its own, that one holds. Else the profile of the person the device belongs to. Else the profile of the group. Else the default profile. When two profiles are on the same level, the one further up wins.

- **Safe search:** Google, Bing, DuckDuckGo and YouTube only return results suitable for minors.
- **Times:** days and a time of day during which “Social networks”, “Games”, “Videos” or everything is blocked. When “To” lies before “From”, the time runs past midnight. The server’s time zone counts.
- The **default profile** has no members and cannot be deleted.

### Link to a home profile {#heimnetz}

When your home gateway has a DNS filter, a profile can hold **at home and on the road**. Open the profile and choose under **“Link to a home profile”**:

- **a profile of the home network:** on saving, the profile takes its lists, safe search, times, “Always allowed”, “Always blocked” and people. What was set here is replaced.
- **“Create in the home network …”:** the home network gets this profile with its content and name.

The profile then shows **“holds at home and on the road”**. The fields marked “Home” are kept in the home profile: a change here also takes effect at home, a change on the gateway page takes effect on the road within seconds. **Only here** hold the name, groups and devices.

- **“Unlink”:** both profiles keep what they have and are maintained separately from then on.
- The default profile can only be linked to the home network’s default profile.
- A home profile can be linked to one profile only.
- When the profile is deleted in the home network, the link ends by itself; the profile keeps the last content.

### Devices

All VPN devices with the profile that holds for them and – with the log switched on – today’s counters. **“Change profile”** gives a device a profile of its own or excludes it entirely. Gateways are never filtered.

**“Internet paused until …”** is shown for the devices of a person whose internet is paused in the Family plugin. **“Times lifted until …”** shows Family’s “Extend time”.

### Log {#protokoll}

After the installation the query log is **off**: the server then keeps only counters, nothing per device.

- **Switching on:** it keeps which device asked for which address when, and whether it was blocked.
- **Retention:** 24 hours, 3, 7 (default) or 30 days. The server deletes older entries by itself.
- **Who may see it:** “Administrators only” or “Users see their own devices” (in the portal, never other people’s devices).
- **Switching off** deletes the existing log and the counters per device.
- **“Allow” / “Block”** in a row makes an own entry – for everybody or only for the profile of the device.
- **Reason:** own entries say whether they hold for everybody (“Always blocked (for everybody)”) or belong to the profile. The filter “Own entries” shows only one or the other.

### Settings

- **Switch the protection off / on.**
- **Forward to:** what is not blocked, the server asks Quad9, Cloudflare or a service of your own for – encrypted (DNS over HTTPS). “Fall back to the server’s DNS servers” keeps the internet reachable when the service does not answer.
- **Suspending** – see [Permissions](#berechtigungen).
- **Notifications:** “When the filter is down” (to all administrators), “Notify users as well” (then also to everybody whose VPN devices are filtered; off by default) and “Weekly report” (Mondays).
- **Make it harder to get around** – see below.
- **Home network and family:** “‘Pause internet’ of Family also works on the road” (on by default) and which profiles are linked to the home network.

### Make it harder to get around {#umgehung}

The switch **“Block foreign DNS and DoT”** is **off** after the installation. Switched on, this holds for every device that is being filtered right now:

- Queries to foreign DNS servers (port 53) are answered by the DNS protection – with the device’s profile.
- DNS over TLS (port 853, Android’s “Private DNS”) is refused. Android in the mode “Automatic” then uses ordinary DNS.

**Untouched stay** devices with a DNS server of their own, excluded devices and gateways with the networks behind them.

**The rules are gone** while the filter is down (fallback), the protection is off or suspended for everybody. For a single suspended device they are gone while it is suspended.

The card shows the state: “active for N devices”, “idle” or an error. With an error, internet and filter go on as usual; only the block is missing.

> **Note:** DNS over HTTPS (DoH) is **not** blocked. On the network it looks like ordinary HTTPS. Firefox switches its own DoH off behind the DNS protection. A DoH server entered by hand, another VPN or a browser with a built-in proxy still get around the filter.

> **Note:** A device with a fixed “Private DNS” resolves no names any more. Set it to “Automatic” or exclude the device.

### Allowing a single page {#pages}

If a page does not work, you open only that one for a short time. The rest of the protection stays on.

1. Open the tab **“DNS Protection”** in the portal. Under **“A page does not work?”** you see what was blocked on your device in the last 10 minutes. Often it is another address behind the page, for example for payment or pictures.
2. Tap **“Allow”** and pick 15 minutes, 1 hour or until 7 a.m. tomorrow. If the address is not listed, enter it and tap “Check”.
3. Reload the page. If it does not work at once, wait a minute.

It holds for this address with everything below it, only for this device, and ends by itself. Under **“Allowed for a while”** you see the time left and can end it.

**What does not work or is stronger:**

- Times of the profile and “internet paused” always go on.
- Pages on the list “Malware & fraud” can only be allowed by an administrator, only for a device of their own and for 15 minutes, after a warning. Below an allowed page they stay blocked.
- What is under “Always blocked” only an administrator can allow.
- Whole endings such as .com or co.uk cannot be allowed. At most ten pages per device at a time.
- After the end a page that is already open may go on for a moment.

**Children ask their parents.** Children of the family see “Ask” instead of “Allow”. The parents get a notification with that one address and answer “Allow for 1 h” or “Refuse”, or pick another duration in the portal. Whoever answers first decides. After two hours without an answer the question ends. After a no the child cannot ask for that page again on the same day, and at most ten times a day in all. Anybody who is 18 or older according to Familie counts as an adult.

**Who sees what?** What was last blocked only the person sees, neither parents nor administrators. It is kept in memory only and gone after 10 minutes. Parents see the address asked for and what is allowed for their children. Administrators see in the settings for whom how many pages are allowed, but not which. With the query log on, every query is listed there as before.

**TVs and other devices without a person** can only be opened by an administrator, by entering the address.

The administrator switches this on or off under **Settings › “Allow single pages”** and decides who may do it, for how long at most and whether what was last blocked is shown.

### At home without the VPN {#home}

If the gateway of your home network has a DNS filter, a blocked page can be allowed for a short time in the app without the VPN as well. For that GateControl has to know for certain which device somebody is on and whose it is:

- **The device** is found out by the gateway itself. What an app claims about itself does not count.
- **Whose it is** an administrator says. If the device is not assigned yet, the person taps **“Ask for assignment”** in the app. That goes for adults, too.

**Answering the request:** administrators get a notice and see a card in the overview. “Seen by the gateway” is checked, “Claimed by the device” is not. Below it stands which filter profile and which blocked times hold afterwards. If the device already belongs to somebody, that is shown as well and has to be confirmed separately.

- **Routers and repeaters:** an assignment then holds for every device behind them. Do not assign them to a person.
- At most three requests a day; after a no, the same device only again the next day.
- Children ask their parents at home as well. Pauses, times and dangerous pages work as in the VPN.
- Without the VPN it does not work in a browser, only in the apps.

### In the apps and the portal

- **Android and Windows app:** state, counters and suspending for the own device.
- **Portal tab “DNS Protection”:** state, suspending for the own VPN devices, “My devices”, for administrators and parents “Suspend for others” and – when released – “My log”.

While the log is off, app and portal show the counters of the whole server.

When the profile is linked with the home network (and the DNS filter there is on), portal and apps show “holds at home and on the road”.

While a person’s internet is paused (Family), the portal shows “Internet paused until …”. “Suspend” is not offered meanwhile – it would not lift the pause.

## Permissions {#berechtigungen}

**Who may suspend?**

- **Adults** for their own devices. Children of the family only if the administrator allows it under “Suspending” (off by default); otherwise they ask for single pages.
- **Administrators** for everybody – on the settings page for all VPN devices at once.
- **Parents** also for the members of their family (plugin Familie), but never for administrators.

The tab “Settings” sets:

- **Who may suspend the protection in the app:** “Administrators only”, “All users” (default) or “Per profile”. With “Per profile” every profile has the switch “Members may suspend the protection in the app”. Parents can suspend for their children even when the children’s profile is locked.
- **Longest duration for users:** 5 min, 30 min, 1 h (default) or 4 h.
- **“Until I switch it back on”:** off for users (default). Administrators can always suspend without an end.

Everybody may switch the protection back on for their own devices. A suspension for all devices is ended by an administrator only. Every suspension is in GateControl’s activity log with the person and the duration.

**What the plugin may do** (shown when installing): filter the DNS of the VPN devices; read users and groups; send notifications; appear in app and portal; run in the background (weekly report).

## Frequently asked questions / troubleshooting

**A device is not filtered.**
Look at the tab “Devices”. “Own DNS”: the device has a DNS server of its own – remove it under Peers › the device. “Excluded”: take it back in with “Change profile”. “Private DNS” in Android or a browser with its own DNS bypass the filter as well – [“Block foreign DNS and DoT”](#umgehung) helps against that, but not against DNS over HTTPS.

**A page stopped working.**
“Check a domain” names the list or the entry. “Allow for everybody” makes an exception. For the moment it helps to [allow only this page](#pages).

**The overview says “Fallback”.**
The filter service does not answer; the devices are unfiltered. The server tries again every 2 seconds. “Restart the filter service” helps when it hangs.

**The app says “Suspending not allowed”.**
The administrator chose “Administrators only” or locked suspending for the profile.

**“The server’s internal DNS is switched off”.**
GateControl runs with `GC_DNS_ENABLED=false`. The DNS protection needs the internal DNS.

**The columns “Queries” and “Blocked” show “–”.**
Counters per device exist only while the query log is on.

**A device shows “internet paused”.**
Somebody paused this person’s internet in the Family plugin. Only entries of “Always allowed” answer. The pause can only be ended in Family. If it should not hold on the road: tab “Settings” › “Home network and family”.

**After “Block foreign DNS and DoT” a phone has no internet.**
The device has a fixed provider as “Private DNS”. Set “Private DNS” to “Automatic” or exclude the device on the tab “Devices”.

**“The home network already has a profile with this name”.**
Link to the existing home profile instead of creating it – or give the profile another name first.

## New in 1.4.0

- **Allow a page at home without the VPN as well**, with the DNS filter of the home network's gateway: [At home without the VPN](#home).
- **“Ask for assignment”:** whoever wants to use their device at home asks for it. An administrator sees what changes before agreeing.
- Needs GateControl 1.428.0 or later and an up-to-date gateway.

## New in 1.3.0

- **Allow one page for a short time:** only that one, only for one device, the rest of the protection stays on.
- **Children ask their parents** for a page; the parents answer in the notification or in the portal.
- **Changed: children can no longer suspend the protection themselves.** Until now they could switch off the whole protection and their times that way. To change it back: Overview › “Allow it again” or Settings › “Suspending”. “Administrators only” and “Per profile” stay as they are. What is suspended right now goes on.
- Needs GateControl 1.423.0 or later.

## New in 1.2.0

- **“Holds at home and on the road”** now also appears in the portal and the apps when a device’s profile is linked with the home network.

## New in 1.1.2

- Tidied up: the texts of the setup dialog carry their normal names again (leftovers of the split “move from Pi-hole” / “set up anew”). Nothing changes for you.

## New in 1.1.1

- **Moving from Pi-hole is removed.** GateControl’s Pi-hole integration no longer exists since server 1.268.0; the dialog “Set up the DNS protection” only knows the way “set up anew”.
- Needs GateControl 1.268.0.

## New in 1.1.0

- **Harder to get around:** the switch “Block foreign DNS and DoT” with its state.
- **Profiles shared with the home network:** “Link to a home profile” in the profile dialog – holds at home and on the road.
- **“Pause internet” of Family** also reaches the VPN devices (can be switched off) and is shown in the overview, the devices and the portal.
- **Check a domain** names the entry that hit; overview and log tell “blocked for everybody” from “blocked in a profile”.
- **Moving from Pi-hole** names Pi-hole’s address and gateway.
- **Notice “filter down”** for users on request.
- Needs GateControl 1.267.0.

## New in 1.0.0

First version: lists and exceptions, profiles for groups, people and devices, suspending in the app, the portal and on the settings page, the query log, the set-up dialog with the move from Pi-hole, notifications on an outage and the weekly report.
