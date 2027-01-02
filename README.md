# Order System

An order processing portal with three roles.

| | Admin | Client | Team |
|---|---|---|---|
| Create orders | Any client, with reference and assignee | Own orders | No |
| Edit or cancel orders | Before processing (can also cancel while processing) | Own, before processing | No |
| See orders | All, with client switcher | Own | Assigned only |
| Rate per unit | Sets and sees, can change it on one unpaid order | Sees | Hidden |
| Account name | Sees and changes | Sees | Enters, sees and changes |
| Edit saved tracking | Yes | No | Yes, until archived |
| Mark expired, Expired and Reprocessed labels | Yes | Hidden | Yes |
| Processing price (USD) | Sees and changes | Hidden unless admin allows | Enters and changes, saved value hidden |
| Account name, status, tracking | Sees | Sees | Sees and enters |
| Payments | Records Amount In | Sees balance and history | Hidden |
| Change own password | Yes | Yes | Yes |
| Analytics | All or per client, plus team | Own | Own |

## Workflow

1. A client or admin pastes the customer details, product link, variant, quantity, card info, and optionally the **order date** (today by default, earlier dates allowed). The charge in rupees is the client's current rate x quantity, and it stays locked on the order. Admin can give a client a different rate per unit from a chosen quantity upwards.
2. Admin assigns it, individually or in bulk, to a team member.
3. The team member can reveal the masked card info, then enters **Account Name** and **Price** to set it to **Processing**. Orders with quantity 2 or more offer one box per unit. One box is enough to start, and the rest can be added while the order is processing. Setting Processing permanently deletes the card info.
4. The team member adds **tracking** to each box. Once there is a box for every unit and each has tracking, or the team member completes it without more boxes, the order becomes **Completed** and **Payment pending**.
5. If a purchase expires while the order is processing, mark one box or the whole order **Expired**. That removes its account name, price and tracking. A fully expired order goes back to **New** and unassigned, so admin can assign it to anyone. Once it is processed again, the label changes to **Reprocessed**. The card info is already deleted, so admin or client has to add it again with Edit order if it is needed.
6. Admin records **Amount In**, applied oldest-first or to selected orders. Paid orders move to **Archive**, and any remainder stays as client credit that pays future orders automatically.

## Dashboard

Figures can be viewed by the last 7, 30, 90 or 365 days, by month, or for a custom date range. Orders always count in the period of their **order date**: one dated 30 December that is tracked and paid in January is processed and paid in December. **Month by month** lists what is still pending from each month. Admin also sees the 10 most ordered products. Days follow Pakistan time.

## Local setup

```bash
npm install
cp .env.example .env   # fill in the values
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Sign in with the seeded admin, then add clients and team members under **Clients & Team**. There is no public sign-up.

## Production

```bash
npm ci
npx prisma migrate deploy
npm run build
pm2 start ecosystem.config.js
```

Use a new, empty database. This schema replaces the earlier etsyship schema and does not migrate its data.
