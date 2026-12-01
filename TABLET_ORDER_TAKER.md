# Safinity POS — Tablet order-taker spec

Build the same POS as a **tablet order-taker**. Use the **blue light counter only**. Do not ship the classic orange theme, orange accents, or the warm cream background.

This document is the full integration and UI map of the current web POS (`src/`), written so a mobile/tablet app can match behavior, not just screenshots.

---

## 1. What the tablet app is

A touch-first restaurant counter:

- Sign in with an RMS user.
- Pick a branch. Menu, tables, waiters, riders, payment types, tax, and delivery tiers all belong to that branch.
- Take an order on one screen: **menu on the left, cart on the right**.
- Place it (pay now or pay later), print the kitchen ticket once, and keep the customer invoice available later.
- Run today’s orders, kitchen, riders, expenses, sales/menu reports, and cash closing from a More menu.

Default layout key in the web app is `light`, which turns on `html.theme-blue`. The tablet app should behave as if that is the only layout. Ignore `classic`.

---

## 2. Blue theme only

Do not use orange (`#f97316` and the Tailwind orange scale) for buttons, nav, badges, or page background. In the web app those orange classes are remapped to slate **only** when `theme-blue` is on. On a tablet, hard-code the blue palette so nothing can fall back to orange.

### Page

| Token | Hex | Use |
| --- | --- | --- |
| Background top | `#e8f0fe` | Screen gradient start |
| Background bottom | `#f6f9ff` | Screen gradient end |
| Surface | `#ffffff` | Cards, cart, dialogs |
| Border | `#d9e4f5` | Inputs, cards, dividers |
| Text | `#0f172a` | Primary text |
| Muted | `#64748b` | Labels, hints |
| Accent / primary button | `#1e293b` | Primary buttons, selected chips, active nav |
| Accent pressed | `#0f172a` | Pressed primary |
| Soft fill | `#eef3fb` / `#f1f5f9` | Secondary chips, search field |
| Success | `#15803d` text, `#16a34a` fill, `#dcfce7` / `#bbf7d0` wash | Pay, paid, ready |
| Danger | `#dc2626` / `#b91c1c` on `#fee2e2` | Cancel, delete, errors |
| Warning / edit | `#b45309` / `#92400e` on `#fff4d6` / `#ffedd5` | Edit, discount, received status |
| Print | `#0369a1` on `#e0f2fe` | Print |
| Shadow | `0 2px 10px rgba(30, 41, 59, 0.08)` | Cards |
| Dock shadow | `0 18px 40px -16px rgba(30, 41, 59, 0.28)` | Cart / drawer |
| Radius | `12px` controls, `16px` cards, full pill for chips | |
| Font | Montserrat, or system UI if Montserrat is not bundled | 14px base |

### Status colors (literal hex, not theme tokens)

| Status | Header | Select / chip |
| --- | --- | --- |
| Received | `#ffedd5` / `#9a3412` | `#ffedd5` border `#fdba74` |
| Preparing | `#fde68a` / `#92400e` | same family |
| Dispatched | `#e7e5e4` / `#44403c` | stone |
| Cancelled | `#fee2e2` / `#991b1b` | red |
| Paid pill | `#16a34a` background, white text | |

### Action colors

| Action | Color |
| --- | --- |
| Pay / Pay now | green `#16a34a` |
| Pay later | light, white or `#f8fafc` with slate text |
| Edit | `#fff4d6` / `#b45309` |
| Print | `#e0f2fe` / `#0369a1` |
| Discount | amber `#fff4d6` |
| Dispatch | green `#16a34a` |
| Offline | `#fff4d6` / `#92400e` |
| Online | white with slate border |

### Rules

- Primary buttons are **slate `#1e293b`**, not orange.
- Amount fields are **plain text inputs** (`inputMode: decimal` or `numeric`). No spinner arrows. Accept digits and one decimal point only. Quantity still uses explicit + / − buttons, not a number spinner.
- Cards stay compact: small padding, `text-sm` titles, short buttons (`height ~32–40`). Do not use oversized display headings on list screens.
- Images on menu cards use `object-fit: cover`.

