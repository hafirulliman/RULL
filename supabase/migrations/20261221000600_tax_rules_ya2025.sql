-- LUMA Phase 5: verified rule set for Year of Assessment 2025 (income earned in 2025, filed in 2026).
--
-- Every figure below was read from the official LHDN documents listed in `sources`
-- on 2026-12-21: the resident tax scale (Tax Schedule, page 36 of the Form BE notes,
-- identical to LHDN's tax-rate page), the rebates in item B21, approved gifts in
-- Part F / item B9, and the reliefs in Part G (G1–G22).
--
-- Deliberately NOT included (the app says so instead of guessing):
--   * a non-resident rate: not stated in these sources, so non-resident estimates are not shown;
--   * other years of assessment: YA 2026 rules are not yet verified.
-- Rule sets are read-only to users. A correction is a new version, never an edit.

insert into public.tax_rule_sets (year_of_assessment, version, status, definition, sources, verified_on, notes)
values (
  2025,
  1,
  'verified',
  $json${
  "yearOfAssessment": 2025,
  "currency": "MYR",
  "resident": {
    "bands": [
      {
        "upTo": "5000",
        "rate": "0"
      },
      {
        "upTo": "20000",
        "rate": "1"
      },
      {
        "upTo": "35000",
        "rate": "3"
      },
      {
        "upTo": "50000",
        "rate": "6"
      },
      {
        "upTo": "70000",
        "rate": "11"
      },
      {
        "upTo": "100000",
        "rate": "19"
      },
      {
        "upTo": "400000",
        "rate": "25"
      },
      {
        "upTo": "600000",
        "rate": "26"
      },
      {
        "upTo": "2000000",
        "rate": "28"
      },
      {
        "upTo": null,
        "rate": "30"
      }
    ]
  },
  "rebates": {
    "individual": {
      "amount": "400",
      "maxChargeableIncome": "35000"
    },
    "spouse": {
      "amount": "400",
      "maxChargeableIncome": "35000"
    },
    "zakat": true
  },
  "groups": [
    {
      "key": "parents",
      "label": "Parents or grandparents (G2)",
      "cap": "8000"
    },
    {
      "key": "education_self",
      "label": "Education fees for yourself (G5)",
      "cap": "7000"
    },
    {
      "key": "medical",
      "label": "Medical expenses (G6, G7 and G8 together)",
      "cap": "10000"
    },
    {
      "key": "spouse_alimony",
      "label": "Spouse and alimony (G14)",
      "cap": "4000"
    },
    {
      "key": "ev_compost",
      "label": "EV charging and food-waste composter (G21)",
      "cap": "2500"
    },
    {
      "key": "first_home",
      "label": "First home loan interest (G22)",
      "cap": "7000"
    }
  ],
  "reliefs": [
    {
      "code": "gift_government",
      "ref": "B9",
      "label": "Gifts of money to the Government, a State Government or a local authority",
      "kind": "amount",
      "cap": null,
      "stage": "deduction",
      "section": "Gifts and donations",
      "help": "Subsection 44(6) of ITA 1967. Only gifts with an official receipt count.",
      "evidence": "Official receipt, kept for 7 years"
    },
    {
      "code": "gift_approved",
      "ref": "B9",
      "label": "Gifts to approved institutions, approved sports activities, national-interest projects, wakaf or endowment",
      "kind": "amount",
      "cap": null,
      "capPercentOfAggregate": "10",
      "stage": "deduction",
      "section": "Gifts and donations",
      "help": "Restricted to 10% of aggregate income. Subsections 44(6) proviso, 44(11B), 44(11C) and 44(11D) of ITA 1967; Public Ruling No. 7/2025.",
      "evidence": "Official receipt from the approved body, kept for 7 years"
    },
    {
      "code": "individual",
      "ref": "G1",
      "label": "Individual and dependent relatives",
      "kind": "automatic",
      "cap": "9000",
      "section": "You",
      "help": "Granted automatically. Paragraph 46(1)(a) of ITA 1967."
    },
    {
      "code": "disabled_self",
      "ref": "G4",
      "label": "Disabled individual",
      "kind": "automatic",
      "cap": "7000",
      "when": "disabled",
      "section": "You",
      "help": "You must be certified in writing by the Department of Social Welfare (JKM) as a disabled person. Paragraph 46(1)(e) of ITA 1967."
    },
    {
      "code": "disability_equipment",
      "ref": "G3",
      "label": "Basic supporting equipment for a disabled self, spouse, child or parent",
      "kind": "amount",
      "cap": "6000",
      "section": "You",
      "help": "E.g. haemodialysis machine, wheelchair, artificial leg, hearing aids; not spectacles or optical lenses. The disabled person must be registered with JKM. Paragraph 46(1)(d) of ITA 1967.",
      "evidence": "Receipts; JKM registration"
    },
    {
      "code": "education_self",
      "ref": "G5",
      "label": "Education fees (self): approved courses, or a Master's or Doctorate",
      "kind": "amount",
      "cap": null,
      "group": "education_self",
      "section": "You",
      "help": "Courses in law, accounting, Islamic finance, technical, vocational, industrial, scientific or technological skills, or any Master's/Doctorate, at a recognised institution in Malaysia. Paragraph 46(1)(f) of ITA 1967.",
      "evidence": "Receipts"
    },
    {
      "code": "upskilling",
      "ref": "G5(iii)",
      "label": "Up-skilling or self-enhancement course",
      "kind": "amount",
      "cap": "2000",
      "group": "education_self",
      "section": "You",
      "help": "A skill area recognised by the Director General of Skills Development (Act 652). YA 2024 to 2026. Counts within the RM7,000 for G5.",
      "evidence": "Receipts"
    },
    {
      "code": "lifestyle",
      "ref": "G9",
      "label": "Lifestyle: books, a computer, smartphone or tablet, internet bills, up-skilling courses",
      "kind": "amount",
      "cap": "2500",
      "section": "Lifestyle",
      "help": "For you, your spouse or your child; not for business use. Subparagraph 46(1)(p) of ITA 1967.",
      "evidence": "Receipts and bills"
    },
    {
      "code": "sports",
      "ref": "G10",
      "label": "Sports: equipment, facility rental or entry, competition fees, gym or training fees",
      "kind": "amount",
      "cap": "1000",
      "section": "Lifestyle",
      "help": "For you, your spouse, child or parent. Paragraph 46(1)(p)(iii) and subparagraph 46(1)(u)(ii) of ITA 1967.",
      "evidence": "Receipts"
    },
    {
      "code": "ev_charging",
      "ref": "G21(i)",
      "label": "Electric vehicle charging facility for your own vehicle (not business use)",
      "kind": "amount",
      "cap": null,
      "group": "ev_compost",
      "section": "Lifestyle",
      "help": "Installation, purchase, rental or subscription. Paragraph 46(1)(v)(i) of ITA 1967.",
      "evidence": "Receipts"
    },
    {
      "code": "food_waste_composter",
      "ref": "G21(ii)",
      "label": "Food-waste composting machine for household use",
      "kind": "amount",
      "cap": null,
      "group": "ev_compost",
      "section": "Lifestyle",
      "help": "Allowed once every three years of assessment, YA 2025 to 2027. Paragraph 46(1)(v)(ii) of ITA 1967.",
      "evidence": "Receipt"
    },
    {
      "code": "medical_serious",
      "ref": "G6(i)",
      "label": "Medical expenses: serious diseases (self, spouse or child)",
      "kind": "amount",
      "cap": null,
      "group": "medical",
      "section": "Medical",
      "evidence": "Receipts and medical certification"
    },
    {
      "code": "medical_fertility",
      "ref": "G6(ii)",
      "label": "Fertility treatment (self or spouse)",
      "kind": "amount",
      "cap": null,
      "group": "medical",
      "section": "Medical",
      "evidence": "Receipts and medical certification"
    },
    {
      "code": "medical_vaccination",
      "ref": "G6(iii)",
      "label": "Vaccination (self, spouse or child)",
      "kind": "amount",
      "cap": "1000",
      "group": "medical",
      "section": "Medical",
      "evidence": "Receipts"
    },
    {
      "code": "medical_dental",
      "ref": "G6(iv)",
      "label": "Dental examination and treatment (self, spouse or child)",
      "kind": "amount",
      "cap": "1000",
      "group": "medical",
      "section": "Medical",
      "evidence": "Receipts"
    },
    {
      "code": "medical_checks",
      "ref": "G7",
      "label": "Complete medical examination, self-test medical devices, mental health consultation",
      "kind": "amount",
      "cap": "1000",
      "group": "medical",
      "section": "Medical",
      "help": "G7(i)–(iii) together are limited to RM1,000.",
      "evidence": "Receipts"
    },
    {
      "code": "medical_learning_disability",
      "ref": "G8",
      "label": "Child aged 18 or below: learning disability assessment, early intervention or rehabilitation",
      "kind": "amount",
      "cap": "6000",
      "group": "medical",
      "section": "Medical",
      "evidence": "Receipts and diagnosis"
    },
    {
      "code": "parents_medical",
      "ref": "G2",
      "label": "Parents or grandparents: medical, dental, special needs or carer expenses",
      "kind": "amount",
      "cap": null,
      "group": "parents",
      "section": "Family",
      "help": "Parents or grandparents must be resident in Malaysia, and the treatment or care provided in Malaysia, certified by a registered medical or dental practitioner. Paragraph 46(1)(c) of ITA 1967.",
      "evidence": "Official receipts and practitioner's certification"
    },
    {
      "code": "parents_exam",
      "ref": "G2",
      "label": "Parents or grandparents: complete medical examination, including vaccination",
      "kind": "amount",
      "cap": "1000",
      "group": "parents",
      "section": "Family",
      "help": "Counts within the RM8,000 for G2.",
      "evidence": "Official receipts"
    },
    {
      "code": "spouse",
      "ref": "G14",
      "label": "Spouse with no income, or joint assessment",
      "kind": "automatic",
      "cap": "4000",
      "when": "married_spouse_no_income",
      "group": "spouse_alimony",
      "section": "Family",
      "help": "Not allowed if the spouse (not disabled) has more than RM4,000 of gross income from outside Malaysia. Section 45A and paragraph 47(1)(a) of ITA 1967."
    },
    {
      "code": "alimony",
      "ref": "G14",
      "label": "Alimony paid to a former wife (formal agreement)",
      "kind": "amount",
      "cap": "4000",
      "group": "spouse_alimony",
      "section": "Family",
      "help": "Voluntary payments without a formal agreement don't qualify. Together with the spouse relief, limited to RM4,000. Subsections 47(2) and 47(3) of ITA 1967.",
      "evidence": "Court order or formal agreement; proof of payment"
    },
    {
      "code": "disabled_spouse",
      "ref": "G15",
      "label": "Disabled husband or wife",
      "kind": "automatic",
      "cap": "6000",
      "when": "married_spouse_disabled",
      "section": "Family",
      "help": "Section 45A and paragraph 47(1)(b) of ITA 1967."
    },
    {
      "code": "child_under_18",
      "ref": "G16a",
      "label": "Unmarried child under 18",
      "kind": "per_unit",
      "cap": null,
      "perUnit": "2000",
      "unitLabel": "children",
      "section": "Family"
    },
    {
      "code": "child_18_school",
      "ref": "G16b(i)",
      "label": "Unmarried child 18 or over receiving full-time instruction",
      "kind": "per_unit",
      "cap": null,
      "perUnit": "2000",
      "unitLabel": "children",
      "section": "Family",
      "help": "Claim G16b(i) or G16b(ii) for each child, not both. Paragraphs 48(1)(b), 48(1)(c) and 48(2)(a) of ITA 1967."
    },
    {
      "code": "child_18_higher",
      "ref": "G16b(ii)",
      "label": "Unmarried child 18 or over at a university, college or similar in Malaysia (not matriculation, pre-degree or A-Level), or a degree or higher abroad",
      "kind": "per_unit",
      "cap": null,
      "perUnit": "8000",
      "unitLabel": "children",
      "section": "Family",
      "help": "Paragraph 48(3)(a) of ITA 1967."
    },
    {
      "code": "child_disabled",
      "ref": "G16c(i)",
      "label": "Unmarried disabled child",
      "kind": "per_unit",
      "cap": null,
      "perUnit": "8000",
      "unitLabel": "children",
      "section": "Family"
    },
    {
      "code": "child_disabled_higher",
      "ref": "G16c(ii)",
      "label": "Additional: unmarried disabled child 18 or over in higher education",
      "kind": "per_unit",
      "cap": null,
      "perUnit": "8000",
      "unitLabel": "children",
      "section": "Family",
      "help": "In addition to G16c(i). Paragraphs 48(1)(d), 48(2)(b) and 48(3)(a) of ITA 1967."
    },
    {
      "code": "breastfeeding",
      "ref": "G11",
      "label": "Breastfeeding equipment for own use, child aged 2 or below",
      "kind": "amount",
      "cap": "1000",
      "section": "Family",
      "help": "Women taxpayers only; once every two years of assessment. Paragraph 46(1)(q) of ITA 1967.",
      "evidence": "Receipts"
    },
    {
      "code": "childcare",
      "ref": "G12",
      "label": "Fees to a registered child care centre or kindergarten, child aged 6 or below",
      "kind": "amount",
      "cap": "3000",
      "section": "Family",
      "help": "RM3,000 whatever the number of children.",
      "evidence": "Receipts; centre's registration"
    },
    {
      "code": "sspn",
      "ref": "G13",
      "label": "Net deposit in SSPN (National Education Savings Scheme)",
      "kind": "amount",
      "cap": "8000",
      "section": "Family",
      "help": "Deposits in the year less withdrawals in the year.",
      "evidence": "SSPN statement"
    },
    {
      "code": "life_insurance",
      "ref": "G17(i)",
      "label": "Life insurance or family takaful (self or spouse), or additional voluntary EPF",
      "kind": "amount",
      "cap": "3000",
      "section": "Savings and insurance",
      "help": "Not for policies on a child's life. Paragraph 49(1)(a) of ITA 1967.",
      "evidence": "Insurer's statement"
    },
    {
      "code": "epf",
      "ref": "G17(ii)",
      "label": "EPF or other approved scheme (compulsory or voluntary)",
      "kind": "amount",
      "cap": "4000",
      "section": "Savings and insurance",
      "help": "Not private retirement schemes. Paragraphs 49(1)(b) and 49(1)(c) of ITA 1967.",
      "evidence": "EPF statement or EA form"
    },
    {
      "code": "prs",
      "ref": "G18",
      "label": "Private Retirement Scheme and deferred annuity",
      "kind": "amount",
      "cap": "3000",
      "section": "Savings and insurance",
      "help": "YA 2025 to 2030. Subsections 49(1D) and 49(1E) of ITA 1967.",
      "evidence": "PRS provider statement"
    },
    {
      "code": "education_medical_insurance",
      "ref": "G19",
      "label": "Education or medical insurance (self, spouse or child)",
      "kind": "amount",
      "cap": "4000",
      "section": "Savings and insurance",
      "help": "Subsection 49(1B) of ITA 1967.",
      "evidence": "Insurer's statement"
    },
    {
      "code": "socso",
      "ref": "G20",
      "label": "SOCSO and EIS contributions",
      "kind": "amount",
      "cap": "350",
      "section": "Savings and insurance",
      "help": "Paragraph 46(1)(n) of ITA 1967.",
      "evidence": "EA form or SOCSO statement"
    },
    {
      "code": "first_home_500k",
      "ref": "G22(i)",
      "label": "Interest on a first home loan, property price up to RM500,000",
      "kind": "amount",
      "cap": "7000",
      "group": "first_home",
      "section": "Home",
      "help": "First residential property, one unit, lived in; sale and purchase agreement signed 1 Jan 2025 – 31 Dec 2027; three consecutive years from the first interest payment. Claim G22(i) or G22(ii), not both.",
      "evidence": "SPA and loan interest statement"
    },
    {
      "code": "first_home_750k",
      "ref": "G22(ii)",
      "label": "Interest on a first home loan, property price RM500,001 – RM750,000",
      "kind": "amount",
      "cap": "5000",
      "group": "first_home",
      "section": "Home",
      "help": "Same conditions as G22(i). Claim G22(i) or G22(ii), not both.",
      "evidence": "SPA and loan interest statement"
    }
  ],
  "incomeNotes": [
    {
      "kind": "dividend",
      "above": "100000",
      "message": "Dividend income above RM100,000 may be taxed at 2% (B15, P.U.(A) 148/2025). LUMA doesn't calculate this; check the BE notes or a tax adviser."
    },
    {
      "kind": "business",
      "message": "Business income here should be the statutory income (adjusted income less capital allowances), which can differ from the profit LUMA reports. LUMA doesn't make tax adjustments."
    }
  ],
  "notes": [
    "Covers resident individuals filing Form BE or B. Not calculated: the departure levy rebate for umrah or religious travel, section 110 and 132/133 tax credits, dividend tax on dividends above RM100,000, tax-exempt income, gifts with their own limits (libraries, medical equipment, artefacts, paintings), and non-resident tax.",
    "Some reliefs have conditions LUMA can't check (e.g. G11 is for women only; G21(ii) once every three years). Confirm only the reliefs you qualify for."
  ]
}$json$::jsonb,
  $json$[
  {
    "title": "LHDN — Individual income tax rates (resident scale, YA 2023–2025)",
    "url": "https://www.hasil.gov.my/en/individu/kadar-cukai/",
    "accessed": "2026-12-21"
  },
  {
    "title": "LHDN — Explanatory notes, Form BE for Year of Assessment 2025 (tax schedule, Part G reliefs, rebates)",
    "url": "https://ef.hasil.gov.my/eBE2026/Pdf/Nota_BE_e.pdf",
    "accessed": "2026-12-21"
  }
]$json$::jsonb,
  date '2026-12-21',
  'Resident individuals, Form BE/B. Checked against LHDN tax rates page and Form BE YA 2025 explanatory notes.'
);
