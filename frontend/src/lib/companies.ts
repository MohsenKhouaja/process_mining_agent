/**
 * The six example companies, as the landing page and the analyst's case file show them.
 * Titles and stories follow backend/datasets.yaml (the backend's GET /api/datasets stays the source for the chat).
 * Counts, the usual path, its share and durations were computed from datasets/<id>/ocel.duckdb on 2026-12-20:
 * the most common path of the default case type, with repeated steps collapsed as ×n. Real data comes first.
 * The office-tech reseller (om2023) is the same simulation as the smart-home wholesaler (om), shifted by two hours.
 */
export type PathStep = { step: string; repeat?: number; hot?: boolean };

export type Company = {
  id: string;
  kind: "real" | "simulated";
  /** The kind of process, e.g. "Order to cash". */
  process: string;
  title: string;
  short: string;
  blurb: string;
  period: string;
  events: number;
  /** Who and what appears in the log: [object type, count]. */
  cast: [string, number][];
  /** The case the usual path follows ("item", "purchase order"…), singular. */
  caseLabel: string;
  caseNote: string;
  cases: number;
  paths: number;
  path: PathStep[];
  /** Share of cases (in %) that take the usual path. */
  pathShare: number;
  /** Median and 90th-percentile days, start to finish, on the usual path. */
  pathDays: number;
  p90: number;
  suspects: string[];
  /**
   * The landing card's plain hook: how long a whole journey takes for this company's main unit of work
   * (orders for the wholesaler, since money and payment live on orders). Median and 90th percentile of
   * first-to-last step, in days, over every journey; computed from datasets/<id>/ocel.duckdb on 2026-12-21.
   */
  journey: { label: string; count: number; days: number; slow: number };
  /** Set when this dataset repeats another one's data: it stays in the app but is left off the landing page. */
  sameDataAs?: string;
};