---

## 3. API contract

| Item | Value |
| --- | --- |
| Base | `VITE_API_URL` or `https://rms-api.unfoldpk.com/api/v1` |
| Auth | `Authorization: Bearer <accessToken>` |
| Login body | `{ "email", "password" }` |
| Refresh body | `{ "refreshToken" }` |
| Envelope | `{ success, data, message }` — clients use `data` |
| Errors | `message` on the JSON body. Surface `error.message`. Status is on the error (`401`, `403`, `404`, `409`, `422`). |
| Ids | Mongo ObjectId, 24 hex. Never send slugs like `cash` or `later` as an id. If the id is not 24 hex, omit it (`null` / do not send). |
| Lists | Response may be an array or `{ items \| data \| results \| rows }`. |
| Query default | Most branch lists: `branchId`, `isActive=true`. Add `restaurantId` for super admin when the user has one. |
| Images | Absolute URLs stay as-is. Relative paths become `{api origin}/uploads/...`. |

### Session

1. `POST /auth/login` → store access token, expiry, refresh token, user.
2. Before a call, if the access token is missing or expires within 30s, `POST /auth/refresh`.
3. On `401`, refresh once and retry the same request.
4. `GET /auth/me` after login to fill the user (role, permissions, restaurant).
5. `POST /auth/logout` with the refresh token, then clear local session.
6. Network probe: `GET /auth/me` with a short timeout. Any HTTP status means online. A failed fetch means offline. `navigator.onLine === false` is also offline.

### Permissions

`SUPER_ADMIN` can do everything. Everyone else needs the permission string on `user.permissions`.

| Permission | Used for |
| --- | --- |
| `branch:read` | Branch list, delivery-charge list/quote |
| `order:read` | Order list |
| `order:create` | Place order. Also allows opening the editor. |
| `order:update` | Edit order |
| `order:pay` | Take payment |
| `order:update_status` | Kitchen / today status changes |
| `order:cancel` | Cancel |
| `expense:read` `expense:create` `expense:update` `expense:delete` | Expenses |
| `report:read` | Sales and menu reports |

If a permission is missing, hide the button or show a one-line “no access” message. Do not invent a fallback that still calls the API.

---

## 4. Tablet navigation

Portrait and landscape both work. Landscape is the main counter.

### Shell

- Top bar, always visible on the counter:
  - Back (goes to More)
  - **New order** (clears the cart after confirm if it has lines)
  - **Online / Offline** pill with a count of unsent orders
  - Refresh menu
  - Today’s orders
  - Kitchen
  - More
  - Account (name, role, branch, email, phone, log out)
  - Fullscreen is optional on tablet
- No shift open, no shift name, no “Evening shift”.
- If more than one branch and the user has `branch:read`, a branch picker. Changing branch reloads the desk.
- A slim amber bar only when offline or when orders are waiting to sync.

### Routes

| Screen | Path idea | Who |
| --- | --- | --- |
| Counter | `/` | Order taker, all day |
| Today’s orders | `/orders` | Same |
| Kitchen | `/kitchen` | Kitchen display, can be the same app |
| More | `/more` | Hub |
| History | `/history` | Read-only past orders |
| Riders | `/riders` | Compact cards |
| Stats | `/stats` | Sales + menu consumed |
| Expenses | `/expenses` | CRUD |
| Cash closing | `/cash` | Local drawer count |
| Layout settings | not needed | Blue only. Do not offer classic/orange. |

Bottom nav on a phone-sized tablet: Home, Orders, Kitchen, More.

---

## 5. Sign-in and desk load

### UI

Centered card on the blue gradient. Email, password (show/hide), primary **Sign in** button in `#1e293b`. Error in red under the form. Boot screen: “Getting the kitchen ready…”.

### After sign-in, load this desk bundle for the branch

Run in parallel, then cache it on the device so the counter still opens offline:

| Call | Purpose |
| --- | --- |
| `GET /branches?isActive=true` | Branch list. Read `name`, `location.lat/lng`, `deliveryFee`, `serviceFee`, `cashTaxPercent`, `cardTaxPercent`, `taxInclusive`. |
| `GET /menu/catalog?branchId=` | Categories and items. Optional `restaurantId`. |
| `GET /tables?branchId=&isActive=true` | Tables |
| `GET /waiters?branchId=&isActive=true` | Waiters |
| `GET /riders?branchId=&isActive=true` | Riders |
| `GET /payment-types?branchId=&isActive=true` | Payment types (`name`, `tax`, no meaningful `code`) |
| `GET /delivery-charges?branchId=&isActive=true` | Radius tiers. Needs `branch:read`. On 403, use an empty list. |
| `GET /orders?branchId=&limit=100` | Open vs history split. Needs `order:read`. |

Restaurant order types come from the user/restaurant payload and are normalized to:

| Code | Channel | Label |
| --- | --- | --- |
| `DINE_IN` | dine-in | Dine In |
| `TAKE_AWAY` | takeaway | Take Away |
| `DELIVERY` | delivery | Delivery |
| `FOOD_PANDA` | foodpanda | Foodpanda |
| `BITES` | bite | Bites |

If the restaurant has no types, still offer these five.

Refresh button reloads the desk with force (ignore cache).

---

## 6. Counter (main order screen)

### Layout

- Landscape: menu column flexes, cart is **about 32% width, max 400px**, on the **right**.
- Search sits at the top of the menu column, not above the whole screen. Max width about `36rem`.
- Category chips under search, horizontal scroll, selected chip is slate.
- Product grid under that. Unavailable items are not addable.
- Cart header: “New order” or “Edit {orderNumber}”, item count, clear.
- No Save button on the cart.
- Bottom of cart: service and delivery as two separate amount fields, discount, totals, **Pay later** and **Pay now**.

### Menu card

- Photo covers the card (`object-fit: cover`).
- Name, price for the **current order type**.
- Do **not** print deal contents on the card.
- Tap adds immediately if the item has no required choices and no variations.
- Otherwise open the item dialog.

### Price by channel

From `prices` on the item, variation, or choice:

- Dine-in → `dineIn`
- Takeaway → `takeAway` (fallback `dineIn`)
- Delivery, Foodpanda, Bites → `delivery` (fallback `dineIn`)

Variation price stored on the line is the **delta** from the item base (`variation price − base`). Line unit price is base + variation delta + selected choice prices.

### Item dialog

- Variations: single select.
- Choice groups: checkboxes, not radios.
- Limits: if `minChoices` is 0 and `maxChoices` > 1, the cashier must select **max** (max 2 means select 2). If min > 0, they must select between min and max.
- Hint text: “Select 2 choices.” / “Select at least 1 and up to 3 choices.”
- Deal lines are **not** shown here. They appear on the cart line and on the order after the deal is added, as `{qty} x {name}`.
- Notes / instructions per line.
- Quantity stepper.
- Payload choices are `{ choiceId, choiceGroupId }` from the selection map. Not choice names.

### Cart line

- Name, variation, choice names with their own prices (choice prices are not folded into a single mystery total).
- Deal contents under the line: `2 x Item`.
- Line price shown is size price (`itemPrice`, base + variation) × qty. Choice prices listed separately.
- Stepper, edit, remove.
- Cart width stays narrow. Buttons in the cart are small.

### Cart chips (context)

Show only what the order type needs.

| Type | Required before place | Optional |
| --- | --- | --- |
| Dine-in | Table | Waiter, guest name |
| Takeaway | — | Guest name, phone |
| Delivery | Address | Phone, zone, lat/lng, rider, guest name |
| Foodpanda / Bites | Address and platform order number | Phone, lat/lng, guest name |

- **Guest name** is optional. It is not a customer field. If there is no `customerId`, store `Guest: {name}` in `notes`.
- **Waiter** is optional on dine-in. `GET /waiters` already loaded.
- **Table**: if dine-in and Pay later is tapped with no table, open the table picker instead of only toasting.
- **Delivery address**: if delivery / foodpanda / bites and Pay later is tapped with no address, open the customer dialog. Do not only toast.
- Foodpanda / Bites still require the platform reference before place (`externalRef` → `deliveryAddress.notes` and a `Ref:` notes line).

