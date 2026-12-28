import type { AppMode } from '../types';

export interface ModuleAiChatContext {
    moduleId: AppMode | string;
    moduleTitle: string;
    moduleDesc?: string;
}

const MODULE_SUGGESTIONS_KA: Record<string, string[]> = {
    profile: [
        'როგორ გავიარო პროფილის სრული ვერიფიკაცია და შევავსო იდენტობის მონაცემები?',
        'როგორ შევცვალო საკონტაქტო ინფორმაცია, პაროლი და უსაფრთხოების პარამეტრები?',
        'როგორ მუშაობს მომხმარებლის როლები და წვდომის უფლებები?',
        'როგორ გადავრთო პერსონალური და კომპანიის სამუშაო სივრცე?',
    ],
    guide: [
        'რომელი მოდულიდან დავიწყო ახალი პლანტაციის გამართვა ეტაპობრივად?',
        'ამიხსენი პლატფორმის ძირითადი სტანდარტული პროცედურები (SOP).',
        'როგორ გამოვიყენო AI ასისტენტი და ლოკალური ცოდნის ბაზა ეფექტურად?',
        'როგორ მოვიწვიო გუნდის წევრები და გავანაწილო სამუშაო ინსტრუქციები?',
    ],
    design: [
        'როგორ შემოვხაზო ნაკვეთის საზღვრები და გამოვთვალო ჰექტრები რუკაზე?',
        'როგორ დავგეგმო ნერგების რიგები, სექტორები და სარწყავი ზონები?',
        'როგორ გამოვიყენო სატელიტური ხედი და მივაბა შენიშვნა კონკრეტულ წერტილს?',
        'როგორ გავაანალიზო პლანტაციის ობიექტები და სექტორების სტატისტიკა?',
    ],
    founders: [
        'როგორ დავარეგისტრირო საწარმო და შევავსო იურიდიული რეკვიზიტები?',
        'როგორ გავანაწილო დამფუძნებლების წილები და პარტნიორების უფლებები?',
        'როგორ მოვიწვიო თანამშრომლები და განვსაზღვრო მათი როლები კომპანიაში?',
        'როგორ ვაკონტროლო საწარმოს მართვის სტატუსი და ცვლილებების ისტორია?',
    ],
    harvesting: [
        'როგორ გავხსნა მოსავლის აღების სესია და დავაფიქსირო აწონვები სასწორზე?',
        'როგორ აღვრიცხო მკრეფავების ყუთები, წონა და გამომუშავება?',
        'როგორ მუშაობს პალეტების აღრიცხვა და ტარის ავტომატური ჩამოწერა საწყობიდან?',
        'გააანალიზე მიმდინარე მოსავლის პროდუქტიულობა სექტორების მიხედვით.',
    ],
    stock: [
        'როგორ დავამატო ახალი მარაგი (ტარა, სასუქი, პრეპარატი) საწყობში?',
        'როგორ მუშაობს საწყობიდან ავტომატური ჩამოწერა შეწამვლისა და კრეფის დროს?',
        'შემოწმება: რომელი პოზიციებია საწყობში დაბალ ან კრიტიკულ ნაშთზე?',
        'როგორ ვაკონტროლო მარაგების შემოსავალ-გასავლის ისტორია და ფასები?',
    ],
    accounting: [
        'როგორ აღვრიცხო საწარმოს ხარჯები, შემოსავლები და ანგარიშსწორებები?',
        'როგორ გამოვთვალო მოსავლის თვითღირებულება და სუფთა მოგება?',
        'როგორ ვაკონტროლო მუშახელის სახელფასო ხარჯები (OPEX) და ნაშთები?',
        'მოამზადე კომპანიის ფინანსური ანგარიშებისა და ბალანსის მოკლე შეჯამება.',
    ],
    tools: [
        'როგორ დავამატო თანამშრომლები და დავაყენო დღიური ან კილოგრამის ტარიფი?',
        'როგორ ვაწარმოო ყოველდღიური დასწრებისა და სამუშაო საათების აღრიცხვა?',
        'როგორ გამოითვლება მკრეფავების ანაზღაურება აწონილი მოსავლის მიხედვით?',
        'როგორ ვნახო პერსონალის ეფექტურობისა და ხელფასების რეპორტი?',
    ],
    marketplace: [
        'როგორ განვათავსო მოსავლის ლოტი გასაყიდად აგრო-მარკეტზე?',
        'როგორ მივაბა განცხადებას ნაკვეთის ლოკაცია, ჯიში და ხარისხის კლასი?',
        'როგორ ვმართო მყიდველების შეთავაზებები და გაყიდვების სტატუსი?',
        'რა საბაზრო ფასები და ტენდენციებია აქტუალური ჩემი კულტურებისთვის?',
    ],
    agronomy: [
        'როგორ შევქმნა სეზონური კვების (ფერტიგაციის) და შეწამვლის გეგმა?',
        'როგორ შევიყვანო ნიადაგისა და წყლის ანალიზის შედეგები?',
        'როგორ შევარჩიო პრეპარატის დოზირება ჰექტარზე და ლოდინის პერიოდი?',
        'როგორ ვაკონტროლო კულტურების მდგომარეობა და კვების შესრულება?',
    ],
    tasks: [
        'როგორ შევქმნა ახალი საველე დავალება და მივაბა კონკრეტულ სექტორს რუკაზე?',
        'როგორ გავანაწილო დავალებები პასუხისმგებლებზე და განვსაზღვრო ვადები?',
        'როგორ შევცვალო დავალების სტატუსი (შესრულებული / მიმდინარე) რუკიდან?',
        'მაჩვენე მიმდინარე გადაუდებელი და შეუსრულებელი საველე დავალებები.',
    ],
    ai: [
        'როგორ გავუშვა პლანტაციის ანომალიებისა და რისკების AI ანალიზი?',
        'როგორ გამოვიყენო ფოტო-დიაგნოსტიკა მცენარის დაავადების დასადგენად?',
        'როგორ ვნახო ბაზრის გლობალური ანალიტიკა და ფასების პროგნოზი?',
        'რა განსხვავებაა Cloud AI-სა და Local AI ცოდნის ბაზას შორის?',
    ],
};

