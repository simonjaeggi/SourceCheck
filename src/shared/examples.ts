/**
 * Example input for the "Load example" button: a reference list (two of the entries are
 * made up on purpose, to show what an unmatched reference looks like) and a thesis context.
 */
export const SAMPLE_REFERENCES = [
  "Brown, T. B., et al. (2020). Language models are few-shot learners. Advances in Neural Information Processing Systems, 33.",
  "Ouyang, L., et al. (2022). Training language models to follow instructions with human feedback. Advances in Neural Information Processing Systems, 35.",
  "Zamfirescu-Pereira, J. D., et al. (2023). Why Johnny can't prompt: How non-AI experts try (and fail) to design LLM prompts. Proceedings of the 2023 CHI Conference on Human Factors in Computing Systems.",
  "White, J., et al. (2023). A prompt pattern catalog to enhance prompt engineering with ChatGPT. arXiv.",
  "Madaan, A., et al. (2023). Self-refine: Iterative refinement with self-feedback. Advances in Neural Information Processing Systems, 36.",
  "Yao, S., et al. (2023). ReAct: Synergizing reasoning and acting in language models. International Conference on Learning Representations.",
  "Schulhoff, S., et al. (2024). The prompt report: A systematic survey of prompt engineering techniques. arXiv.",
  "Sundberg, L., & Holmström, J. (2024). Innovating by prompting: How to facilitate innovation in the age of generative AI. Business Horizons, 67(5), 561–570.",
  "Guo, B., et al. (2023). How close is ChatGPT to human experts? Comparison corpus, evaluation, and detection. arXiv.",
  "Example, A., & Placeholder, B. (2025). Ten prompt secrets that boost student productivity by 500%. International Journal of Advanced AI Research and Trends, 4(2), 1–9.",
  "Placeholder, C., Fictional, D., & Sample, E. (2023). Large language models reliably detect fabricated citations. Journal of Computational Information Studies, 12(3), 201–219.",
].join("\n");

export const SAMPLE_CONTEXT = `How do university students search for and verify academic sources when writing with generative AI? This paper investigates prompt engineering techniques for an assistant that evaluates the credibility of references in student papers. Following a human-centered prompting approach, we interview students and lecturers, derive quality criteria for sources (e.g., peer review, citation impact, relevance), and evaluate LLM-generated assessments against an expert gold standard.`;

/**
 * The ten sources of the expert gold standard (Source_Assessment_Form_v2, as of
 * 10 November 2026): five from each of two master's theses. Each thesis has its own
 * research question, so each is its own example; the references are copied exactly as
 * given in the theses' bibliographies, mistakes included.
 *
 * Each reference carries a details block with what the form shows the experts (how the
 * source is used, type, venue, authors, peer review, venue metric, citations, link), so
 * the AI gets the same facts. "abstract: -" leaves out the OpenAlex abstract, which the
 * experts did not have. "doi:" makes sure Felten (no DOI in the thesis) and Eloundou
 * (wrong title in the thesis) are found. Year and title are from the reference itself.
 */