### Table picker

Group by floor (`Main floor`, `Floor 1`, …).

A table is locked (disabled) when:

- Status is `OCCUPIED`, `RESERVED`, or `OUT_OF_SERVICE`, or
- Another live order on that table is `PENDING`, `RECEIVED`, or `PREPARING`.

`READY`, `DISPATCHED`, and `CANCELLED` do **not** lock the table in the picker. The order being edited keeps its own table selectable.

If place/update returns **409** and the message mentions “table”, mark that table occupied, clear it from the cart, and show the server message.

### Customer dialog

- Search `GET /customers?restaurantId=&search=&isActive=true` after 2+ characters.
- Create `POST /customers` with `{ name, phone, address }` when a new name is typed and there is no id.
- Fields by type: name, phone, address, latitude, longitude, zone (delivery), platform order number (foodpanda/bites).

### Charges on the cart

Two inputs, never one combined line.

| Field | Rule |
| --- | --- |
| Service | If the cashier has not typed a value, use `branch.serviceFee`. Typing a number (including 0) overrides it. |
| Delivery | Only for Delivery, Foodpanda, and Bites. |

Delivery resolution on the cart:

1. If the cashier typed `deliveryCharge` (including 0), that is an explicit override.
2. Else if they picked a radius chip, use that tier’s charge.
3. Else if they quoted a distance or lat/lng, use the quote.
4. Else if the branch has **no** active tiers, use `branch.deliveryFee`.
5. Else delivery stays empty and place is blocked: “Choose a delivery radius or enter a distance.”

Non-delivery order types send `deliveryCharge: 0` and no radius fields.

Radius UI, under the delivery field, only for delivery-like types when tiers exist:

- Chips: `{label} · {charge}`. Smallest tier where `radiusKm >= distance` is what the server matches.
- Distance text field + **Quote**.
- Quote by distance: `GET /delivery-charges/quote?branchId=&distanceKm=`
- Quote by pin: `GET /delivery-charges/quote?branchId=&lat=&lng=` (needs branch `location.lat/lng`).
- Apply `deliveryCharge`, `deliveryDistanceKm`, `deliveryRadiusKm`, `deliveryRadiusChargeId`.
- `422` or `matched: false` → toast, do not apply a fee. Out of range blocks place unless the cashier typed an explicit charge (supervisor override).

There is **no** hardcoded 200 delivery fee.

### Discount

Amount off the subtotal, not a percent. Cannot exceed the subtotal. Amber button opens a numeric text field.

### Totals

```
discount = min(subtotal, typed discount)
taxable = subtotal - discount
if taxInclusive:
  tax = taxable * percent / (100 + percent)
  total = taxable + service + delivery
else:
  tax = taxable * percent / 100
  total = taxable + tax + service + delivery
```

Tax percent:

1. If the selected payment type has `tax > 0`, use that.
2. Else if the method is card, use `branch.cardTaxPercent`.
3. Else use `branch.cashTaxPercent`.
4. A type tax of 0 means “not set”, so the branch rate is used.
5. Always **send** the resolved `taxPercent` on place. Sending 0 would block the server fallback.

Show subtotal, discount, tax (with percent and “incl.” when inclusive), service, delivery, total. Tax row is not a fixed 15%.

### Pay later

1. Validate table / address / platform ref / radius as above. Open the right dialog instead of failing when table or delivery address is missing.
2. Open the print window **before** the await (popup blockers).
3. `POST /orders` with `paymentTypeId` null unless a real “pay later” payment type id exists.
4. Print **customer** invoice and **kitchen** ticket immediately.
5. Kitchen ticket is only printed this once. It is not offered again on Today’s orders.

### Pay now

Dialog lists payment types from `GET /payment-types` (not a hardcoded cash/card list). Kind is inferred from the **name**:

