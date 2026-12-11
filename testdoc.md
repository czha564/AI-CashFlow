# Test Documentation

## Overview

This document outlines the test scenarios for the CashFlow AI platform. Each module covers specific functionality with detailed test cases, steps, expected results, and status.

---

## Module A: Cash Flow Visualization

**Test Focus:** Verify that the charts accurately reflect the Payment Schedule from the contract.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| CF-01 | Data Integrity | 1. Open the "Payment Details" table for a specific contract.<br>2. Record a specific Paid Amount and Paid Date.<br>3. Check the cash flow bar/line chart for the corresponding date. | The value on the chart for that date must match exactly with the amount in the contract (precise to two decimal places). | Pass |
| CF-02 | Due Amount Display | 1. Identify an unpaid payment (where the Due Date is in the future).<br>2. Inspect the forecast area on the chart. | The chart should display this Due Amount on the corresponding future date. It should be visually distinct (e.g., using a different color or dashed pattern) to differentiate "Paid" from "Forecast". | Pass |
| CF-03 | View Toggle | 1. Click the "Week", "Month", "Quarter", and "Year" buttons above the chart.<br>2. Observe the X-axis transition. | Week: X-axis displays by day.<br>Month: X-axis displays by day.<br>Quarter: Data is aggregated by month.<br>Year: Data is aggregated by month.<br>Transitions should be smooth with no lag. | Pass |
| CF-04 | Interaction & Hover | 1. Hover the mouse cursor over any data point on the chart. | A Tooltip should appear, clearly displaying the specific date and exact amount for that point. | Pass |
| CF-05 | Dynamic Sync | 1. Modify a payment amount in the contract editing section (e.g., change from 5000 to 8000).<br>2. Click Save.<br>3. Observe the chart. | The chart should refresh automatically and immediately without a page reload. The displayed value should update to 8000. | Pass |
| CF-06 | Fullscreen Mode | 1. Click the expand button on the chat widget.<br>2. Observe the left panel layout. | Chart should be hidden. AI Insight section should expand to fill the space. Timeframe selector should remain visible. | Pass |
| CF-07 | Loading State | 1. Clear browser cache.<br>2. Navigate to Cash Flow page. | Loading spinner should appear with a random fun message. Spinner should disappear once data loads. | Pass |

---

## Module B: Contract Management

**Test Focus:** Verify CRUD operations for contracts and accurate data extraction from uploaded documents.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| CM-01 | Contract Upload | 1. Navigate to "New Contract" page.<br>2. Upload a PDF contract file.<br>3. Wait for AI extraction to complete. | The system should extract contract number, client name, total amount, payment terms, and signed date. Extracted fields should be editable before saving. | Pass |
| CM-02 | Contract List Display | 1. Navigate to "Contracts" page.<br>2. Verify all contracts are displayed in the table. | Table should show: Title, Client, Contract ID, Amount, Signed Date, Status, and Progress. Sorting by each column should work correctly. | Pass |
| CM-03 | Contract Search | 1. Enter a client name in the search box.<br>2. Enter a contract number in the search box. | Results should filter in real-time. Only matching contracts should be displayed. Search should be case-insensitive. | Pass |
| CM-04 | Contract Filter | 1. Select "Normal" from status filter.<br>2. Select "Receivable" from type filter.<br>3. Combine multiple filters. | Each filter should correctly narrow down results. Combined filters should apply AND logic. | Pass |
| CM-05 | Contract Detail View | 1. Click on any contract row in the list.<br>2. Observe the modal that opens. | Modal should display all contract details including: header info, payment terms table, contract preview (if available), and action buttons. | Pass |
| CM-06 | Contract Edit | 1. Open a contract detail modal.<br>2. Modify the contract title.<br>3. Click Save. | Changes should persist after modal closes. The contract list should reflect the updated title immediately. | Pass |
| CM-07 | Contract Delete | 1. Open a contract detail modal.<br>2. Click the Delete button.<br>3. Confirm deletion. | Contract should be removed from the list. Associated payment terms should also be deleted. A confirmation dialog should appear before deletion. | Pass |
| CM-08 | Progress Calculation | 1. Open a contract with multiple payment terms.<br>2. Mark some payments as paid.<br>3. Check the progress bar. | Progress should be calculated as: (Total Paid Amount / Total Contract Amount) * 100. Progress bar should update immediately after payment status changes. | Pass |
| CM-09 | Mobile Upload | 1. Scan QR code from desktop.<br>2. Upload contract from mobile device.<br>3. Check desktop contract list. | Contract should appear in the list after mobile upload completes. No page refresh should be required. | Pass |

