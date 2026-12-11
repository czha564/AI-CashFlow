### AI Cashflow User Manual (Leasing Broker / Property Manager Scenario)

This manual explains how to operate the system end-to-end using a rental-property cashflow loop: **Contracts & Payment Terms (AR/AP) → Home (Worklist + Calendar) → Project-level rollups → Cash Flow analytics + AI Insight + Chat**.

---

### 1. Core concepts (align these terms before you start)

#### 1.1 Actors
- **Tenant**: pays rent to the property manager on a recurring schedule
- **Landlord**: pays management fees to the property manager; receives remittance payouts from the property manager
- **Property Manager (You)**: collects, pays, settles, monitors risk, and forecasts cashflow
- **Vendors**: maintenance/repairs, cleaning, insurance, council rates, utilities, etc.

#### 1.2 System objects mapped to rental operations
- **Customer**: a counterparty entity (Tenant / Landlord / Vendor are all “Customers” in the system)
- **Project**: a reporting dimension such as a building / complex / property group (e.g. `Apartment | CBD | 12 Queen St`)
- **Contract**: a receivable or payable agreement that drives cashflow
- **Payment Term**: each scheduled invoice/payment line under a contract (most workflows revolve around these)

#### 1.3 Direction = AR / AP
- **RECEIVABLE (AR)**: cash expected to flow **into** your organization (rent, management fees)
- **PAYABLE (AP)**: cash expected to flow **out of** your organization (owner remittance, vendor bills)

#### 1.4 Payment Status (how “on-time vs overdue” is tracked)
The system calculates status based on **Due Date**, **Paid Amount**, and **Paid Date**:
- **PENDING**: not fully paid and not overdue yet
- **PARTIAL**: partially paid (paid amount < term amount)
- **PAID**: fully paid (paid amount ≥ term amount)
- **OVERDUE**: due date has passed and the term is not fully paid

---

### 2. Product map (modules you will use)

- **Home**: Activity Feed (open items) + Schedule (calendar)
- **Contracts**: contract list + AR/AP filtering + contract detail + payment-term editing + invoice upload/preview + original contract preview/download + deletion
- **Add Contract**: desktop upload + mobile QR upload + AI extraction review
- **Customers**: counterparty master data + search + behavior analysis (trust score, overdue profile)
- **Projects**: property/building rollups (AR/AP progress and related contracts)
- **Cash Flow**: week/month/quarter/year analytics + AI Insight (with item drill-down) + Chat Q&A
- **Account**: sign-in, sign-out, session timeout handling

---

### 3. First-time setup (recommended sequence)

> Principle: build **dimensions** first (Projects/Customers), then load **contracts & schedules** (Contracts/Payment Terms), then operate via Home and Cash Flow.

#### 3.1 Create Projects (make properties reportable)
Where: **Projects**
- Use one Project per building / complex / managed entity
- Naming suggestion: `Property Type | Area | Address`

#### 3.2 Create Customers (tenants / landlords / vendors)
Where: **Customers**
- **Customer Name**: match the contract’s official name (helps AI matching later)
- **Registration/Tax ID**: treated as unique; duplicates will be rejected
- **Contact Email / Person**: for recognition and follow-up

---

### 4. Add Contracts (desktop upload + mobile QR upload + AI review)

Where: **Contracts → Add Contract**

#### 4.1 Desktop upload (PDF/image)
- Upload triggers AI extraction and opens a **Review** step.
- In Review, two choices directly affect reporting:
  - **Transaction Type (IN/OUT)**  
    - IN → RECEIVABLE (AR)
    - OUT → PAYABLE (AP)
  - **Category (Fixed/Variable)**  
    - Fixed: predictable recurring items (rent, monthly management fee)
    - Variable: volatile items (repairs, one-off vendor bills)
- Recommended in Review:
  - link a **Project**
  - validate / adjust the **Payment Schedule** (payment terms)

#### 4.2 Mobile QR upload (field-friendly scanning & photos)
- The Add Contract page generates a QR code
- Scan on mobile, capture a photo / pick a file, upload
- Desktop page will move into Review after processing
- Common message: **Session expired / Refresh QR** (reopen the page to regenerate)

#### 4.3 AI “Customer not found” and “party mismatch” notes
- **Customer not found**: extracted counterparty does not exist in your org’s customer list  
  - create the Customer during the flow and continue
- **Party mismatch warning**: the document does not appear to belong to the current org/account  
  - review the account/org context; proceed back to list if confirmed

---

### 5. Scenarios (step-by-step workflows)

