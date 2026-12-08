/** Product help articles (how to use TruckPilot Pro). They describe the software only, not regulations. */
export const KNOWLEDGE_ARTICLES = [
  {
    slug: "getting-started", category: "Getting started", title: "Getting started with TruckPilot Pro", sortOrder: 1,
    summary: "Set up your company, add drivers and vehicles, and upload your first documents.",
    body: "## Set up your company\n\nAfter you verify your email, enter your USDOT number. TruckPilot Pro looks up your public registration details and fills in your company profile. You can edit anything that's out of date under **Settings > Company**.\n\n## Add drivers and vehicles\n\nGo to **Drivers** and **Vehicles** to add your fleet one at a time, or use **Import from CSV** to add many at once. Your plan includes a set number of vehicles and drivers; the Billing page shows how many you're using.\n\n## Upload documents\n\nOpen **Documents** and drag files onto the upload area. Add an expiration date to get reminders before it passes.\n\n## Follow your setup checklist\n\nThe Overview page shows a setup checklist with the next steps. Each item links to the page where you complete it.",
  },
  {
    slug: "uploading-documents", category: "Documents", title: "Uploading and organizing documents", sortOrder: 1,
    summary: "Supported file types, size limits, malware scanning, versions and expiration dates.",
    body: "## Supported files\n\nYou can upload PDF, JPEG, PNG, WebP and HEIC files up to 25 MB each.\n\n## Security scan\n\nEvery file is scanned for malware before anyone can open or download it. A file that fails the scan is blocked, and you'll get an email.\n\n## Versions\n\nTo replace a document, open it and upload a new version. Older versions stay available in the version history.\n\n## Expiration dates\n\nAdd an expiration date to a document and TruckPilot Pro sends reminders before it expires, following your notification settings.\n\n## Deleting\n\nDeleted documents are hidden right away and permanently removed after the retention period shown under **Settings > Data & privacy**.",
  },
  {
    slug: "document-suggestions", category: "Documents", title: "Automatic document suggestions", sortOrder: 2,
    summary: "How suggested categories, titles and expiration dates work, and how to turn them on.",
    body: "## What it does\n\nWhen document suggestions are on, TruckPilot Pro reads new uploads after they pass the malware scan and suggests a category, a title and an expiration date.\n\n## You stay in control\n\nSuggestions are never saved automatically. Open the document, check each value against the file, edit anything that's wrong, and select **Confirm and save**. You can also dismiss a suggestion.\n\n## Turning it on\n\nAn owner can turn suggestions on or off under **Settings > Data & privacy**. It's off until an owner turns it on, and it's available on plans that include document suggestions. Files over 10 MB and HEIC photos are skipped.",
  },
  {
    slug: "driver-qualification-files", category: "Drivers", title: "Keeping driver qualification files", sortOrder: 1,
    summary: "Use the qualification file checklist on each driver's page to keep records together.",
    body: "## The checklist\n\nEach driver's page has a **Qualification file** tab with a checklist of records many carriers keep for each driver. Upload a document against an item to mark it on file.\n\n## Status\n\nEach item shows as on file, missing, processing (still being scanned) or expired.\n\n## A note on requirements\n\nThe checklist is an organizational aid. It doesn't tell you which records apply to your operation. Check the current rules on ecfr.gov and fmcsa.dot.gov.",
  },
  {
    slug: "audit-preparation", category: "Audit preparation", title: "Preparing records for an audit", sortOrder: 1,
    summary: "Create an audit workspace, gather records and download an organized package.",
    body: "## Create a workspace\n\nGo to **Audit Preparation** and create a workspace. It lists company records, records for each active vehicle, and qualification file items for each active driver.\n\n## Gather records\n\nItems fill in automatically from documents you've already uploaded. For anything missing, open the item and upload a file, link an existing document, or mark it as kept elsewhere or not applicable with a short note.\n\n## Download the package\n\nSelect **Download package** to get a ZIP with your documents organized in folders and an INDEX.csv listing every item and its status.\n\n## What it isn't\n\nThe percentage shows how many checklist records you've gathered. It is not an audit, a compliance score or a prediction of an audit outcome.",
  },
  {
    slug: "training-academy", category: "Training", title: "Using the Training Academy", sortOrder: 1,
    summary: "Take courses, pass quizzes, assign training to your team and download completion records.",
    body: "## Taking a course\n\nOpen **Training Academy**, choose a course and work through its lessons. Mark each lesson complete, then take the quiz. You can retake a quiz as often as you like.\n\n## Completion records\n\nWhen you finish every lesson and pass every quiz, you get a completion record with a verification code. It's issued by TruckPilot Pro and is not a government certification.\n\n## Assigning training\n\nOwners and fleet managers can assign courses with an optional due date and follow progress under **Team progress**.",
  },
  {
    slug: "templates", category: "Documents", title: "Downloading templates", sortOrder: 3,
    summary: "Printable forms and logs you can fill in and upload.",
    body: "Open **Templates** to download printable PDF forms such as a maintenance log, an accident register and a driver application. They're samples to adapt to your operation, not official forms. After filling one in, upload the completed copy to **Documents** so it's included in your records and audit packages.",
  },
  {
    slug: "plans-and-fleet-size", category: "Billing", title: "Plans, fleet size and extra vehicles", sortOrder: 1,
    summary: "What each plan includes, how extra vehicles and drivers are billed, and what happens at your plan's limit.",
    body: "## Included vehicles and drivers\n\nEach plan includes a number of vehicles and drivers. The **Pricing** and **Billing** pages show the current numbers.\n\n## Extra vehicles and drivers\n\nIf your plan allows extras, adding active vehicles or drivers beyond the included number adds them to your subscription automatically at the listed per-unit price. Archiving a vehicle or driver frees up the slot.\n\n## Plan limits\n\nSome plans have a maximum fleet size. When you reach it, you'll be asked to upgrade before adding more.\n\n## Payments\n\nPayments are handled by Stripe on its secure checkout page. TruckPilot Pro never sees or stores your full card number.",
  },
  {
    slug: "cancel-export-delete", category: "Account", title: "Canceling, exporting and deleting your data", sortOrder: 1,
    summary: "What happens when a subscription ends, how to export everything, and how to delete your company's data.",
    body: "## When a subscription ends\n\nYour account becomes read-only. You can still view and download your records for the retention period shown under **Settings > Data & privacy**. Owners get emails before the data is deleted.\n\n## Export\n\nOwners can download a full export (CSV files plus your documents) from **Settings > Data & privacy** at any time.\n\n## Delete\n\nOwners can schedule deletion of all company data on the same page. Deletion runs after a waiting period so you can change your mind. Billing records and security logs are kept as required for accounting and security.",
  },
  {
    slug: "partner-offers", category: "Account", title: "About partner offers", sortOrder: 2,
    summary: "How the partner marketplace works and what we share with partners.",
    body: "The **Partner offers** page lists providers for insurance, factoring, fuel cards, ELDs and drug testing. When you select a partner, you go to their website and apply directly with them. TruckPilot Pro may receive a referral fee. We don't send partners your company, driver or document information; the link carries only an anonymous reference so the partner can tell us a referral happened.",
  },
  {
    slug: "team-and-permissions", category: "Account", title: "Team members and permissions", sortOrder: 3,
    summary: "Invite your team, choose roles, and limit fleet managers to specific drivers and vehicles.",
    body: "## Roles\n\n**Owners** can do everything, including billing and deleting data. **Fleet managers** manage drivers, vehicles, documents and tasks. **Drivers** see their own records and training.\n\n## Customizing a fleet manager\n\nUnder **Settings > Team**, open a member to limit them to certain drivers and vehicles, or give them extra permissions such as viewing billing.\n\n## Removing access\n\nRemove a member from the same page. They lose access immediately.",
  },
] as const;
