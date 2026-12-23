# Safinity RMS — Tablet POS specification

This document describes the current Safinity POS so a tablet app can behave the same way. The working screen is the **light counter**. The classic counter is an older layout of the same cart, menu, and payments. Match the light counter.

Brand name on screen and on invoices: **Safinity RMS**. The shop name on a signed-in invoice is the branch name.

Base URL comes from `VITE_API_URL` and already includes `/api/v1`. Example shape: `https://host/api/v1`. Do not append `/api/v1` again.

All ids the API expects are 24-character hex strings. Omit an id that is not in that shape. Do not send an empty string.

Timezone for business dates, order history, and branch hours: **Asia/Karachi**.

Money is Pakistani rupees. The app prints `Rs` on screen and `PKR.` on the customer invoice. Sales reports print `RS`.

---

## 1. HTTP contract

Authenticated calls send:

```
Authorization: Bearer <accessToken>
Content-Type: application/json
```

Success body is `{ success, data, message }`. Use `data`. If `data` is missing, use the JSON itself.

Lists may be a raw array, or an object with `items`, `data`, `results`, or `rows`. Read the first of those that is an array.

Errors: use `message`, else `error`. Keep HTTP status. `401` means refresh the session once and retry the same call. A second `401` or `403` on refresh clears the session and returns to sign-in.

GET calls can be reused for 3 seconds. Cash closing summary and print-settings-by-mac must skip that cache.

After two failed network calls, stop calling the server until a probe to `GET /auth/me` succeeds. Orders taken during that pause are stored on the device and sent later. See Offline.

---

## 2. Sign-in and session

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ email, password }` | tokens + `user` |
| POST | `/auth/refresh` | `{ refreshToken }` | new tokens + `user` |
| POST | `/auth/logout` | `{ refreshToken }` | clears server refresh token |
| GET | `/auth/me` | | current user, restaurant, branch |

Login response fields the app stores:

- `accessToken` (older name `token` is accepted)
- `expiresIn` seconds (default 900)
- `refreshToken`
- `user`

Refresh the access token when it will expire within 30 seconds.

`user` includes:

- `id`, `name`, `email`, `phone`
- `role` (`SUPER_ADMIN` bypasses every permission check)
- `roleName`, `baseRoleKey`, `baseRoleName`
- `permissions`: string array, format `resource:action`
- `requiresItemReduceApproval`
- `restaurantId` and `restaurant` (`id`, `name`, `isActive`, `enabledOrderTypes`, `orderTypes`)
- `branch`: the signed-in branch session (below)

Branch on `/auth/me` (this is what the invoice and the counter use):

- `id`, `restaurantId`, `name`, `logo`, `logoUrl`
- `address`, `email`, `contacts` (up to 3 phone strings)
- `openingTime`, `closingTime`, `timezone` (default `Asia/Karachi`)
- `acceptingOrders`, `businessDay`, `reportableShift`
- `cashTaxPercent`, `cardTaxPercent`, `taxInclusive`
- `deliveryFee`, `serviceFee`, `cashOpeningFloat`
- `ntn`, `strn`
- `printSettings`
- `isActive`, `isDefault`, `platforms`

If the account can read more than one branch (`branch:read` and the branch list has more than one row), show a branch picker. Changing branch reloads menu, tables, waiters, riders, payment types, delivery charges, and today’s orders.

| Method | Path | Query |
| --- | --- | --- |
| GET | `/branches` | `isActive=true`, plus any extra filters |

---

## 3. Permissions

`SUPER_ADMIN` can do everything. Everyone else must have the string in `user.permissions`.

Hide a module when the permission is missing. Do not show a dead button.

| Screen | Permission to open | Extra permissions |
| --- | --- | --- |
| Counter / place order | `order:create` | |
| Pay an order | `order:pay` | Without it, place still works and the order stays unpaid |
| Edit an order | `order:update` or `order:create` | |
| Today’s orders and History | `order:read` | |
| Change kitchen / order status | `order:update_status` or `kitchen:update` | |
| Cancel an order | `order:cancel` | |
| Kitchen board | `kitchen:read` | Moving a ticket needs `kitchen:update` or `order:update_status` |
| Riders | `rider:read` | |
| Stats | `report:read` | |
| Expenses | `expense:read` | Create `expense:create`, edit `expense:update`, delete `expense:delete` |
| Cash closing | `cash_closing:read` | Save float and post closing need `cash_closing:create` |
| Customers search / create | `customer:read`, `customer:create`, `customer:update` | |
| Switch branch | `branch:read` | |
| More, Layout | none | Layout is local only |

Cashier-like roles (`CASHIER`, `TAB_ORDER_TAKER`, or `requiresItemReduceApproval`) must get another staff member’s email and password before they reduce or delete a line on an order that already exists. New lines and quantity increases do not need that approval.

| Method | Path | Body |
| --- | --- | --- |
| POST | `/orders/authorize-item-reduce` | `{ email, password }` |

Restaurant admin and super admin are not cashiers. Cashiers on Stats and Expenses are locked to **today**. Admins can pick a date range.

Full permission strings the backend knows (only the table above is used by this POS):

`restaurant:create|read|update|delete|manage_permissions`, `user:create|read|update|delete|manage_permissions`, `role:create|read|update|delete|manage_permissions`, `branch:create|read|update|delete`, `menu:create|read|update|delete`, `table:create|read|update|delete`, `customer:create|read|update|delete`, `waiter:create|read|update|delete`, `payment_type:create|read|update|delete`, `rider:create|read|update|delete`, `order:create|read|update|update_status|pay|cancel`, `kitchen:read|update`, `expense:create|read|update|delete`, `cash_closing:read|create`, `report:read`, `dashboard:read`, `log:read`.

---

## 4. Look and type

Font: **Montserrat**, weights 400, 500, 600, 700. Fallback: Segoe UI, system UI, sans-serif.

Monospace, only where a code is shown: **IBM Plex Mono**.

Light counter colors:

| Token | Hex |
| --- | --- |
| Page background | `#e8f0fe` to `#f6f9ff` top to bottom |
| Surface | `#ffffff` |
| Border | `#d9e4f5` |
| Text | `#0f172a` |
| Muted text | `#64748b` |
| Dark buttons | `#1e293b` |
| Success | `#15803d` |
| Danger | `#dc2626` |
| Corner radius | 12px |

