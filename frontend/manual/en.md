# User manual

BienAbasto keeps track of what you have, builds your shopping list for you and warns you in time.
You can tailor it to a bakery, home, restaurant, store or office.

> **In 3 steps:** add what you have with its **minimum** → subtract it when you use it (the **−**
> button) → buy whatever shows up on the **shopping list**.

## Getting started

### Using BienAbasto Local

Extract the entire archive and open **BienAbasto Local**. You can minimize the window.
Your inventory is stored on this computer. To update, quit the app and open the new version
using the same OS account. If you received a link and an invite code, open the link and select **Join**.

### Create your workspace

A **workspace** is a shared inventory: your home, your business or your office.

1. Open the app and choose **Create workspace**.
2. Enter your name, email and a password (twice, at least 8 characters).
3. Name the workspace and pick a **template**: Home, Restaurant, Store, Baking / Pastry,
   Office or Generic.

The template preloads terminology, catalogs and initial settings. **Baking / Pastry** includes
categories for flour, chocolate and packaging, storage areas such as a pantry and refrigerator,
and fields for brand, allergens and storage conditions. You can change everything later.
Check the business time zone in **Settings**. If you see **Activation code**, ask the person
who installed the server for the code. It is only used during initial setup.

### Join an existing workspace

Ask the workspace admin for the **invite code** (they'll find it under *Settings → Members*). Then
choose **Join** and enter your details and the code. Every member sees the same inventory.

### Language

The **ES / EN** switch is on the sign-in screen, in the side menu and under *Settings → My account*.
Your choice is also used for your emails and notifications.

### Install it as an app

On your phone, open the app in the browser and use **Add to Home Screen** (Safari: the Share
button; Chrome: the ⋮ menu). It opens like any other app. Viewing inventory or saving changes
requires a connection to the server.

## Your inventory

### Add items

Under **Items**, press **+ New** (or **📷 Scan** to start from the barcode). What matters most:

| Field | What it's for |
|---|---|
| **Current stock** | How much you have now. |
| **Minimum (reorder point)** | When stock reaches this amount, the item goes on the shopping list. |
| **Target level** | How much you want to have after you shop. Leave it at 0 to use twice the minimum. |
| **Bought in multiples of** | How much comes in one pack, in the item's unit. The list suggests whole packs. |
| **Lead time (days)** | How long it takes to arrive after you order it. 0 if you shop yourself. |
| **Barcode / SKU** | To find it by scanning. The lookup button fetches the name from Open Food Facts. |
| **Track expiry** | Keeps expiry dates by batch (see [Expiry and batches](#expiry-and-batches)). |

There's also category, location, unit, supplier, unit cost, notes and your workspace's
[custom fields](#custom-fields).

**By count or by weight.** Pick one unit per item for stock, minimum, target, stock movements
and shopping. For example, track eggs in **pcs** (12 per dozen) and flour in **g** (750 in stock,
300 minimum, 1,000 target and 500 per bag). To track the flour in **kg**, enter **0.75**, **0.3**,
**1** and **0.5**, respectively. Changing g to kg only changes the label.

**Cost per pack.** If a 1000 g bag costs $0.90, set the pack size to 1000 and enter 0.90
under **Cost per pack**. The app calculates $0.0009 per gram. When all ingredients have a cost,
the recipe shows the ingredient cost per batch and per unit produced. Account for labor
and other expenses separately.

### Day to day

- **−** when you use something and **+** when you restock. For grams or kilograms, enter how much
  you moved. For an item tracked by count, each tap moves one piece. An incoming batch with expiry
  tracking opens the form to record its details.
- **Tap the quantity** to enter how much is left in total. If you use 125 g, tap **−** and enter
  **125**. If you weigh what remains and find 625 g, tap the quantity and enter **625**.
  In this form, you can type decimals with a comma or a period.
- **Tap an item** to edit it, see its history or delete it (its history is kept).
- Search by name, code or any field, and filter by category, location or status.

Every change is recorded in **History**, and the app learns how much you use from it.

### Quick count

**Count** lists all your items grouped by location. Walk through the pantry, back room or storage
area and type how much there is of each thing. When you press **Save count**, anything that went
down is recorded as usage, so the forecast improves even if you only count now and then.

### Scan barcodes

The **📷 Scan** button opens the camera. When it recognizes a code:

- **If you already have it:** a quick card appears with **Use**, **Add**, **Set to this** (sets the
  typed quantity) and **Record waste**. With "Keep scanning afterwards" you can go through several
  products in a row.
- **If it doesn't exist:** you can create a new item with that code or assign it to one you already
  have.

You can also type the code or use a USB or Bluetooth scanner in the same field.

> The camera only works when you open the app over **HTTPS** (tunnel or domain) or on `localhost`.

## Batch production

1. Add the finished product and each ingredient to inventory.
2. In **Production**, choose the product and open **Set up recipe**. Enter the yield per batch
   and the amount of each ingredient in its inventory unit.
3. Enter the number of batches and select **Review production**. You'll see what's required,
   what's available and any shortages. Confirming deducts the ingredients, adds the finished
   product and updates the shopping list. Expired stock is excluded.

If the finished product tracks expiry, you can enter its expiry date and batch when confirming.
On mobile, open Production by tapping **Batches**.

### Recording a sale

Select **Record sale** next to an item with a recipe or scan its barcode. Enter the quantity
sold and confirm. Only the finished product is deducted. Find the sale in **History**, also
available under **Settings**. Payments and invoicing are handled separately.

For example, start with 2 doughnuts and 1000 g of flour. If each batch makes 6 doughnuts
using 250 g of flour, three batches leave 20 doughnuts and 250 g of flour. Sell four and
you have **16 doughnuts and 250 g of flour**.

When an item with a recipe runs low, BienAbasto suggests how many batches to make.
You can still add it to your shopping list manually. Ingredients have their own restock levels.

## Shopping list

The list **builds itself**. An item is added when:

- it's at or below its **minimum**, or
- based on your usage, **it will run out before your next shop**.

The suggested quantity brings each item up to its target level, rounded to full packs.

While you shop:

1. Check off what goes into the cart (or scan it: every scanned code is checked off).
2. Adjust quantities or add something with **Add something else to the list…**.
3. At the end, press **Finish and add to inventory**: what you bought is added to your stock and
   saved under **Past purchases**.

Other buttons: **Copy text** (for WhatsApp or notes), **Send by email** (to you or the whole
workspace) and **Recalculate** (discards your changes and goes back to the suggestion).

## Expiry and batches

Turn on **Track expiry** for items that expire (dairy, meat, medicine…). Every purchase or restock
is saved as a **batch** with its date.

- The earliest unexpired batch is used first. The **Dashboard** lets you enter the amount to use.
- Available stock and inventory value exclude expired batches. Include them in a physical
  count until you remove them with **Discard**.
- If you try to use more than is available, the app warns you and leaves stock unchanged.
- Discarding is recorded as **waste**: it doesn't count as usage, so it doesn't inflate the
  forecast.

How many days ahead to warn you is set under *Settings → General → Expiry warning*.

## Alerts and notifications

The app warns you when something **runs out**, **reaches its minimum**, **will run out** before
your next shop or **is about to expire**. Everyone chooses how to get them under
*Settings → My notifications*:

| Channel | How to turn it on |
|---|---|
| **Push** | **Turn on for this device**. They reach your phone or computer even with the app closed. Turned on per device. |
| **Email** | The **Receive alerts** checkbox. Needs email to be set up on the server. |
| **Webhook** | For the whole workspace, under *Settings → External alerts* (Slack, Discord, ntfy, n8n…). |

Use **Send me a test** to check that they reach you.

> **iPhone or iPad:** first add the app to your Home Screen (Share → "Add to Home Screen"), open it
> from there and then turn on alerts.

If things get better (for example, you already shopped), the alert is updated without notifying you
again.

## Dashboard and history

- **Dashboard:** a summary of your inventory: what's out of stock, below minimum and running low,
  what's on the list, the inventory value, batches about to expire, what needs attention and recent
  alerts.
- **History:** every movement (restocks, usage, adjustments, waste and purchases), with who and when.

## Workspace settings

The workspace admin can change:

- **General:** name, currency, how often you shop, lead time, days used to calculate usage, expiry
  warning, units and workspace language.
- **Terminology:** what things are called in your line of work ("Item", "Ingredient",
  "Product"…), or load another template. Applying one updates default terms and adds missing
  units, categories, locations and fields. Shared catalog entries use the workspace language
  and can be edited.
- **Categories and locations:** add, rename or remove.
- In **Members**, **Suspend access** ends the member's sessions, stops notifications and
  changes the invite code. Past activity is kept. You can reactivate access later.
- **Import / export CSV:** to move your inventory to or from a spreadsheet.

### Custom fields

Extra details every item in your workspace has: brand, size, sale price, allergens… Each field has
a type (text, number, date, list of options or yes/no), is validated, searchable, included in the
CSV and, if you want, shown in the items list.

## My account

Under *Settings → My account*:

- **Language** for the app, your emails and notifications.
- **Change password** (signs out your other sessions).
- **Sessions and devices:** browsers and desktop apps signed in. You can sign out any of them.

Forgot your password? On the sign-in screen press **Forgot your password?** and you'll get a link
by email. If the server has no email set up, ask the server administrator to reset it.

## Desktop apps

There are apps for the **macOS menu bar** and the **Windows tray**. Download them from the project's
*Releases* page on GitHub. They show what needs attention, batches about to expire and your shopping
list, and send system notifications.

When you open them, enter your server address, email and password. Your password isn't stored: a
device session is created that you can revoke from the web. They follow your system language.

> The first time, macOS or Windows may warn that the app isn't signed. On macOS: right-click →
> **Open**. On Windows: **More info → Run anyway**.

## Running the server

The first person to sign up on the installation **runs the server** and sees the
*Settings → Server* card. There they set, for every workspace:

- **Outgoing email:** pick your provider (Gmail, iCloud, Yahoo, Zoho, Brevo or other), enter the
  username and password, and press **Send test email** before saving.
- **Public address:** the address people use to open the app from outside (tunnel or domain). It's
  used for links in emails.
- **Allow creating new workspaces:** turn it off once everyone is in; others can still join with a
  code.

> **Gmail, iCloud and Yahoo** need an *app password*, not your usual one. You create it in your
> account's security settings.

If a setting is defined in the server's `.env` file, it wins over the app and shows as locked
with 🔒.

### Automatic backups and moving to another computer

Under **Settings → Server → Automatic backups**, check the last backup date. BienAbasto Local
and Docker make an encrypted backup every 24 hours while running. If the app was off, it catches up
on startup. It keeps 14 daily backups, 5 manual backups and 3 pre-restore copies. Each includes all workspaces.

1. Before moving, select **Back up now**, then **Download encrypted backup**.
2. Select **Save recovery key**. Store this file separately. Keep both the .bab backup and .txt key
   off the computer in case the computer fails.
3. On the new server choose **Restore a backup** before creating an account. Choose the .bab file
   and load the .txt key. You can leave the key field empty on the original computer.
4. Sign in again and check your products and recipes. Old sessions are closed.

**Restore from a file** replaces all workspaces on the current server. Type REPLACE to confirm.
Older .json and .db backups are accepted. JSON exports are unencrypted.

## Troubleshooting

**"Can't reach the server".** The server is off or you can't reach it. Make sure it's running and
that you're opening the right address (for example `http://localhost:8000`).

**The camera won't open.** You need HTTPS (tunnel or domain) or `localhost`, and to allow camera
access in the browser. Meanwhile, type the code.

**Push notifications don't arrive.** Turn them on for each device and make sure the browser or
system isn't blocking them. On iPhone, the app has to be opened from the Home Screen.

**Emails don't arrive.** Ask the server administrator to test email under *Settings → Server*, and
check your spam folder.

**The list suggests odd quantities.** At first the app doesn't know your usage; it needs at least
2 days of history. Adjust each item's minimum, target level and pack size.

## How the app calculates

```
stock        = what you have, not counting expired batches
daily usage  = what you used in the last N days ÷ days observed
               (needs ≥ 2 days; waste doesn't count)
days left    = stock ÷ daily usage
horizon      = lead time + how often you shop
goal level   = the larger of target level (or 2 × minimum) and daily usage × horizon

Added to the list if:  stock ≤ minimum   or   days left ≤ horizon
Suggested quantity = goal level − stock, rounded to full packs
```