export const GOLD_THESIS_A_REFERENCES = [
  "Haurum, K. R., Ma, R., & Long, W. (2024). Real Estate with AI: An agent based on LangChain. Procedia Computer Science, 242, 1082–1088. https://doi.org/10.1016/j.procs.2024.08.199",
  "::: details",
  "use: Cited around ten times, in the introduction, the background chapter and the implementation chapter, as evidence of what AI agents based on language models can do: combine generative capabilities with semantic search, database access and analysis tools (pp. 1085–1087, there together with a second source). The source describes an agent for the real estate sector, the sector of the company studied.",
  "type: Conference paper (7 pages)",
  "venue: Procedia Computer Science, vol. 242 (Elsevier): proceedings of the 11th International Conference on Information Technology and Quantitative Management (ITQM 2024)",
  "authors: Kasper Raupach Haurum (Aalborg University), Ruiqi Ma and Wen Long (University of Chinese Academy of Sciences)",
  "peer review: yes, by the scientific committee of the conference",
  "venue metric: SJR 2025: 0.43 (proceedings series, no quartile)",
  "citations: 14",
  "link: https://doi.org/10.1016/j.procs.2024.08.199",
  "abstract: -",
  ":::",
  "Brynjolfsson, E., Li, D., & Raymond, L. R. (2023). Generative AI at Work (Working Paper 31161). National Bureau of Economic Research. https://doi.org/10.3386/w31161",
  "::: details",
  "use: In the introduction, together with a second source, as evidence for the statement that in practice AI agents support both operational activities such as support requests and strategic tasks such as market analyses (p. 27).",
  "type: Working paper (non-peer-reviewed preliminary version)",
  "venue: NBER Working Paper Series, National Bureau of Economic Research, April 2023, revised November 2023. The study was published in peer-reviewed form in 2025 in the Quarterly Journal of Economics 140(2).",
  "authors: Erik Brynjolfsson (Stanford University and NBER), Danielle Li (Massachusetts Institute of Technology and NBER), Lindsey R. Raymond (Massachusetts Institute of Technology)",
  "peer review: no (working paper). The later journal version is peer-reviewed",
  "venue metric: none (working paper series)",
  "citations: 1,347 (working paper), 1,843 (journal version)",
  "link: https://doi.org/10.3386/w31161",
  "abstract: -",
  ":::",
  "Hevner, A. R., March, S. T., Park, J., & Ram, S. (2004). Design Science in Information Systems Research. MIS Quarterly, 28(1), 75–105. https://doi.org/10.2307/25148625",
  "::: details",
  "use: Methodological basis in the chapter on the research design. The source substantiates what design science aims at: solving a practical problem with a newly developed artefact and thereby generating scientific knowledge (p. 77). Later it also supports the approach taken in the evaluation (p. 83).",
  "type: Journal article (research essay)",
  "venue: MIS Quarterly, vol. 28, no. 1 (Management Information Systems Research Center, University of Minnesota)",
  "authors: Alan R. Hevner (University of South Florida), Salvatore T. March (Vanderbilt University), Jinsoo Park (Korea University), Sudha Ram (University of Arizona)",
  "peer review: yes",
  "venue metric: SJR 2025: 4.06, Q1 (“Information Systems and Management”)",
  "citations: 12,381",
  "link: https://doi.org/10.2307/25148625",
  "abstract: -",
  ":::",
  "Alimi, A., Grace, C., Oladele, S., & Mia, J. (2024). Data-Driven Decision-Making: Challenges and Opportunities in Business Analytic.",
  "::: details",
  "use: Used three times as a central piece of evidence in the background chapter: companies that make data-based decisions decide better and gain competitive advantages (p. 3). Obstacles are data integration, data quality, a lack of analytical skills and resistance to change (pp. 4–7). Companies report greater efficiency and more accurate forecasts (pp. 6–9).",
  "type: Online document (no publisher, journal or link given in the bibliography)",
  "venue: No publication venue given. Available as a PDF on ResearchGate, uploaded on 24 December 2024",
  "authors: Four individuals, with no institutions given in the document. The ResearchGate profile through which it was uploaded names Ladoke Akintola University of Technology (Nigeria)",
  "year: 2024",
  "peer review: not apparent",
  "venue metric: none",
  "citations: not indexed in OpenAlex (ResearchGate: 0)",
  "link: https://www.researchgate.net/publication/387365368",
  ":::",
  "Bruckhaus, T. (2024). RAG Does Not Work for Enterprises (arXiv:2406.04369). arXiv. https://doi.org/10.48550/arXiv.2406.04369",
  "::: details",
  "use: In the chapter on technologies, together with Lewis et al. (2021), to explain the technical process of retrieval-augmented generation: the query is converted into a vector, a retriever searches for matching content, and the language model generates an answer from it (pp. 4–5).",
  "type: Preprint",
  "venue: arXiv (preprint server of Cornell University), Software Engineering category",
  "authors: Tilmann Bruckhaus, sole author. Stated affiliation: Strative, a company founded in 2024 that offers retrieval-augmented generation solutions for businesses and of which he is co-founder and CTO",
  "peer review: no",
  "venue metric: none (preprint server)",
  "citations: 42",
  "link: https://doi.org/10.48550/arXiv.2406.04369",
  "abstract: -",
  ":::",
].join("\n");

export const GOLD_THESIS_A_CONTEXT = `Master's thesis, MSc in Business Information Systems, Swiss university of applied sciences, 2025, in German.
Topic: Integration und Einsatz eines KI-Agenten für datenbasierte Entscheidungen in kleinen Unternehmen (Integration and use of an AI agent for data-based decisions in small businesses).
Research question: How can an AI agent support data-based decision-making and existing business processes in small businesses, and what challenges arise in practical implementation?`;