export const COMPANIES: Company[] = [
  {"id":"bpic19","kind":"real","process":"Procure to pay","title":"A paints and coatings manufacturer","short":"Paints manufacturer","blurb":"Real, anonymised SAP purchasing data from a multinational.","period":"Jan 2018 – Jan 2019","events":44798,"cast":[["order lines",6922],["purchase orders",1954],["vendors",573],["staff",363]],"caseLabel":"order line","caseNote":"a 1-in-40 sample of purchase orders","cases":6922,"paths":664,"path":[{"step":"create order line"},{"step":"vendor creates invoice","hot":true},{"step":"record goods receipt"},{"step":"record invoice receipt"},{"step":"clear invoice"}],"pathShare":15.6,"pathDays":70,"p90":122,"suspects":["invoices before goods","changed orders","blocked payments"],"journey":{"label":"order lines","count":6922,"days":65,"slow":122}},
  {"id":"bpic17","kind":"real","process":"Loan applications","title":"A Dutch bank lending to consumers","short":"Consumer-loans bank","blurb":"Real, anonymised personal-loan applications and offers.","period":"Jan 2016 – Jan 2017","events":40815,"cast":[["offers",1466],["applications",1065],["workflow items",1065],["staff",141]],"caseLabel":"application","caseNote":"a 1-in-30 sample of applications","cases":1065,"paths":833,"path":[{"step":"create application"},{"step":"concept"},{"step":"complete application","repeat":2},{"step":"accepted"},{"step":"create offer"},{"step":"offer created"},{"step":"complete application"},{"step":"offer sent"},{"step":"complete"},{"step":"call after offers","repeat":6,"hot":true},{"step":"cancelled"},{"step":"offer cancelled"}],"pathShare":3.2,"pathDays":30.6,"p90":37.6,"suspects":["repeated offers","status loops","waiting on customers"],"journey":{"label":"applications","count":1065,"days":20,"slow":38}},
  {"id":"om","kind":"simulated","process":"Order to cash","title":"A wholesaler of smart-home devices","short":"Smart-home wholesaler","blurb":"Sells smart speakers and displays to business customers across Europe.","period":"Apr 2023 – Jun 2024","events":21008,"cast":[["items",7659],["orders",2000],["packages",1128],["products",20],["employees",18],["customers",15]],"caseLabel":"item","caseNote":"one order holds several items","cases":7659,"paths":255,"path":[{"step":"place order"},{"step":"confirm order"},{"step":"pick item"},{"step":"create package"},{"step":"send package"},{"step":"package delivered"},{"step":"pay order"}],"pathShare":15.5,"pathDays":9.9,"p90":32,"suspects":["payment reminders","failed deliveries","out-of-stock reorders"],"journey":{"label":"orders","count":2000,"days":8,"slow":29}},
  {"id":"om2023","kind":"simulated","process":"Order to cash","title":"An office-tech reseller","short":"Office-tech reseller","blurb":"Equips company offices with smart speakers and meeting-room displays.","period":"Apr 2023 – Jun 2024","events":21008,"cast":[["items",7659],["orders",2000],["packages",1128],["products",20],["employees",18],["customers",15]],"caseLabel":"item","caseNote":"one order holds several items","cases":7659,"paths":255,"path":[{"step":"place order"},{"step":"confirm order"},{"step":"pick item"},{"step":"create package"},{"step":"send package"},{"step":"package delivered"},{"step":"pay order"}],"pathShare":15.5,"pathDays":9.9,"p90":32,"suspects":["late payers","stock reorders","sales-rep workload"],"journey":{"label":"orders","count":2000,"days":8,"slow":29},"sameDataAs":"om"},
  {"id":"p2p","kind":"simulated","process":"Procure to pay","title":"A bicycle maker buying its parts","short":"Bike maker","blurb":"Buys its parts through SAP-style purchasing, with all the usual problems.","period":"Apr 2022 – Oct 2024","events":14671,"cast":[["materials",2296],["goods receipts",1941],["purchase orders",1598],["requisitions",927],["invoices",927],["payments",927]],"caseLabel":"purchase order","caseNote":"each order can arrive in several deliveries","cases":1598,"paths":40,"path":[{"step":"create purchase order"},{"step":"approve purchase order"},{"step":"goods receipt","repeat":2},{"step":"execute payment"}],"pathShare":19.5,"pathDays":14.8,"p90":23.8,"suspects":["duplicate payments","slow approvals","orders outside the process"],"journey":{"label":"purchase orders","count":1598,"days":15,"slow":24}},
  {"id":"container","kind":"simulated","process":"Export logistics","title":"A manufacturer exporting goods by container","short":"Export shipper","blurb":"Ships goods overseas; containers sometimes miss their departure.","period":"May 2023 – Aug 2024","events":35372,"cast":[["handling units",10553],["containers",1999],["customer orders",600],["transport documents",594],["vehicles",127],["trucks & forklifts",9]],"caseLabel":"container","caseNote":"each container carries several handling units","cases":1999,"paths":29,"path":[{"step":"order empty container"},{"step":"pick up container"},{"step":"load truck","repeat":6},{"step":"drive to terminal"},{"step":"weigh"},{"step":"place in stock"},{"step":"bring to loading bay"},{"step":"load to vehicle"},{"step":"depart"}],"pathShare":67.8,"pathDays":14.8,"p90":23,"suspects":["missed departures","waiting for vehicles","truck and forklift load"],"journey":{"label":"containers","count":1999,"days":14,"slow":23}}

];

/** The companies the landing page shows: one card per distinct dataset. */
export const LANDING_COMPANIES = COMPANIES.filter((c) => !c.sameDataAs);

export const companyById = (id: string | null | undefined) => COMPANIES.find((c) => c.id === id);

/** CC BY 4.0 attribution for every log (mirrors /NOTICE). */
export const CREDITS: { id: string; text: string; href: string; label: string }[] = [
  { id: "bpic19", text: "BPI Challenge 2019. van Dongen, B. F.; converted by Khayatbashi, S., Jalali, A.", href: "https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1", label: "DOI" },
  { id: "bpic17", text: "BPI Challenge 2017. van Dongen, B. F.; converted by Khayatbashi, S., Jalali, A.", href: "https://doi.org/10.4121/uuid:5f3067df-f10b-45da-b98b-86ae4c7a310b", label: "DOI" },
  { id: "om", text: "Order Management (v4). Knopp, B., van der Aalst, W. M. P.", href: "https://zenodo.org/records/18376622", label: "Zenodo" },
  { id: "om2023", text: "Order Management (2023). Knopp, B., van der Aalst, W. M. P.", href: "https://zenodo.org/records/8428112", label: "Zenodo" },
  { id: "p2p", text: "Procure-to-Pay. Park, G., Tacke genannt Unterberg, L.", href: "https://zenodo.org/records/8412920", label: "Zenodo" },
  { id: "container", text: "Container Logistics. Knopp, B., Graves, N.", href: "https://zenodo.org/records/24330967", label: "Zenodo" },
];
