/**
 * Worked examples for the few-shot prompt (fs-1). Fictional on purpose: no gold-standard case,
 * and DOIs on 10.5555, a prefix reserved for examples. They cover a suitable, a usable-with-
 * reservations and a not-usable source, and show one "no_rating" and one weakness rated
 * instead of skipped. Each answer uses the rating-first format of the zero-shot prompt.
 * scripts/test-assess.ts checks every case and answer against the app's schemas.
 *
 * Status: provisional. Whether these three examples stay as they are is still being
 * investigated; if they change, results from fs-1 before and after are not comparable.
 */
import type { AssessmentRequest } from "../src/lib/assessment.js"

export type FewShotExample = {
  title: string
  case: AssessmentRequest & { today: string }
  answer: unknown
}

export const FEW_SHOT_EXAMPLES: FewShotExample[] = [
  {
    title: "A strong source for its use",
    case: {
      "today": "2026-06-01",
      "thesis_context": "Master's thesis, MSc in Information Systems, 2026.\nTopic: Adoption of electronic health records by clinicians in Swiss hospitals.\nResearch question: Which factors drive clinicians' acceptance of electronic health records, and how can hospitals address them?",
      "use_of_source": "Theoretical background: the main evidence for which acceptance factors matter most (pp. 8-10).",
      "reference": "Keller, A., & Moreau, J. (2019). Clinician acceptance of electronic health records: A meta-analysis of 74 studies. Journal of Medical Informatics Research, 31(4), 211-229. https://doi.org/10.5555/jmir.2019.0412",
      "facts": {
        "source_type": "article",
        "venue": "Journal of Medical Informatics Research (Elsevier), journal",
        "authors": "Anna Keller (University Hospital Basel, h-index 38); Julien Moreau (University of Lausanne, h-index 21)",
        "year": "2019",
        "peer_review": "yes",
        "venue_metric": "SJR 2025: 1.8, Q1 (Health Informatics)",
        "citations": "412 (OpenAlex), 95th percentile for age and field",
        "link": "https://doi.org/10.5555/jmir.2019.0412",
        "abstract": "We pooled 74 quantitative studies (n = 21,480 clinicians) on the acceptance of electronic health records, following PRISMA guidelines. Perceived usefulness and workflow fit were the strongest predictors of acceptance; training had a smaller effect. Results were consistent across countries and hospital types."
      },
      "language": "en"
    },
    answer: {
      "criteria": {
        "relevance": {
          "rating": "very_good",
          "reason": "A meta-analysis of acceptance factors for electronic health records directly supports the cited background on which factors matter most."
        },
        "currency": {
          "rating": "good",
          "reason": "Published 2019, seven years before today; acceptance research moves at a moderate pace, so the pooled findings are likely still valid."
        },
        "authority": {
          "rating": "very_good",
          "reason": "Authors from University Hospital Basel (h-index 38) and the University of Lausanne (h-index 21) have research records in the field."
        },
        "venue": {
          "rating": "very_good",
          "reason": "Peer-reviewed journal by Elsevier, SJR 2025 Q1 in Health Informatics."
        },
        "evidence": {
          "rating": "very_good",
          "reason": "The abstract describes a PRISMA-guided meta-analysis of 74 studies with 21,480 clinicians and consistent results."
        },
        "objectivity": {
          "rating": "very_good",
          "reason": "An academic meta-analysis in a scholarly journal; the case shows no commercial or other interest."
        },
        "reception": {
          "rating": "very_good",
          "reason": "412 citations, 95th percentile for its age and field."
        },
        "retrievability": {
          "rating": "very_good",
          "reason": "The reference is complete with journal, volume, pages and a DOI."
        }
      },
      "overall": "suitable",
      "decisive_reasons": [
        "Directly supports the cited background on acceptance factors.",
        "Peer-reviewed meta-analysis in a Q1 journal, widely cited."
      ],
      "advice": [
        "Keep the source; cite the specific pooled effect sizes you rely on."
      ]
    },
  },
  {
    title: "A usable source with reservations",
    case: {
      "today": "2026-06-01",
      "thesis_context": "Bachelor's thesis, BSc in Business Administration, 2026.\nTopic: Productivity effects of remote work.\nResearch question: How does working from home affect employee productivity in service companies?",
      "use_of_source": "Cited for the claim that employees working from home are 13% more productive (p. 12).",
      "reference": "Lindqvist, M. (2023). Working from home and productivity: Evidence from a call centre (Working Paper No. 2023-17). Nordic Institute for Labour Economics. https://doi.org/10.5555/nile.wp.2023.17",
      "facts": {
        "source_type": "report",
        "venue": "NILE Working Paper Series (Nordic Institute for Labour Economics), repository",
        "authors": "Maria Lindqvist (Nordic Institute for Labour Economics, h-index 9)",
        "year": "2023",
        "peer_review": "no",
        "venue_metric": "none (working paper series)",
        "citations": "18 (OpenAlex), 61st percentile for age and field",
        "link": "https://doi.org/10.5555/nile.wp.2023.17",
        "abstract": "In a randomised field experiment, 1,200 call-centre employees of one Swedish firm were assigned to work from home or in the office for nine months. Home workers handled 13% more calls per shift. We discuss limits to generalising beyond routine call-centre work."
      },
      "language": "en"
    },
    answer: {
      "criteria": {
        "relevance": {
          "rating": "rather_good",
          "reason": "Supports the 13% figure, but the abstract limits it to routine call-centre work in one firm, while the thesis states it for employees in general."
        },
        "currency": {
          "rating": "very_good",
          "reason": "Published 2023, three years before today; recent for remote-work research."
        },
        "authority": {
          "rating": "good",
          "reason": "Sole author at a labour economics institute with an h-index of 9: a researcher in the field, with a modest record."
        },
        "venue": {
          "rating": "rather_good",
          "reason": "Not peer reviewed, but a working paper series of a research institute."
        },
        "evidence": {
          "rating": "good",
          "reason": "The abstract describes a randomised field experiment with 1,200 employees over nine months, in a single firm."
        },
        "objectivity": {
          "rating": "very_good",
          "reason": "Academic working paper; the abstract itself names the limits of the findings."
        },
        "reception": {
          "rating": "rather_good",
          "reason": "18 citations, 61st percentile for its age and field: some uptake."
        },
        "retrievability": {
          "rating": "very_good",
          "reason": "Complete reference with series, number, institute and DOI."
        }
      },
      "overall": "usable_with_reservations",
      "decisive_reasons": [
        "The 13% comes from one call centre and is cited as if it held for all employees.",
        "Working paper without peer review."
      ],
      "advice": [
        "Qualify the claim as evidence from routine call-centre work.",
        "Check whether a peer-reviewed version exists and cite that instead.",
        "Add a second study from another sector."
      ]
    },
  },
  {
    title: "A source that should be replaced",
    case: {
      "today": "2026-06-01",
      "thesis_context": "Master's thesis, MSc in Marketing, 2026.\nTopic: Influencer marketing and purchase intention of Generation Z.\nResearch question: How does trust in influencers affect the purchase intention of Generation Z consumers?",
      "use_of_source": "Definition of influencer marketing, and the claim that 89% of brands see a higher return from influencer marketing than from other channels (p. 4).",
      "reference": "BrandBoost Agency. (n.d.). The ultimate guide to influencer marketing. Retrieved March 3, 2026, from https://brandboost.example/blog/influencer-guide",
      "facts": {
        "source_type": "Blog article on a company website",
        "venue": "Website of BrandBoost, an influencer marketing agency",
        "authors": "not named",
        "year": "not given",
        "peer_review": "no",
        "venue_metric": "none",
        "citations": "not indexed in OpenAlex",
        "link": "https://brandboost.example/blog/influencer-guide"
      },
      "language": "en"
    },
    answer: {
      "criteria": {
        "relevance": {
          "rating": "rather_weak",
          "reason": "The page is on the topic, but a definition and a market figure in a thesis need a scholarly or statistical source."
        },
        "currency": {
          "rating": "rather_weak",
          "reason": "No publication date is given, so it cannot be checked how current the 89% figure is."
        },
        "authority": {
          "rating": "very_weak",
          "reason": "No author is named; the publisher is an agency, with no expertise shown in the case."
        },
        "venue": {
          "rating": "very_weak",
          "reason": "A corporate website of an agency that sells influencer marketing."
        },
        "evidence": {
          "rating": "no_rating",
          "reason": "No abstract or description of how the 89% figure was obtained is given, so the evidence cannot be judged."
        },
        "objectivity": {
          "rating": "weak",
          "reason": "The publisher sells the service the page describes, so a commercial interest is evident."
        },
        "reception": {
          "rating": "very_weak",
          "reason": "Not indexed in OpenAlex; no uptake in the field is shown."
        },
        "retrievability": {
          "rating": "rather_good",
          "reason": "Link and access date are given, but author and publication date are missing."
        }
      },
      "overall": "not_usable",
      "decisive_reasons": [
        "A promotional agency page serves as a definition and as the source of a market figure.",
        "No author, no date and no evidence for the 89% figure."
      ],
      "advice": [
        "Take the definition from a peer-reviewed article or textbook.",
        "Replace the 89% figure with data from a published study or survey, or remove it."
      ]
    },
  }
]