| Name contains | Kind |
| --- | --- |
| pay later / later / unpaid | later |
| credit / account | credit |
| mix | mixed |
| easy | easypaisa |
| jazz | jazzcash |
| card / visa / master / debit | card |
| cash | cash |
| anything else | cash |

- Cash: amount received, change, quick amounts.
- Mixed: cash part + card part must equal the total.
- Card: optional approval code.
- Easypaisa / JazzCash: wallet number and transaction id required.
- Credit: account name.
- Refuse pay now if there is no real payment-type ObjectId.
- `POST /orders`, then if still unpaid and the user has `order:pay`, `POST /orders/:id/pay`.

Pay body:

```json
{
  "paymentTypeId": "<objectId>",
  "amountPaid": 1200,
  "amountReturn": 0,
  "notes": "optional txn or wallet"
}
```

### Place order body

`POST /orders`

```json
{
  "branchId": "<required>",
  "restaurantId": "<optional objectId>",
  "orderType": "DINE_IN",
  "tableId": "<dine-in only>",
  "waiterId": null,
  "customerId": null,
  "riderId": null,
  "paymentTypeId": null,
  "notes": "Guest: Ali\nRef: FP-100",
  "discountAmount": 0,
  "taxPercent": 16,
  "serviceCharge": 0,
  "deliveryCharge": 120,
  "deliveryDistanceKm": 4.2,
  "deliveryRadiusChargeId": "<optional>",
  "deliveryAddress": {
    "line1": "House 12",
    "phone": "0300...",
    "notes": "FP-100",
    "lat": 31.47,
    "lng": 74.4
  },
  "items": [
    {
      "menuItemId": "<id>",
      "variationId": null,
      "quantity": 1,
      "notes": "",
      "choices": [{ "choiceId": "<id>", "choiceGroupId": "<id>" }]
    }
  ]
}
```

Server delivery resolution (same order the tablet should display before send):

1. Explicit `deliveryCharge` wins (still store distance and tier if sent).
2. Else `deliveryRadiusChargeId` (distance must fit the tier if both are sent).
3. Else match `deliveryDistanceKm` to the smallest active tier with `radiusKm >= distance`.
4. Else haversine from branch location to `deliveryAddress.lat/lng`.
5. Else `branch.deliveryFee` or 0 when there are no active tiers.
6. If tiers exist and the distance is past all of them → **422** `DELIVERY_OUT_OF_RANGE`. Do not clear the cart.

Non-delivery types ignore radius and send delivery charge 0.

Duplicate radius is an admin concern (409). Tablet only quotes and applies.

### Edit order

Allowed when the user has `order:update` or `order:create`, and the order is not paid, not cancelled, and not dispatched.

`PATCH /orders/:id` with the same cart fields. Changing address, distance, or tier recalculates the fee while the order is editable.

Offline orders (`local:` ids) cannot be edited until they sync. Toast that.

Pay-now on edit: patch, then pay if still unpaid.

### After a successful new order

- Clear the cart but keep order type and payment type.
- Occupy the table locally.
- Upsert into today’s list.
- Print kitchen once (window opened before the request).

---

## 7. Orders

### List

`GET /orders?branchId=&restaurantId=&limit=100`

Map each order:

| App field | API |
| --- | --- |
| id | `id` |
| orderNumber | `orderNumber` |
| createdAt | `createdAt` |
| type | `orderType` normalized |
| table / tableId | `tableName` / `tableId` |
| waiter / waiterId | `waiterName` / `waiterId` |
| rider / riderId | `riderName` / `riderId` |
| customer | `customerName`, else notes line `Guest: …` |
| phone, address, lat, lng | `deliveryAddress` |
| externalRef | `deliveryAddress.notes` |
| paymentStatus | lowercased `paymentStatus` |
| paymentTypeId / name | `paymentTypeId` / `paymentTypeName`. Ignore `paymentTypeCode`. |
| amount | `total` |
| received / balance | `amountPaid`, `total - amountPaid` |
| prepStatus | from `status` (below) |
| apiStatus | raw status |
| tax, discount, service, delivery | as returned |
| deliveryDistanceKm, deliveryRadiusKm, deliveryRadiusChargeId | as returned |
| items | `menuItemId`, `quantity`, `unitPrice`, `variationName`, `choices[]`, `notes`, `station` / `kitchenName` |

