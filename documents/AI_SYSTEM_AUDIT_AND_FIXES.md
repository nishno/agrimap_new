# AgriMap Pro — AI სისტემის სრული აუდიტი, მუშაობის პრინციპები, შეცდომები და გამოსწორებები

> **აუდიტის თარიღი:** 2026-12-07  
> **დაფარვის სფერო:** Server-Side Gemini Proxy (`server.ts`), `geminiService.ts`, AI Agro Analyst (`AiAnalystView.tsx`, `AiAnalysisSuite.tsx`), კლინიკური დიაგნოსტიკა (`clinicalAnalysisService.ts`), კროს-მოდულური ERP აუდიტორი (`crossModuleAnalysisService.ts`), შესყიდვის ინვოისის OCR და საწყობში მიღება (`PurchaseOrderModal.tsx`, `OrdersSection.tsx`, `InventoryView.tsx`), AI ასისტენტი და კონსოლი (`useAiAssistant.ts`, `GlobalAssistantPanel.tsx`, `AiManagementConsoleModal.tsx`), ლოკალური სწავლებადი AI (`smartLocalAiEngine.ts`, `GodAIKnowledgeEngine.ts`), კვოტები და გადახდები (`AiBalanceTopUpModal.tsx`, `catalog.ts`).

---

## 1. AI სისტემის არქიტექტურა და მუშაობის პრინციპები

AgriMap Pro იყენებს **ჰიბრიდულ 3-დონიან AI არქიტექტურას**:

1. **დონე 1 — სერვერული Gemini Proxy (`server.ts`)**:
   - ბრაუზერი არასოდეს აგზავნის მოთხოვნას პირდაპირ Google-თან და არ ამჟღავნებს `GEMINI_API_KEY`-ს.
   - ყველა მოთხოვნა მიდის Express ბექენდზე:
     - `POST /api/gemini/call` — სტანდარტული და მულტიმოდალური (ტექსტი, სურათი, PDF) გამოძახებები (`gemini-4-hydrogen`, fallback: `gemini-3.1-flash-lite`), 10-წუთიანი ტექსტური ქეშით (200 ჩანაწერი).
     - `POST /api/gemini/stream` — SSE სტრიმინგი ჩატისთვის (`gemini-4-hydrogen` → `gemini-3.1-flash-lite` ავტო-გადართვით).
     - `WS /api/gemini/live` — ხმოვანი რეალურ-დროში Live API (`gemini-4-live`, `apiVersion: 'v1beta'`).
     - `POST /api/gemini/web-search` — Google Search grounding-ით გაძლიერებული ვებ-ძიება.
     - `GET /api/gemini/status`, `POST /api/gemini/test`, `GET /api/gemini/hub-stats` — სტატუსი, კავშირის ტესტი და LAN Token Hub ტელემეტრია.
     - `GET /api/god-ai/knowledge`, `POST /api/god-ai/sync` — ლოკალური/სერვერული ცოდნის ბაზის სინქრონიზაცია (დისკზე შენახვით `.god-ai-knowledge.json`).

2. **დონე 2 — მკაცრი Cloud Vision პოლიტიკა (Strict Cloud Extraction)**:
   - ინვოისის OCR, მცენარის ფოტო-დიაგნოსტიკა, აგრო-სურათის ანალიზი და საბანკო ამონაწერის წაკითხვა **არასდროს იგონებს ყალბ ნივთებს ან ყალბ დიაგნოზს**, თუ Cloud Gemini მიუწვდომელია.
   - CSV/TXT ფორმატის ინვოისების შემთხვევაში, სისტემა რეალური ფაილის სტრიქონებიდან ლოკალურად კითხულობს ნამდვილ პოზიციებს, ერთეულებს და კატეგორიებს.

