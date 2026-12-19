# PHARMAMITRA 3.2 – master pen-drive copy
- Phone: Save / Share Master Backup makes PHARMAMITRA_Full_date_time.zip (folder PHARMAMITRA_Copy with Data, Backups, Bills ...) plus a .json, with a new name every time.
- Computer: restore from the pen drive (folder, .json or .zip) and Browse for a file (.json or .zip) read both PC and phone copies.
- Revision rules (rev, baseRev, device) with a conflict window and a safety copy before every overwrite.
- Round app icon with the green cross on the phone.

# PHARMAMITRA 2.9.1

## What is new in 3.0 (Android + pen drive)
- Android: whole data kept in IndexedDB, mobile layout with 44 px touch buttons and a sticky Bill / To pay / Due bar.
- Revision guard (DB.meta): import asks which copy to keep when both devices changed, after saving a BeforeSync safety copy.
- Portable Windows build: `npm run dist:portable` (data in PHARMAMITRA_Data next to the .exe).

## What is new in 2.9.1
- **Copy message** button (customers without WhatsApp): saves the bill and copies the message so you can paste it in SMS or any app.
- **Khata Book families**: every Khata gets an ID (ABC01 = first 3 letters of the name + number). Anyone with the same phone number goes into the same Khata; each entry shows who took the due and who paid. Search by name, phone, ID or family member.
- **Loose price is set while adding stock** (Purchase form, empty = automatic). In Inventory it is only shown, not editable. To correct it, enter the same invoice/batch again.
- **Sideways scrolling**: wide tables (Inventory, Purchase, Bill) now scroll left-right instead of being squeezed.

# (2.9 notes below)

## What is new in 2.9
- **WhatsApp window**: clicking X now only hides it, so the WhatsApp button never gets stuck. Click WhatsApp again and it opens.
- **WhatsApp sends a message only (fast)**: bill number, every item with quantity and amount, total, old due, paid and balance. No PDF is made while sending. Settings > WhatsApp > "What WhatsApp sends" can switch the old Message + PDF way back on. Save Bill & PDF still makes the PDF.
- **Bigger Discount, Old due, Total to pay now, Amount paid and Due boxes**. With an old due ticked: Bill ₹100 + Old due ₹20 = Total to pay now ₹120. No old due = nothing extra shown. The PDF also shows Total to pay (bill + previous due).
- **Loose tablets**: up to half a sheet = MRP per tablet, more than half = our special price per tablet, rounded up to the next rupee. (Sheet of 10, MRP 150, price 135: 5 tabs = 75, 6 tabs = 81.) New Inventory column "Loose ₹/tab" – empty = automatic (MRP ÷ units); type a price to change it and see the value of a full sheet at once. Applies to every batch of that medicine.
- **Khata Undo**: in a customer's Khata history, each payment / waive / hand-added due has an Undo button (admin).


## What is new in 2.8
- **Khata Book tab (due / udhaar)**: shows every customer with a pending due, search by name/phone, receive a payment (or waive) even when the customer buys nothing, add an old paper-khata due by hand, full history per customer.
- **Amount Paid box on every bill**: leave empty = paid in full. If the customer pays less (bill 120, paid 100) the difference (20) goes to the Khata Book automatically. Paying more than the bill is not allowed.
- **Pop-up before saving a bill with due**: "Ramesh has ₹20 DUE on this bill – save?" (Cancel = nothing is saved).
- **Old due comes back automatically**: when the same customer (same phone, or same name if no phone) is billed again, the old due appears with an "Add old due" tick. The bill PDF shows Previous due, Amount paid and Balance due. A due can be saved even with no name/phone (it is listed as "No name" in the Khata Book, but it cannot come back automatically).
- **Returns**: if a returned bill still has due, the refund is first cut from that due.
- **Loose-tablet round-off**: loose tablets are now rounded UP to the next whole rupee for any paise (14.10 -> 15, 4.50 -> 5). No MRP cap. Full strips are not changed.
- **Excel**: new sheets "Khata balances" and "Khata ledger", and Paid / Due columns in Bills.
- Khata data is kept inside Data\core.json, so it is in your normal backups and pen-drive copies.