Status map:

| API `status` | App status | Label |
| --- | --- | --- |
| `PENDING` | received | Received |
| `RECEIVED` | received | Received |
| `PREPARING` | preparing | Preparing |
| `READY` | preparing | Preparing (do not show Ready or Pending) |
| `DISPATCHED` | dispatched | Dispatched |
| `CANCELLED` | cancelled | Cancelled |

Sending status:

| UI | API |
| --- | --- |
| Received | `RECEIVED` (not `PENDING`) |
| Preparing | `PREPARING` |
| Dispatched | `DISPATCHED` |

`PATCH /orders/:id/status` body `{ "status": "RECEIVED" }`. Needs `order:update_status`. Do not use this endpoint to cancel.

### Today’s orders UI

- Title “Today’s orders”. No date picker. Only the local calendar day (`createdAt` in local time, not UTC midnight).
- Cards and table toggle.
- Filters: search, order type, payment (all / paid / unpaid / partial), status (all / received / preparing / dispatched / cancelled).
- Card height fixed, about **248px**. Header (number, guest, amount, paid pill, status, type), scrollable item list with bullets and deal lines, footer time.
- **Status dropdown is editable** here. Only three options: Received, Preparing, Dispatched. The whole select is filled with the status color.
- Actions: Pay (green, if not paid and not cancelled), Print (customer + provision only, **no kitchen**), Edit (amber).
- Drawer: details, print, edit, take payment, cancel (`order:cancel`). No separate “move status” button; the dropdown is the control.
- **Hide the order only when it is paid and dispatched.**  
  - Paid but not dispatched → still on Today.  
  - Dispatched but not paid → still on Today.  
  - Paid and dispatched → Today hides it; it remains in History.  
  - Cancelled → hide from Today immediately.
- Dispatched filter on Today can still find unpaid dispatched tickets.

### History

Same screen, `source=history`, read-only (no status change, no pay, no edit). Date filter uses a local `YYYY-MM-DD` (do not parse that string as UTC). Includes dispatched.

### Cancel

`POST /orders/:id/cancel` body `{ "reason" }`. Prompt for an optional reason. Free the table locally (`AVAILABLE`).

### Collect payment on an existing order

Same pay dialog as pay now, against the balance.

`POST /orders/:id/pay` with the pay body above.

---

## 8. Kitchen

One column only: **Received**.

- Tickets: new, received, and preparing. Not cancelled. Not dispatched.
- Each ticket: order number, elapsed time, type, table, items with station, variation, choices, deal lines, item note. Checkbox marks an item ready **locally only** (not an API call).
- One button: **Dispatch** (green). Sets `DISPATCHED`. The ticket leaves the kitchen.
- No Ready column, no Pending label, no New label, no separate Dispatch column.
- Late: older than 12 minutes, red border and a repeating tone.
- Optional ready-bell can be omitted. Do not label anything “Bell on ready”.
- Drag-and-drop is optional. Do not dispatch just because a card was dropped on the same column.
- Station filter chips: All, Grill, Hot Kitchen, Fryer, Cold, Pastry, Bar. Filter items by `station`.

Dispatch does **not** remove the order from Today’s orders unless it is also paid.

---

## 9. Delivery charges (read-only on the tablet)