3. **დონე 3 — ლოკალური სწავლებადი AI ბირთვი (`smartLocalAiEngine.ts` + `GodAIKnowledgeEngine.ts`)**:
   - **ავტომატური სწავლა Cloud AI ანალიზებიდან**: ყოველი წარმატებული Cloud Gemini პასუხი (`executeGeminiCall`), კლინიკური დიაგნოზი (`saveClinicalRecord`), აგრო-კულტურის ანალიზი (`AiAnalystView`), კროს-მოდულური აუდიტი (`runMultiModuleAiAnalysis`), ინვოისის სკანირება (`analyzePurchaseDocument`) და AI ასისტენტის დიალოგი ავტომატურად ინახება ლოკალურ მეხსიერებაში (`agrimap_local_ai_learned_memory_v1` და `agrimap_god_ai_module_records_v1`).
   - **სწავლა ფერმის შეყვანილი მონაცემებიდან**: `GodAIKnowledgeEngine.runDeepLearningCycle` ითვლის რეალურ ევრისტიკებს შეყვანილი სამუშაო დავალებებიდან, კრეფის ჟურნალებიდან, კლინიკური ჩანაწერებიდან, საწყობის ნაშთებიდან და შესყიდვებიდან.
   - **კონტექსტური ძიება**: როდესაც Cloud AI გამორთულია ან ჩართულია „ავტონომიური ლოკალური რეჟიმი“, `generateSmartLocalTextAnswer` ეძებს მსგავს ნასწავლ ჩანაწერებს (ქართული და ინგლისური ტოკენიზაციით) + ამატებს მიმდინარე ფერმის რეალურ მაჩვენებლებს (სექტორები, საწყობის დაბალი ნაშთები, ღია დავალებები, მოსავალი, შესყიდვები).

4. **AI კვოტებისა და გადახდების მექანიზმი**:
   - **შიდა პლატფორმის კვოტა (`UserAiQuota`)**: როლის მიხედვით ყოველთვიური უფასო ლიმიტი (Founder/Root: 9,999, Admin/Manager: 100, Agronomist: 50, Independent/Buyer: 15, Employee: 10, Guest: 3) + ფასიანი კრედიტ-პაკეტები და გამოწერები.
   - **გარე Google Cloud Gemini ბილინგი**: მთელი სერვერის API გამოძახებები იხარჯება `GEMINI_API_KEY`-ის მფლობელ Google AI Studio / Google Cloud პროექტზე. ეს ორი ბალანსი დამოუკიდებელია!

---

## 2. აუდიტის შედეგად გამოვლენილი მთავარი ბლოკერი და 9 ტექნიკური შეცდომა

### კრიტიკული გარე ბლოკერი — `HTTP 402 RESOURCE_EXHAUSTED`
- **სიმპტომი**: Cloud AI მოდულები (ფოტო-დიაგნოსტიკა, ინვოისის სურათის/PDF-ის OCR, Cloud ჩატი) აბრუნებდა შეცდომას ან ვარდებოდა ლოკალურ fallback-ზე.
- **რეალური მიზეზი (დადასტურდა ლაივ ტესტით)**: სერვერში არსებული `GEMINI_API_KEY` (`AIzaSy...Ks84`) Google-ის API-დან ორივე მოდელზე (`gemini-4-hydrogen` და `gemini-3.1-flash-lite`) აბრუნებს:
  > `402 — Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.`
- **გამოსავალი**: კოდის მხრიდან ეს ბილინგის ბლოკი ვერ გადაილახება — საჭიროა Google AI Studio პროექტზე ბალანსის შევსება (`https://ai.studio/projects`) ან ახალი აქტიური `GEMINI_API_KEY`-ის მითითება **Settings > Secrets**-ში.

---

### კოდში გამოვლენილი და გამოსწორებული 9 ტექნიკური შეცდომა