# (2.7 notes below)

## What is new in 2.7
- **WhatsApp Web inside PHARMAMITRA**: the program opens the chat in its own WhatsApp window, puts the bill PDF in and types the message under it. You only click the green Send button. First time only: scan the QR code (WhatsApp > Linked devices). Needs internet. Old method still available in Settings > WhatsApp > How WhatsApp is used.
- **Bills now show Mfg, Batch and Expiry** for every medicine (filled automatically), also on the bill PDF, in saved bills and in the Excel file.
- **First-in-first-out**: the batch is chosen automatically (Settings: earliest expiry first - recommended - or oldest purchase first). A quantity larger than one batch continues into the next batch.
- **Manufacturer** added to Stock In (required), Inventory (editable for old stock), write-offs, H1 register and Excel.
- **Schedule H1**: patient address is now required (new field on the bill) and is kept in the H1 register.

# (2.6 notes below)

## What is new in 2.6
- **WhatsApp**: a pop-up always asks *Send to the number on the bill* or *a different number* (for customers without WhatsApp). The bill PDF is now attached with a more reliable method (finds the WhatsApp window, brings it to the front, Ctrl+V). Every step is logged in `Logs\whatsapp`-lines inside `Logs\app_log.txt`.
- **Age**: one box. `5` = 5 years, `1.2` = 1 year 2 months, `0.8` = 8 months, `1.11` = 1 yr 11 months (months only 0-11), `10d` = 10 days.
- **PDFs are now made automatically** about 20 seconds after every bill / return / write-off (Daily, Weekly, Monthly) and, at login, for any of the last 7 days that has no PDF.
- **Backup now** = full JSON backup + Records + the 3 summary PDFs + an **Excel file** (`Excel\PHARMAMITRA_Data_<date>.xlsx`).
- **Restore** is simpler: from the pen drive (no file to choose), from a list of dates, or by browsing for a file (opens in the Backups folder).
- The *Automatic second copy* feature is removed. New file `xlsx.js` must be uploaded to GitHub together with the other files.
- Problems are written to `Logs\app_log.txt`.

# (2.5 notes below)

## What is new in 2.5
- **Google is removed completely.** No sign-in, no 7-day expiry, nothing needs internet (only the WhatsApp button, because WhatsApp itself needs internet).
- **New tab: Storage** (below Settings). The old Backup / Restore / Data folder buttons on the top bar are gone and live here:
  - **Copy all data to pen drive** – one button, choose the pen drive. Copies EVERYTHING (data, bills, reports, PDFs, backups) into the folder `PHARMAMITRA_Copy` on the drive, plus one single file `PHARMAMITRA_Full_<date>.json`. The next copy only adds new/changed files.
  - **Restore from pen drive** – choose the pen drive; data and bill PDFs come back (a safety backup of the current data is saved first). Also on the first-time setup screen for a new PC.
  - Backup now, Restore, Open folders, Rebuild period files.
- **Data is saved in small pieces (chunks)**: `Data\core.json`, `Data\stock.json` and one file per month `Data\Months\2026-11.json`. Only the piece that changed is rewritten, and each piece keeps a previous version in `Data\Prev`. Your old single data file is converted automatically the first time you save (it is kept as `pharmamitra_data.old_v24.json`).
- **Password**: new **🔑 Password** button at the top for every user. Clear window with show/hide eye, strength bar, live "passwords match" check and clear messages. Admin can also change the username. In **Users**, the admin can **Reset password** of a worker. New passwords need at least 6 characters.
- **Scrollbar**: the sidebar no longer shows its own scrollbar between the icons and the screen; the only scrollbar is the normal one on the far right.
- **WhatsApp – one click**: type the number once in the bill (or in the small window that appears). The program saves the bill, opens that customer's chat, puts the message in and attaches the bill PDF by itself. Then press Enter in WhatsApp. In **Settings > WhatsApp** you can switch on **Send automatically** and set how long to wait for WhatsApp to open.