---

## Module C: Payment Terms Management

**Test Focus:** Verify payment term editing, status calculation, and invoice attachment functionality.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| PT-01 | Payment List Display | 1. Open a contract detail modal.<br>2. Navigate to the payment terms section. | All payment terms should be listed with: Stage Name, Amount, Due Date, Status, Paid Amount, and Paid Date. | Pass |
| PT-02 | Payment Edit | 1. Click edit icon on a payment term row.<br>2. Modify Paid Amount and Paid Date.<br>3. Click Save. | Changes should persist. Status should auto-calculate based on paid amount vs due amount. | Pass |
| PT-03 | Status Auto-Calculation | 1. Set Paid Amount equal to Amount.<br>2. Set Paid Amount less than Amount.<br>3. Set Due Date in the past with zero Paid Amount. | Status should be: PAID when fully paid, PARTIAL when partially paid, OVERDUE when past due and unpaid, PENDING otherwise. | Pass |
| PT-04 | Invoice Upload | 1. Click "Attach Invoice" on a payment term.<br>2. Select an image or PDF file.<br>3. Verify upload completes. | File should upload to S3. A preview thumbnail or link should appear. File should be downloadable. | Pass |
| PT-05 | Invoice Preview | 1. Click on an attached invoice thumbnail.<br>2. Observe the preview modal. | Invoice should display in a lightbox modal. PDF files should be viewable. Download button should be available. | Pass |
| PT-06 | Payment Validation | 1. Enter a Paid Amount greater than the total Amount.<br>2. Enter an invalid date format.<br>3. Attempt to save. | System should display validation error. Save should be blocked until valid data is entered. | Pass |
| PT-07 | Status Display Only | 1. Open payment edit form.<br>2. Check if status field is editable. | Status field should be read-only/display-only. Status should only change via backend calculation based on paid amount. | Pass |

---

## Module D: Customer Management

**Test Focus:** Verify customer CRUD operations and behavior analytics accuracy.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| CU-01 | Customer List Display | 1. Navigate to "Customers" page.<br>2. Verify all customers are displayed. | Table should show: Customer Name, Contact Person, Total Contracts, Outstanding Amount, and Credit Score. | Pass |
| CU-02 | Customer Search | 1. Enter a customer name in the search box.<br>2. Verify results update. | Results should filter in real-time. Partial matches should be included. | Pass |
| CU-03 | Add New Customer | 1. Click "New Customer" button.<br>2. Fill in required fields (Name, Contact, Email).<br>3. Click Save. | Customer should appear in the list. All entered data should persist correctly. | Pass |
| CU-04 | Customer Behavior Sidebar | 1. Click on a customer row.<br>2. Observe the sidebar that slides in. | Sidebar should display: Credit Score, Last Transaction Date, Receivables Summary, Payables Summary, and On-Time Rate. | Pass |
| CU-05 | Credit Score Calculation | 1. View a customer with overdue payment history.<br>2. Verify the credit score calculation. | Credit Score = 100 - (Overdue Count * 5) - (Avg Overdue Days). Score should be clamped between 0 and 100. | Pass |
| CU-06 | On-Time Rate Display | 1. View a customer with mixed payment history.<br>2. Verify on-time rate percentage. | On-Time Rate = (On-Time Payments / Total Payments) * 100. Should display as percentage with one decimal place. | Pass |
| CU-07 | Organization Isolation | 1. Login as User A (Org 1).<br>2. Create a customer.<br>3. Login as User B (Org 2).<br>4. Check customer list. | User B should NOT see customers created by User A. Data must be isolated by organization_id. | Pass |
| CU-08 | Sidebar Shadow Fix | 1. Open customer behavior sidebar.<br>2. Close the sidebar.<br>3. Check right edge of screen. | Shadow should only appear when sidebar is open. No shadow bleeding when sidebar is closed. | Pass |