| # | მოდული / ფაილი | გამოვლენილი შეცდომა | განხორციელებული გამოსწორება |
|---|---|---|---|
| **1** | `server.ts` (Live API & Stream & Sanitizer) | • Live API იყენებდა მოძველებულ `gemini-3.8-live`-ს და არ იყენებდა `apiVersion: 'v1beta'` კლიენტს.<br>• `sanitizeGeminiConfig` არ შლიდა `thinkingLevel: 'MINIMAL'`-ს `gemini-4*` მოდელებზე (იწვევს 400 შეცდომას).<br>• `/api/gemini/stream` არ იყენებდა `cleanApiKey()`-ს, არ ჰქონდა fallback `gemini-3.1-flash-lite`-ზე და იგნორირებდა `disableLocalAi`-ს.<br>• `/api/god-ai/sync` ინახავდა ცოდნას მხოლოდ RAM-ში და რესტარტზე იშლებოდა. | • Live API განახლდა **`gemini-4-live`**-ზე და დაემატა `getServerLiveGenAI()` (`apiVersion: 'v1beta'`).<br>• `sanitizeGeminiConfig` შლის `MINIMAL` `thinkingLevel`-ს `gemini-4*`-ზე.<br>• `/api/gemini/stream` იყენებს `cleanApiKey()`, fallback მოდელს და სწორ 402/429 სტატუსებს.<br>• `/api/god-ai/sync` ინახავს ჩანაწერებს `.god-ai-knowledge.json` ფაილში. |
| **2** | `Stock/OrdersSection.tsx`, `InventoryView.tsx`, `PurchaseOrderModal.tsx`, `geminiService.ts` (ინვოისის AI ანალიზი → საწყობში მიღება) | • `PurchaseOrderModal` ინვოისის ანალიზის შემდეგ ანიჭებდა სტატუსს `'Received'`, მაგრამ `OrdersSection.handleSaveOrder` **საერთოდ არ ამატებდა მასალებს საწყობში (`inventoryItems`) და არ ქმნიდა `stockTransactions`-ს!**<br>• `InventoryView.tsx`-ში `if (item.inventoryItemId)` თვლიდა `'new-item'` სტრიქონს რეალურ ID-ად და ქმნიდა დუბლიკატებს, ასევე ყველა ახალ ნივთს ხისტად ანიჭებდა `category: 'Seeds'` და `unitOfMeasure: 'kg'`.<br>• ინვოისის OCR არ ამოიღებდა ერთეულს (`unit`) და კატეგორიას (`category`). | • `OrdersSection.handleSaveOrder` სრულად გადაიწერა: `'Received'` სტატუსით შენახვისას ავტომატურად ეძებს არსებულ ნივთს (ID ან სახელით, `'new-item'` ხაფანგის გარეშე), ზრდის ნაშთს ან ქმნის ახალ ნივთს ზუსტი კატეგორიითა და ერთეულით, წერს `ADDITION` ტრანზაქციას და აჩვენებს დადასტურების შეტყობინებას.<br>• `analyzePurchaseDocument` დაემატა `unit` და `category` ველები + ქართულ-ინგლისური ავტო-კლასიფიკაცია.<br>• `PurchaseOrderModal` იყენებს ორმხრივ დამთხვევას და ასწავლის მომწოდებლის ფასებს ლოკალურ AI-ს. |
| **3** | `crossModuleAnalysisService.ts` (კროს-მოდულური AI აუდიტორი) | • ყოველთვის აბრუნებდა **4 გამოგონილ/ხისტად ჩაწერილ ანომალიას** (120 კგ ლურსმანი 2.1x, 7x MKP, 180 სთ გასხვლა vs 20 სთ დარგვა, 1.42 კგ ტარა) ფერმის რეალური მონაცემების მიუხედავად.<br>• `if (getActiveGeminiApiKey())` ბლოკავდა სერვერულ Gemini გამოძახებას, რადგან ბრაუზერში გასაღები ცარიელია! | • წაიშალა ყველა ფეიკ-ანომალია და შეიცვალა **რეალური დეტერმინისტული ანალიზით** (დაბალი ნაშთები, მაღალი ჩამოწერა, შეუსრულებელი აგრო-გეგმები, ვადაგადაცილებული დავალებები, აუწონავი კრეფის სესიები, უარყოფითი საფინანსო ანგარიშები).<br>• მოიხსნა `if (key)` ბლოკერი — ახლა ყოველთვის იძახებს სერვერულ `executeGeminiCall`-ს და შედეგს ასწავლის ლოკალურ AI-ს. |
| **4** | `AiAnalystView.tsx` & `App.tsx` | • `App.tsx` არ გადასცემდა `inventoryItems`, `stockTransactions`, `nutritionPlans`, `workAssignments`, `dailyLogs`, `harvestEvents`, `accounts` მონაცემებს `AiAnalystView`-ს, ხოლო `AiAnalystView` გადასცემდა ცარიელ `[]`-ებს.<br>• ხაზი 456 მიმართავდა არარსებულ `props.plantationFeatures`-ს (`props.mapProps.plantationFeatures`-ის ნაცვლად), რის გამოც სექტორების სია ცარიელი იყო.<br>• იყენებდა აკრძალულ `window.alert()`-ს. | • `App.tsx`-დან გადაეცა ყველა რეალური მონაცემი `AiAnalystView`-ში და მიება კროს-მოდულურ აუდიტს.<br>• გასწორდა `sectorOptions` (`props.mapProps?.plantationFeatures`).<br>• ყველა `alert()` შეიცვალა `toast` შეტყობინებით.<br>• აგრო-კულტურის ანალიზი ავტომატურად გადაეცემა ლოკალური AI-ს სასწავლო მეხსიერებას. |
| **5** | `AiManagementConsoleModal.tsx` & `geminiService.ts` | • „ავტონომიური ლოკალური AI რეჟიმის“ (`agrimap_force_local_ai`) გადამრთველი წერდა `localStorage`-ში, მაგრამ `geminiService.ts` მას **არასდროს კითხულობდა** (მკვდარი გადამრთველი). | • დაემატა `isForceLocalAiEnabled()` / `setForceLocalAiEnabled()` და ჩაერთო `executeGeminiCall`-ში (სტრატეგია 0 ტექსტური მოთხოვნებისთვის; Vision/OCR კვლავ დაცულია ფეიკისგან). |
| **6** | `smartLocalAiEngine.ts` & `GodAIKnowledgeEngine.ts` | • ლოკალური AI არ სწავლობდა შეყვანილი ფერმის მონაცემებიდან და ჩატარებული AI ანალიზებიდან — იძლეოდა მხოლოდ სტატიკურ შაბლონებს.<br>• `GodAIKnowledgeEngine.runDeepLearningCycle` ქმნიდა ფიქსირებულ ტექსტურ სტრიქონებს. | • დაემატა მუდმივი სასწავლო მეხსიერება (`agrimap_local_ai_learned_memory_v1`), ქართულ-ინგლისური სემანტიკური ძიება (ნასწავლი ანალიზები + GodAI ჩანაწერები + კლინიკური არქივი) და ცოცხალი ფერმის მონაცემების ანალიზი.<br>• `runDeepLearningCycle` ახლა ითვლის რეალურ რიცხვებს მოსავლიდან, დავალებებიდან, კლინიკიდან, საწყობიდან და შესყიდვებიდან. |
| **7** | `useAiAssistant.ts` (AI ასისტენტი ჩათით) | • ეწერა მოძველებული `Gemini 2.5 Knowledge Engine` / `Gemini 3.8 Flash`.<br>• არ ამოიცნობდა `402` კოდს `isCreditDepleted`-ში.<br>• ლოკალური პასუხი არ იყენებდა `smartLocalAiEngine`-ის ნასწავლ მეხსიერებას და ფერმის ცოცხალ მონაცემებს.<br>• არ ახდენდა კრედიტის ჩამოჭრას (`checkAndDeductAiCredit`) და არ ინახავდა ნასწავლ პასუხებს. | • განახლდა `gemini-4-hydrogen` დასახელებაზე.<br>• დაემატა `402` დეტექცია.<br>• ლოკალური fallback იყენებს `generateSmartLocalTextAnswer` + `workspaceContext` (ფერმის რეალური მონაცემები + ნასწავლი მეხსიერება).<br>• წარმატებულ Cloud პასუხებზე მუშაობს `checkAndDeductAiCredit` და ავტომატური სწავლა. |
| **8** | `AiAnalysisSuite.tsx` & `clinicalAnalysisService.ts` | • TypeScript შეცდომები: `NutritionPlan`-ს აკლდა `purpose`, ხოლო `clinicalAnalysisService.ts`-ში `AgronomistDiagnosis`-ის ველები არ ემთხვეოდა ტიპს.<br>• შენახული კლინიკური დასკვნები არ გადაეცემოდა ლოკალურ AI-ს სასწავლად. | • გასწორდა ყველა TS ტიპის შეცდომა.<br>• `saveClinicalRecord` ყოველ შენახულ დიაგნოზსა და დანიშნულებას ასწავლის ლოკალურ AI-სა და God AI-ს. |
| **9** | `AiManagementConsoleModal.tsx` & `AiBalanceTopUpModal.tsx` (გადახდები და ბილინგი) | • ბარათით გადახდის ფორმა (`4242 •••• 4242`) იყო სიმულირებული (`setTimeout`), არ ატარებდა რეალურ ტრანზაქციას, მაგრამ მომხმარებელს შეცდომაში შემყვანად ეუბნებოდა „შეუზღუდავი Cloud AI გააქტიურდა / კავშირი აღდგა“, როცა Google 402 კვლავ აქტიური რჩებოდა. | • გამჭვირვალედ გაიმიჯნა **პლატფორმის ტესტ-კვოტა** და **გარე Google Cloud Gemini API ბილინგი** (მკაფიო მითითებით `ai.studio/projects` / `Settings > Secrets`-ზე). რეალური ბილინგის არქიტექტურა გაწერილია [`RECOMMENDATIONS.md`](./RECOMMENDATIONS.md)-ში. |

