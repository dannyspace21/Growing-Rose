# Evidence register

Every medical claim, calculation and parameter in Growing Rose, with its source and review status.
**Nothing here has been reviewed by a clinician yet.** Do not describe Growing Rose as clinically reviewed or medically validated until the "Reviewed" column shows a named reviewer and date.

Last updated: 7 Dec 2026 (sources looked up on that date).

| ID | Claim or parameter | Where used | Source | Status |
| --- | --- | --- | --- | --- |
| E1 | A cycle is counted from the first day of one period to the first day of the next. | Engine, Insights, Learn | Standard definition. Authoritative citation to be added (ACOG or NIH). | Pending review |
| E2 | Next-period range = shortest to longest of the user's own last 6 cycles, after at least 3 complete cycles. "Most likely" = middle half of those lengths. | Engine `calendar-range-v1` | Project design (proposal §6.3). Not a published clinical algorithm. No claim of accuracy is made. | Pending review. Needs clinical sign-off on the 3-cycle minimum. |
| E3 | Fertile window: the 5 days before ovulation and the day of ovulation. Sperm survive up to about 5 days. | Engine `calendar-luteal-v1`, Learn | Wilcox AJ, Weinberg CR, Baird DD. N Engl J Med 1995;333:1517–21 (confirmed by search, 7 Dec 2026). | Source found. Pending review. |
| E4 | The fertile window shifts from cycle to cycle, even in regular cycles. | Learn, Today wording | Wilcox AJ, Dunson D, Baird DD. BMJ 2000;321:1259–62 (confirmed by search). | Source found. Pending review. |
| E5 | Luteal phase "possible" range 10–16 days. | Engine `PARAMETERS.lutealPossible` | Lenton EA et al., PubMed 6743610 (mean about 14 days, SD about 1.4, in 327 cycles; 9 days or fewer treated as abnormal). Consumer clinical pages quote 10–17. A 2024 cohort (Hum Reprod, PubMed 39320898) found luteal length is not reliably 13–14 days and short luteal phases were common. | **Open question for the reviewer:** whether to widen the range (for example 9–17). |
| E6 | Luteal phase "most likely" range 12–14 days. | Engine `PARAMETERS.lutealTypical` | Lenton EA et al. (mean about 14 days). Reviewer to confirm. | Pending review |
| E7 | LH surge triggers ovulation, usually within about a day or two. The egg can be fertilised for about a day. | Learn | Standard physiology. Authoritative citation to be added (ACOG, NIH). | Pending review |
| E8 | Phases and hormones (FSH, oestrogen, LH, progesterone, corpus luteum) as described in Learn. | Learn | Standard physiology. Authoritative citation to be added. | Pending review |
| E9 | BBT usually rises by a few tenths of a degree after ovulation because of progesterone. A chart cannot confirm ovulation. | Learn, Insights | Standard physiology. Authoritative citation (ASRM, ACOG) to be added. | Pending review |
| E10 | Ovulation tests detect the LH surge. A positive result suggests ovulation may follow soon and does not confirm it. | Learn, Insights | Manufacturer labelling and clinical guidance to be added. | Pending review |
| E11 | Cervical fluid usually becomes clear, wet and stretchy near ovulation. | Learn | Standard fertility-awareness education. Authoritative citation to be added. | Pending review |
| E12 | No estimate is made for postpartum or breastfeeding, hormonal contraception, or perimenopause. | Engine abstention | Project decision D4: evidence for these is not yet reviewed. | Decision recorded |

## Decisions that changed medical behaviour

- **D7 (7 Dec 2026, product owner):** show an ovulation and fertile-window estimate before clinical review, always labelled as an estimate, as a wide range with a narrower "most likely" range, with the method visible, never as confirmation, and never as a safe-day claim. The reviewer should check E3–E6 first.

## Reviewer checklist

1. Confirm or change E2, E5 and E6 (they drive every date the app shows).
2. Check the wording of the estimate card and the Learn page against E7–E11.
3. Decide what authoritative sources to cite for E1, E7–E11.
4. Record your name, date and any changes here, then change the status column.