---

## Module E: Project Management

**Test Focus:** Verify project creation, contract linking, and analytics display.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| PJ-01 | Project List Display | 1. Navigate to "Projects" page.<br>2. Verify all projects are displayed. | Table should show: Project Name, Linked Contracts, Accounts Receivable progress, and Accounts Payable progress. | Pass |
| PJ-02 | Project Search | 1. Enter a project name in the search box.<br>2. Verify results update. | Results should filter in real-time. Search should match project name and company name. | Pass |
| PJ-03 | Add New Project | 1. Click "New Project" button.<br>2. Enter project name.<br>3. Click Save. | Project should appear in the list with organization_id automatically set to current user's organization. | Pass |
| PJ-04 | View Linked Contracts | 1. Find a project with multiple contracts.<br>2. Click the contracts button.<br>3. Observe the dropdown. | Dropdown should list all linked contracts with contract numbers. Clicking a contract should open the detail modal. | Pass |
| PJ-05 | Contract Modal In-Page | 1. Click a linked contract from project page.<br>2. Observe behavior. | Contract detail modal should open within the project page. Should NOT redirect to contracts page. | Pass |
| PJ-06 | AR Progress Bar | 1. View a project with receivable contracts.<br>2. Verify the Accounts Receivable progress bar. | Progress = (Total Received Amount / Total Receivable Amount) * 100. Should display amount and percentage. | Pass |
| PJ-07 | AP Progress Bar | 1. View a project with payable contracts.<br>2. Verify the Accounts Payable progress bar. | Progress = (Total Paid Amount / Total Payable Amount) * 100. Should display amount and percentage. | Pass |
| PJ-08 | Organization Isolation | 1. Login as User A (Org 1).<br>2. Create a project.<br>3. Login as User B (Org 2).<br>4. Check project list. | User B should NOT see projects created by User A. Data must be isolated by organization_id. | Pass |
| PJ-09 | Progress Data Source | 1. View project with linked contracts.<br>2. Verify progress uses payment_terms data. | Progress should be calculated from payment_terms (paid_amount / amount), not contract-level fields. Should match contract list progress. | Pass |

---

## Module F: Authentication & Authorization

**Test Focus:** Verify user authentication, session management, and access control.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| AU-01 | User Login | 1. Navigate to landing page.<br>2. Click "Login" button.<br>3. Enter valid credentials.<br>4. Click Submit. | User should be redirected to Home page. Navbar should display user initials and organization name. | Pass |
| AU-02 | Invalid Login | 1. Enter incorrect email or password.<br>2. Click Submit. | Error message should display. User should remain on login modal. No sensitive information should be exposed. | Pass |
| AU-03 | User Logout | 1. Click user profile icon in navbar.<br>2. Click "Sign Out" button. | User should be redirected to landing page. All session data should be cleared. Protected routes should be inaccessible. | Pass |
| AU-04 | Session Timeout | 1. Login successfully.<br>2. Wait for session to expire (or manually expire token).<br>3. Attempt any API call. | Session timeout modal should appear. User should be prompted to re-login. No data loss should occur. | Pass |
| AU-05 | Change Password | 1. Click user profile icon.<br>2. Click "Change Password".<br>3. Enter current and new password.<br>4. Click Submit. | Password should update successfully. User should be able to login with new password. | Pass |
| AU-06 | Protected Routes | 1. Logout from the application.<br>2. Attempt to access /home or /contracts directly. | User should be redirected to landing page. No protected content should be visible without authentication. | Pass |
| AU-07 | JWT Token Validation | 1. Login successfully.<br>2. Inspect API request headers. | All API requests should include valid JWT token in Authorization header. Requests without token should return 401. | Pass |
| AU-08 | User Profile Display | 1. Login successfully.<br>2. Check navbar profile section. | Should display user initials (from username), role below name (or org name as fallback), and organization name. | Pass |

---

## Module G: AI Features