## What is new in 2.3 (security)
- The program now asks for a login **every time it starts**. Closing the window no longer keeps you logged in.
- **Lock button** (top right) or **Ctrl+L**: the screen is hidden and the same user's password opens it again. The bill you were making stays as it is. **Sign in as a different user** is on the lock screen too.
- **Auto-lock**: Settings > Auto-lock (default 5 minutes without touching the mouse or keyboard).
- 5 wrong passwords = 30 seconds wait (login screen and lock screen).
- **Workers** cannot open **Settings** or **Users**, cannot restore a backup and cannot add or remove users. They can use everything else, including Doctors.
- The restore option is removed from the login screen (it is still on the first-time setup screen).
- The developer tools window is switched off, so nobody can change the program from inside.

## What is new in 2.0
- Drug names of Schedule H1 medicines turn RED while billing (and on the PDF).
- WhatsApp / Share / duplicate "Data folder" buttons removed from the billing screen.
- Sharp PDFs: bills and summaries are real PDF files (text stays crisp when you zoom).
- Google removed completely. Nothing needs internet.
- Data is also split into files by day, by week (Week 1-4) and by month (folder `Records`).
- Summary PDFs for a day, for Week 1/2/3/4 and for a month (new **Calendar** tab, folder `PDF`).
- Alerts while billing for LOW STOCK and NEAR EXPIRY, plus an **Order notes** list you can save as PDF (folder `Orders`).
- Green logo, Calendar tab, Settings -> **Fresh start** to wipe test bills.

## Folders (all inside C:\PHARMAMITRA, never deleted by update/uninstall)
One rule everywhere: **one file per day, one per week, one per month. Saving again in the same period REPLACES the file - nothing piles up.**
| Folder | What is inside |
|---|---|
| Data | live data in small files: core.json, stock.json, Months\\2026-11.json (one per month), Prev\\ (previous versions) |
| Bills | one PDF per bill |
| Backups\Daily | PHARMAMITRA_Backup_2026-11-02.json (newest 120 days are kept) |
| Backups\Weekly | PHARMAMITRA_Backup_2026-11_Week1_days_01-07.json (Week 1 = days 1-7, 2 = 8-14, 3 = 15-21, 4 = 22 to month end) |
| Backups\Monthly | PHARMAMITRA_Backup_2026-11.json |
| PDF\Daily | Daily_Summary_2026-11-02.pdf |
| PDF\Weekly | Weekly_Summary_2026-11_Week1_days_01-07.pdf |
| PDF\Monthly | Monthly_Summary_2026-11.pdf |
| Records\Daily / Weekly / Monthly | the data split by period (.json), one file per period |
| Orders | order-notes PDF (one per day) |

**Storage > Backup now (JSON + PDF)** does everything in one click: the 3 backup files, the 3 summary PDFs and the Records files. The program also saves the backup files by itself after every change.
A second backup location (Storage tab) gets the same Daily / Weekly / Monthly folders.
Old backups from version 2.0 are tidied automatically (dated ones go to Backups\Daily, timed extras to Backups\Old - you can delete Old).

## How to get the program (GitHub, same as before)
1. Open your repository on github.com.
2. **Delete `google-config.json`** from the repository (open the file -> trash-can icon -> Commit). It is not needed any more and it holds a secret, so please remove it.
3. **Add file -> Upload files**. Drag these files from the unzipped folder: `main.js`, `preload.js`, **`chunks.js`, `xlsx.js` (new file in 2.6)**, `index.html`, `package.json`, `icon.png`, `README.md`. They replace the old ones. Click **Commit changes**.
4. Click the **Actions** tab. A build starts by itself (about 2-4 minutes). When it shows a green tick, click it, and under **Artifacts** download **PHARMAMITRA-Setup**.
5. Unzip it and run **PHARMAMITRA-Setup.exe**. Installing over the old version keeps all your data.

## First time after installing
1. Log in. Records files are created automatically.
2. Settings -> set **Low-stock alert limit** (default 5 sheets) -> Save.
3. When testing is finished: Settings -> **Fresh start** -> type DELETE -> choose the button.
   A safety backup is saved first, bill numbers restart from 1.

## Moving old data
Old app: press **Backup file**. New program: login screen -> **Restore from backup file**.