Do not use a generic orange for the light counter. Soft action colors are literal hex, not a theme token that remaps orange to slate.

The app title is `{branch name} · Safinity RMS`.

Navigation:

- Home is the counter.
- Today’s orders.
- Kitchen.
- More: History, Riders, Stats, Expenses, Cash closing, Layout.

Bottom navigation stays on those desk screens. The light counter is full screen.

---

## 5. What loads after sign-in

For the selected branch, in parallel where possible:

| Method | Path | Query |
| --- | --- | --- |
| GET | `/menu/catalog` | `branchId`, optional `restaurantId` |
| GET | `/tables` | `branchId`, `isActive=true`, optional `restaurantId` |
| GET | `/waiters` | same |
| GET | `/riders` | same |
| GET | `/payment-types` | same |
| GET | `/delivery-charges` | same |
| GET | `/orders` | today’s range for the branch |

Catalog prices depend on the current order type:

- Dine in uses `prices.dineIn`
- Take away uses `prices.takeAway`, then `prices.dineIn`
- Delivery, Foodpanda, and Bites use `prices.delivery`, then `prices.dineIn`

Each product can have variations and choice groups. A group has `minChoices` and `maxChoices`. The line price is the channel price plus variation delta plus selected choice prices.

Choice payload on an order item:

```
choices: [{ choiceGroupId, choiceId }]
```

Identical lines merge: same product, variation, note, and choice set become one row with a higher quantity.

Menu search filters the current category by product name. Category chips include All plus each catalog category.

---

## 6. Counter and cart

Order types come from `user.restaurant.orderTypes`. If that list is empty, use Dine In, Take Away, Delivery, Foodpanda, Bites.

| Code sent to the API | Channel | Label |
| --- | --- | --- |
| `DINE_IN` | dine-in | Dine In |
| `TAKE_AWAY` | takeaway | Take Away |
| `DELIVERY` | delivery | Delivery |
| `FOOD_PANDA` | foodpanda | Foodpanda |
| `BITES` | bite | Bites |

Changing type clears fields that do not apply:

- Leaving dine-in clears table and waiter.
- Leaving delivery clears rider.
- Leaving Foodpanda or Bites clears the platform order number.
- Address is not cleared when the type changes.

### Required before save or pay