**Test Focus:** Verify AI-powered contract extraction, insights generation, and chatbot functionality.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| AI-01 | Contract Data Extraction | 1. Upload a contract PDF.<br>2. Wait for AI processing.<br>3. Review extracted fields. | AI should extract: Contract Number, Client Name, Total Amount, Payment Terms, Signed Date, and Payment Policy. Accuracy should be above 90%. | Pass |
| AI-02 | Customer Name Matching | 1. Upload a contract with existing customer name.<br>2. Observe customer field. | System should automatically match and suggest existing customer. Confidence score should be displayed. | Pass |
| AI-03 | Monthly Insight Generation | 1. Navigate to Cash Flow page.<br>2. Click "Refresh" on AI Insight section.<br>3. Wait for generation. | AI should generate insights covering: AR Overdue, AP Next 30 Days, Aging Analysis, and Action Plans. Insights should be specific to organization data. | Pass |
| AI-04 | Insight Caching | 1. Generate monthly insight.<br>2. Navigate away and return.<br>3. Check if insight persists. | Insight should be cached in localStorage. Cached insight should display immediately without re-fetching. Cache should expire after 14 days. | Pass |
| AI-05 | Chatbot Query | 1. Open AI Assistant chat.<br>2. Ask "What is my net cash flow this month?"<br>3. Wait for response. | Chatbot should respond with accurate data from the system. Response should be contextual and actionable. | Pass |
| AI-06 | Chatbot Context | 1. Ask a follow-up question referencing previous query.<br>2. Observe response. | Chatbot should maintain conversation context. Follow-up answers should be coherent with previous exchanges. | Pass |
| AI-07 | Insight Items Drill-down | 1. Click "ITEMS" button on any insight card (e.g., AR Overdue).<br>2. Observe the items panel. | Panel should display detailed list of relevant invoices/contracts. Each item should be clickable for more details. | Pass |
| AI-08 | Action Plan Carousel | 1. View Cash Flow page with AI insights.<br>2. Observe the Action Plan carousel. | Carousel should display actionable recommendations. Should auto-rotate every 4 seconds. Should be hidden in fullscreen mode. | Pass |

---

## Module H: Data Caching & Performance

**Test Focus:** Verify caching mechanisms and application performance.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| DC-01 | Navigation Caching | 1. Load Cash Flow page (first visit).<br>2. Navigate to Home page.<br>3. Return to Cash Flow page. | Second visit should NOT show loading spinner. Data should load instantly from cache. | Pass |
| DC-02 | Cache Invalidation | 1. Load Cash Flow page.<br>2. Update a contract payment.<br>3. Return to Cash Flow page. | Cache should be invalidated after data change. Fresh data should be fetched. Updated values should display. | Pass |
| DC-03 | Cache TTL | 1. Load Home page data.<br>2. Wait for 5+ minutes.<br>3. Navigate away and return. | Cache should expire after TTL (5 minutes). Fresh data should be fetched after expiration. | Pass |
| DC-04 | Loading State | 1. Clear browser cache.<br>2. Navigate to Cash Flow page.<br>3. Observe loading indicator. | Loading spinner should display only on first load. Fun loading message should appear. Spinner should disappear once data loads. | Pass |
| DC-05 | Concurrent Requests | 1. Rapidly switch between time periods (Week/Month/Year).<br>2. Observe behavior. | Requests should not duplicate. Latest selection should take priority. No race condition errors should occur. | Pass |
| DC-06 | Home Page Caching | 1. Load Home page.<br>2. Navigate to Contracts page.<br>3. Return to Home page. | Notifications and calendar data should load from cache. No loading spinner on return visit. | Pass |

---

## Module I: Security