export const GOLD_THESIS_B_REFERENCES = [
  "Felten, E., Raj, M., & Seamans, R. (2021). Occupational, industry, and geographic exposure to artificial intelligence: A novel dataset and its potential uses. Strategic Management Journal, 42(12), 2195-2217.",
  "::: details",
  "use: Methodological basis of the entire thesis: the thesis replicates the measure of occupational AI exposure (AI Occupational Exposure) developed here and transfers it to two Swiss occupational profiles.",
  "type: Journal article",
  "venue: Strategic Management Journal, vol. 42, no. 12 (Wiley)",
  "authors: Edward W. Felten (Princeton University), Manav Raj and Robert Seamans (New York University)",
  "peer review: yes",
  "venue metric: SJR 2025: 10.15, Q1 (“Strategy and Management”)",
  "citations: 744",
  "link: https://doi.org/10.1002/smj.3286",
  "doi: 10.1002/smj.3286",
  "abstract: -",
  ":::",
  "Swiss Banking Association and The Boston Consulting Group. (2011). Banking im Wandel – Zukunftsperspektiven für Banken in der Schweiz. Basel.",
  "::: details",
  "use: In the background chapter on private banking, to describe the so-called concierge or comforting services for wealthy clients, such as support with travel, events, restaurant reservations and relocations (p. 34).",
  "type: Study by an industry association and a management consultancy (79 pages)",
  "venue: Published by the Swiss Bankers Association (SBVg) and The Boston Consulting Group, September 2011",
  "authors: no individuals named. Foreword by the Chairman of the Executive Board of the SBVg and by a partner at BCG",
  "year: 2011",
  "peer review: no",
  "venue metric: none",
  "citations: not indexed in OpenAlex",
  "link: https://www.swissbanking.ch/_Resources/Persistent/5/c/9/a/5c9a31ea73ac548441dcc9c8a6f9def6dde5b5b9/SBVg_BCG_Zukunftsperspektiven_f%C3%BCr_den_Schweizer_Bankenplatz_2011_DE.pdf",
  ":::",
  "Redstone Search. (2024, 11 26). Redstone Search. Retrieved from What Are The Different Roles Available In Private Banking?: https://redstonesearch.com/what-are-different-roles-available-in-private-banking/",
  "::: details",
  "title: What Are The Different Roles Available In Private Banking?",
  "use: For a definition of private banking and for the competence profile of client advisors (communication, product knowledge, anticipating client needs). The thesis explicitly adopts this description as the job description for its occupational profile.",
  "type: Article on a company website",
  "venue: Website of Redstone Search, a recruitment firm (executive search) based in the United Kingdom, covering private banking among other fields",
  "authors: not named",
  "year: 2024",
  "peer review: no",
  "venue metric: none",
  "citations: not indexed in OpenAlex",
  "link: https://redstonesearch.com/what-are-different-roles-available-in-private-banking/",
  ":::",
  "Eloundou, T., Manning, S., Mishkin, P., & Rock, D. (2024, 06 21). GPTs are GPTs: An Early Look at the Labor Market Impact Potential of Large LanguageModels. Science, 384(6702), 1306-1308.",
  "::: details",
  "use: In the literature review on the effect of large language models on the labour market: description of the approach (assessment of the O*NET tasks by humans and by GPT-4) and of the finding that around 19 per cent of workers in the United States could be affected in at least half of their tasks. In the discussion, also for the statement that implementation depends on economic, regulatory and societal factors.",
  "type: Journal contribution in the “Policy Forum” section (3 pages with online supplement). A longer version appeared as a preprint on arXiv in 2023",
  "venue: Science, vol. 384, no. 6702 (American Association for the Advancement of Science)",
  "authors: Tyna Eloundou and Pamela Mishkin (OpenAI), Sam Manning (Centre for the Governance of AI), Daniel Rock (University of Pennsylvania)",
  "peer review: Peer-reviewed journal (“Policy Forum” section)",
  "venue metric: SJR 2025: 10.95, Q1 (“Multidisciplinary”)",
  "citations: 2,389",
  "link: https://doi.org/10.1126/science.adj0998",
  "doi: 10.1126/science.adj0998",
  "abstract: -",
  ":::",
  "O*NET. (n.d.). O*NET Resource Center. Retrieved 04 2025, from About O*NET: https://www.onetcenter.org/overview.html",
  "::: details",
  "use: In the chapter on the O*NET database, to describe the US occupational database on which the method of the thesis is based: freely accessible, continuously updated, standardised information on around 1,000 occupations, developed on behalf of the US Department of Labor.",
  "type: Information page of a government database (website)",
  "venue: O*NET Resource Center (onetcenter.org), the website of the O*NET program, which is sponsored by the US Department of Labor (Employment and Training Administration)",
  "authors: no individuals named. The publisher is the O*NET program of the US Department of Labor",
  "year: n.d.",
  "peer review: no (official information page)",
  "venue metric: none",
  "citations: not indexed in OpenAlex",
  "link: https://www.onetcenter.org/overview.html",
  ":::",
].join("\n");

export const GOLD_THESIS_B_CONTEXT = `Master's thesis, MSc in Banking and Finance, Swiss university of applied sciences, 2025, in English.
Topic: The AI Exposure of Swiss Banking Employees. A replication of Felten et al.'s 2021 methodology applied to a Swiss context.
Research question: What is the AI-Exposure of Swiss Private Banking Employees? The focus lies on Relationship Managers and Back-Office Employees working in the Private Banking segment of Swiss banks.`;

export type Example = { id: string; label: string; description: string; references: string; context: string };

export const EXAMPLES: Example[] = [
  {
    id: "thesis-a",
    label: "Gold standard: Thesis A",
    description: "Sources 1–5, AI agents in small businesses",
    references: GOLD_THESIS_A_REFERENCES,
    context: GOLD_THESIS_A_CONTEXT,
  },
  {
    id: "thesis-b",
    label: "Gold standard: Thesis B",
    description: "Sources 6–10, AI exposure in Swiss banking",
    references: GOLD_THESIS_B_REFERENCES,
    context: GOLD_THESIS_B_CONTEXT,
  },
  {
    id: "demo",
    label: "Demo list",
    description: "11 prompt-engineering references, 2 of them made up",
    references: SAMPLE_REFERENCES,
    context: SAMPLE_CONTEXT,
  },
];