---

## 3. მოდულების მიხედვით მზადყოფნის მატრიცა

| მოდული | Cloud Gemini 4 (კრედიტების შევსების შემდეგ) | ლოკალური სწავლებადი AI (ახლავე, 402-ის დროსაც) | სწავლა შეყვანილი მონაცემებიდან |
|---|---|---|---|
| **AI ასისტენტი (ჩატი + ხმა)** | სრულად მზადაა (`gemini-4-hydrogen` / `gemini-4-live`) | მუშაობს ფერმის რეალური მონაცემებით + ნასწავლი მეხსიერებით | კი |
| **AI მართვის კონსოლი** | დიაგნოსტიკა, სტატუსი, Sovereign Toggle, ტელემეტრია | სრულად მუშაობს | კი |
| **AI აგრო ანალიტიკოსი (კულტურები / ნიადაგი / ბაზარი)** | სრულად მზადაა | დეტერმინისტული ნიადაგის/ბაზრის ანალიზი | კი |
| **კლინიკური დიაგნოსტიკა (ფოტო-დაავადებები)** | მკაცრი Cloud Vision (ყალბ დიაგნოზს არ ქმნის) | აგრონომის ხელით დასკვნა + რეცეპტის გაგზავნა აგრონომიაში | კი |
| **კროს-მოდულური ERP აუდიტი** | რეალური ტელემეტრია + Gemini 4 შეჯამება | 100% რეალური დეტერმინისტული აუდიტი (0 ფეიკ ანომალია) | კი |
| **შესყიდვის ინვოისის OCR → საწყობში მიღება** | ფოტო/PDF OCR + ავტომატური მიღება საწყობში (`unit` & `category`) | CSV/TXT ინვოისის რეალური წაკითხვა + ხელით დამატება → ავტო-მიღება საწყობში | კი |
| **კომუნიკატორი / მარკეტი / HR / მოსავლის AI** | სრულად მზადაა | შიდა მონაცემთა რანჟირება და რეალური გამოთვლები | კი |