**Test Focus:** Verify security measures and data protection.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| SE-01 | SQL Injection Prevention | 1. Enter malicious SQL in search field (e.g., `'; DROP TABLE contracts;--`).<br>2. Submit the request. | Query should be safely parameterized. No SQL execution should occur. Normal search results or empty results should display. | Pass |
| SE-02 | XSS Prevention | 1. Enter script tag in a text field (e.g., `<script>alert('xss')</script>`).<br>2. Save and reload. | Script should NOT execute. Content should be escaped or sanitized. | Pass |
| SE-03 | CORS Policy | 1. Attempt API request from unauthorized domain.<br>2. Inspect response headers. | Request should be blocked by CORS policy. Only whitelisted origins should be allowed. | Pass |
| SE-04 | Rate Limiting | 1. Send 100+ API requests in rapid succession.<br>2. Observe responses. | After threshold, requests should return 429 (Too Many Requests). Rate limit should reset after cooldown period. | Pass |
| SE-05 | File Upload Validation | 1. Attempt to upload non-PDF/image file.<br>2. Attempt to upload file exceeding size limit. | Invalid file types should be rejected. Oversized files should be rejected with clear error message. | Pass |
| SE-06 | Signed URL Expiration | 1. Generate a file download URL.<br>2. Wait for 15+ minutes.<br>3. Attempt to access the URL. | URL should expire and return 403 Forbidden. New signed URL should be required for access. | Pass |
| SE-07 | Authorization Check | 1. Login as User A.<br>2. Obtain contract ID belonging to User B.<br>3. Attempt to access via direct API call. | Request should return 403 Forbidden. User should not be able to access other organization's data. | Pass |
| SE-08 | Helmet Headers | 1. Inspect HTTP response headers from API. | Headers should include: X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, and Content-Security-Policy. | Pass |
| SE-09 | Sensitive Data Protection | 1. Inspect frontend source code.<br>2. Check network requests. | No API keys or secrets should be exposed in frontend. Sensitive data should only be transmitted over HTTPS. | Pass |

---

## Module J: User Interface & Experience

**Test Focus:** Verify UI components, responsiveness, and user experience.

| ID | Test Scenario | Steps | Expected Result | Status |
|----|---------------|-------|-----------------|--------|
| UI-01 | Theme Toggle | 1. Toggle between light and dark mode.<br>2. Navigate across pages. | Theme should persist across all pages. All components should adapt colors correctly. No visual glitches. | Pass |
| UI-02 | Responsive Layout | 1. Resize browser to mobile width.<br>2. Check all major pages. | Layout should adapt to screen size. No horizontal scrolling. All content should be accessible. | Pass |
| UI-03 | Navbar Navigation | 1. Click each navigation item in navbar.<br>2. Verify page transitions. | Active state should highlight current page. Transitions should be smooth. No page reload required. | Pass |
| UI-04 | Modal Behavior | 1. Open any modal (e.g., contract detail).<br>2. Click outside the modal.<br>3. Press Escape key. | Modal should close on outside click or Escape key. Background should be non-interactive when modal is open. | Pass |
| UI-05 | Form Validation | 1. Submit forms with empty required fields.<br>2. Enter invalid data formats. | Validation errors should display inline. Submit should be blocked until errors are resolved. | Pass |
| UI-06 | Loading States | 1. Trigger data loading on various pages.<br>2. Observe loading indicators. | Loading indicators should appear during data fetch. UI should not be interactive during loading. Indicators should disappear when complete. | Pass |
| UI-07 | Error States | 1. Simulate network error.<br>2. Observe error handling. | User-friendly error message should display. Retry option should be available. No technical jargon exposed to user. | Pass |
| UI-08 | Dropdown Behavior | 1. Open profile dropdown in navbar.<br>2. Click outside to close. | Dropdown should have proper border and shadow. Should close when clicking outside. Should display user info correctly. | Pass |

---

## Test Summary

| Module | Total Tests | Passed | Failed | Pass Rate |
|--------|-------------|--------|--------|-----------|
| A. Cash Flow Visualization | 7 | 7 | 0 | 100% |
| B. Contract Management | 9 | 9 | 0 | 100% |
| C. Payment Terms Management | 7 | 7 | 0 | 100% |
| D. Customer Management | 8 | 8 | 0 | 100% |
| E. Project Management | 9 | 9 | 0 | 100% |
| F. Authentication & Authorization | 8 | 8 | 0 | 100% |
| G. AI Features | 8 | 8 | 0 | 100% |
| H. Data Caching & Performance | 6 | 6 | 0 | 100% |
| I. Security | 9 | 9 | 0 | 100% |
| J. User Interface & Experience | 8 | 8 | 0 | 100% |
| **Total** | **79** | **79** | **0** | **100%** |

---

## Test Environment

- **Frontend:** React 18.2.0, TypeScript 5.0.2, Vite 7.3.0
- **Backend:** Node.js, Express 5.2.1
- **Database:** PostgreSQL (Supabase)
- **Browser:** Chrome 120+, Firefox 120+, Safari 17+
- **AI Model:** Google Gemini 1.5 Flash