These scenarios are the quickest way for a new user to learn the system in context. Each scenario uses the same structure:
- **Scenario Description**: the business story
- **User Actions**: the actions you take in the product

> Level 2 detail: we include the **key fields** you should maintain (Due Date / Paid Amount / Paid Date / Policy) and what **status changes** you should expect.

#### Scenario 1: Collecting Rent from Tenants (Receivable Contract)
**Scenario Description**  
A property management agency manages rental properties on behalf of landlords. Each month, the agency needs to collect rent from tenants and track whether payments are made on time.

**User Actions**
1. **View contract list**  
   Open the Contracts page and filter to **receivable** to focus on tenant rent contracts.  
   What to look for: **Client (tenant name)**, **Amount**, **Signed Date**, **Progress**, and any **Abnormal** flags.
2. **Open a rental contract**  
   Open the contract detail panel to review the rent schedule (payment terms).  
   What to look for: the current month’s term(s), their **Due Date**, and current **Status**.
3. **Record the rent payment**  
   In the relevant payment term, maintain: **Paid Amount** and **Paid Date**.  
   Expected outcomes:
   - Paid Amount < Amount → **PARTIAL**
   - Paid Amount ≥ Amount → **PAID**
   - Due Date passed + not fully paid → **OVERDUE**

#### Scenario 2: Owner Remittance to Landlords (Payable Contract)
**Scenario Description**  
After collecting rent, the property manager remits funds to the landlord (typically rent collected minus any applicable fees). The agency needs to track remittance schedules and whether payouts are made on time.

**User Actions**
1. **View contract list**  
   Open the Contracts page and filter to **payable** to focus on owner remittance contracts.  
   What to look for: landlord name as **Client**, scheduled remittance amounts, and upcoming **Due Date** patterns.
2. **Open a remittance contract**  
   Open the contract detail panel and review payment terms for the current settlement period.
3. **Record the remittance payout**  
   For the relevant remittance term, update **Paid Amount** and **Paid Date**.  
   Expected outcomes follow the same rule set (PARTIAL / PAID / OVERDUE based on due date and paid amount).

#### Scenario 3: Paying Vendor Bills (Payable, usually Variable)
**Scenario Description**  
The agency arranges maintenance/services (plumbing, cleaning, insurance, council rates) and pays vendor invoices. These costs are often variable and can create short-term cash pressure.

**User Actions**
1. **View contract list**  
   Open the Contracts page and filter to **payable**. Identify vendor contracts (Client = vendor name).
2. **Open a vendor contract**  
   Review its payment terms and locate the term that represents the vendor invoice/bill.
3. **Capture invoice & schedule**  
   Maintain key term fields:
   - **Invoice Date** (when the bill is issued)
   - **Payment Policy** (Net 7 / Net 30 / Due on Receipt, etc.) to derive a sensible **Due Date**
   - **Due Date**
4. **Record the payment**  
   Update **Paid Amount** and **Paid Date** when paid.  
   Expected outcomes: PARTIAL / PAID / OVERDUE based on due date and paid amount.

#### Scenario 4 (Change story): Partial → Overdue → Catch-up (Receivable lifecycle)
**Scenario Description**  
A tenant pays part of the rent before the due date, the remaining amount becomes overdue, and then the tenant catches up later.

**User Actions**
1. **Open the tenant rent contract**  
   Locate the rent term for the period and note its **Due Date** and **Amount**.
2. **Record a partial payment**  
   Enter a **Paid Amount** less than the term amount (and set **Paid Date**).  
   Expected status: **PARTIAL**.
3. **Handle overdue**  
   If the due date passes and the term is still not fully paid, the term should be treated as **OVERDUE**.
4. **Record catch-up payment**  
   Update **Paid Amount** to the full amount (and set the final **Paid Date**).  
   Expected status: **PAID**.

#### Scenario 5 (Change story): Vacancy Month (AR drops, AP remains)
**Scenario Description**  
A unit is vacant for a period: there is no rent receivable for that month, but property-related payables (insurance, council rates, basic upkeep) still occur.

**User Actions**
1. **Confirm rent receivable is absent for the vacant period**  
   On the tenant rent contract, ensure there is no rent payment term scheduled for the vacancy month (or the term amount is not present for that period).
2. **Ensure fixed property payables are scheduled**  
   On the relevant vendor/expense contracts (payable), maintain payment terms for that month with correct **Due Date** and expected **Amount**.
3. **Track settlement outcomes**  
   Record **Paid Amount** and **Paid Date** on those payable terms as payments are made; apply the same PARTIAL / PAID / OVERDUE logic.

---

### 6. Contracts (key page): manage AR/AP agreements and payment schedules