Configured in admin, not on the tablet. Tablet only lists and quotes.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/delivery-charges?branchId=&isActive=true` | `branch:read` |
| GET | `/delivery-charges/quote?branchId=&distanceKm=` | `branch:read` |
| GET | `/delivery-charges/quote?branchId=&lat=&lng=` | `branch:read` |

Tier: smallest active row with `radiusKm >= distanceKm`. Example 3 km → 80, 5 km → 120, 10 km → 200. Distance 12 with no covering tier → 422.

`branch.deliveryFee` is only the flat fallback when there are **no** active tiers, or when the cashier sends an explicit charge.

Errors: 409 duplicate radius (admin), 404 missing tier/branch, 422 out of range, 422 quote missing distance and lat/lng.

Deactivating a restaurant or branch deactivates its tiers. Reload tiers with the branch.

---

## 10. Riders

`GET /riders?branchId=&isActive=true`

Card fields: `name`, `phone`, `vehicleType` + `vehicleNumber`, `isActive`.

### UI

Small cards, 2–4 columns. Not large tiles.

- Name on one line, vehicle and phone on the next, `{n} active` if that rider name is on a non-dispatched open order.
- Two short buttons: **Free** and **On delivery**.

The current web app stores Free / On delivery **on the device only**. There is no status API in the POS client. The tablet may do the same unless a rider-status endpoint is added later. Assigning a rider on an order is `riderId` on create/update.

---

## 11. Expenses

Base `/expenses`. Always send `branchId`. Date filter `from` and `to` (`YYYY-MM-DD`).

| Method | Path | Permission |
| --- | --- | --- |
| POST | `/expenses` | `expense:create` |
| GET | `/expenses?branchId=&from=&to=&isActive=true&limit=200` | `expense:read` |
| PATCH | `/expenses/:id` | `expense:update` |
| DELETE | `/expenses/:id` | `expense:delete` (soft) |

Create / update body:

```json
{
  "branchId": "<create only>",
  "title": "Gas cylinder",
  "category": "Utilities",
  "amount": 4500,
  "notes": "Kitchen",
  "expenseDate": "2026-11-30"
}
```

Suggested categories: Utilities, Kitchen, Staff, Supplies, Repair, Other. Category is free text with those suggestions.

### UI

- Compact header “Expenses” and the range total on the right.
- Date chips: Today, This week (Monday–today), This month, plus two date fields.
- One tight form: title, category, amount, date, notes, Add. Edit fills the same form (Update / Cancel).
- Rows: title, category · date · notes, amount, edit, delete.
- Amount is a text field, numbers only.
- Empty: “No expenses in this range.”
- 403: “This account cannot view expenses.”

These expenses are what reports subtract to get `netSales`. Cash closing should use **today’s** expense total from this API, not a fake local list.

---

## 12. Stats (sales + menu)

Both calls need `report:read`, `branchId`, `from`, and `to`. 422 if dates are missing or `from > to`.

| Method | Path |
| --- | --- |
| GET | `/reports/sales?branchId=&from=&to=` |
| GET | `/reports/menu-consumed?branchId=&from=&to=` |

### Sales `summary`

| Field | Meaning |
| --- | --- |
| `orderCount` | Orders in range |
| `grossSales` | Sum of `order.total` where status ≠ cancelled |
| `collected` | Sum of `amountPaid` |
| `subtotal`, `discountAmount`, `taxAmount`, `serviceCharge`, `deliveryCharge`, `complementaryAmount` | Breakdown |
| `expenses` | Active expenses with `expenseDate` in range |
| `netSales` | **`grossSales - expenses`** |

Also: `byDay[]` `{ date, orderCount, sales, collected }`, `byOrderType[]` `{ orderType, orderCount, sales }`, `byPaymentType[]` `{ paymentTypeName, orderCount, sales, collected }`, `byPaymentStatus[]`.

### Menu

`summary`: `uniqueItems`, `totalQuantity`, `totalRevenue`.

`items[]`: `menuItemId`, `name`, `quantity`, `revenue`, `orderLines`.

`variations[]`: same plus `variationId`, `variationName`.

Non-cancelled orders only. Sort by quantity descending.

### UI

Same date chips as expenses.

Four small metrics in one row:

1. Gross sales
2. Expenses
3. **Net sales** (green wash `#f0fdf4` / `#166534`)
4. Orders, with collected as a hint

Then one segmented control, not five big cards:

- By day (thin bar + count + sales)
- Order type
- Payment
- Menu (item, qty, revenue)
- Variations

Loading and “Nothing in this range.” stay one line. No giant “Tonight” dashboard and no client-side fake stats.

---