| Type | Required |
| --- | --- |
| Every order | At least one item. Account needs `order:create`. |
| Dine in | A table. If it is missing, open the table picker and do not save. |
| Delivery, Foodpanda, Bites | A non-empty address. If it is missing, open the customer/address popup and do not save. |
| Foodpanda, Bites | A platform order number (`externalRef`). If it is missing, toast and do not save. |
| Delivery-like, when the branch has delivery tiers | A chosen delivery charge. |
| Pay now | A payment type and an amount paid greater than 0. |

Optional fields must not block the order. Guest name, phone, waiter, and rider are optional. Table, address, and an out-of-range delivery without an explicit charge are not optional.

### Branch closed

Hours come from `branch.openingTime` and `branch.closingTime` (`HH:mm`) in `branch.timezone`. If either time is missing, do not block.

The branch is open when now is inside the window. If close time is less than or equal to open time, the window crosses midnight.

While closed:

- Do not add a new line.
- Do not increase a quantity.
- The existing cart can still be paid, edited down, or cleared.
- Toast: `Branch is closed. Opens today|tomorrow at {time}.`

### Tables

A table cannot be picked when its status is `OCCUPIED`, `RESERVED`, or `OUT_OF_SERVICE`, or when another live order already holds it.

A live hold is status `PENDING`, `RECEIVED`, or `PREPARING` (or prep `new`, `received`, `preparing`). `READY`, `DISPATCHED`, and `CANCELLED` do not hold the table.

The table already on the order being edited stays selectable.

`POST /orders` or `PATCH /orders/:id` can return **409** if the table was taken. Mark that table occupied and show the server message.

Sending a dine-in order sets the table to occupied locally. Moving the order to Ready sets it back to available locally.