Where: **Contracts**

> This is the operational “ledger”. You will spend most time here updating payment terms and keeping AR/AP current.

**Related Scenarios**
- Scenario 1: Collecting Rent from Tenants (Receivable Contract)
- Scenario 2: Owner Remittance to Landlords (Payable Contract)
- Scenario 3: Paying Vendor Bills (Payable, usually Variable)
- Scenario 4: Partial → Overdue → Catch-up (Receivable lifecycle)
- Scenario 5: Vacancy Month (AR drops, AP remains)

#### 6.1 Contract list: what you can see and why it matters
Each contract row typically includes:
- **Title**
- **Client (Customer)**
- **Contract Number/ID**
- **Amount**
- **Signed Date**
- **Status (Normal/Abnormal)**
- **Progress**: aggregated from payment terms (`paid_amount / amount`)

**Example: Collecting rent from tenants (Receivable contract)**  
When you need to collect monthly rent, filter the list to **receivable** to quickly focus on tenant rent agreements. Use **Progress** to spot partial payers before they become overdue.

#### 6.2 Filtering & searching (recommended daily routine)
- Search by title / client / contract number
- Filter by type:
  - **receivable**: rent, management fees
  - **payable**: owner remittance, vendor bills
- Filter by status: Normal / Abnormal (flag risky or problematic contracts)
- Sort by date / amount / client

**Example: Owner remittance run (Payable contract)**  
Before paying landlords, filter to **payable** and sort by upcoming due dates to prepare settlement batches.

#### 6.3 Contract detail: the control center for a single agreement
Opening a contract allows you to:
- Edit contract-level fields (where applicable)
  - **Total Amount**
  - **Associated Project**
  - **Purchase Order #** (optional)
  - **Payment Terms Summary**
  - View-only indicators such as **Direction** and **Cashflow Type**
- Manage the schedule (Payment Details / Payment Terms)
  - Add a term (one-off or recurring)
  - Edit a term (dates, amounts, paid info)
  - Delete a term
- Manage attachments
  - Upload and preview **invoice files** (typically vendor bills)
  - Preview/download the **original contract document**

**Example: Vendor repair payment (Payable + Variable)**  
Open the vendor contract, add a one-off term such as `Emergency Repair`, attach the invoice, set its due date, and record payment once processed.

#### 6.4 Payment Terms (most important): recommended field usage
Within a payment term, you can maintain:
- **Payment Name**: use business semantics, e.g. `Rent - 2026-02`, `Remittance - Week 3`, `Plumbing Repair`
- **Amount**
- **Invoice Date**
- **Payment Policy** (e.g. Net 7 / Net 30 / Due on Receipt)  
  - used to derive a suggested **Due Date** from the invoice date
- **Due Date**
- **Paid Amount**
- **Paid Date**
- **Invoice file**: upload and preview the bill/invoice

**How status changes (what you should expect)**
- Paid Amount < Amount → **PARTIAL**
- Due Date passed + not fully paid → **OVERDUE**
- Paid Amount ≥ Amount → **PAID**

**Example: Partial rent payment**  
If a tenant pays half of the rent, record Paid Amount as the partial value. The term becomes **PARTIAL**, the contract progress increases, and the remaining balance stays visible in Home/AI lists until settled.

---

### 7. Home (key page): daily worklist + calendar for AR/AP operations

Where: **Home**

**Related Scenarios**
- Scenario 1: Collecting Rent from Tenants (Receivable Contract)
- Scenario 2: Owner Remittance to Landlords (Payable Contract)
- Scenario 3: Paying Vendor Bills (Payable, usually Variable)
- Scenario 4: Partial → Overdue → Catch-up (Receivable lifecycle)
- Scenario 5: Vacancy Month (AR drops, AP remains)

#### 7.1 Activity Feed (open items)
Home summarizes unsettled items by direction:
- **Receivable Inflow**: outstanding incoming (rent/fees you still need to collect)
- **Payable Outflow**: outstanding outgoing (remittances/bills you still need to pay)

**Example: Daily rent collection check**  
Use Receivable Inflow to see how many tenant terms remain unsettled. Open the relevant contract from the feed, record payment, then return to Home to confirm the outstanding total decreases.

#### 7.2 Schedule (calendar)
The calendar shows AR/AP activity by date and helps you manage spikes:
- rent due clusters
- landlord remittance dates
- large vendor bills

**Example: Cash pressure day**  
If multiple vendor bills and a landlord remittance fall on the same week, the calendar helps you identify the peak day and proactively validate cashflow on the Cash Flow page.

---