## 13. Cash closing

Local only. Not an API in this app.

- Denominations: 5000, 1000, 500, 100, 50, 20, 10. Count fields are integer text inputs.
- Expected = opening float + cash sales on loaded orders − **today’s expenses from the API**.
- Show expected, counted, over/short.
- Save locally and toast “Drawer closing saved”.
- Do not bring back shift open/close.

Opening float in the web app is still a local constant. Keep a setting or a stored float rather than inventing a shift.

---

## 14. Offline mode

### When

- Device reports offline, or `GET /auth/me` cannot be reached → automatic offline.
- Cashier can force **Offline** from the header even when the network is up.
- Turning Offline off probes the network. If it is still down, orders stay queued.

### While offline

- Counter still uses the cached menu, tables, waiters, riders, payment types, and tiers.
- Place order does **not** call the API. Validate the cart the same way.
- Save a queue item in **local storage** (survives refresh): create body, optional pay body, desired status, and a display order.
- Ticket number `OFF-` + last 5 digits of time.
- Notes include `Offline: local:{id}` so a duplicate is visible.
- Show it on Today and on the kitchen as “Waiting to send”.
- Print customer + kitchen from the local order.
- Status changes and a later payment are stored on the queue item.
- Cancel removes it from the queue. Do not send it.
- Edit is blocked until sync.

### When back online and not manually offline

Send the queue **one by one**:

1. `POST /orders` with the saved body.
2. If a pay body exists, `POST /orders/:id/pay`.
3. If status was moved past received, `PATCH /orders/:id/status`.
4. Replace the local ticket with the server order.

Stop the queue on a network failure. On 4xx, keep that ticket, store `syncError` on the row, continue with the next. **Send now** clears errors and retries. Header count is the queue length.

Do not sync while manual offline is on.

---

## 15. Printing

| Document | When |
| --- | --- |
| Kitchen ticket | Once, at the moment a **new** order is placed (pay now or pay later). Not on edit. Not in the Today’s orders print menu. |
| Customer invoice | Pay later prints it immediately. Also available any time from Today, History, and the pay-success screen. |
| Provision invoice | Reprint from Today / History / success screen. Not automatic. |

Open the print window in the same tap, before any await.

Invoice rows when the amount is &gt; 0: discount, tax (with percent, “incl.” if inclusive), service, delivery (`up to {deliveryRadiusKm} km` when present), total. Deal lines print as `{qty} x {name}`.

Guest name on the slip comes from notes `Guest:`.

---

## 16. More hub

Small tiles, two to four columns, not big cards.

| Tile | Goes to |
| --- | --- |
| History | Earlier tickets, with date filter |
| Riders | Who is out |
| Stats | Sales and menu |
| Expenses | Costs in a date range |
| Cash closing | Count the drawer |
| Layout | **Do not include.** Tablet is blue only. |

Header: “More”, open-order count, latest ticket number and amount.

---

## 17. Account and errors

Profile sheet: initials, name, role name, branch, email, phone, log out.

Toasts, not alert boxes, except cancel reason (a short prompt is fine).

| Status | Show |
| --- | --- |
| 401 | Session expired, go to sign-in |
| 403 | No access for that action |
| 404 | Missing order, tier, or branch |
| 409 table | “This table is already occupied…” and lock the table |
| 409 radius | Admin only |
| 422 | Server `message` (out of range, missing dates, missing branch) |
| Network | Save the order offline if it was a place-order call |

Do not clear the cart when place fails.

---

## 18. Build order for the tablet

1. Blue theme tokens and sign-in.
2. Branch desk: catalog, tables, waiters, riders, payment types, tax, delivery tiers.
3. Counter: menu left, cart right, choices, deals, charges.
4. Place, pay, edit, cancel.
5. Today’s orders with the 3-status dropdown and paid+dispatched removal.
6. Kitchen: Received → Dispatch.
7. Offline queue.
8. Expenses, stats, riders, cash.
9. Print customer / provision / one-time kitchen.

Do not port the orange classic home, shift UI, or a Ready/Pending/New status.