### Customers

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/customers` | `restaurantId`, `search`, `isActive=true` |
| POST | `/customers` | create |
| PATCH | `/customers/:id` | update |

If the guest is not a saved customer, the order notes include `Guest: {name}`. The invoice prints Name only when there is a real name. It does not print “Walk-in”.

### Delivery charge

| Method | Path | Query |
| --- | --- | --- |
| GET | `/delivery-charges` | branch list of radius tiers |
| GET | `/delivery-charges/quote` | `branchId` and either `distanceKm` or `lat` + `lng` |

Tiers are `{ id, radiusKm, charge, label }`, active only, sorted by radius.

If the branch has tiers, the cashier must pick one or accept a quote. Quote `matched: false` means the distance is outside the range. The cashier can still type a charge override. An empty override on a tiered branch blocks the order.

Service charge defaults to `branch.serviceFee`. Delivery charge defaults to `branch.deliveryFee` only when there are no tiers. Both can be edited on the cart. They are sent as numbers on the order.

### Tax

Use the payment type’s own `tax` when it is greater than 0. Otherwise card uses `branch.cardTaxPercent` and everything else uses `branch.cashTaxPercent`.

`taxInclusive` comes from the branch.

- Exclusive: tax is `round(afterDiscount * percent / 100, 2)`. Total is after-discount + tax + service + delivery.
- Inclusive: tax is `round(afterDiscount * percent / (100 + percent), 2)`. Total is after-discount + service + delivery. Tax is not added again.

Discount cannot exceed the item subtotal.

### Cart actions

- Pay later: create the order with no pay call.
- Pay now: create, then pay.
- Print: after a successful place. See Printing.
- Discount: edits `discountAmount`.
- Save changes: only while an existing order is loaded into the cart.

---

## 7. Create, edit, pay, cancel

### POST `/orders`

```
{
  branchId,
  restaurantId,
  orderType,
  tableId,
  waiterId,
  customerId,
  riderId,
  paymentTypeId,
  notes,
  discountAmount,
  taxPercent,
  serviceCharge,
  deliveryCharge,
  deliveryDistanceKm,
  deliveryRadiusChargeId,
  deliveryAddress,
  items
}
```

`orderType` is one of `DINE_IN`, `TAKE_AWAY`, `DELIVERY`, `FOOD_PANDA`, `BITES`.

`tableId` is set only for dine-in. `riderId` and `deliveryAddress` are set only for delivery, Foodpanda, and Bites. Other ids are omitted when empty.

`deliveryAddress`:

```
{
  line1,
  phone,
  notes,
  lat,
  lng
}
```

`notes` on the address is the platform order number. The order-level `notes` string can also contain `Guest: …` and `Ref: …` on separate lines.

`items`:

```
{
  menuItemId,
  variationId,
  quantity,
  notes,
  choices: [{ choiceGroupId, choiceId }]
}
```

### PATCH `/orders/:id`

Same body as create, without requiring `branchId`. Used when the cashier saves an edited order. Editable only while the order is not paid, not cancelled, and not dispatched.

If they also pay on save, call pay after the patch. If they lack `order:pay`, keep the update and leave it unpaid.

### POST `/orders/:id/pay`

```
{
  paymentTypeId,
  amountPaid,
  amountReturn,
  notes
}
```

`amountPaid` must be greater than 0. `amountReturn` is the change. `notes` is an optional transaction or wallet reference.

### POST `/orders/:id/cancel`

```
{ reason }
```

Do not cancel by sending status `CANCELLED` through the status endpoint. The status control tells the cashier to use cancel.

### PATCH `/orders/:id/status`

```
{ status }
```

`status` is `RECEIVED`, `PREPARING`, `READY`, or `DISPATCHED`.

### GET `/orders` and GET `/orders/:id`

List query used by the app: `branchId`, `restaurantId`, `from`, `to`, `page`, `limit`.

`from` and `to` are ISO datetimes for the Karachi day, not bare dates.

The app pages with `limit=100` until a short page, and stops after 20 pages.

### Status words

| API `status` | App prep | Orders filter group |
| --- | --- | --- |
| `PENDING` | received | Received |
| `RECEIVED` | received | Received |
| `PREPARING` | preparing | Preparing |
| `READY` | ready | Preparing |
| `DISPATCHED` | dispatched | Dispatched |
| `CANCELLED` | cancelled | Cancelled |

Payment status on the order is `unpaid`, `partial`, or `paid` (the API sends uppercase; the app lowercases it).

An order leaves **Today** when it is cancelled, or when it is both paid and dispatched. A paid order that is still in the kitchen stays on Today. History can show every status.

An order can be edited until it is paid, cancelled, or dispatched. Offline orders cannot be edited until they have a server id.

---

## 8. Today’s orders and History

Both screens are the same list. History is read-only.

### Today

- Source: orders already loaded for the branch, plus any offline tickets.
- Keep tickets whose `createdAt` is today in Asia/Karachi.
- Drop tickets that are closed (cancelled, or paid and dispatched), except while the device is offline. Offline, keep the on-device copies so the cashier can still see them.
- Search matches order number, guest, waiter, table, or item.
- Empty guest, table, waiter, or items show **N/A**. Do not show the word Ticket. The label is the order number, or `Order`.
- Cards show payment, type, and source (`POS` or the API `source`) as badges. Today’s card does not repeat the status in the header, because the footer already has it. The table name sits at the right of that badge row, with the waiter when there is one. Do not show “Walk-in” or the customer name in that row. Do not show “due”. The total stays at the top right.
- Footer: status dropdown (Received, Preparing, Dispatched), Pay, Print, Edit. Cancel lives in the order drawer.
- Cards and table are both available. The toggle is icon only.

### History

- Needs `order:read`.
- Loads `GET /orders` for the selected Karachi date range.
- Same search and the same type, payment, and status badges.
- Footer and the table Actions column are print only. No pay, no edit, no status change.
- History cards keep the status badge because there is no status dropdown.

### Filters

Row 1: search, Refresh, cards/table icons.

Row 2: date range on History only, then three groups separated by a thick vertical bar:

1. Order type: All, then the restaurant’s types. Tap the active type again to clear.
2. Payment: All, Paid, Unpaid, Partial.
3. Status: All, Received, Preparing, Dispatched, Cancelled.

### Order drawer

Narrow side panel. Shows type, source, order number, status, payment, items, and total. Actions that Today allows: print, edit, pay, cancel. History: print only. Do not print a guest line that only says Walk-in or the customer name in the header.

---

## 9. Kitchen

Needs `kitchen:read`. Two columns:

| Column | Tickets | Button | Next status |
| --- | --- | --- | --- |
| Preparing | not ready, not dispatched, not cancelled | Ready | `READY` |
| Ready | status ready | Dispatch | `DISPATCHED` |

A ticket older than 12 minutes can alert. Dispatching or marking ready needs `kitchen:update` or `order:update_status`.

Station chips filter items by station name: All, Grill, Hot Kitchen, Fryer, Cold, Pastry, Bar. Items without a matching station stay out of a specific station filter.

---

## 10. Riders

Needs `rider:read`. Data is `GET /riders`.

Each card shows name, vehicle, phone, and how many of today’s orders still name that rider and are not dispatched.

Free / On delivery is **local UI only**. The current POS does not call an API when that toggle changes. Do not invent a rider-status endpoint. Assigning a rider to an order is done on the order (`riderId`).

---

## 11. Stats

Needs `report:read`. Cashiers are fixed to today. Admins pick from, to as `YYYY-MM-DD`.

| Method | Path | Query |
| --- | --- | --- |
| GET | `/reports/sales` | `branchId`, `from`, `to` |
| GET | `/reports/menu-consumed` | `branchId`, `from`, `to` |
| GET | `/expenses` | same range, used on the printed report |

Print report opens a sales report: logo, branch, cashier, date, sales totals, payments, expenses, items sold. Font is Montserrat. Important figures and the net line stay bold. The report is a narrow centered column, not stretched across the page.

The on-screen stats use the sales report and the menu-consumed report. The print button has a printer icon.

---

## 12. Expenses

Needs `expense:read`.

| Method | Path | Body |
| --- | --- | --- |
| GET | `/expenses` | query `branchId`, `isActive=true`, `limit`, `from`, `to`, optional `search`, `category` |
| POST | `/expenses` | `{ branchId, title, category, amount, notes, expenseDate }` |
| PATCH | `/expenses/:id` | same fields, no need to repeat branchId |
| DELETE | `/expenses/:id` | |

`amount` must be greater than 0. Empty category becomes `Other`. `expenseDate` is `YYYY-MM-DD`. Cashiers can only use today. Create needs `expense:create`, update needs `expense:update`, delete needs `expense:delete`.

---

## 13. Cash closing

Needs `cash_closing:read` to open. Create needs `cash_closing:create`.

| Method | Path | Body or query |
| --- | --- | --- |
| GET | `/cash-closings/summary` | `branchId` |
| PUT | `/cash-closings/opening-float` | `{ branchId, openingFloat }` |
| POST | `/cash-closings` | see below |
| GET | `/cash-closings` | `branchId`, optional `from`, `to`, `page`, `limit` |
| GET | `/cash-closings/:id` | one closing |

The summary is the source of truth:

```
expected = openingFloat + cashSales - cashExpenses
counted = sum of denomination × count
variance = counted - expected
```

Negative variance is **Short**. Zero is **Balanced**. Positive is **Over**.

Cash sales are paid or partial orders in the shift whose payment type name matches `/cash/i`. The server does this. Do not recompute it from the device order list.

Denominations, in this order: 5000, 1000, 500, 100, 50, 20, 10.

One closing per branch per business date. If `alreadyClosed` is true, show the posted counts and who posted it, and do not post again. Opening float cannot be changed after close (the server returns 409).

Post body:

```
{
  branchId,
  denominations: [
    { value: 5000, count: 2 },
    { value: 1000, count: 5 },
    { value: 500, count: 0 },
    { value: 100, count: 10 },
    { value: 50, count: 0 },
    { value: 20, count: 0 },
    { value: 10, count: 0 }
  ],
  notes
}
```

`carryForwardFloat` defaults to true on the server: the counted total becomes the next shift’s opening float. The POS does not send that flag.

Screen: business date and shift hours, four figures (Opening, Cash sales, Expenses, Expected), opening float edited inside the Opening figure, denominations in two columns, then one bar with an optional note, the counted total, the variance, and Post closing. It should fit without scrolling.

---

## 14. Printing

After a successful `POST /orders` (and after pay, if pay was requested), print the placed order. Do not print on edit. Do not block the cashier on the printer. A print failure toasts `Print failed: …` and does not roll back the order.

Gate: `user.branch.printSettings.useQzTray`.

- `false`: browser customer invoice only. No kitchen ticket from the browser.
- `true`: no browser print dialog at all. Print through QZ Tray to the named printers. If QZ is off, toast to start QZ Tray. If this device’s MAC is not in the branch printer list, toast that the terminal is not set up. Do not fall back to the browser.

MAC is read from QZ networking and stored on the device. On focus, if QZ is on and a MAC is stored, refresh:

| Method | Path |
| --- | --- |
| GET | `/branches/:branchId/print-settings/by-mac?mac=` |

That returns the print flags plus the matched `device`, or a null device. Matching on the server is trim + lowercase. The app also compares MACs with separators removed.

Print flags that matter:

- Customer receipt goes to the device’s customer printer.
- Kitchen tickets follow category maps when `kotPrinters` exist. Unmapped or empty category uses `masterKotPrinter`.
- `printMultiplePrinters` true sends jobs together. False sends them one after another. Category maps are still used.
- `separateKotsOnSinglePrinter` true prints one ticket per category. False merges categories that share a printer.
- `kotItemFontSize` `small` is 13px item names, `large` is 20px.
- `kotSelectionType === 'item'` falls back to one master ticket.
- `stickerPrinting` is ignored. There is no sticker layout.

Customer invoice (browser or QZ HTML), 80mm, Montserrat:

- Branch logo from `branch.logoUrl`.
- Branch name, address, then `branch.contacts` (skip empty and all-zero placeholders).
- Title: Customer Invoice.
- One row per field, label left, value right. Skip a field with no value. Do not print dashes, N/A, or Walk-in.
- Dine-in prints the table. Delivery, Foodpanda, and Bites print the address, and the address may wrap.
- Then order number, items with prices, totals, PAID or UNPAID, “Powered By Safinity Solutions 😉”, and the print time.
- Totals omit discount, tax, service, and delivery when they are zero.

Wait until the font and images have loaded before calling print.

Offline orders do not use QZ. They can print a local slip in the browser.

---

## 15. Offline

The device can be forced offline, or the app pauses itself after two network failures.

A new order while offline is stored locally with an id `local:…` and an order number `OFF-#####`. It is marked source POS and status PENDING. When the network returns, the app sends `POST /orders` and then `POST /orders/:id/pay` if it was pay-now. The notes include `Offline: {localId}`.