const MODULE_SUGGESTIONS_EN: Record<string, string[]> = {
    profile: [
        'How do I complete full profile identity verification?',
        'How do I update my contact info, password, and security settings?',
        'How do user roles and workspace permissions work?',
        'How do I switch between personal and enterprise workspaces?',
    ],
    guide: [
        'Which module should I start with to set up a new plantation?',
        'Explain the core standard operating procedures (SOPs) in this platform.',
        'How do I get the most out of the AI Assistant and Local Knowledge Base?',
        'How do I onboard team members and share module instructions?',
    ],
    design: [
        'How do I draw parcel boundaries and calculate hectares on the map?',
        'How do I plan seedling rows, sectors, and irrigation zones?',
        'How do I use satellite imagery and pin notes to a map location?',
        'Summarize my current plantation sectors and mapped objects.',
    ],
    founders: [
        'How do I register a company and complete legal details?',
        'How do I configure founder equity shares and partner roles?',
        'How do I invite staff members and assign enterprise permissions?',
        'How do I review company status and governance records?',
    ],
    harvesting: [
        'How do I start a harvesting session and log live scale weigh-ins?',
        'How do I track picker crates, net weight, and piece-rate output?',
        'How do pallets and automatic crate deduction link to the warehouse?',
        'Analyze our current harvest yield performance by sector.',
    ],
    stock: [
        'How do I add new stock (crates, fertilizers, sprays) to the warehouse?',
        'How does automatic inventory deduction work during spraying and harvest?',
        'Check which warehouse items are currently low or critically depleted.',
        'How do I review stock movement history and unit costs?',
    ],
    accounting: [
        'How do I record operational expenses, revenues, and settlements?',
        'How do I calculate crop unit cost and net profitability?',
        'How do I track labor OPEX payroll and account balances?',
        'Give me a concise summary of our current financial accounts and balances.',
    ],
    tools: [
        'How do I add employees and set daily or piece-rate wage tariffs?',
        'How do I log daily attendance and working hours?',
        'How are picker wages calculated from weighed harvest entries?',
        'How do I generate a staff productivity and payroll report?',
    ],
    marketplace: [
        'How do I publish a harvest lot for sale on the Agro-Marketplace?',
        'How do I attach plot location, variety, and quality grade to a listing?',
        'How do I manage buyer inquiries and order statuses?',
        'What market price trends are relevant for our crops right now?',
    ],
    agronomy: [
        'How do I build a seasonal fertigation and spray program?',
        'How do I enter soil and water lab test results?',
        'How do I calculate dosage per hectare and pre-harvest intervals?',
        'How do I track crop phenology and nutrition plan execution?',
    ],
    tasks: [
        'How do I create a field task and link it to a sector on the map?',
        'How do I assign work orders to team members with deadlines?',
        'How do I update a task status (completed / pending) directly from the map?',
        'Show me our urgent and currently pending field tasks.',
    ],
    ai: [
        'How do I run a cross-module anomaly and risk scan?',
        'How do I use photo diagnostics to identify plant diseases?',
        'How do I check global market analytics and yield forecasts?',
        'What is the difference between Cloud AI and the Local AI Knowledge Base?',
    ],
};

export function getModuleSuggestedQuestions(
    moduleId: string,
    moduleTitle: string,
    isKa: boolean
): string[] {
    const key = String(moduleId || '').trim().toLowerCase();
    const map = isKa ? MODULE_SUGGESTIONS_KA : MODULE_SUGGESTIONS_EN;
    if (map[key]) return map[key];

    if (isKa) {
        return [
            `ამიხსენი „${moduleTitle}“ მოდულის ძირითადი ფუნქციები და გამოყენების წესი.`,
            `როგორ დავამატო ახალი ჩანაწერი „${moduleTitle}“ მოდულში?`,
            `რა საუკეთესო პრაქტიკაა „${moduleTitle}“ მოდულის ყოველდღიური მართვისთვის?`,
            `შეაჯამე მიმდინარე მონაცემები „${moduleTitle}“ მიმართულებით.`,
        ];
    }

    return [
        `Explain the core features and workflow of the "${moduleTitle}" module.`,
        `How do I add a new record in "${moduleTitle}"?`,
        `What are the best practices for managing "${moduleTitle}" daily?`,
        `Summarize our current data and status in "${moduleTitle}".`,
    ];
}

export function openModuleAiChat(context: ModuleAiChatContext): void {
    window.dispatchEvent(new CustomEvent('agrimap_open_assistant', { detail: context }));
}