### 8. Cash Flow (key page): analytics + AI Insight + Chat

Where: **Cash Flow**

**Related Scenarios**
- Scenario 1: Collecting Rent from Tenants (Receivable Contract)
- Scenario 2: Owner Remittance to Landlords (Payable Contract)
- Scenario 3: Paying Vendor Bills (Payable, usually Variable)
- Scenario 4: Partial → Overdue → Catch-up (Receivable lifecycle)
- Scenario 5: Vacancy Month (AR drops, AP remains)

#### 8.1 Timeframes (week / month / quarter / year)
Use different timeframes for different decisions:
- **Week**: near-term operational pressure (e.g., repair bill + remittance in the same week)
- **Month**: rent/fee cycles and month-end position
- **Quarter/Year**: trend-level comparisons

The chart separates “actual” and “future/projection” segments to support forecasting.

**Example: Emergency repair shock (Variable AP)**  
After adding a large repair term, switch to **Week** and **Month** to see how outflow affects Net Flow now vs. the monthly rollup.

#### 8.2 AI Performance Insight (and item drill-down)
AI Insight provides narrative and drill-down lists (Items) typically across:
- **AR Overdue**: which receivables are overdue
- **AR Next 30 Days**: expected incoming in the next 30 days
- **AP Next 30 Days**: expected outgoing in the next 30 days
- **Overdue Aging (AR)**: aging buckets for overdue receivables
- **Fixed vs Variable**: how stable vs volatile items shape cashflow
- **Action Plan + Risk Watchlist**: suggested actions and watchlist

**Example: Overdue rent follow-up**  
Open **AR Overdue → Items** to see which tenant contracts/terms are late, then jump back to Contracts to update Paid Amount / Paid Date after follow-up.

#### 8.3 Chat (ask like a finance analyst)
Ask scenario-driven questions using your operational context:
- “Which projects have the largest AP in the next 30 days?”
- “If a tenant delays payment by 2 weeks, how does that affect next month’s net flow?”
- “What are the top drivers of variable outflow this month?”

---

### 9. Projects (rollups): property/building view of AR/AP health

Where: **Projects**

You can view per-project:
- related contracts
- AR progress (received / total receivable)
- AP progress (paid / total payable)

Recommended use:
- compare buildings/areas by rent inflow strength vs. repair volatility
- spot projects where AP is rising faster than AR collection

---

### 10. Customers: counterparty master data + behavior profile

Where: **Customers**

#### 10.1 Customer list & search
Search by name / tax ID / contact person / email. Create new customers when AI extraction cannot match.

#### 10.2 Behavior stats (trust score & overdue profile)
The behavior side panel supports:
- **Incoming (Receivables)**: how the customer pays you (on-time rate, overdue frequency, avg/max delay, trust score)
- **Outgoing (Payables)**: how you pay the customer (useful for vendors/landlords)

Recommended use:
- identify high-risk tenants (frequent/long delays)
- identify vendors with heavy billing volume and time-critical payments

---


### 11. Best practices (keep data clean and analysis-ready)

- **Naming conventions**
  - Project: `Type | Area | Address`
  - Contract: “who → who + purpose”, e.g. `Lease - Unit 101 (Tenant)`, `Management Fee (Landlord)`, `Remittance (Landlord)`, `Plumbing Service (Vendor)`
  - Payment term: include period or event, e.g. `Rent - 2026-01`, `Remittance - Week 3`, `Emergency Repair`
- **Treat payment terms as the real sub-ledger**
  - after every collection/payment, update **Paid Amount** and **Paid Date**
- **Attach invoices for vendor terms**
  - improves auditability and dispute resolution
- **Always link contracts to Projects**
  - project rollups depend on correct association

---

### 12. FAQ

- **Q: Why are IN/OUT and Fixed/Variable required in Review?**  
  A: They drive how the contract feeds AR/AP and analytics, and they impact Home totals, Cash Flow charts, and AI Insight breakdowns.

- **Q: AI says “Customer not found”. What should I do?**  
  A: Create the customer during the flow (recommended). Future extraction for the same name will match more reliably.

- **Q: How do I move a term from PENDING to PAID/PARTIAL/OVERDUE?**  
  A: Maintain **Due Date**, **Paid Amount**, and **Paid Date** on the payment term; status is computed.

- **Q: What does “party mismatch warning” mean?**  
  A: The document does not appear to belong to the current org/account context. Verify you’re using the correct account and dataset.

- **Q: Why does AI Insight refresh sometimes show a cooldown?**  
  A: To avoid rate limiting, forced regeneration may be throttled. You can still use cached insight and item drill-down.