Status changes and cancels made offline are queued and sent later to the status and cancel endpoints. Edits are not queued. The cashier must wait until the order exists on the server.

Do not QZ-print an offline order.

---

## 16. Layout setting

Layout is local only. There is no API.

- `light`: the touchscreen counter this spec describes. This is the default the stores should ship.
- `classic`: the older warm counter. Same data and same endpoints.

Switching layout does not change tickets, the menu, or payments.

---

## 17. Endpoint index

Prefix every path with the API root (`…/api/v1`).

| Method | Path | Used for |
| --- | --- | --- |
| POST | `/auth/login` | Sign in |
| POST | `/auth/refresh` | New access token |
| POST | `/auth/logout` | Sign out |
| GET | `/auth/me` | User, restaurant, branch, print settings, hours |
| GET | `/branches` | Branch picker |
| GET | `/menu/catalog` | Products and categories |
| GET | `/tables` | Table picker |
| GET | `/waiters` | Waiter picker |
| GET | `/riders` | Rider picker and Riders screen |
| GET | `/payment-types` | Pay methods |
| GET | `/delivery-charges` | Radius tiers |
| GET | `/delivery-charges/quote` | Distance quote |
| GET | `/customers` | Guest search |
| POST | `/customers` | New guest |
| PATCH | `/customers/:id` | Update guest |
| POST | `/orders` | Place order |
| GET | `/orders` | Today and History |
| GET | `/orders/:id` | One order |
| PATCH | `/orders/:id` | Save an edit |
| POST | `/orders/:id/pay` | Take payment |
| POST | `/orders/:id/cancel` | Void |
| PATCH | `/orders/:id/status` | Kitchen and order status |
| POST | `/orders/authorize-item-reduce` | Approve a quantity decrease |
| GET | `/expenses` | Expenses and the sales-report print |
| POST | `/expenses` | New expense |
| PATCH | `/expenses/:id` | Edit expense |
| DELETE | `/expenses/:id` | Delete expense |
| GET | `/reports/sales` | Stats and print |
| GET | `/reports/menu-consumed` | Stats items |
| GET | `/cash-closings/summary` | Drawer screen |
| PUT | `/cash-closings/opening-float` | Opening float |
| POST | `/cash-closings` | Post the count |
| GET | `/cash-closings` | Past closings |
| GET | `/cash-closings/:id` | One closing |
| GET | `/branches/:id/print-settings/by-mac` | This terminal’s printers |

The tablet app should not call admin write APIs for menu, tables, or print-settings. Those are configured in the admin panel. The POS only reads them.
