/**
 * The six example logs, as the backend's GET /api/datasets describes them (copy kept in step by hand).
 * Credits are the entries of /NOTICE. Simulated = a fictional company in a demo scenario; real = anonymised data, no company named.
 */
export type Company = {
  id: string;
  name: string;
  kind: "simulated" | "real";
  blurb: string;
  facts: { events: number; objects: number; activities: number; from: string; to: string };
  credit: string;
  href: string;
};

export const COMPANIES: Company[] = [
  {
    id: "om",
    name: "Order Management",
    kind: "simulated",
    blurb: "A fictional products company that takes orders, bills them, then picks, packs and ships. Packages can fail delivery more than once.",
    facts: { events: 21008, objects: 10840, activities: 11, from: "2023-04", to: "2024-06" },
    credit: "Knopp & van der Aalst, RWTH Aachen",
    href: "https://zenodo.org/records/18376622",
  },
  {
    id: "om2023",
    name: "Order Management, 2023 edition",
    kind: "simulated",
    blurb: "The original 2023 release of the same fictional products company. Same story, an earlier version of the data.",
    facts: { events: 21008, objects: 10840, activities: 11, from: "2023-04", to: "2024-06" },
    credit: "Knopp & van der Aalst, RWTH Aachen",
    href: "https://zenodo.org/records/8428112",
  },
  {
    id: "p2p",
    name: "Procure-to-Pay",
    kind: "simulated",
    blurb: "A fictional bike company buying parts: requisition, approval, purchase order, goods, invoice, payment. Modelled on SAP transactions, with duplicate payments and slow approvals.",
    facts: { events: 14671, objects: 9543, activities: 10, from: "2022-04", to: "2024-10" },
    credit: "Park & Tacke genannt Unterberg, RWTH Aachen",
    href: "https://zenodo.org/records/8412920",
  },
  {
    id: "container",
    name: "Container Logistics",
    kind: "simulated",
    blurb: "A fictional exporter shipping goods overseas. Containers sometimes miss their departure and wait for the next one.",
    facts: { events: 35372, objects: 13882, activities: 14, from: "2023-05", to: "2024-08" },
    credit: "Knopp & Graves, RWTH Aachen",
    href: "https://zenodo.org/records/24330967",
  },
  {
    id: "bpic19",
    name: "BPI 2019 Purchasing",
    kind: "real",
    blurb: "Real, anonymised SAP purchasing data from a multinational coatings company. A 1-in-40 sample of purchase orders; invoices often arrive before goods and payments get blocked.",
    facts: { events: 44798, objects: 9812, activities: 34, from: "2017-11", to: "2019-01" },
    credit: "van Dongen (BPI Challenge 2019); OCEL 2.0 conversion by Khayatbashi & Jalali",
    href: "https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1",
  },
  {
    id: "bpic17",
    name: "BPI 2017 Loans",
    kind: "real",
    blurb: "Real, anonymised loan applications from a Dutch bank. A 1-in-30 sample; applications loop through status changes and extra offers, so thousands of different paths appear.",
    facts: { events: 40815, objects: 3737, activities: 26, from: "2016-01", to: "2017-01" },
    credit: "van Dongen (BPI Challenge 2017); OCEL 2.0 conversion by Khayatbashi & Jalali",
    href: "https://doi.org/10.4121/uuid:5f3067df-f10b-45da-b98b-86ae4c7a310b",
  },
];

export const CREDITS: { name: string; kind: "simulated" | "real"; text: string; href: string; label: string }[] = [
  { name: "Order Management (v4)", kind: "simulated", text: "Knopp, B., van der Aalst, W. M. P.", href: "https://zenodo.org/records/18376622", label: "Zenodo 18376622" },
  { name: "Order Management (2023 edition)", kind: "simulated", text: "Knopp, B., van der Aalst, W. M. P.", href: "https://zenodo.org/records/8428112", label: "Zenodo 8428112" },
  { name: "Procure-to-Pay", kind: "simulated", text: "Park, G., Tacke genannt Unterberg, L.", href: "https://zenodo.org/records/8412920", label: "Zenodo 8412920" },
  { name: "Container Logistics", kind: "simulated", text: "Knopp, B., Graves, N.", href: "https://zenodo.org/records/24330967", label: "Zenodo 24330967" },
  { name: "BPI Challenge 2019", kind: "real", text: "van Dongen, B. F.; OCEL 2.0 version: Khayatbashi, S., Jalali, A.", href: "https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1", label: "DOI 10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1" },
  { name: "BPI Challenge 2017", kind: "real", text: "van Dongen, B. F.; OCEL 2.0 version: Khayatbashi, S., Jalali, A.", href: "https://doi.org/10.4121/uuid:5f3067df-f10b-45da-b98b-86ae4c7a310b", label: "DOI 10.4121/uuid:5f3067df-f10b-45da-b98b-86ae4c7a310b" },
];
