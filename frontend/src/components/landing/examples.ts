import type { ChartBlock } from "@/lib/wire/schema";

/**
 * Static example output for the landing page. These are blocks from the shared fixture streams
 * (contracts/fixtures/bottleneck_turn.jsonl and gallery_turn.jsonl, simulated Order Management log), so the
 * landing page draws them with the same components as the chat. A unit test checks they still match the fixtures.
 * The activity chart is a four-row subset of the fixture's eleven rows (said so in its caption).
 */
export const BOTTLENECKS: ChartBlock = {
  "spec": {
    "type": "hbar",
    "title": "Longest waits between steps (order)",
    "caption": "Mean wait between consecutive steps, per order. n = transitions observed; edges with n < 30 hidden.",
    "xKey": "transition",
    "series": [
      {
        "key": "days",
        "label": "Mean wait (days)",
        "format": "days1"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "transition": "confirm order → payment reminder",
      "days": 20.0,
      "n": 443
    },
    {
      "transition": "payment reminder → payment reminder",
      "days": 20.0,
      "n": 123
    },
    {
      "transition": "confirm order → pay order",
      "days": 6.11,
      "n": 1557
    },
    {
      "transition": "payment reminder → pay order",
      "days": 5.99,
      "n": 443
    },
    {
      "transition": "place order → confirm order",
      "days": 1.21,
      "n": 2000
    }
  ],
  "overflow": null
};

export const COST_TILES: ChartBlock = {
  "spec": {
    "type": "stat",
    "title": "Automating: payment reminder",
    "caption": "Labor and cash are separate levers, never added. Currency: currency units. Labor = occurrences x minutes x rate, annualised, less exceptions.",
    "tiles": [
      {
        "valueKey": "cases_affected",
        "label": "Orders affected",
        "format": "integer",
        "line": "count"
      },
      {
        "valueKey": "labor_saving_year",
        "label": "Labor saved / year (est.)",
        "format": "currency0",
        "line": "labor"
      },
      {
        "valueKey": "cash_at_stake",
        "label": "Value in scope (orders.price, 443 distinct objects)",
        "format": "currency0",
        "line": "cash"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "cases_affected": 443,
      "labor_saving_year": 1846.28,
      "cash_at_stake": 1032816.18
    }
  ],
  "overflow": null
};

export const COST_ASSUMPTIONS: ChartBlock = {
  "spec": {
    "type": "table",
    "title": "Assumptions (swap in your own)",
    "columns": [
      {
        "key": "assumption",
        "label": "Assumption"
      },
      {
        "key": "value",
        "label": "Value"
      },
      {
        "key": "source",
        "label": "Source"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "assumption": "AR clerk hourly rate",
      "value": "45",
      "source": "default"
    },
    {
      "assumption": "Handling per payment reminder (min)",
      "value": "6",
      "source": "default"
    },
    {
      "assumption": "Exception rate",
      "value": "15%",
      "source": "default"
    },
    {
      "assumption": "Annualized from",
      "value": "428 days of log, 2,000 orders",
      "source": "log"
    },
    {
      "assumption": "Currency",
      "value": "currency units",
      "source": "default"
    }
  ],
  "overflow": null
};

export const DURATION_SPREAD: ChartBlock = {
  "spec": {
    "type": "histogram",
    "title": "Spread of case durations",
    "caption": "Cases by elapsed days; buckets of 7 days, last bucket is everything longer.",
    "xKey": "bucket",
    "series": [
      {
        "key": "cases",
        "label": "Cases",
        "format": "integer"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "bucket": "0–7 d",
      "cases": 2075
    },
    {
      "bucket": "7–14 d",
      "cases": 2556
    },
    {
      "bucket": "14–21 d",
      "cases": 959
    },
    {
      "bucket": "21–28 d",
      "cases": 1075
    },
    {
      "bucket": "28–35 d",
      "cases": 361
    },
    {
      "bucket": "35–42 d",
      "cases": 171
    },
    {
      "bucket": "42–49 d",
      "cases": 242
    },
    {
      "bucket": "49–56 d",
      "cases": 89
    },
    {
      "bucket": "56–63 d",
      "cases": 47
    },
    {
      "bucket": "63–70 d",
      "cases": 34
    },
    {
      "bucket": "70 d +",
      "cases": 50
    }
  ],
  "overflow": null
};

export const EXCEPTION_STEPS: ChartBlock = {
  "spec": {
    "type": "hbar",
    "title": "Steps that signal something went wrong",
    "caption": "Four exception steps from the full activity chart. Events per step; cases that include it in the tooltip. Per item.",
    "xKey": "activity",
    "series": [
      {
        "key": "count",
        "label": "Events",
        "format": "integer"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "activity": "payment reminder",
      "count": 2214,
      "cases": 1713
    },
    {
      "activity": "failed delivery",
      "count": 2020,
      "cases": 1366
    },
    {
      "activity": "item out of stock",
      "count": 1544,
      "cases": 1544
    },
    {
      "activity": "reorder item",
      "count": 1544,
      "cases": 1544
    }
  ],
  "overflow": null
};

export const MONTHLY_VOLUME: ChartBlock = {
  "spec": {
    "type": "area",
    "title": "Items started per month",
    "caption": "Cases by the time of their first event; bucketed by month.",
    "xKey": "period",
    "series": [
      {
        "key": "cases",
        "label": "Cases started",
        "format": "integer"
      }
    ],
    "resultId": "example"
  },
  "status": "ok",
  "data": [
    {
      "period": "2023-04",
      "cases": 255
    },
    {
      "period": "2023-05",
      "cases": 782
    },
    {
      "period": "2023-06",
      "cases": 721
    },
    {
      "period": "2023-07",
      "cases": 711
    },
    {
      "period": "2023-08",
      "cases": 713
    },
    {
      "period": "2023-09",
      "cases": 673
    },
    {
      "period": "2023-10",
      "cases": 716
    },
    {
      "period": "2023-11",
      "cases": 687
    },
    {
      "period": "2023-12",
      "cases": 675
    },
    {
      "period": "2024-01",
      "cases": 655
    },
    {
      "period": "2024-02",
      "cases": 599
    },
    {
      "period": "2024-03",
      "cases": 472
    }
  ],
  "overflow": null
};

/** The answer text of bottleneck_turn.jsonl, verbatim. */
export const BOTTLENECK_ANSWER =
  "Orders wait longest between confirmation and the first payment reminder: about 20 days across 443 orders. That wait is the payment term plus the time the team takes to chase; it is the clearest candidate for automated dunning.";
